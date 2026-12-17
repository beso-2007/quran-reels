import { BACKGROUNDS, createRenderer, toArabicDigits } from "./js/render.js?v=20261218g";
import { RECITERS, audioUrl, reciterById, reciterLabel, hasWordTimings, timingKind, exactReciterCount, alignedReciterCount, loadSurahIndex, loadSurah, loadVerseTimings } from "./js/data.js?v=20261218g";
import { buildAudioTimeline, canEncodeMp4, encodeMp4, recordFallback, recorderAvailable } from "./js/encode.js?v=20261218g";

const $ = (id) => document.getElementById(id);

const PRESETS = [
  { s: 2, from: 255, to: 255, label: "آية الكرسي" },
  { s: 67, from: 1, to: 5, label: "الملك ١-٥" },
  { s: 112, from: 1, to: 4, label: "الإخلاص" },
  { s: 1, from: 1, to: 7, label: "الفاتحة" },
  { s: 55, from: 1, to: 4, label: "الرحمن ١-٤" },
  { s: 93, from: 1, to: 11, label: "الضحى" }
];

const QUALITY_BITRATE = {
  "1080x1920": { high: 8_000_000, medium: 5_000_000, low: 2_500_000 },
  "720x1280": { high: 4_500_000, medium: 3_000_000, low: 1_500_000 }
};

const state = {
  index: [],
  surah: null,
  surahNum: 1,
  from: 1,
  to: 1,
  reciter: RECITERS[0].id,
  bg: BACKGROUNDS[0].id,
  image: null,
  video: null,
  durationMode: "auto",
  fixedSec: 6,
  gap: 0.35,
  size: "1080x1920",
  quality: "medium",
  effect: "fade",
  watermark: "",
  busy: false,
  objectUrl: null
};

let renderer = null;
let previewToken = 0;

function setStatus(message, kind) {
  const node = $("status");
  node.textContent = message || "";
  node.className = "status" + (kind ? " " + kind : "");
}

function setProgress(value) {
  const wrap = $("progress");
  if (value == null) {
    wrap.hidden = true;
    $("bar").style.width = "0%";
    return;
  }
  wrap.hidden = false;
  $("bar").style.width = Math.max(0, Math.min(100, Math.round(value * 100))) + "%";
}

function setBusy(busy) {
  state.busy = busy;
  $("generate").disabled = busy;
  $("generate").textContent = busy ? "جاري التوليد..." : "توليد الفيديو";
}

function sanitizeText(value, maxLength) {
  return String(value || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .slice(0, maxLength);
}

const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u0640]/g;

// everyayah ships one mp3 per ayah with no word timings, so the words are spread across
// the recitation in proportion to how long each word is to pronounce.
function wordTimings(text, start, speechDuration) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const weights = words.map((word) => Math.max(1, word.replace(DIACRITICS, "").length));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let cursor = start;
  return words.map((word, index) => {
    const slice = (weights[index] / total) * speechDuration;
    const timing = { start: cursor, end: cursor + slice };
    cursor += slice;
    return timing;
  });
}

// Silence at the head of an ayah file, so the first word lights when the voice actually starts.
function leadingSilence(buffer) {
  const data = buffer.getChannelData(0);
  const limit = Math.min(data.length, Math.floor(buffer.sampleRate * 1.5));
  for (let i = 0; i < limit; i++) {
    if (Math.abs(data[i]) > 0.02) return i / buffer.sampleRate;
  }
  return 0;
}

// quran.com's segments are absolute times in its own surah file. The audio now comes from
// that same recording, so the offsets carry over as they are; only the measured lead-in
// silence is added. Pause marks (\u06da \u06d6 ...) sit in the text as their own token but have
// no segment of their own, so each one borrows the timing of the word before it.
const ARABIC_LETTER = /[\u0621-\u064a\u0671-\u06d3]/;

function alignToTokens(tokens, marks) {
  const isWord = tokens.map((word) => ARABIC_LETTER.test(word.replace(DIACRITICS, "")));
  const slots = [];
  isWord.forEach((ok, index) => {
    if (ok) slots.push(index);
  });
  let list = marks;
  if (slots.length === list.length - 4) list = list.slice(4); // basmala segments
  if (slots.length !== list.length) return null;
  const out = new Array(tokens.length).fill(null);
  slots.forEach((slot, index) => {
    out[slot] = list[index];
  });
  for (let i = 0; i < out.length; i++) {
    if (out[i]) continue;
    let source = null;
    for (let j = i - 1; j >= 0 && !source; j--) source = out[j];
    for (let j = i + 1; j < out.length && !source; j++) source = out[j];
    out[i] = source;
  }
  return out.every(Boolean) ? out : null;
}

