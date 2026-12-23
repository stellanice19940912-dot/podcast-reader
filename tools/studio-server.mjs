import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public", "studio");
const POSTS_DIR = path.join(ROOT, "posts");
const DRAFTS_DIR = path.join(ROOT, "drafts");
const TMP_DIR = path.join(ROOT, ".tmp-audio");
const TRANSFORMERS_DIST = path.join(ROOT, "node_modules", "@huggingface", "transformers", "dist");
const ORT_DIST = path.join(ROOT, "node_modules", "onnxruntime-web", "dist");

const PORT = Number(process.env.STUDIO_PORT || 3456);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".wav": "audio/wav",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function decodeEntities(value) {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/gi, "&");
}

function parseClockSec(raw) {
  const clean = raw.trim().split(/\s/)[0].replace(",", ".");
  const parts = clean.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  return parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
}

/** 解析 YouTube json3 字幕（天然无滚动重复行） */
export function parseJson3Subtitles(raw) {
  const data = JSON.parse(raw);
  const events = Array.isArray(data?.events) ? data.events : [];
  const cues = [];
  for (const ev of events) {
    if (!Array.isArray(ev.segs)) continue;
    const text = decodeEntities(ev.segs.map((s) => s.utf8 || "").join(""))
      .replace(/\s+/g, " ")
      .trim();
    if (!text || /^\[?(music|applause|laughter|音乐|掌声)\]?$/i.test(text)) continue;
    const startSec = Math.max(0, Number(ev.tStartMs || 0) / 1000);
    const durSec = Math.max(0.5, Number(ev.dDurationMs || 2000) / 1000);
    if (cues.length > 0 && cues[cues.length - 1].text === text) continue;
    cues.push({ startSec, endSec: startSec + durSec, text });
  }
  return cues;
}

/** 解析 VTT / SRT 字幕，并消除 YouTube 自动字幕的双行滚动重复 */
export function parseVttOrSrtSubtitles(raw) {
  const blocks = raw.replace(/^\uFEFF/, "").replace(/\r/g, "").split(/\n{2,}/);
  const cues = [];
  let prevLines = [];

  for (const block of blocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    const timeIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeIdx < 0) continue;

    const [startRaw, endRaw] = lines[timeIdx].split("-->");
    const startSec = parseClockSec(startRaw);
    const endSec = Math.max(startSec + 0.5, parseClockSec(endRaw));

    const cleanedLines = lines
      .slice(timeIdx + 1)
      .map((line) =>
        decodeEntities(
          line
            .replace(/<\d{2}:\d{2}:\d{2}\.\d{3}>/g, "")
            .replace(/<\/?c[^>]*>/gi, "")
            .replace(/<v(?:\.\w+)?\s+[^>]+>/gi, "")
            .replace(/<[^>]+>/g, ""),
        )
          .replace(/\s+/g, " ")
          .trim(),
      )
      .filter((line) => line && !/^\[?(music|applause|laughter|音乐|掌声)\]?$/i.test(line));

    if (!cleanedLines.length) continue;

    // 去除与上一条字幕末尾重复的滚动行
    const freshLines = cleanedLines.filter((line) => !prevLines.includes(line));
    prevLines = cleanedLines;
    const text = freshLines.join(" ").replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (cues.length > 0 && cues[cues.length - 1].text === text) continue;

    cues.push({ startSec, endSec, text });
  }
  return cues;
}

