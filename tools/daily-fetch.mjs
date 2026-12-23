import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  mergeCuesIntoParagraphs,
  parseSubtitlesText,
  renderEpisodeHtml,
} from "../public/studio/html-renderer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const POSTS_DIR = path.join(ROOT, "posts");
const DRAFTS_DIR = path.join(ROOT, "drafts");
const TMP_DIR = path.join(ROOT, ".tmp-audio");
const CHANNELS_FILE = path.join(__dirname, "channels.json");

function runCmd(cmd, args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${cmd} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    child.stdout.on("data", (d) => {
      stdout += d.toString("utf8");
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString("utf8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} exited ${code}: ${(stderr || stdout).slice(-500)}`));
    });
  });
}

function formatUploadDate(raw) {
  if (typeof raw === "string" && /^\d{8}$/.test(raw)) {
    return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
  }
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

async function collectPublishedVideoIds() {
  const published = new Set();
  const shows = JSON.parse(await readFile(path.join(POSTS_DIR, "shows.json"), "utf8"));
  for (const show of shows) {
    const dir = path.join(POSTS_DIR, show.slug);
    if (!existsSync(dir)) continue;
    const files = (await readdir(dir)).filter((f) => /\.html?$/i.test(f));
    for (const file of files) {
      const raw = await readFile(path.join(dir, file), "utf8");
      const marker = 'type="application/json">';
      const idx = raw.indexOf(marker);
      if (idx >= 0) {
        const end = raw.indexOf("</script>", idx);
        if (end > idx) {
          try {
            const data = JSON.parse(raw.slice(idx + marker.length, end));
            if (data.videoId) published.add(String(data.videoId));
          } catch {
            // fallback regex
          }
        }
      }
      for (const m of raw.matchAll(/youtube\.com\/watch\?v=([a-zA-Z0-9_-]{11})/g)) {
        published.add(m[1]);
      }
    }
  }
  return published;
}

async function scanChannels({ days = 2, cookiesBrowser = "" } = {}) {
  const channels = JSON.parse(await readFile(CHANNELS_FILE, "utf8"));
  const publishedIds = await collectPublishedVideoIds();

  const cutoffMs = Date.now() - Number(days) * 24 * 3600 * 1000 - 12 * 3600 * 1000;
  const cutoffDate = new Date(cutoffMs).toISOString().slice(0, 10);

  const commonArgs = ["--no-warnings", "--ignore-errors"];
  if (cookiesBrowser && cookiesBrowser !== "none") {
    commonArgs.push("--cookies-from-browser", cookiesBrowser);
  }

  const newEpisodes = [];
  const errors = [];

  // 4 并发扫描 22 个频道（优先读取 YouTube 官方 RSS XML 秒级发现新视频，失败时回退 yt-dlp 列表扫描）
  const queue = [...channels];
  const workers = Array.from({ length: 4 }, async () => {
    while (queue.length > 0) {
      const ch = queue.shift();
      if (!ch) continue;

      let candidateIds = [];
      if (ch.youtubeRssUrl) {
        try {
          const { stdout: xml } = await runCmd("curl.exe", ["-fsSL", "--max-time", "15", ch.youtubeRssUrl], 20000);
          const entries = xml.split("<entry>").slice(1, 16);
          for (const entry of entries) {
            const vid = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim();
            const pub = entry.match(/<published>([^<]+)<\/published>/)?.[1]?.slice(0, 10);
            const href = entry.match(/<link[^>]+rel="alternate"[^>]+href="([^"]+)"/)?.[1] || "";
            if (!vid || publishedIds.has(vid)) continue;
            if (href.includes("/shorts/")) continue;
            if (pub && pub < cutoffDate) continue;
            candidateIds.push(vid);
          }
        } catch {
          candidateIds = [];
        }
      }

      // 若无 RSS 或 RSS 拉取为空且没有 channelId，回退 yt-dlp 列表扫描
      if (!candidateIds.length && !ch.youtubeRssUrl && ch.youtubeChannelUrl?.includes("youtube.com")) {
        try {
          const videosTabUrl = `${ch.youtubeChannelUrl.replace(/\/+$/, "")}/videos`;
          const { stdout } = await runCmd(
            "yt-dlp",
            [...commonArgs, "--flat-playlist", "--playlist-end", "3", "--dump-single-json", videosTabUrl],
            45000,
          );
          const playlist = stdout.trim() ? JSON.parse(stdout) : null;
          for (const entry of playlist?.entries || []) {
            if (entry?.id && !publishedIds.has(entry.id) && (!entry.duration || Number(entry.duration) >= 180)) {
              candidateIds.push(entry.id);
            }
          }
        } catch (err) {
          errors.push({ slug: ch.slug, error: err.message || String(err) });
        }
      }

      for (const vid of candidateIds) {
        try {
          const videoUrl = `https://www.youtube.com/watch?v=${vid}`;
          const { stdout: infoRaw } = await runCmd(
            "yt-dlp",
            [...commonArgs, "--dump-single-json", "--no-playlist", videoUrl],
            45000,
          );
          if (!infoRaw.trim()) continue;
          const info = JSON.parse(infoRaw);
          if (info.is_live || info.live_status === "is_upcoming") continue;
          const dur = Math.round(Number(info.duration || 0));
          if (dur > 0 && dur < 180) continue;

          const pubDate = formatUploadDate(info.upload_date);
          if (pubDate < cutoffDate) continue;

          newEpisodes.push({
            showSlug: ch.slug,
            showName: ch.name,
            host: ch.host,
            category: ch.category,
            videoId: vid,
            url: videoUrl,
            title: info.title || "",
            channel: info.channel || info.uploader || ch.authorName || ch.name,
            published_at: pubDate,
            duration: dur,
          });
        } catch (err) {
          errors.push({ slug: ch.slug, videoId: vid, error: err.message || String(err) });
        }
      }
    }
  });

  await Promise.all(workers);
  await mkdir(DRAFTS_DIR, { recursive: true });
  const outPath = path.join(DRAFTS_DIR, "daily_scan_result.json");
  const summary = {
    scannedAt: new Date().toISOString(),
    cutoffDate,
    totalChannels: channels.length,
    existingPublishedCount: publishedIds.size,
    newEpisodesCount: newEpisodes.length,
    newEpisodes,
    errors,
  };
  await writeFile(outPath, JSON.stringify(summary, null, 2), "utf8");
  console.log(JSON.stringify(summary, null, 2));
}

