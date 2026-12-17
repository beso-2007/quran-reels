// Canvas renderer for Quran reel frames. No dependencies, no external assets.

const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

export function toArabicDigits(value) {
  return String(value).replace(/\d/g, (d) => AR_DIGITS[Number(d)]);
}

// Every background is drawn from colours only: no bundled photos, no licensing questions.
export const BACKGROUNDS = [
  { id: "night", name: "ليل", from: "#050a16", to: "#152a4d", glow: "#3a6cb0", pattern: "stars" },
  { id: "dawn", name: "فجر", from: "#141026", to: "#4a2c46", glow: "#9d6488", pattern: "stars" },
  { id: "emerald", name: "زمرد", from: "#03150f", to: "#0d3a2b", glow: "#2f9c76", pattern: "arch" },
  { id: "gold", name: "ذهب", from: "#171006", to: "#4a3517", glow: "#cfa75e", pattern: "arch" },
  { id: "slate", name: "رمادي", from: "#0a0e13", to: "#26313d", glow: "#516d84", pattern: "grid" },
  { id: "violet", name: "بنفسجي", from: "#0f0819", to: "#38215a", glow: "#8a5ec9", pattern: "stars" },
  { id: "sea", name: "بحر", from: "#03121a", to: "#0d3a49", glow: "#3296b5", pattern: "grid" },
  { id: "ink", name: "حبْر", from: "#0b0b0d", to: "#22242b", glow: "#636a7c", pattern: "none" },
  { id: "sand", name: "رمل", from: "#241a10", to: "#6b5334", glow: "#dcb27a", pattern: "arch" },
  { id: "crimson", name: "عنابي", from: "#180608", to: "#4d1620", glow: "#b23b4d", pattern: "stars" }
];

const FONT_STACK = '"Amiri Quran", "Noto Naskh Arabic", serif';
const TEXT_COLOR = "#fffdf7";
const HIGHLIGHT_COLOR = "#ffd75e";

