/**
 * 生成与 posts/<节目>/*.html 完全一致的双层（逐段总结 + 原文）HTML 格式与内嵌 JSON 数据。
 */

const EPISODE_CSS = `:root{--bg:#0c0a09;--bg-card:#1c1917;--text:#f5f5f4;--text-muted:#a8a29e;--border:#292524;--link:#60a5fa;--tag-bg:#44403c;--tag-text:#d6d3d1;--hl:#854d0e;--shadow:0 1px 2px rgba(0,0,0,.35);--radius:12px;--max:760px}
html.light{--bg:#f7f5f2;--bg-card:#fff;--text:#1c1917;--text-muted:#78716c;--border:#e7e5e4;--link:#2563eb;--tag-bg:#e7e5e4;--tag-text:#57534e;--hl:#fde68a;--shadow:0 1px 2px rgba(28,25,23,.04)}
*{box-sizing:border-box}html{scroll-behavior:smooth;background:var(--bg)}
body{margin:0;font-family:"PingFang SC","Hiragino Sans GB","Noto Sans SC","Noto Sans CJK SC","Source Han Sans SC","Microsoft YaHei",system-ui,-apple-system,sans-serif;font-size:17px;line-height:1.8;color:var(--text);background:var(--bg);-webkit-font-smoothing:antialiased}
a{color:var(--link)}
.wrap{max-width:var(--max);margin:0 auto;padding:28px 20px 80px}
header.hero,.card{background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius);padding:28px 24px 22px;box-shadow:var(--shadow);margin-bottom:22px}
.card{padding:18px 24px}
.eyebrow{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.pill{font-size:12px;padding:3px 10px;border-radius:999px;background:var(--tag-bg);color:var(--tag-text);font-weight:500}
.pill.accent{background:#172554;color:#93c5fd}html.light .pill.accent{background:#eff6ff;color:#2563eb}
h1{font-size:1.45rem;line-height:1.35;margin:0 0 14px;font-weight:700}
.sub{color:var(--text-muted);font-size:.95rem;margin:0 0 8px}
.yt-link{word-break:break-all;text-decoration:none;border-bottom:1px solid var(--link)}
details.meta{margin-top:16px;border-top:1px solid var(--border);padding-top:12px}
details summary{cursor:pointer;color:var(--text-muted);font-size:.9rem;user-select:none;list-style:none}
details summary::-webkit-details-marker{display:none}
details summary::before{content:"▸ ";display:inline-block;transition:transform .15s}
details[open]>summary::before{transform:rotate(90deg)}
.meta-grid{display:grid;gap:8px;margin:12px 0 0}
.meta-row{display:grid;grid-template-columns:88px 1fr;gap:8px;font-size:.88rem}.meta-row dt{color:var(--text-muted)}.meta-row dd{margin:0}
.intro h3{font-size:.85rem;color:var(--text-muted);margin:14px 0 4px;font-weight:600}.intro h3:first-child{margin-top:0}.intro p{margin:0}.intro ul{margin:0;padding-left:1.2em}
.verdict{border-left:3px solid var(--link);padding-left:12px}
.t{color:var(--text-muted);font-variant-numeric:tabular-nums;font-weight:400;font-size:.85em;margin-right:8px}
.legend{display:flex;flex-wrap:wrap;gap:10px 16px;margin:0 0 22px;padding:0 4px;font-size:13px;color:var(--text-muted)}
.legend span::before{content:"";display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px;background:var(--c)}
.legend em{font-style:normal;font-size:11px;margin-left:4px;opacity:.7}
main.transcript{display:flex;flex-direction:column;gap:14px}
.turn{display:grid;grid-template-columns:116px 1fr;gap:12px;align-items:start}
.transcript.plain .turn,.turn.plain{display:block;grid-template-columns:none}
.transcript.plain .label,.turn.plain .label{display:none}
.transcript.plain .content,.turn.plain .content{padding:14px 18px;border-radius:12px;background:var(--cbg,rgba(255,255,255,.04));border-left:3px solid var(--c,#3b6ea5)}
.transcript.plain .content p{margin:0 0 .85em}.transcript.plain .content p:last-child{margin-bottom:0}
.label{padding-top:10px}
.badge{display:inline-block;font-size:12.5px;font-weight:600;padding:4px 10px;border-radius:8px;white-space:nowrap;max-width:112px;overflow:hidden;text-overflow:ellipsis;background:var(--cbg);color:var(--c)}
html.light .badge{background:var(--cbgl)}
.content{background:var(--bg-card);border:1px solid var(--border);border-left:4px solid var(--c);border-radius:var(--radius);padding:14px 18px;box-shadow:var(--shadow);min-width:0}
.content p{margin:0 0 .85em}.content p:last-child{margin-bottom:0}
.tag{display:inline-block;font-size:11.5px;line-height:1.4;padding:1px 7px;margin:0 2px;border-radius:6px;background:var(--tag-bg);color:var(--tag-text);font-weight:500;vertical-align:1px}
.marker-line{text-align:center;padding:4px 0}.marker-line .tag{font-size:12px;opacity:.85}
footer.note{margin-top:36px;padding-top:16px;border-top:1px solid var(--border);color:var(--text-muted);font-size:.85rem;text-align:center}
#prog{position:fixed;top:0;left:0;height:3px;background:var(--link);width:0;z-index:50}
#bar{position:sticky;top:0;z-index:40;background:var(--bg);border-bottom:1px solid var(--border);display:none;gap:8px;align-items:center;padding:8px 16px;flex-wrap:wrap}html.js #bar{display:flex}
#bar input,#bar select,button{font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--border);border-radius:6px;background:var(--bg-card);color:var(--text)}
button{cursor:pointer}#bar .sp{flex:1}#cnt{font-size:12px;color:var(--text-muted)}
mark{background:var(--hl);color:inherit;border-radius:2px}mark.cur{outline:2px solid var(--link)}
.hide{display:none!important}
#top{position:fixed;right:20px;bottom:24px;width:42px;height:42px;border-radius:50%;display:none}html.js #top.on{display:block}
@media(max-width:560px){.turn{grid-template-columns:1fr;gap:6px}.label{padding-top:0}.wrap{padding:20px 12px 60px}header.hero{padding:20px 16px}}

/* two-layer: summaries → body */
.summaries{margin:0 0 28px}
.sum-head{margin:0 0 14px}
.sum-head h2{font-size:1.15rem;margin:0 0 4px;font-weight:700}
.sum-hint{margin:0;color:var(--text-muted);font-size:.88rem}
.sum-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px;counter-reset:none}
.sum-item{margin:0}
.sum-card{display:block;text-decoration:none;color:inherit;background:var(--bg-card);border:1px solid var(--border);border-radius:var(--radius);padding:16px 18px;box-shadow:var(--shadow);transition:border-color .15s,box-shadow .15s}
.sum-card:hover{border-color:var(--link);box-shadow:0 0 0 1px var(--link)}
.sum-top{display:flex;align-items:baseline;gap:10px;margin-bottom:8px;flex-wrap:wrap}
.sum-num{flex:0 0 auto;width:1.6em;height:1.6em;border-radius:50%;background:var(--link);color:#fff;font-size:12px;font-weight:700;display:inline-flex;align-items:center;justify-content:center}
.sum-title{font-weight:700;font-size:1.02rem;flex:1;min-width:0}
.sum-go{font-size:12px;color:var(--link);white-space:nowrap;font-weight:500}
.sum-body{margin:0 0 .7em;color:var(--text);font-size:.95rem;line-height:1.75}
.sum-body:last-child{margin-bottom:0}
.body-div{margin:28px 0 12px;padding-top:18px;border-top:1px solid var(--border)}
.body-h{font-size:1.15rem;margin:0;font-weight:700}
.body-sec{margin:0 0 22px;scroll-margin-top:56px}
.body-sec-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin:0 0 10px;flex-wrap:wrap}
.body-sec-head h3{font-size:1.05rem;margin:0;font-weight:700}
.back-sum{font-size:12px;color:var(--link);text-decoration:none;white-space:nowrap}
.back-sum:hover{text-decoration:underline}

/* per-speaker colors */
.spk-0{--c:#3b6ea5;--cbg:#25313f;--cbgl:#e7eef4}
.spk-1{--c:#c0663a;--cbg:#4a2f21;--cbgl:#f7ede7}
.spk-x{--c:#78716c;--cbg:#36322f;--cbgl:#efeeed}`;