async function extractEpisode({ slug, url, cookiesBrowser = "" }) {
  const jobDir = path.join(TMP_DIR, `daily_${Date.now().toString(36)}`);
  await mkdir(jobDir, { recursive: true });
  await mkdir(DRAFTS_DIR, { recursive: true });

  const commonArgs = ["--no-playlist", "--no-warnings"];
  if (cookiesBrowser && cookiesBrowser !== "none") {
    commonArgs.push("--cookies-from-browser", cookiesBrowser);
  }

  const { stdout: infoRaw } = await runCmd("yt-dlp", [...commonArgs, "--dump-single-json", url], 60000);
  const info = JSON.parse(infoRaw);
  const meta = {
    showSlug: slug,
    videoId: info.id,
    title: info.title || "",
    channel: info.channel || info.uploader || "",
    url: info.webpage_url || url,
    published_at: formatUploadDate(info.upload_date),
    duration: Math.round(Number(info.duration || 0)),
    description: String(info.description || "").slice(0, 3000),
    chapters: Array.isArray(info.chapters)
      ? info.chapters.map((c) => ({
          start_sec: Math.round(Number(c.start_time || 0)),
          end_sec: Math.round(Number(c.end_time || 0)),
          title: String(c.title || "").trim(),
        }))
      : [],
  };

  // 1. 优先单独拉取 en-orig 原生音轨字幕（避免同时请求翻译轨触发 YouTube HTTP 429 并忽略次要轨非零退出码）
  for (const langSpec of ["en-orig", "en", "zh-Hans,zh-CN,zh"]) {
    try {
      await runCmd(
        "yt-dlp",
        [
          ...commonArgs,
          "--ignore-errors",
          "--skip-download",
          "--write-subs",
          "--write-auto-subs",
          "--sub-langs",
          langSpec,
          "--sub-format",
          "json3/vtt/best",
          "-o",
          path.join(jobDir, "sub.%(ext)s"),
          url,
        ],
        60000,
      );
    } catch {
      // 即使 yt-dlp 返回非 0，只要字幕文件已落盘即可继续解析
    }
    const files = (await readdir(jobDir)).filter((f) => /\.(json3|vtt|srt)$/i.test(f));
    if (!files.length) continue;
    files.sort((a, b) => (a.endsWith(".json3") ? -1 : 1) - (b.endsWith(".json3") ? -1 : 1));
    for (const f of files) {
      const raw = await readFile(path.join(jobDir, f), "utf8");
      const cues = parseSubtitlesText(raw, f);
      if (cues.length >= 5) {
        const paragraphs = mergeCuesIntoParagraphs(cues);
        const outFile = path.join(DRAFTS_DIR, `raw_${slug}_${meta.published_at}_${meta.videoId}.json`);
        const result = {
          mode: "subtitles",
          captionSource: `yt-dlp (${f})`,
          meta,
          paragraphsCount: paragraphs.length,
          paragraphs,
        };
        await writeFile(outFile, JSON.stringify(result, null, 2), "utf8");
        console.log(JSON.stringify({ ok: true, mode: "subtitles", outFile, paragraphsCount: paragraphs.length, meta }));
        return;
      }
    }
  }

  // 2. 字幕不可用或 429 限流：下载音频并转为 16kHz 单声道 WAV 供 Whisper WebGPU 识别
  await runCmd(
    "yt-dlp",
    [...commonArgs, "-f", "ba[ext=m4a]/ba/best", "-o", path.join(jobDir, "raw.%(ext)s"), url],
    300000,
  );
  const rawFile = (await readdir(jobDir)).find((f) => f.startsWith("raw."));
  if (!rawFile) throw new Error("Failed to download audio stream");
  const wavPath = path.join(jobDir, `${meta.videoId}_16k.wav`);
  await runCmd(
    "ffmpeg",
    ["-y", "-i", path.join(jobDir, rawFile), "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wavPath],
    180000,
  );
  console.log(
    JSON.stringify({
      ok: true,
      mode: "whisper_needed",
      wavPath: wavPath.replace(/\\/g, "/"),
      meta,
    }),
  );
}

async function renderCommand({ inputPath, outPath }) {
  const data = JSON.parse(await readFile(inputPath, "utf8"));
  const html = renderEpisodeHtml(data);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, html, "utf8");
  console.log(JSON.stringify({ ok: true, outPath: outPath.replace(/\\/g, "/"), bytes: Buffer.byteLength(html) }));
}