function formatUploadDate(uploadDate) {
  if (typeof uploadDate === "string" && /^\d{8}$/.test(uploadDate)) {
    return `${uploadDate.slice(0, 4)}-${uploadDate.slice(4, 6)}-${uploadDate.slice(6, 8)}`;
  }
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

function runProcess(cmd, args, { onLine } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    let errBuf = "";

    child.stdout.on("data", (chunk) => {
      const str = chunk.toString("utf8");
      stdout += str;
      if (onLine) {
        const lines = str.split(/[\r\n]+/).filter(Boolean);
        for (const l of lines) onLine(l);
      }
    });

    child.stderr.on("data", (chunk) => {
      const str = chunk.toString("utf8");
      stderr += str;
      errBuf += str;
      const parts = errBuf.split(/[\r\n]+/);
      errBuf = parts.pop() || "";
      if (onLine) {
        for (const l of parts.filter(Boolean)) onLine(l);
      }
    });

    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} exited with code ${code}: ${(stderr || stdout).slice(-600)}`));
    });
  });
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, obj) {
  const payload = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(payload);
}

async function serveStaticFile(res, filePath) {
  if (!existsSync(filePath)) {
    sendJson(res, 404, { error: "Not found" });
    return;
  }
  const info = await stat(filePath);
  if (!info.isFile()) {
    sendJson(res, 404, { error: "Not a file" });
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Content-Length": info.size,
    "Cache-Control": ext === ".wasm" ? "public, max-age=3600" : "no-store",
  });
  createReadStream(filePath).pipe(res);
}

function buildYtCommonArgs({ cookiesBrowser, proxyUrl }) {
  const args = ["--no-playlist", "--no-warnings"];
  if (cookiesBrowser && cookiesBrowser !== "none") {
    args.push("--cookies-from-browser", cookiesBrowser);
  }
  if (proxyUrl && proxyUrl.trim()) {
    args.push("--proxy", proxyUrl.trim());
  }
  return args;
}

async function pickDownloadedSubtitle(jobDir) {
  const files = await readdir(jobDir);
  const subFiles = files.filter((f) => /\.(json3|vtt|srt)$/i.test(f));
  if (!subFiles.length) return null;

  // 优先级：人工中文字幕 > 人工英文字幕 > 自动中文字幕 > en-orig 自动原文字幕 > en 自动字幕
  const rank = (name) => {
    const lower = name.toLowerCase();
    const isJson3 = lower.endsWith(".json3") ? 0 : 1;
    if (/\.zh(-hans|-cn)?\.(json3|vtt|srt)$/i.test(lower)) return 10 + isJson3;
    if (/\.en-orig\.(json3|vtt|srt)$/i.test(lower)) return 20 + isJson3;
    if (/\.en(-us|-gb)?\.(json3|vtt|srt)$/i.test(lower)) return 30 + isJson3;
    return 40 + isJson3;
  };
  subFiles.sort((a, b) => rank(a) - rank(b));

  for (const chosen of subFiles) {
    const raw = await readFile(path.join(jobDir, chosen), "utf8");
    const cues = chosen.toLowerCase().endsWith(".json3")
      ? parseJson3Subtitles(raw)
      : parseVttOrSrtSubtitles(raw);
    if (cues.length >= 3) {
      const langMatch = chosen.match(/\.([a-zA-Z0-9_-]+)\.(json3|vtt|srt)$/i);
      const langTag = langMatch ? langMatch[1] : "sub";
      return { fileName: chosen, langTag, cues };
    }
  }
  return null;
}

async function handleYoutubeStream(req, res) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: "请求参数格式错误" });
    return;
  }

  const url = String(body.url || "").trim();
  const forceWhisper = Boolean(body.forceWhisper);
  const cookiesBrowser = String(body.cookiesBrowser || "none");
  const proxyUrl = String(body.proxyUrl || "");

  if (!url || !/^https?:\/\//i.test(url)) {
    sendJson(res, 400, { error: "请输入有效的 YouTube 视频链接" });
    return;
  }

  res.writeHead(200, {
    "Content-Type": "application/x-ndjson; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Accel-Buffering": "no",
  });

  const emit = (event) => {
    res.write(`${JSON.stringify(event)}\n`);
  };

  const jobId = randomUUID().slice(0, 12);
  const jobDir = path.join(TMP_DIR, jobId);
  await mkdir(jobDir, { recursive: true });

  try {
    const commonArgs = buildYtCommonArgs({ cookiesBrowser, proxyUrl });
    emit({ type: "progress", stage: "meta", message: "正在通过 yt-dlp 解析 YouTube 视频元信息…" });

    const { stdout: metaJson } = await runProcess("yt-dlp", [
      ...commonArgs,
      "--dump-single-json",
      url,
    ]);
    const info = JSON.parse(metaJson);

    const meta = {
      videoId: info.id || jobId,
      title: info.title || "未命名播客单集",
      channel: info.channel || info.uploader || "YouTube Podcast",
      url: info.webpage_url || url,
      published_at: formatUploadDate(info.upload_date),
      duration: Math.round(Number(info.duration || 0)),
      description: String(info.description || "").slice(0, 2000),
      chapters: Array.isArray(info.chapters)
        ? info.chapters.map((c) => ({
            start_sec: Math.round(Number(c.start_time || 0)),
            end_sec: Math.round(Number(c.end_time || 0)),
            title: String(c.title || "").trim(),
          }))
        : [],
      hasManualSubs: Boolean(info.subtitles && Object.keys(info.subtitles).length > 0),
      hasAutoSubs: Boolean(info.automatic_captions && Object.keys(info.automatic_captions).length > 0),
    };

    emit({
      type: "meta",
      meta,
      message: `已获取视频：《${meta.title}》（约 ${Math.max(1, Math.round(meta.duration / 60))} 分钟）`,
    });

    let fallbackReason = forceWhisper ? "已开启强制使用 Whisper WebGPU 语音转文字" : "";

    if (!forceWhisper) {
      emit({ type: "progress", stage: "subs", message: "正在优先尝试拉取 YouTube 原生字幕…" });
      for (const langSpec of ["en-orig", "en", "zh-Hans,zh-CN,zh"]) {
        try {
          await runProcess(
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
            {
              onLine: (line) => {
                if (line.includes("[info]") || line.includes("[download]")) {
                  emit({ type: "progress", stage: "subs", message: line.slice(0, 140) });
                }
              },
            },
          );
        } catch {
          // 即使部分轨道返回 429，只要已有字幕文件落盘仍可读取
        }
        const foundSub = await pickDownloadedSubtitle(jobDir);
        if (foundSub) {
          const sourceKind = meta.hasManualSubs ? "yt-dlp 官方字幕" : "yt-dlp 自动生成字幕";
          emit({
            type: "result",
            mode: "subtitles",
            meta,
            captionSource: `${sourceKind}（${foundSub.langTag}，共 ${foundSub.cues.length} 条时间轴）`,
            cues: foundSub.cues,
          });
          res.end();
          return;
        }
      }
      fallbackReason = "未拉取到可用字幕（或受 YouTube 限流），已自动切换为音频下载 + Whisper WebGPU 识别";
      emit({ type: "progress", stage: "fallback", message: fallbackReason });
    }

    emit({ type: "progress", stage: "audio", message: "正在下载 YouTube 音频流…" });
    await runProcess(
      "yt-dlp",
      [
        ...commonArgs,
        "-f",
        "ba[ext=m4a]/ba/best",
        "-o",
        path.join(jobDir, "raw.%(ext)s"),
        url,
      ],
      {
        onLine: (line) => {
          if (line.includes("[download]")) {
            emit({ type: "progress", stage: "audio", message: `下载音频：${line.replace("[download]", "").trim()}` });
          }
        },
      },
    );

    const files = await readdir(jobDir);
    const rawAudio = files.find((f) => f.startsWith("raw."));
    if (!rawAudio) {
      throw new Error("未找到下载成功的音频文件");
    }

    const wavPath = path.join(jobDir, "audio_16k.wav");
    emit({ type: "progress", stage: "ffmpeg", message: "正在使用 FFmpeg 转换为 Whisper 所需的 16kHz 单声道 WAV…" });
    await runProcess("ffmpeg", [
      "-y",
      "-i",
      path.join(jobDir, rawAudio),
      "-vn",
      "-ar",
      "16000",
      "-ac",
      "1",
      "-c:a",
      "pcm_s16le",
      wavPath,
    ]);

    const wavStat = await stat(wavPath);
    emit({
      type: "result",
      mode: "whisper",
      meta,
      fallbackReason,
      audioUrl: `/api/audio/${jobId}/audio_16k.wav`,
      audioBytes: wavStat.size,
    });
    res.end();
  } catch (err) {
    emit({
      type: "error",
      error: err instanceof Error ? err.message : String(err),
    });
    res.end();
  }
}

async function handleLocalUpload(req, res) {
  const rawName = decodeURIComponent(String(req.headers["x-file-name"] || "local-media.wav"));
  const ext = path.extname(rawName).toLowerCase();
  const baseTitle = path.basename(rawName, ext) || "本地音频";

  const jobId = randomUUID().slice(0, 12);
  const jobDir = path.join(TMP_DIR, jobId);
  await mkdir(jobDir, { recursive: true });

  const uploadPath = path.join(jobDir, `upload${ext || ".bin"}`);
  await pipeline(req, createWriteStream(uploadPath));

  const today = formatUploadDate("");
  const meta = {
    videoId: `local-${jobId}`,
    title: baseTitle,
    channel: "本地上传媒体",
    url: "",
    published_at: today,
    duration: 0,
    description: "",
    chapters: [],
  };

  if (ext === ".json3" || ext === ".vtt" || ext === ".srt") {
    const raw = await readFile(uploadPath, "utf8");
    const cues = ext === ".json3" ? parseJson3Subtitles(raw) : parseVttOrSrtSubtitles(raw);
    if (!cues.length) {
      sendJson(res, 400, { error: "字幕文件中未解析到有效时间轴内容" });
      return;
    }
    meta.duration = Math.round(cues[cues.length - 1].endSec);
    sendJson(res, 200, {
      mode: "subtitles",
      meta,
      captionSource: `本地导入字幕文件（${rawName}，共 ${cues.length} 条）`,
      cues,
    });
    return;
  }

  const wavPath = path.join(jobDir, "audio_16k.wav");
  await runProcess("ffmpeg", [
    "-y",
    "-i",
    uploadPath,
    "-vn",
    "-ar",
    "16000",
    "-ac",
    "1",
    "-c:a",
    "pcm_s16le",
    wavPath,
  ]);
  const wavStat = await stat(wavPath);
  // 16kHz 16-bit mono PCM = 32000 bytes/sec
  meta.duration = Math.max(1, Math.round(Math.max(0, wavStat.size - 44) / 32000));
  sendJson(res, 200, {
    mode: "whisper",
    meta,
    fallbackReason: `本地上传音视频（${rawName}）`,
    audioUrl: `/api/audio/${jobId}/audio_16k.wav`,
    audioBytes: wavStat.size,
  });
}

async function handleSaveDraft(req, res) {
  const body = await readJsonBody(req);
  const html = String(body.html || "");
  if (!html.trim()) {
    sendJson(res, 400, { error: "HTML 内容不能为空" });
    return;
  }

  await mkdir(DRAFTS_DIR, { recursive: true });
  const requestedName = String(body.fileName || `draft_${Date.now()}.html`)
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, "_")
    .replace(/\s+/g, "_");
  const safeName = requestedName.toLowerCase().endsWith(".html") ? requestedName : `${requestedName}.html`;
  const fullPath = path.join(DRAFTS_DIR, safeName);

  await writeFile(fullPath, html, "utf8");
  if (body.data) {
    const jsonPath = fullPath.replace(/\.html$/i, ".json");
    await writeFile(jsonPath, JSON.stringify(body.data, null, 2), "utf8");
  }

  sendJson(res, 200, {
    ok: true,
    fileName: safeName,
    relativePath: `drafts/${safeName}`,
    fullPath: fullPath.replace(/\\/g, "/"),
    previewUrl: `/drafts/${encodeURIComponent(safeName)}`,
  });
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-file-name",
  "Access-Control-Allow-Private-Network": "true",
};

const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    res.setHeader(k, v);
  }
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  try {
    const parsed = new URL(req.url || "/", `http://localhost:${PORT}`);
    const pathname = decodeURIComponent(parsed.pathname);

    if (req.method === "GET" && pathname === "/api/shows") {
      const raw = await readFile(path.join(POSTS_DIR, "shows.json"), "utf8");
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(raw);
      return;
    }

    if (req.method === "GET" && pathname === "/api/drafts") {
      await mkdir(DRAFTS_DIR, { recursive: true });
      const names = (await readdir(DRAFTS_DIR)).filter((n) => n.toLowerCase().endsWith(".html"));
      const items = await Promise.all(
        names.map(async (name) => {
          const full = path.join(DRAFTS_DIR, name);
          const st = await stat(full);
          return {
            fileName: name,
            relativePath: `drafts/${name}`,
            fullPath: full.replace(/\\/g, "/"),
            previewUrl: `/drafts/${encodeURIComponent(name)}`,
            updatedAt: st.mtime.toISOString(),
            size: st.size,
          };
        }),
      );
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      sendJson(res, 200, { drafts: items });
      return;
    }

    if (req.method === "POST" && pathname === "/api/youtube") {
      await handleYoutubeStream(req, res);
      return;
    }

    if (req.method === "POST" && pathname === "/api/local-file") {
      await handleLocalUpload(req, res);
      return;
    }

    if (req.method === "POST" && pathname === "/api/save-draft") {
      await handleSaveDraft(req, res);
      return;
    }

    if (req.method === "GET" && pathname.startsWith("/api/audio/")) {
      const rel = pathname.slice("/api/audio/".length);
      const target = path.resolve(TMP_DIR, rel);
      if (!target.startsWith(TMP_DIR)) {
        sendJson(res, 403, { error: "Forbidden" });
        return;
      }
      await serveStaticFile(res, target);
      return;
    }

    if (req.method === "GET" && pathname.startsWith("/drafts/")) {
      const rel = pathname.slice("/drafts/".length);
      const target = path.resolve(DRAFTS_DIR, rel);
      if (!target.startsWith(DRAFTS_DIR)) {
        sendJson(res, 403, { error: "Forbidden" });
        return;
      }
      await serveStaticFile(res, target);
      return;
    }

    if (req.method === "GET" && pathname.startsWith("/vendor/transformers/")) {
      const fileName = path.basename(pathname);
      const candidateA = path.join(TRANSFORMERS_DIST, fileName);
      const candidateB = path.join(ORT_DIST, fileName);
      if (existsSync(candidateA)) {
        await serveStaticFile(res, candidateA);
        return;
      }
      if (existsSync(candidateB)) {
        await serveStaticFile(res, candidateB);
        return;
      }
      sendJson(res, 404, { error: `Vendor file not found: ${fileName}` });
      return;
    }

    if (req.method === "GET") {
      const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const target = path.resolve(PUBLIC_DIR, rel);
      if (!target.startsWith(PUBLIC_DIR)) {
        sendJson(res, 403, { error: "Forbidden" });
        return;
      }
      await serveStaticFile(res, target);
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`\n🎙️ 播客字幕提取工作台 (Whisper WebGPU) 已启动: http://localhost:${PORT}\n`);
});