const EPISODE_SCRIPT = `(function(){
function safe(f){try{f()}catch(e){}}
var doc=document,root=doc.documentElement,$=function(s){return doc.querySelector(s)},all=function(s){return Array.prototype.slice.call(doc.querySelectorAll(s))};
var store={get:function(k){try{return window.localStorage.getItem(k)}catch(e){return null}},set:function(k,v){try{window.localStorage.setItem(k,v)}catch(e){}}};
safe(function(){root.classList.add('js')});
safe(function(){
 if(store.get('tp-theme')==='light')root.classList.add('light');
 $('#theme').onclick=function(){var l=root.classList.toggle('light');store.set('tp-theme',l?'light':'dark')}});
safe(function(){var spk=$('#spk');if(!spk)return;spk.onchange=function(e){var v=e.target.value;
 all('.turn').forEach(function(t){t.classList.toggle('hide',!!v&&t.getAttribute('data-spk')!==v)});all('.marker-line').forEach(function(a){a.classList.toggle('hide',!!v)})}});
safe(function(){var p=$('#prog'),top=$('#top');
 function onS(){safe(function(){var st=window.pageYOffset||root.scrollTop,mh=root.scrollHeight-window.innerHeight;p.style.width=(mh>0?st/mh*100:0)+'%';top.classList.toggle('on',st>600);})}
 window.addEventListener('scroll',onS);onS();top.onclick=function(){try{window.scrollTo(0,0)}catch(e){}}});
safe(function(){var M=doc.querySelector('.wrap'),marks=[],cur=-1,cnt=$('#cnt'),q=$('#q'),tm;
 function clear(){marks.forEach(function(m){var t=doc.createTextNode(m.textContent),pa=m.parentNode;pa.replaceChild(t,m);pa.normalize()});marks=[];cur=-1}
 function go(d){if(!marks.length)return;if(cur>=0)marks[cur].classList.remove('cur');cur=(cur+d+marks.length)%marks.length;var m=marks[cur];m.classList.add('cur');
  try{m.scrollIntoView({block:'center'})}catch(e){m.scrollIntoView()}cnt.textContent=(cur+1)+'/'+marks.length}
 function run(){safe(function(){clear();var s=q.value.trim();if(!s){cnt.textContent='';return}
  var sl=s.toLowerCase(),w=doc.createTreeWalker(M,NodeFilter.SHOW_TEXT,null,false),ns=[];while(w.nextNode())ns.push(w.currentNode);
  ns.forEach(function(n){var t=n.nodeValue,tl=t.toLowerCase(),i=tl.indexOf(sl);if(i<0)return;var fr=doc.createDocumentFragment(),j=0;
   while(i>=0){fr.appendChild(doc.createTextNode(t.slice(j,i)));var m=doc.createElement('mark');m.textContent=t.slice(i,i+s.length);fr.appendChild(m);marks.push(m);j=i+s.length;i=tl.indexOf(sl,j)}
   fr.appendChild(doc.createTextNode(t.slice(j)));n.parentNode.replaceChild(fr,n)});
  cnt.textContent=marks.length?'':'无结果';go(1)})}
 q.oninput=function(){clearTimeout(tm);tm=setTimeout(run,200)};
 q.onkeydown=function(e){if(e.key==='Enter')go(e.shiftKey?-1:1)};$('#next').onclick=function(){go(1)};$('#prev').onclick=function(){go(-1)}});
})();`;