async function assembleCommand({ headPath, parasPath, outPath }) {
  const head = JSON.parse(await readFile(headPath, "utf8"));
  const rawLines = (await readFile(parasPath, "utf8"))
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const paragraphs = rawLines.map((line, i) => {
    try {
      return JSON.parse(line);
    } catch (e) {
      throw new Error(`Invalid JSON on line ${i + 1} of ${parasPath}: ${e.message}`);
    }
  });
  const data = { ...head, paragraphs };
  const html = renderEpisodeHtml(data);
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, html, "utf8");
  console.log(
    JSON.stringify({
      ok: true,
      outPath: outPath.replace(/\\/g, "/"),
      paragraphsCount: paragraphs.length,
      bytes: Buffer.byteLength(html),
    }),
  );
}

const [, , action, ...rest] = process.argv;
function getArg(flag, def = "") {
  const i = rest.indexOf(flag);
  return i >= 0 && rest[i + 1] ? rest[i + 1] : def;
}

if (action === "scan") {
  await scanChannels({
    days: Number(getArg("--days", "2")),
    cookiesBrowser: getArg("--cookies", ""),
  });
} else if (action === "extract") {
  await extractEpisode({
    slug: getArg("--slug", "episode"),
    url: getArg("--url"),
    cookiesBrowser: getArg("--cookies", ""),
  });
} else if (action === "render") {
  await renderCommand({
    inputPath: getArg("--input"),
    outPath: getArg("--out"),
  });
} else if (action === "assemble") {
  await assembleCommand({
    headPath: getArg("--head"),
    parasPath: getArg("--paras"),
    outPath: getArg("--out"),
  });
} else {
  console.log("Usage:\n  node tools/daily-fetch.mjs scan [--days 2]\n  node tools/daily-fetch.mjs extract --slug <slug> --url <youtubeUrl>\n  node tools/daily-fetch.mjs render --input <episode.json> --out <posts/slug/File.html>");
}