function verseWordTimings(text, verse, audioStart, audioDuration, leadSilence) {
  if (!verse || !verse.segments || !verse.segments.length) return null;
  const tokens = String(text || "").split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;
  const from = Number(verse.timestamp_from) || 0;
  const to = Number(verse.timestamp_to) || from;
  if (!(to - from > 0)) return null;
  const origin = audioStart + leadSilence;
  const marks = verse.segments.map((item) => ({
    start: origin + (Number(item[1]) - from) / 1000,
    end: origin + (Number(item[2]) - from) / 1000
  }));
  return alignToTokens(tokens, marks);
}


// How far the picture leads or lags the sound inside an exported file: find the first audible
// sample, then the first frame where a word is lit. Positive means the highlight is early.
const FADE_DETECT_BIAS = 0.105; // a lit word becomes visible ~105 ms into the 350 ms fade-in

async function measureAvOffset(blob, effect) {
  try {
    const audioContext = new AudioContext();
    const bytes = await blob.arrayBuffer();
    const audio = await audioContext.decodeAudioData(bytes.slice(0));
    await audioContext.close();
    const channel = audio.getChannelData(0);
    const limit = Math.min(channel.length, Math.floor(audio.sampleRate * 4));
    let audioOnset = null;
    for (let i = 0; i < limit; i++) {
      if (Math.abs(channel[i]) > 0.02) {
        audioOnset = i / audio.sampleRate;
        break;
      }
    }
    if (audioOnset === null) return null;

    const url = URL.createObjectURL(blob);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    await new Promise((resolve) => {
      video.onloadeddata = resolve;
      video.onerror = resolve;
      setTimeout(resolve, 5000);
    });
    if (typeof video.requestVideoFrameCallback !== "function") {
      URL.revokeObjectURL(url);
      return null;
    }

    const probe = document.createElement("canvas");
    probe.width = 180;
    probe.height = 320;
    const pctx = probe.getContext("2d", { willReadFrequently: true });

    const samples = [];
    await video.play().catch(() => {});
    await new Promise((resolve) => {
      const stopAt = performance.now() + 3000;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        try {
          video.pause();
        } catch (err) {
          // ignore
        }
        resolve();
      };
      const onFrame = (now, meta) => {
        pctx.drawImage(video, 0, 0, probe.width, probe.height);
        const data = pctx.getImageData(0, 0, probe.width, probe.height).data;
        // Only the ayah band, and only the highlight's own colour: a moving background is
        // full of warm colours, and a loose test reads them as lit words.
        const top = Math.floor(probe.height * 0.22);
        const bottom = Math.floor(probe.height * 0.8);
        let gold = 0;
        for (let y = top; y < bottom; y++) {
          for (let x = 0; x < probe.width; x++) {
            const i = (y * probe.width + x) * 4;
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            if (r >= 210 && g >= 150 && g <= 232 && b >= 30 && b <= 130 && r - g >= 18 && g - b >= 55) {
              gold += 1;
            }
          }
        }
        samples.push([meta.mediaTime, gold]);
        if (meta.mediaTime > audioOnset + 1.2 || performance.now() > stopAt) {
          finish();
          return;
        }
        video.requestVideoFrameCallback(onFrame);
      };
      video.requestVideoFrameCallback(onFrame);
      setTimeout(finish, 3200);
    });
    URL.revokeObjectURL(url);

    const hit = samples.find((entry) => entry[1] > 12);
    if (!hit) return null;
    const bias = effect === "none" ? 0 : FADE_DETECT_BIAS;
    const offset = hit[0] - bias - audioOnset;
    // A real recorder offset is tens of milliseconds. Anything near half a second means the
    // detector locked onto the background instead of the text, so it is not used at all.
    if (!Number.isFinite(offset) || Math.abs(offset) > 0.5) return null;
    return offset;
  } catch (err) {
    return null;
  }
}

async function ensureFont() {
  if (!document.fonts || !document.fonts.load) return;
  try {
    await document.fonts.load('400 64px "Amiri Quran"', "بسم الله الرحمن الرحيم");
  } catch (err) {
    // the renderer falls back to a system Arabic font
  }
}

function currentAyahText() {
  if (!state.surah) return "";
  return state.surah.ayahs[state.from - 1] || "";
}

function updateAyahPreview() {
  const count = state.surah ? state.surah.ayahs.length : 0;
  $("ayahFrom").max = String(Math.max(1, count));
  $("ayahTo").max = String(Math.max(1, count));
  if (!state.surah) {
    $("ayahText").textContent = "…";
    $("stageNote").textContent = "معاينة سريعة للآية اللي مختارها";
    return;
  }
  const from = Math.min(Math.max(1, Number(state.from) || 1), count);
  const to = Math.min(Math.max(from, Number(state.to) || from), count);
  const lines = [];
  for (let n = from; n <= to && n <= from + 19; n++) {
    lines.push(`${toArabicDigits(n)} · ${state.surah.ayahs[n - 1]}`);
  }
  $("ayahText").textContent = lines.join("\n");
  const range = from === to ? `آية ${toArabicDigits(from)}` : `آيات ${toArabicDigits(from)}-${toArabicDigits(to)}`;
  $("stageNote").textContent = `سورة ${state.surah.ar} — ${range}`;
}