export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function formatTimestamp(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(r).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function decodeEntities(value) {
  return String(value ?? "")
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

/** 浏览器端也可直接解析 VTT / SRT / JSON3 字幕 */
export function parseSubtitlesText(raw, fileName = "") {
  const trimmed = String(raw || "").replace(/^\uFEFF/, "").trim();
  if (fileName.toLowerCase().endsWith(".json3") || trimmed.startsWith("{")) {
    try {
      const data = JSON.parse(trimmed);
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
    } catch {
      // fall through to VTT/SRT
    }
  }

  const blocks = trimmed.replace(/\r/g, "").split(/\n{2,}/);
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
    const freshLines = cleanedLines.filter((line) => !prevLines.includes(line));
    prevLines = cleanedLines;
    const text = freshLines.join(" ").replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (cues.length > 0 && cues[cues.length - 1].text === text) continue;
    cues.push({ startSec, endSec, text });
  }
  return cues;
}

/** 将零碎字幕 cue 合并成自然阅读段落（按句末标点与时长断段） */
export function mergeCuesIntoParagraphs(cues) {
  const paragraphs = [];
  let cur = null;

  const flush = () => {
    if (!cur) return;
    const text = cur.text.replace(/\s+/g, " ").trim();
    if (text) {
      paragraphs.push({
        start_sec: Math.floor(cur.startSec),
        end_sec: Math.ceil(cur.endSec),
        text,
      });
    }
    cur = null;
  };

  for (const cue of cues) {
    const piece = String(cue.text || "").replace(/\s+/g, " ").trim();
    if (!piece) continue;
    const startSec = Math.max(0, Number(cue.startSec || 0));
    const endSec = Math.max(startSec + 0.5, Number(cue.endSec || startSec + 2));

    if (!cur) {
      cur = { startSec, endSec, text: piece };
      continue;
    }

    const gap = startSec - cur.endSec;
    const duration = endSec - cur.startSec;
    const endsSentence = /[.?!。？！]["'”’)]*$/.test(cur.text);
    const joiner = /[\u4e00-\u9fff]$/.test(cur.text) && /^[\u4e00-\u9fff]/.test(piece) ? "" : " ";

    const shouldBreak =
      gap >= 2.8 ||
      cur.text.length >= 420 ||
      duration >= 55 ||
      (endsSentence && (cur.text.length >= 180 || duration >= 28 || gap >= 1.4));

    if (shouldBreak) {
      flush();
      cur = { startSec, endSec, text: piece };
    } else {
      cur.text = `${cur.text}${joiner}${piece}`;
      cur.endSec = endSec;
    }
  }
  flush();
  return paragraphs;
}

export function buildEpisodePayload({ meta, show, captionSource, cues }) {
  const merged = mergeCuesIntoParagraphs(cues);
  const totalDuration =
    meta.duration > 0
      ? meta.duration
      : merged.length > 0
        ? merged[merged.length - 1].end_sec
        : 0;

  const rawChapters =
    Array.isArray(meta.chapters) && meta.chapters.length > 0
      ? meta.chapters.filter((c) => c.title)
      : [];

  let sections = [];
  if (rawChapters.length > 0) {
    sections = rawChapters.map((ch, idx) => ({
      id: `s${String(idx + 1).padStart(2, "0")}`,
      title: `${formatTimestamp(ch.start_sec)} ${ch.title}`,
      start_sec: ch.start_sec,
      summary: "",
    }));
  } else {
    const windowSec = totalDuration > 2400 ? 360 : 300;
    const bucketCount = Math.max(1, Math.ceil(Math.max(totalDuration, 1) / windowSec));
    for (let i = 0; i < bucketCount; i++) {
      const start = i * windowSec;
      const end = Math.min(totalDuration || (i + 1) * windowSec, (i + 1) * windowSec);
      sections.push({
        id: `s${String(i + 1).padStart(2, "0")}`,
        title: `第 ${i + 1} 部分（${formatTimestamp(start)} – ${formatTimestamp(end)}）`,
        start_sec: start,
        summary: "",
      });
    }
  }

  const paragraphs = merged.map((p) => {
    let chosen = sections[0];
    for (const sec of sections) {
      if (p.start_sec >= sec.start_sec) chosen = sec;
      else break;
    }
    return {
      start_sec: p.start_sec,
      type: "text",
      speaker_id: "",
      zh: p.text,
      section_id: chosen ? chosen.id : "s01",
    };
  });

  const activeSections = sections
    .filter((sec) => paragraphs.some((p) => p.section_id === sec.id))
    .map((sec) => {
      const secParas = paragraphs.filter((p) => p.section_id === sec.id);
      const preview = secParas
        .map((p) => p.zh)
        .join(" ")
        .slice(0, 220);
      return {
        ...sec,
        summary:
          sec.summary ||
          (preview.length >= 220 ? `${preview}…` : preview || "（本段暂无文本）"),
      };
    });

  if (!activeSections.length) {
    activeSections.push({
      id: "s01",
      title: "全文记录",
      start_sec: 0,
      summary: "暂无识别文本",
    });
  }

  const channelName = show?.name || meta.channel || "播客字幕";
  const hostInfo = show?.host ? `主持：${show.host}` : `频道：${channelName}`;
  const firstDescLine = String(meta.description || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 10 && !/^https?:\/\//i.test(l));

  return {
    showSlug: show?.slug || "",
    channel: channelName,
    hostLine: hostInfo,
    title: meta.title || "未命名单集",
    url: meta.url || "",
    videoId: meta.videoId || "",
    published_at: meta.published_at || new Date().toISOString().slice(0, 10),
    duration: totalDuration,
    caption_source: captionSource,
    guests: [],
    speakers: [],
    intro: {
      summary:
        firstDescLine ||
        `${channelName} 单集《${meta.title || "未命名"}》语音转文字初稿（共 ${paragraphs.length} 段，时长约 ${Math.max(1, Math.round(totalDuration / 60))} 分钟）。`,
      points: activeSections.slice(0, 8).map((s) => `${s.title}`),
      verdict: "",
      audience: "",
    },
    sections: activeSections,
    paragraphs,
  };
}

export function renderEpisodeHtml(data) {
  const mins = Math.max(1, Math.round((Number(data.duration) || 0) / 60));
  const hasSpeakers = Array.isArray(data.speakers) && data.speakers.length > 0;
  const speakerMap = new Map((data.speakers || []).map((s, idx) => [s.id, { ...s, idx }]));

  const spkSelectHtml = hasSpeakers
    ? `\n<select id="spk"><option value="">全部发言人</option>${data.speakers
        .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`)
        .join("")}</select>`
    : "";

  const subInfo =
    Array.isArray(data.guests) && data.guests.length > 0
      ? `嘉宾：${data.guests.join("、")} · 约 ${mins} 分钟（${data.duration} 秒）`
      : `${data.hostLine || `频道：${data.channel}`} · 约 ${mins} 分钟（${data.duration} 秒）`;

  const linkLine = data.url
    ? `<p class="sub">链接：<a class="yt-link" href="${escapeHtml(data.url)}" target="_blank" rel="noopener">${escapeHtml(data.url)}</a></p>`
    : "";

  const pointsHtml =
    Array.isArray(data.intro?.points) && data.intro.points.length > 0
      ? `<h3>核心要点 / 章节概览</h3><ul>${data.intro.points
          .map((pt) => `<li>${escapeHtml(pt)}</li>`)
          .join("")}</ul>`
      : "";

  const verdictHtml = data.intro?.verdict
    ? `<h3>值得看 / 可跳过</h3><p class="verdict">${escapeHtml(data.intro.verdict)}</p>`
    : "";

  const audienceHtml = data.intro?.audience
    ? `<h3>适合人群</h3><p>${escapeHtml(data.intro.audience)}</p>`
    : "";

  const summaryItemsHtml = (data.sections || [])
    .map(
      (sec, idx) => `<li class="sum-item">
<a class="sum-card" href="#sec-${escapeHtml(sec.id)}">
<div class="sum-top"><span class="sum-num">${idx + 1}</span><span class="sum-title">${escapeHtml(sec.title)}</span><span class="sum-go">查看原文 →</span></div>
<p class="sum-body">${escapeHtml(sec.summary)}</p>
</a></li>`,
    )
    .join("\n");

  const legendHtml = hasSpeakers
    ? `<div class="legend">${data.speakers
        .map(
          (s, idx) =>
            `<span class="spk-${idx % 2}">${escapeHtml(s.name)}<em>${s.role === "host" ? "主持" : "嘉宾"}</em></span>`,
        )
        .join("")}</div>\n`
    : "";

  const sectionsBodyHtml = (data.sections || [])
    .map((sec) => {
      const secParas = (data.paragraphs || []).filter((p) => p.section_id === sec.id);
      const turnsHtml = secParas
        .map((p) => {
          const timeSpan = `<span class="t">${formatTimestamp(p.start_sec)}</span>`;
          if (hasSpeakers && p.speaker_id && speakerMap.has(p.speaker_id)) {
            const spk = speakerMap.get(p.speaker_id);
            const spkClass = `spk-${spk.idx % 2} ${spk.role || "guest"}`;
            return `<div class="turn ${spkClass}" data-spk="${escapeHtml(spk.id)}"><div class="label"><span class="badge" title="${escapeHtml(spk.name)}">${escapeHtml(spk.short || spk.name)}</span></div><div class="content">
<p>${timeSpan}${escapeHtml(p.zh)}</p>
</div></div>`;
          }
          return `<div class="turn plain spk-0"><div class="content">
<p>${timeSpan}${escapeHtml(p.zh)}</p>
</div></div>`;
        })
        .join("\n");

      return `<section class="body-sec" id="sec-${escapeHtml(sec.id)}">
<div class="body-sec-head"><h3>${escapeHtml(sec.title)}</h3><a class="back-sum" href="#summaries">↑ 返回总结</a></div>
${turnsHtml}
</section>`;
    })
    .join("\n");

  const safeJson = JSON.stringify(data).replace(/<\//g, "<\\/");

  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>${escapeHtml(data.title)}</title>
<style>
${EPISODE_CSS}
</style></head><body>
<div id="prog"></div>
<div id="bar"><input id="q" type="search" placeholder="搜索全文…" size="14"><button id="prev" type="button">↑</button><button id="next" type="button">↓</button><span id="cnt"></span>${spkSelectHtml}<span class="sp"></span><button id="theme" type="button" title="切换明暗">🌓</button></div>
<div class="wrap">
<header class="hero">
<div class="eyebrow"><span class="pill accent">${escapeHtml(data.channel)}</span><span class="pill">${escapeHtml(data.published_at)}</span></div>
<h1>${escapeHtml(data.title)}</h1>
<p class="sub">${escapeHtml(subInfo)}</p>
${linkLine}
<details class="meta"><summary>元信息 / 字幕说明</summary><dl class="meta-grid"><div class="meta-row"><dt>节目</dt><dd>${escapeHtml(data.channel)}</dd></div><div class="meta-row"><dt>发布时间</dt><dd>${escapeHtml(data.published_at)}</dd></div><div class="meta-row"><dt>时长</dt><dd>约 ${mins} 分钟（${Number(data.duration) || 0} 秒）</dd></div><div class="meta-row"><dt>字幕来源</dt><dd>${escapeHtml(data.caption_source)}</dd></div><div class="meta-row"><dt>视频 ID</dt><dd>${escapeHtml(data.videoId)}</dd></div></dl></details></header>
<section class="card intro">
<h3>一句话概述</h3><p>${escapeHtml(data.intro?.summary || "")}</p>
${pointsHtml}
${verdictHtml}
${audienceHtml}
</section>
<nav class="summaries" id="summaries">
<div class="sum-head"><h2>逐段总结</h2><p class="sum-hint">点某一段可跳到下方对应原文</p></div>
<ol class="sum-list">
${summaryItemsHtml}
</ol></nav>
<div class="body-div" id="body"><h2 class="body-h">原文</h2></div>
${legendHtml}<main class="transcript${hasSpeakers ? "" : " plain"}" id="main">
${sectionsBodyHtml}
</main><footer class="note">字幕整理稿 · 仅供阅读参考</footer>
</div>
<button id="top" type="button" title="回到顶部">↑</button>
<script id="data" type="application/json">${safeJson}</script>
<script>
${EPISODE_SCRIPT}
</script></body></html>`;
}

export function suggestFileName({ show, meta }) {
  const prefixRaw = show?.name || show?.slug || meta.channel || "Episode";
  const prefix =
    prefixRaw
      .replace(/[^a-zA-Z0-9\u4e00-\u9fff]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 28) || "Episode";
  const date = meta.published_at || new Date().toISOString().slice(0, 10);
  const vid = (meta.videoId || "draft").replace(/[^a-zA-Z0-9_-]/g, "");
  return `${prefix}_${date}_${vid}.html`;
}
