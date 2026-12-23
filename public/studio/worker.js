/**
 * Whisper WebGPU 后台推理 Worker（支持线上 GitHub Pages 与本地双模式加载 @huggingface/transformers）
 */

let tfModule = null;
let cachedKey = "";
let cachedTranscriber = null;
let stopRequested = false;

const CDN_CANDIDATES = [
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.web.min.js",
  "https://unpkg.com/@huggingface/transformers@4.3.2/dist/transformers.web.min.js",
  "https://esm.sh/@huggingface/transformers@4.3.2/dist/transformers.web.min.js",
];

async function loadTransformers() {
  if (tfModule) return tfModule;

  // 本地服务运行时优先走本地零延迟静态库；线上 GitHub Pages 自动走 CDN 并带双源容灾
  const isLocalServer =
    self.location.hostname === "localhost" || self.location.hostname === "127.0.0.1";

  if (isLocalServer) {
    try {
      const mod = await import("/vendor/transformers/transformers.web.min.js");
      mod.env.allowLocalModels = false;
      if (mod.env.backends?.onnx?.wasm) {
        mod.env.backends.onnx.wasm.wasmPaths = {
          mjs: `${self.location.origin}/vendor/transformers/ort-wasm-simd-threaded.asyncify.mjs`,
          wasm: `${self.location.origin}/vendor/transformers/ort-wasm-simd-threaded.asyncify.wasm`,
        };
      }
      tfModule = mod;
      return tfModule;
    } catch {
      // 若本地 next dev 未挂载 /vendor，则自动走下方 CDN
    }
  }

  let lastErr = null;
  for (const url of CDN_CANDIDATES) {
    try {
      self.postMessage({ type: "status", message: "正在初始化 Transformers.js WebGPU 引擎…" });
      const mod = await import(url);
      mod.env.allowLocalModels = false;
      tfModule = mod;
      return tfModule;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("无法加载 Transformers.js 运行库，请检查网络连接");
}

/** 直接解析 16kHz 单声道 16-bit PCM WAV 为 Float32Array */
function decode16kMonoWav(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  if (view.byteLength < 44) {
    throw new Error("WAV 音频文件过短或已损坏");
  }
  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (riff !== "RIFF") {
    throw new Error("不是有效的 RIFF WAV 音频格式");
  }

  let offset = 12;
  let dataOffset = 44;
  let dataByteLength = view.byteLength - 44;

  while (offset + 8 <= view.byteLength) {
    const chunkId = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    );
    const chunkSize = view.getUint32(offset + 4, true);
    if (chunkId === "data") {
      dataOffset = offset + 8;
      dataByteLength = Math.min(chunkSize, view.byteLength - dataOffset);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  const sampleCount = Math.floor(dataByteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const int16 = view.getInt16(dataOffset + i * 2, true);
    float32[i] = int16 / 32768.0;
  }
  return float32;
}

async function detectDeviceAndDtype(modelId) {
  let hasWebGPU = false;
  let hasFp16 = false;
  let gpuName = "";

  if (typeof navigator !== "undefined" && navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
      if (adapter) {
        hasWebGPU = true;
        hasFp16 = adapter.features?.has("shader-f16") || false;
        gpuName = adapter.info?.description || adapter.info?.vendor || "WebGPU GPU";
      }
    } catch {
      hasWebGPU = false;
    }
  }

  if (hasWebGPU) {
    const isLarge = /large/i.test(modelId);
    return {
      device: "webgpu",
      gpuName,
      dtype: {
        encoder_model: isLarge && hasFp16 ? "fp16" : "fp32",
        decoder_model_merged: "q4",
      },
    };
  }

  return {
    device: "wasm",
    gpuName: "CPU (WASM 回退)",
    dtype: "q8",
  };
}

async function getTranscriber({ modelId, useMirror }) {
  const { pipeline, env } = await loadTransformers();
  const host = useMirror ? "https://hf-mirror.com/" : "https://huggingface.co/";
  env.remoteHost = host;
  env.remotePathTemplate = "{model}/resolve/{revision}/";

  const hw = await detectDeviceAndDtype(modelId);
  const key = `${host}|${modelId}|${hw.device}`;

  if (cachedTranscriber && cachedKey === key) {
    return { transcriber: cachedTranscriber, hw };
  }

  self.postMessage({
    type: "status",
    message: `正在加载模型 ${modelId}（设备：${hw.device.toUpperCase()} - ${hw.gpuName}）…`,
    device: hw.device,
    gpuName: hw.gpuName,
  });

  const fileProgress = new Map();
  const progressCallback = (info) => {
    if (info.status === "progress" && info.file) {
      fileProgress.set(info.file, {
        loaded: info.loaded || 0,
        total: info.total || 0,
        progress: info.progress || 0,
      });
      let sumLoaded = 0;
      let sumTotal = 0;
      for (const item of fileProgress.values()) {
        sumLoaded += item.loaded;
        sumTotal += item.total;
      }
      const pct = sumTotal > 0 ? Math.round((sumLoaded / sumTotal) * 100) : Math.round(info.progress || 0);
      self.postMessage({
        type: "model-progress",
        file: info.file,
        percent: pct,
        loadedMB: (sumLoaded / 1048576).toFixed(1),
        totalMB: (sumTotal / 1048576).toFixed(1),
      });
    } else if (info.status === "ready") {
      self.postMessage({
        type: "model-ready",
        device: hw.device,
        gpuName: hw.gpuName,
      });
    }
  };

  try {
    cachedTranscriber = await pipeline("automatic-speech-recognition", modelId, {
      device: hw.device,
      dtype: hw.dtype,
      progress_callback: progressCallback,
    });
    cachedKey = key;
    return { transcriber: cachedTranscriber, hw };
  } catch (err) {
    // 若镜像源触发浏览器 CORS 拦截，自动切换回官方源重试
    if (useMirror) {
      self.postMessage({
        type: "status",
        message: "镜像源跨域受限，正在自动切换至 Hugging Face 官方源加载模型…",
      });
      return await getTranscriber({ modelId, useMirror: false });
    }
    if (hw.device === "webgpu") {
      self.postMessage({
        type: "status",
        message: `WebGPU 初始化失败（${err.message || err}），正在自动回退到 WASM 模式…`,
      });
      const fallbackHw = { device: "wasm", gpuName: "CPU (WASM)", dtype: "q8" };
      cachedTranscriber = await pipeline("automatic-speech-recognition", modelId, {
        device: "wasm",
        dtype: "q8",
        progress_callback: progressCallback,
      });
      cachedKey = `${host}|${modelId}|wasm`;
      return { transcriber: cachedTranscriber, hw: fallbackHw };
    }
    throw err;
  }
}

async function fetchWavWithProgress(audioUrl) {
  const response = await fetch(audioUrl);
  if (!response.ok) {
    throw new Error(`拉取音频失败: HTTP ${response.status}`);
  }
  const total = Number(response.headers.get("content-length") || 0);
  if (!response.body || !total) {
    return await response.arrayBuffer();
  }
  const reader = response.body.getReader();
  const buffer = new Uint8Array(total);
  let offset = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.byteLength <= buffer.byteLength) {
      buffer.set(value, offset);
    }
    offset += value.byteLength;
    self.postMessage({
      type: "audio-load-progress",
      percent: Math.min(100, Math.round((offset / total) * 100)),
    });
  }
  return buffer.buffer;
}