let previewRaf = 0;
let previewClock = 0;
let frameCanvas = null;

// The clip is copied into a canvas first: drawing the <video> element straight into the
// preview canvas kept handing back one stale frame, while the same copy into a scratch
// canvas always reflects the current frame.
function syncVideoFrame() {
  const video = state.video && state.video.el;
  if (!video || video.readyState < 2 || !video.videoWidth) return;
  if (!frameCanvas) {
    frameCanvas = document.createElement("canvas");
    frameCanvas.width = Math.min(1080, video.videoWidth);
    frameCanvas.height = Math.round((frameCanvas.width / video.videoWidth) * video.videoHeight);
  }
  const ctx = frameCanvas.getContext("2d", { alpha: false });
  ctx.drawImage(video, 0, 0, frameCanvas.width, frameCanvas.height);
}

// The preview steps the clip by seeking, exactly like the export does. Playback alone is not
// reliable: a browser that decides the element is not worth painting keeps handing back the
// same frame, which looked like the video never loaded.
function startVideoPreview() {
  if (previewRaf) return;
  const step = async () => {
    if (!state.video || !renderer) {
      previewRaf = 0;
      return;
    }
    previewClock = (previewClock + 0.1) % Math.max(0.5, state.video.duration || 1);
    try {
      await seekVideo(state.video.el, previewClock);
      syncVideoFrame();
      if (frameCanvas) renderer.update({ video: frameCanvas });
      renderer.drawAt(0.9);
    } catch (err) {
      previewRaf = 0;
      return;
    }
    previewRaf = requestAnimationFrame(step);
  };
  previewRaf = requestAnimationFrame(step);
}

function stopVideoPreview() {
  if (!previewRaf) return;
  cancelAnimationFrame(previewRaf);
  previewRaf = 0;
}

async function renderPreview() {
  const token = ++previewToken;
  const text = currentAyahText();
  if (!text) return;
  await ensureFont();
  if (token !== previewToken) return;
  const canvas = $("preview");
  if (!renderer) {
    renderer = createRenderer(canvas, {
      background: state.bg,
      image: state.image,
      video: state.video ? (frameCanvas || state.video.el) : null,
      watermark: state.watermark,
      effect: state.effect,
      surahName: state.surah ? "سورة " + state.surah.ar : "",
      segments: []
    });
  } else {
    renderer.update({
      background: state.bg,
      image: state.image,
      video: state.video ? (frameCanvas || state.video.el) : null,
      watermark: state.watermark,
      effect: state.effect,
      surahName: state.surah ? "سورة " + state.surah.ar : "",
      duration: 0
    });
  }
  renderer.update({
    segments: [{ start: 0, dur: 1.6, ayah: state.from, text, words: wordTimings(text, 0, 1.6) }]
  });
  renderer.drawAt(0.9);
}

async function selectSurah(number, fromAyah, toAyah) {
  const data = await loadSurah(number);
  state.surahNum = number;
  state.surah = data;
  const count = data.ayahs.length;
  const from = Math.min(Math.max(1, Number(fromAyah) || 1), count);
  const to = Math.min(Math.max(from, Number(toAyah) || from), count);
  state.from = from;
  state.to = to;
  $("ayahFrom").value = String(from);
  $("ayahTo").value = String(to);
  updateAyahPreview();
  renderPreview();
}

function fillSurahSelect() {
  const select = $("surah");
  const fragment = document.createDocumentFragment();
  for (const surah of state.index) {
    const option = document.createElement("option");
    option.value = String(surah.n);
    option.textContent = `${surah.n}. ${surah.ar}`;
    fragment.appendChild(option);
  }
  select.appendChild(fragment);
  select.value = String(state.surahNum);
}

function updateTimingNote() {
  const note = $("timingNote");
  if (!note) return;
  const kind = timingKind(state.reciter);
  const head = `توقيت الكلمات: ${toArabicDigits(exactReciterCount())} قارئ مضبوط من quran.com، و${toArabicDigits(alignedReciterCount())} قارئ بمحاذاة تلقائية، والباقي تقديري.`;
  note.textContent =
    kind === "exact"
      ? `${head} القارئ ده توقيته مضبوط على التلاوة.`
      : kind === "aligned"
      ? `${head} القارئ ده توقيته من محاذاة الكلام مع نص الآية (أقل دقة من quran.com).`
      : `${head} القارئ ده توقيته تقديري من طول الكلمات.`;
}

// Arabic-aware search: strip the tashkeel and fold the letter shapes people type either way.
function foldArabic(text) {
  return String(text || "")
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/[\u0624\u0626]/g, "\u0621")
    .toLowerCase()
    .trim();
}

function selectReciter(id) {
  state.reciter = id;
  renderReciterList();
  updateReciterLabel();
  updateTimingNote();
  closeReciterPanel();
}