function hexToRgba(hex, alpha) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function smoothstep(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

// Deterministic pseudo random so the stars never flicker between frames.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createRenderer(canvas, config) {
  // A transparent canvas lets the page composite a real <video> underneath the text.
  const ctx = canvas.getContext("2d", { alpha: Boolean(config && config.transparent) });
  const W = canvas.width;
  const H = canvas.height;
  const cfg = {
    background: "night",
    image: null,
    video: null,
    transparent: false,
    videoBehind: false,
    watermark: "",
    effect: "fade",
    surahName: "",
    segments: [],
    duration: 0,
    ...config
  };

  let base = null;
  let vignette = null;
  const layoutCache = new Map();

  function paintPattern(g, kind, glow) {
    if (kind === "stars") {
      const rand = mulberry32(20260101);
      for (let i = 0; i < 140; i++) {
        const x = rand() * W;
        const y = rand() * H * 0.92;
        const r = (rand() * 1.6 + 0.4) * (W / 1080);
        g.globalAlpha = 0.12 + rand() * 0.5;
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      return;
    }
    if (kind === "grid") {
      g.strokeStyle = hexToRgba(glow, 0.16);
      g.lineWidth = Math.max(1, W / 900);
      const step = W / 9;
      for (let x = 0; x <= W; x += step) {
        g.beginPath();
        g.moveTo(x, 0);
        g.lineTo(x, H);
        g.stroke();
      }
      for (let y = 0; y <= H; y += step) {
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(W, y);
        g.stroke();
      }
      return;
    }
    if (kind === "arch") {
      // A row of soft mihrab arches, drawn as outlines.
      const arches = 3;
      const aw = W / arches;
      g.strokeStyle = hexToRgba(glow, 0.22);
      g.lineWidth = Math.max(1.5, W / 420);
      for (let i = 0; i < arches; i++) {
        const cx = aw * (i + 0.5);
        const top = H * 0.22;
        const bottom = H * 0.88;
        const halfW = aw * 0.34;
        g.beginPath();
        g.moveTo(cx - halfW, bottom);
        g.lineTo(cx - halfW, top + halfW);
        g.arc(cx, top + halfW, halfW, Math.PI, 0);
        g.lineTo(cx + halfW, bottom);
        g.stroke();
      }
    }
  }

  function buildBase() {
    const bg = BACKGROUNDS.find((b) => b.id === cfg.background) || BACKGROUNDS[0];
    base = document.createElement("canvas");
    base.width = W;
    base.height = H;
    const g = base.getContext("2d", { alpha: false });

    const linear = g.createLinearGradient(0, 0, W * 0.4, H);
    linear.addColorStop(0, bg.from);
    linear.addColorStop(1, bg.to);
    g.fillStyle = linear;
    g.fillRect(0, 0, W, H);

    const glow = g.createRadialGradient(W / 2, H * 0.33, 0, W / 2, H * 0.33, H * 0.6);
    glow.addColorStop(0, hexToRgba(bg.glow, 0.32));
    glow.addColorStop(1, hexToRgba(bg.glow, 0));
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    paintPattern(g, bg.pattern, bg.glow);
  }

  function buildVignette() {
    vignette = document.createElement("canvas");
    vignette.width = W;
    vignette.height = H;
    const g = vignette.getContext("2d");
    const rad = g.createRadialGradient(W / 2, H * 0.45, H * 0.18, W / 2, H * 0.45, H * 0.78);
    rad.addColorStop(0, "rgba(0,0,0,0)");
    rad.addColorStop(1, "rgba(0,0,0,0.62)");
    g.fillStyle = rad;
    g.fillRect(0, 0, W, H);
  }

  function drawCover(img, zoom, dx) {
    const iw = img.videoWidth || img.width || img.naturalWidth;
    const ih = img.videoHeight || img.height || img.naturalHeight;
    if (!iw || !ih) return;
    const scale = Math.max(W / iw, H / ih) * zoom;
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (W - dw) / 2 + dx, (H - dh) / 2, dw, dh);
  }

  // Wrap the ayah into mushaf-like lines of words. Words are kept separate so each one
  // can be lit while the reciter is on it.
  function layoutWords(text) {
    const cached = layoutCache.get(text);
    if (cached) return cached;
    const maxWidth = W * 0.84;
    const maxHeight = H * 0.56;
    let size = Math.round(W * 0.088);
    const minSize = Math.round(W * 0.03);
    let result = null;
    for (; size >= minSize; size -= Math.max(2, Math.round(W * 0.003))) {
      ctx.font = `400 ${size}px ${FONT_STACK}`;
      const space = ctx.measureText(" ").width;
      const words = text
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => ({ text: word, width: ctx.measureText(word).width }));
      const lines = [];
      let current = [];
      let currentWidth = 0;
      for (const word of words) {
        const extra = current.length ? space + word.width : word.width;
        if (!current.length || currentWidth + extra <= maxWidth) {
          current.push(word);
          currentWidth += extra;
        } else {
          lines.push({ words: current, width: currentWidth });
          current = [word];
          currentWidth = word.width;
        }
      }
      if (current.length) lines.push({ words: current, width: currentWidth });
      const lineHeight = size * 1.95;
      if (lines.length * lineHeight <= maxHeight) {
        result = { size, lines, lineHeight, space };
        break;
      }
    }
    if (!result) {
      ctx.font = `400 ${minSize}px ${FONT_STACK}`;
      const space = ctx.measureText(" ").width;
      const words = text.split(/\s+/).filter(Boolean).map((word) => ({ text: word, width: ctx.measureText(word).width }));
      result = { size: minSize, lines: [{ words, width: W * 0.84 }], lineHeight: minSize * 1.9, space };
    }
    layoutCache.set(text, result);
    return result;
  }

  function segmentAt(t) {
    const list = cfg.segments;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (t >= s.start && t < s.start + s.dur) return s;
    }
    return list.length ? list[list.length - 1] : null;
  }

  function drawAyahLabel(seg) {
    if (!cfg.surahName || !seg) return;
    const size = Math.round(W * 0.034);
    ctx.save();
    ctx.globalAlpha = 0.78;
    ctx.font = `400 ${size}px ${FONT_STACK}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = W * 0.012;
    ctx.fillText(`${cfg.surahName} • ${toArabicDigits(seg.ayah)}`, W / 2, H * 0.095);
    ctx.restore();
  }

  function drawAyahText(seg, t) {
    const { size, lines, lineHeight, space } = layoutWords(seg.text);
    const timings = seg.words || [];
    let alpha = 1;
    if (cfg.effect !== "none") {
      const sinceStart = t - seg.start;
      const untilEnd = seg.start + seg.dur - t;
      const a = Math.min(smoothstep(sinceStart / 0.5), smoothstep(untilEnd / 0.4));
      alpha = Math.max(0, Math.min(1, a));
    }
    const y0 = H * 0.5 - ((lines.length - 1) * lineHeight) / 2;

    ctx.save();
    ctx.font = `400 ${size}px ${FONT_STACK}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";

    let index = 0;
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
      const line = lines[lineIndex];
      const first = timings[index];
      const revealAt = first ? first.start : seg.start;
      if (t < revealAt) {
        index += line.words.length;
        continue;
      }
      const lineAlpha = alpha * smoothstep((t - revealAt) / 0.35);
      let x = W / 2 + line.width / 2;
      const y = y0 + lineIndex * lineHeight;

      for (const word of line.words) {
        const timing = timings[index];
        const active = timing ? t >= timing.start && t < timing.end : false;
        ctx.globalAlpha = lineAlpha;
        ctx.fillStyle = active ? HIGHLIGHT_COLOR : TEXT_COLOR;
        ctx.shadowColor = active ? "rgba(255,198,74,0.55)" : "rgba(0,0,0,0.62)";
        ctx.shadowBlur = active ? W * 0.03 : W * 0.022;
        ctx.shadowOffsetY = W * 0.004;
        ctx.fillText(word.text, x, y);
        x -= word.width + space;
        index += 1;
      }
    }
    ctx.restore();
  }

  function drawWatermark() {
    const text = (cfg.watermark || "").trim();
    if (!text) return;
    const size = Math.round(W * 0.027);
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.font = `600 ${size}px "Segoe UI", Tahoma, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "ltr";
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = W * 0.012;
    ctx.fillText(text, W / 2, H * 0.945);
    ctx.restore();
  }

  function drawAt(t) {
    const time = Math.max(0, t);

    if (cfg.transparent) ctx.clearRect(0, 0, W, H);

    if (cfg.videoBehind) {
      // The clip is a real element underneath this canvas: only the scrim goes here.
      ctx.fillStyle = "rgba(4,7,13,0.54)";
      ctx.fillRect(0, 0, W, H);
    } else if (cfg.video) {
      // A moving background: the frame the caller positioned is drawn straight onto the canvas
      // that the encoder captures, so the motion ends up in the exported file.
      const video = cfg.video;
      if (video.readyState >= 2 && video.videoWidth) {
        drawCover(video, 1.02, 0);
      } else {
        if (!base) buildBase();
        ctx.drawImage(base, 0, 0);
      }
      ctx.fillStyle = "rgba(4,7,13,0.54)";
      ctx.fillRect(0, 0, W, H);
    } else if (cfg.image) {
      const p = cfg.duration > 0 ? Math.min(1, time / cfg.duration) : 0;
      const zoom = 1.05 + 0.07 * p;
      const drift = (p - 0.5) * W * 0.03;
      drawCover(cfg.image, zoom, drift);
      ctx.fillStyle = "rgba(4,7,13,0.54)";
      ctx.fillRect(0, 0, W, H);
    } else {
      if (!base) buildBase();
      ctx.drawImage(base, 0, 0);
      const breathe = 0.045 + 0.04 * Math.sin((time / 7) * Math.PI * 2);
      const glow = ctx.createRadialGradient(W / 2, H * 0.33, 0, W / 2, H * 0.33, H * 0.55);
      glow.addColorStop(0, `rgba(255,244,220,${breathe})`);
      glow.addColorStop(1, "rgba(255,244,220,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
    }

    if (!vignette) buildVignette();
    ctx.drawImage(vignette, 0, 0);

    const seg = segmentAt(time);
    if (seg) {
      drawAyahLabel(seg);
      drawAyahText(seg, time);
    }
    drawWatermark();
  }

  return {
    width: W,
    height: H,
    drawAt,
    update(next) {
      Object.assign(cfg, next);
      if ("background" in next) base = null;
      layoutCache.clear();
    }
  };
}