self.addEventListener("message", async (event) => {
  const msg = event.data || {};
  if (msg.type === "stop") {
    stopRequested = true;
    return;
  }

  if (msg.type !== "transcribe") return;
  stopRequested = false;

  try {
    const { audioUrl, samples: passedSamples, modelId, language, useMirror } = msg;
    const { WhisperTextStreamer } = await loadTransformers();
    const { transcriber, hw } = await getTranscriber({ modelId, useMirror });

    let samples = passedSamples;
    if (!samples) {
      self.postMessage({ type: "status", message: "正在读取 16kHz 音频数据到浏览器内存…" });
      const wavBuffer = await fetchWavWithProgress(audioUrl);
      samples = decode16kMonoWav(wavBuffer);
    }

    const SAMPLE_RATE = 16000;
    const totalSec = samples.length / SAMPLE_RATE;
    const WINDOW_SEC = 180;
    const windowSamples = WINDOW_SEC * SAMPLE_RATE;
    const isEnglishOnlyModel = /\.en$/i.test(modelId);

    const allCues = [];
    let partialStreamText = "";

    for (let startSample = 0; startSample < samples.length; startSample += windowSamples) {
      if (stopRequested) break;

      const endSample = Math.min(samples.length, startSample + windowSamples);
      const offsetSec = startSample / SAMPLE_RATE;
      const slice = samples.subarray(startSample, endSample);

      partialStreamText = "";
      const streamer = new WhisperTextStreamer(transcriber.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (tokenText) => {
          partialStreamText += tokenText;
          self.postMessage({
            type: "live-token",
            offsetSec,
            text: partialStreamText.slice(-260),
          });
        },
      });

      self.postMessage({
        type: "transcribe-progress",
        processedSec: Math.round(offsetSec),
        totalSec: Math.round(totalSec),
        percent: Math.min(99, Math.round((offsetSec / Math.max(1, totalSec)) * 100)),
      });

      const options = {
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: true,
        streamer,
      };
      if (!isEnglishOnlyModel) {
        options.task = "transcribe";
        if (language && language !== "auto") {
          options.language = language;
        }
      }

      const output = await transcriber(slice, options);
      const chunks = Array.isArray(output?.chunks) ? output.chunks : [];

      if (chunks.length > 0) {
        for (const ch of chunks) {
          const text = String(ch.text || "").replace(/\s+/g, " ").trim();
          if (!text) continue;
          const relStart = Array.isArray(ch.timestamp) && ch.timestamp[0] != null ? Number(ch.timestamp[0]) : 0;
          const relEnd =
            Array.isArray(ch.timestamp) && ch.timestamp[1] != null ? Number(ch.timestamp[1]) : relStart + 4;
          allCues.push({
            startSec: Math.round((offsetSec + relStart) * 100) / 100,
            endSec: Math.round((offsetSec + Math.max(relStart + 0.5, relEnd)) * 100) / 100,
            text,
          });
        }
      } else if (output?.text?.trim()) {
        allCues.push({
          startSec: Math.round(offsetSec),
          endSec: Math.round(endSample / SAMPLE_RATE),
          text: output.text.trim(),
        });
      }

      self.postMessage({
        type: "window-cues",
        totalCues: allCues.length,
        latestCues: allCues.slice(-6),
        processedSec: Math.round(endSample / SAMPLE_RATE),
        totalSec: Math.round(totalSec),
        percent: Math.min(100, Math.round((endSample / samples.length) * 100)),
      });
    }

    self.postMessage({
      type: "complete",
      stoppedEarly: stopRequested,
      device: hw.device,
      gpuName: hw.gpuName,
      modelId,
      cues: allCues,
    });
  } catch (err) {
    self.postMessage({
      type: "error",
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