function updateReciterLabel() {
  $("reciterCurrent").textContent = reciterLabel(reciterById(state.reciter));
}

function renderReciterList() {
  const list = $("reciterList");
  const empty = $("reciterEmpty");
  const query = foldArabic($("reciterSearch").value);
  list.textContent = "";
  let shown = 0;
  const fragment = document.createDocumentFragment();
  for (const reciter of RECITERS) {
    const label = reciterLabel(reciter);
    if (query && !foldArabic(label).includes(query) && !foldArabic(reciter.id).includes(query)) continue;
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "reciter-item" + (reciter.id === state.reciter ? " is-active" : "");
    button.setAttribute("role", "option");
    button.setAttribute("aria-selected", reciter.id === state.reciter ? "true" : "false");
    const name = document.createElement("span");
    name.className = "reciter-name";
    name.textContent = label;
    button.appendChild(name);
    const kind = timingKind(reciter.id);
    if (kind !== "estimated") {
      const badge = document.createElement("span");
      badge.className = kind === "exact" ? "badge-exact" : "badge-aligned";
      badge.textContent = kind === "exact" ? "توقيت مضبوط" : "محاذاة تلقائية";
      button.appendChild(badge);
    }
    button.addEventListener("click", () => selectReciter(reciter.id));
    item.appendChild(button);
    fragment.appendChild(item);
    shown += 1;
  }
  list.appendChild(fragment);
  empty.hidden = shown > 0;
}

function openReciterPanel() {
  const panel = $("reciterPanel");
  if (!panel.hidden) return;
  panel.hidden = false;
  $("reciterToggle").setAttribute("aria-expanded", "true");
  $("reciterSearch").value = "";
  renderReciterList();
  $("reciterSearch").focus({ preventScroll: true });
  const active = $("reciterList").querySelector(".is-active");
  if (active) active.scrollIntoView({ block: "center" });
}

function closeReciterPanel() {
  const panel = $("reciterPanel");
  if (panel.hidden) return;
  panel.hidden = true;
  $("reciterToggle").setAttribute("aria-expanded", "false");
}

function fillReciterPicker() {
  $("reciterCount").textContent = `${toArabicDigits(RECITERS.length)} قارئ`;
  updateReciterLabel();
  renderReciterList();
  $("reciterToggle").addEventListener("click", () => {
    if ($("reciterPanel").hidden) openReciterPanel();
    else closeReciterPanel();
  });
  $("reciterSearch").addEventListener("input", renderReciterList);
  $("reciterPanel").addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeReciterPanel();
      $("reciterToggle").focus({ preventScroll: true });
    }
  });
  document.addEventListener("click", (event) => {
    if ($("reciterPanel").hidden) return;
    if (event.target.closest(".reciter-field")) return;
    closeReciterPanel();
  });
}

function fillBackgrounds() {
  const wrap = $("bgs");
  for (const bg of BACKGROUNDS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "bg";
    button.dataset.id = bg.id;
    button.setAttribute("aria-pressed", String(bg.id === state.bg));
    button.setAttribute("aria-label", "خلفية " + bg.name);
    button.style.background = `linear-gradient(160deg, ${bg.from}, ${bg.to})`;
    const label = document.createElement("span");
    label.textContent = bg.name;
    button.appendChild(label);
    button.addEventListener("click", () => {
      state.bg = bg.id;
      for (const node of wrap.querySelectorAll(".bg")) {
        node.setAttribute("aria-pressed", String(node.dataset.id === bg.id));
      }
      $("bgNote").textContent = "";
      renderPreview();
    });
    wrap.appendChild(button);
  }
}

function fillPresets() {
  const wrap = $("presets");
  for (const preset of PRESETS) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = preset.label;
    chip.addEventListener("click", async () => {
      $("surah").value = String(preset.s);
      await selectSurah(preset.s, preset.from, preset.to);
    });
    wrap.appendChild(chip);
  }
}

function validate() {
  const count = state.surah ? state.surah.ayahs.length : 0;
  if (!count) return { ok: false, msg: "استنى السورة تتحمّل الأول." };
  const from = Number($("ayahFrom").value);
  const to = Number($("ayahTo").value);
  if (!Number.isInteger(from) || !Number.isInteger(to)) {
    return { ok: false, msg: "اكتب رقم الآية بالأرقام." };
  }
  if (from < 1 || from > count) return { ok: false, msg: `رقم الآية لازم يكون بين ١ و${count}.` };
  if (to < from) return { ok: false, msg: "آخر آية لازم تكون بعد أول آية." };
  if (to > count) return { ok: false, msg: `آخر آية في السورة ${count}.` };
  if (to - from > 19) return { ok: false, msg: "الحد الأقصى ٢٠ آية في الفيديو الواحد." };
  state.from = from;
  state.to = to;
  return { ok: true };
}

async function fetchAudioBuffer(url, audioContext) {
  let response;
  if ("caches" in window) {
    try {
      const cache = await caches.open("quran-audio-v1");
      response = await cache.match(url);
      if (!response) {
        const network = await fetch(url, { mode: "cors", credentials: "omit" });
        if (!network.ok) throw new Error("AUDIO_HTTP_" + network.status);
        await cache.put(url, network.clone());
        response = network;
      }
    } catch (err) {
      if (err && String(err.message || "").startsWith("AUDIO_HTTP_")) throw err;
      response = await fetch(url, { mode: "cors", credentials: "omit" });
      if (!response.ok) throw new Error("AUDIO_HTTP_" + response.status);
    }
  } else {
    response = await fetch(url, { mode: "cors", credentials: "omit" });
    if (!response.ok) throw new Error("AUDIO_HTTP_" + response.status);
  }
  const bytes = await response.arrayBuffer();
  return audioContext.decodeAudioData(bytes);
}

function friendlyError(error) {
  const message = String((error && error.message) || error || "");
  if (message.startsWith("AUDIO_HTTP")) return "الصوت مش راضي ينزل من السيرفر. اتأكد من النت وجرب تاني.";
  if (message === "NO_H264") return "المتصفح ده مش بيدعم تشفير H.264. جرب Chrome أو Edge على الكمبيوتر أو الموبايل.";
  if (message === "NO_RECORDER") return "المتصفح ده مش قادر يعمل فيديو. جرب Chrome أو Edge أو Safari حديث.";
  if (message === "SURAH_FETCH" || message === "INDEX_FETCH") return "ملفات المصحف مش موجودة. أعد تحميل الصفحة.";
  return "حصل خطأ: " + message;
}

async function generate() {
  if (state.busy) return;
  const check = validate();
  if (!check.ok) {
    setStatus(check.msg, "err");
    return;
  }

  setBusy(true);
  setStatus("بنبدأ...");
  setProgress(0.01);
  $("result").hidden = true;

  try {
    const surah = await loadSurah(state.surahNum);
    const ayahs = [];
    for (let n = state.from; n <= state.to; n++) {
      ayahs.push({ n, text: surah.ayahs[n - 1] });
    }

    const audioContext = new AudioContext();
    const buffers = [];
    for (let i = 0; i < ayahs.length; i++) {
      setStatus(`بنزّل الصوت... ${toArabicDigits(i + 1)} من ${toArabicDigits(ayahs.length)}`);
      buffers.push(await fetchAudioBuffer(audioUrl(state.reciter, state.surahNum, ayahs[i].n), audioContext));
      setProgress(0.03 + 0.19 * ((i + 1) / ayahs.length));
    }
    await audioContext.close();

    const LEAD_IN = 0.4;
    const timings = await loadVerseTimings(state.surahNum, state.reciter).catch(() => null);

    const segments = [];
    let cursor = 0;
    let exactAyahs = 0;
    for (let i = 0; i < ayahs.length; i++) {
      const audio = buffers[i];
      const audioStart = cursor + LEAD_IN;
      const tail = state.durationMode === "fixed" ? Math.max(0, state.fixedSec - audio.duration) : state.gap;
      const dur = LEAD_IN + audio.duration + tail;
      const verse = timings ? timings.get(`${state.surahNum}:${ayahs[i].n}`) : null;
      const head = leadingSilence(audio);
      const lead = verse && verse.fileRelative ? 0 : head;
      const exact = verseWordTimings(ayahs[i].text, verse, audioStart, audio.duration, lead);
      if (exact) exactAyahs += 1;
      segments.push({
        start: cursor,
        audioStart,
        dur,
        buffer: audio,
        ayah: ayahs[i].n,
        text: ayahs[i].text,
        words: exact || wordTimings(ayahs[i].text, audioStart + head, Math.max(0.2, audio.duration - head))
      });
      cursor += dur;
    }
    const total = cursor;
    state.timingSource = exactAyahs === ayahs.length ? "exact" : exactAyahs > 0 ? "mixed" : "estimated";
    if (total > 180) throw new Error("الفيديو طويل أكتر من ٣ دقايق. قلّل عدد الآيات.");

    setStatus("بنجهّز الصوت...");
    setProgress(0.23);
    const audioBuffer = await buildAudioTimeline(segments, 48000);

    const [width, height] = state.size.split("x").map(Number);
    const bitrate = QUALITY_BITRATE[state.size][state.quality];
    const fps = 30;

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.className = "render-canvas";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);

    await ensureFont();

    const frameRenderer = createRenderer(canvas, {
      background: state.bg,
      image: state.image,
      video: state.video ? (frameCanvas || state.video.el) : null,
      watermark: state.watermark,
      effect: state.effect,
      surahName: "سورة " + surah.ar,
      segments,
      duration: total
    });

    const support = await canEncodeMp4(width, height, fps, bitrate);
    const useRecorder = !support.ok;
    if (useRecorder && !recorderAvailable()) throw new Error("NO_RECORDER");

    const shifted = (shift) =>
      segments.map((seg) => ({
        ...seg,
        words: seg.words.map((w) => ({ start: w.start + shift, end: w.end + shift }))
      }));

    const runEncode = async (shift, from, to) => {
      frameRenderer.update({ segments: shifted(shift) });
      const map = (p) => setProgress(from + (to - from) * p);
      setStatus("بنعمل الفيديو... سيب الصفحة مفتوحة");
      if (!useRecorder) {
        const out = await encodeMp4({
          canvas, audioBuffer, fps, bitrate, duration: total,
          drawAt: async (t) => {
            if (state.video) {
              await seekVideo(state.video.el, t);
              syncVideoFrame();
            }
            frameRenderer.drawAt(t);
          },
          onProgress: map
        });
        return { blob: out, ext: "mp4" };
      }
      const clip = state.video ? state.video.el : null;
      if (clip) {
        try {
          clip.currentTime = 0;
          await clip.play();
        } catch (err) {
          // the clip stays on its first frame
        }
      }
      const out = await recordFallback({
        canvas, audioBuffer, fps, bitrate, duration: total,
        drawAt: (t) => {
          if (state.video) syncVideoFrame();
          frameRenderer.drawAt(t);
        },
        onProgress: map
      });
      if (clip) {
        try {
          clip.pause();
        } catch (err) {
          // already stopped
        }
      }
      return { blob: out, ext: /^video\/mp4/.test(out.type) ? "mp4" : "webm" };
    };

    let output = await runEncode(0, 0.26, 0.62);
    state.avOffset = null;

    // The realtime recorder can put its audio track slightly off its video track. Measure the
    // exported file and, if the highlight is more than 80 ms out, encode once more corrected.
    if (useRecorder) {
      setStatus("بأتأكد إن التلوين ماشي مع الصوت...");
      const measured = await measureAvOffset(output.blob, state.effect);
      if (measured !== null && Math.abs(measured) > 0.08) {
        setStatus("التلوين كان مش مظبوط مع الصوت، بظبطه وأعيد التصدير...");
        output = await runEncode(measured, 0.62, 0.96);
        const after = await measureAvOffset(output.blob, state.effect);
        state.avOffset = after === null ? measured : after;
      } else {
        state.avOffset = measured;
      }
    }

    const blob = output.blob;
    const ext = output.ext;

    if (!blob || !blob.size) throw new Error("الفيديو طلع فاضي. جرب تاني.");

    if (state.objectUrl) URL.revokeObjectURL(state.objectUrl);
    state.objectUrl = URL.createObjectURL(blob);

    const video = $("video");
    video.src = state.objectUrl;

    const safeReciter = state.reciter.replace(/[^a-zA-Z0-9]/g, "");
    const filename = `quran-${state.surahNum}-${state.from}-${state.to}-${safeReciter}.${ext}`;
    const download = $("download");
    download.href = state.objectUrl;
    download.download = filename;
    download.textContent = ext === "mp4" ? "تحميل الفيديو (MP4)" : "تحميل الفيديو (WebM)";

    const shareButton = $("share");
    const file = new File([blob], filename, { type: blob.type || "video/mp4" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      shareButton.hidden = false;
      shareButton.onclick = async () => {
        try {
          await navigator.share({ files: [file], title: "ريلز قرآن" });
        } catch (err) {
          // the user dismissed the share sheet
        }
      };
    } else {
      shareButton.hidden = true;
    }

    const timingLine =
      state.timingSource === "exact"
        ? "توقيت الكلمات مضبوط على التلاوة."
        : state.timingSource === "mixed"
        ? "بعض الآيات بتوقيت مضبوط والباقي تقديري."
        : "توقيت الكلمات تقديري للقارئ ده.";
    const syncLine =
      state.avOffset === null || state.avOffset === undefined
        ? ""
        : ` التزامن مقيس: ${state.avOffset > 0 ? "التلوين متأخر" : "التلوين متقدم"} ${Math.round(Math.abs(state.avOffset) * 1000)} مللي ثانية.`;
    $("resultNote").textContent =
      ext === "mp4"
        ? `جاهز للنشر على ريلز وتيك توك وشورتس. المدة ${Math.round(total)} ثانية، المقاس ${state.size === "720x1280" ? "720p" : "1080p"}. ${timingLine}${syncLine}`
        : `المتصفح ده أنتج WebM لأن مش بيدعم تشفير MP4 هنا. WebM مش بينفع يترفع على ريلز أو تيك توك. افتح التطبيق من Chrome أو Edge على الكمبيوتر (أو من Chrome على الأندرويد) عشان تطلع MP4 جاهز للنشر. ${timingLine}${syncLine}`;

    canvas.remove();
    $("result").hidden = false;
    $("result").scrollIntoView({ behavior: "smooth", block: "start" });
    setProgress(null);
    setStatus("خلص.", "ok");
  } catch (error) {
    document.querySelectorAll(".render-canvas").forEach((node) => node.remove());
    setProgress(null);
    setStatus(friendlyError(error), "err");
  } finally {
    setBusy(false);
  }
}

// A video background is decoded by the browser and drawn frame by frame into the export
// canvas. In the frame-stepped MP4 path the element is seeked to each output time; in the
// realtime recorder path it simply plays muted and looped while the canvas is captured.
async function seekVideo(video, time) {
  const duration = video.duration;
  if (!(duration > 0) || video.readyState < 2) return;
  const target = Math.min(duration - 0.02, Math.max(0, time % duration));
  if (Math.abs(video.currentTime - target) < 0.002) return;
  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener("seeked", finish);
      resolve();
    };
    video.addEventListener("seeked", finish);
    setTimeout(finish, 400);
    try {
      video.currentTime = target;
    } catch (err) {
      finish();
    }
  });
  if (typeof video.requestVideoFrameCallback === "function") {
    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      video.requestVideoFrameCallback(finish);
      setTimeout(finish, 80);
    });
  }
}

function clearVideo() {
  if (!state.video) return;
  const video = state.video.el;
  try {
    video.pause();
  } catch (err) {
    // already stopped
  }
  video.removeAttribute("src");
  video.load();
  if (state.video.url) URL.revokeObjectURL(state.video.url);
  if (video.parentNode) video.parentNode.removeChild(video);
  const chip = $("videoChip");
  if (chip) chip.hidden = true;
  frameCanvas = null;
  state.video = null;
}

async function handleVideo(file) {
  if (!file) return;
  const type = String(file.type || "");
  const looksVideo = type.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name || "");
  if (!looksVideo) {
    $("bgNote").textContent = "الملف ده مش فيديو. اختار فيديو MP4 أو WebM أو MOV.";
    return;
  }
  if (file.size > 150 * 1024 * 1024) {
    $("bgNote").textContent = "الفيديو كبير أوي (أكبر من ١٥٠ ميجا). قصّه أو ضغّطه الأول.";
    return;
  }
  const probe = document.createElement("video");
  if (type && probe.canPlayType && !probe.canPlayType(type) && !/^video\/(mp4|webm|quicktime)$/.test(type)) {
    $("bgNote").textContent = "المتصفح ده مش قادر يشغّل الصيغة دي. جرب MP4 أو WebM.";
    return;
  }
  $("bgNote").textContent = "بنقرا الفيديو...";

  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.className = "video-source";
  video.src = url;
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute("playsinline", "");
  video.setAttribute("muted", "");
  video.preload = "auto";
  video.crossOrigin = "anonymous";
  const slot = $("videoSlot");
  slot.textContent = "";
  slot.appendChild(video);
  $("videoChip").hidden = false;

  const ready = await new Promise((resolve) => {
    const ok = () => resolve(true);
    const fail = () => resolve(false);
    video.addEventListener("loadeddata", ok, { once: true });
    video.addEventListener("error", fail, { once: true });
    setTimeout(() => resolve(video.readyState >= 2), 8000);
  });
  const duration = Number(video.duration);
  if (!ready || !video.videoWidth || !(duration > 0) || !Number.isFinite(duration)) {
    video.removeAttribute("src");
    video.load();
    video.remove();
    URL.revokeObjectURL(url);
    $("bgNote").textContent = "مش قادر أقرا الفيديو ده. جرب MP4 أو WebM من نوع تاني.";
    return;
  }

  // A decoded first frame before anything is drawn, so the export never opens on a green
  // or black frame.
  await seekVideo(video, 0);

  if (state.image && state.image.close) state.image.close();
  state.image = null;
  clearVideo();
  state.video = { el: video, url, name: file.name || "فيديو", duration };
  frameCanvas = null;
  syncVideoFrame();
  $("clearImage").hidden = false;

  const size = Math.round(file.size / (1024 * 1024));
  const notes = [`فيديو من جهازك: ${size} ميجا، ${duration.toFixed(1)} ثانية.`];
  if (file.size > 30 * 1024 * 1024) notes.push("الفيديو كبير شوية، التصدير هياخد وقت أطول.");
  if (duration < 2) notes.push("الفيديو قصير أوي، هيتكرر بسرعة.");
  if (duration > 60) notes.push("الفيديو طويل؛ الأفضل مقطع من ٥ لـ٣٠ ثانية.");
  notes.push("التصدير مع فيديو بياخد وقت أطول من الصورة، سيب الصفحة مفتوحة.");
  notes.push("مفيش رفع لأي مكان.");
  $("bgNote").textContent = notes.join(" ");
  try {
    await renderPreview();
  } catch (err) {
    $("bgNote").textContent = `خطأ في المعاينة: ${String(err && err.message || err).slice(0, 80)}`;
    return;
  }
  // The preview drives the clip itself by seeking, so it does not wait on play(): a play()
  // promise that never settles was leaving the preview frozen on the first frame.
  try {
    video.pause();
  } catch (err) {
    // already paused
  }
  startVideoPreview();
}

async function handleImage(file) {
  if (!file) return;
  if (!String(file.type || "").startsWith("image/")) {
    $("bgNote").textContent = "الملف ده مش صورة. اختار صورة JPG أو PNG أو WebP.";
    return;
  }
  if (file.size > 20 * 1024 * 1024) {
    $("bgNote").textContent = "الصورة كبيرة أكتر من ٢٠ ميجا. اختار صورة أصغر.";
    return;
  }
  try {
    const bitmap = await createImageBitmap(file);
    if (state.image && state.image.close) state.image.close();
    clearVideo();
    state.image = bitmap;
    $("clearImage").hidden = false;
    $("bgNote").textContent = `صورة من جهازك (${bitmap.width}×${bitmap.height}). مفيش رفع لأي مكان.`;
    renderPreview();
  } catch (err) {
    $("bgNote").textContent = "مش عارف أقرا الصورة دي. جرب صورة تانية.";
  }
}

function wireEvents() {
  $("surah").addEventListener("change", (event) => {
    selectSurah(Number(event.target.value), 1, 1);
  });
  $("ayahFrom").addEventListener("input", () => {
    const value = Number($("ayahFrom").value);
    if (Number.isInteger(value) && value > 0) {
      state.from = value;
      updateAyahPreview();
    }
  });
  $("ayahTo").addEventListener("input", () => {
    const value = Number($("ayahTo").value);
    if (Number.isInteger(value) && value > 0) {
      state.to = value;
      updateAyahPreview();
    }
  });
  $("ayahFrom").addEventListener("change", () => {
    const from = Number($("ayahFrom").value);
    if (Number.isInteger(from) && from > 0) {
      state.from = from;
      if (Number($("ayahTo").value) < from) $("ayahTo").value = String(from);
      state.to = Number($("ayahTo").value);
      updateAyahPreview();
      renderPreview();
    }
  });
  $("ayahTo").addEventListener("change", () => {
    const to = Number($("ayahTo").value);
    if (Number.isInteger(to) && to > 0) {
      state.to = to;
      updateAyahPreview();
    }
  });
  $("tryAudio").addEventListener("click", () => {
    const audio = new Audio(audioUrl(state.reciter, state.surahNum, state.from));
    audio.play().catch(() => setStatus("مش قادر يشغّل الصوت دلوقتي. جرب تاني.", "err"));
  });
  $("bgFile").addEventListener("change", (event) => {
    handleImage(event.target.files && event.target.files[0]);
    event.target.value = "";
  });
  $("bgVideo").addEventListener("change", (event) => {
    handleVideo(event.target.files && event.target.files[0]);
    event.target.value = "";
  });
  $("clearImage").addEventListener("click", () => {
    if (state.image && state.image.close) state.image.close();
    state.image = null;
    stopVideoPreview();
    clearVideo();
    $("clearImage").hidden = true;
    $("bgNote").textContent = "";
    renderPreview();
  });
  $("durationMode").addEventListener("change", (event) => {
    state.durationMode = event.target.value;
    $("fixedWrap").hidden = state.durationMode !== "fixed";
  });
  $("fixedSec").addEventListener("input", (event) => {
    state.fixedSec = Number(event.target.value);
    $("fixedLabel").textContent = toArabicDigits(state.fixedSec) + " ث";
  });
  $("gap").addEventListener("input", (event) => {
    state.gap = Number(event.target.value);
    $("gapLabel").textContent = toArabicDigits(state.gap.toFixed(2)) + " ث";
  });
  $("size").addEventListener("change", (event) => {
    state.size = event.target.value;
  });
  $("quality").addEventListener("change", (event) => {
    state.quality = event.target.value;
  });
  $("effect").addEventListener("change", (event) => {
    state.effect = event.target.value;
    renderPreview();
  });
  $("watermark").addEventListener("input", (event) => {
    state.watermark = sanitizeText(event.target.value, 48);
    renderPreview();
  });
  $("generate").addEventListener("click", generate);
}

async function init() {
  $("gapLabel").textContent = toArabicDigits(state.gap.toFixed(2)) + " ث";
  $("fixedLabel").textContent = toArabicDigits(state.fixedSec) + " ث";
  fillReciterPicker();
  updateTimingNote();
  fillBackgrounds();
  fillPresets();
  wireEvents();
  // The inline guard in index.html watches this flag: if a stale cached app.js is
  // running (or the module never loads), it reloads once with a cache-buster.
  window.__quranReady = true;

  try {
    state.index = await loadSurahIndex();
    fillSurahSelect();
    await selectSurah(1, 1, 1);
  } catch (err) {
    setStatus(friendlyError(err), "err");
  }

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
}

init();
