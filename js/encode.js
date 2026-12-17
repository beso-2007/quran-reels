// Video encoding on the user's device.
// Primary path: WebCodecs (H.264 + AAC) muxed into MP4 with mp4-muxer (MIT, vendored).
// Fallback path: MediaRecorder, for browsers without WebCodecs audio+video encoding.

import { Muxer, ArrayBufferTarget } from "../vendor/mp4-muxer.mjs?v=20261217d";

const VIDEO_CODECS = ["avc1.640028", "avc1.4D0028", "avc1.420028", "avc1.64002A", "avc1.42001F"];

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function pickVideoCodec(width, height, fps, bitrate) {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
  for (const codec of VIDEO_CODECS) {
    try {
      const support = await VideoEncoder.isConfigSupported({ codec, width, height, bitrate, framerate: fps });
      if (support && support.supported) return codec;
    } catch (err) {
      // try the next candidate
    }
  }
  return null;
}

export async function canEncodeMp4(width, height, fps, bitrate) {
  const codec = await pickVideoCodec(width, height, fps, bitrate);
  if (!codec) return { ok: false, reason: "video" };
  if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") return { ok: false, reason: "audio" };
  try {
    const support = await AudioEncoder.isConfigSupported({
      codec: "mp4a.40.2",
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: 128000
    });
    if (!support || !support.supported) return { ok: false, reason: "audio" };
  } catch (err) {
    return { ok: false, reason: "audio" };
  }
  return { ok: true, codec };
}

// Lay the decoded ayah buffers on one silent timeline so audio and video share exact timings.
export async function buildAudioTimeline(segments, sampleRate = 48000) {
  const total = segments.reduce((max, s) => Math.max(max, s.start + s.dur), 0);
  const length = Math.max(1, Math.ceil(total * sampleRate));
  const offline = new OfflineAudioContext(2, length, sampleRate);
  for (const seg of segments) {
    const source = offline.createBufferSource();
    source.buffer = seg.buffer;
    source.connect(offline.destination);
    source.start(seg.audioStart === undefined ? seg.start : seg.audioStart);
  }
  return offline.startRendering();
}

async function encodeAudioTrack(encoder, audioBuffer) {
  const sampleRate = audioBuffer.sampleRate;
  const length = audioBuffer.length;
  const left = audioBuffer.getChannelData(0);
  const right = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : left;
  const chunkFrames = 4800;

  for (let offset = 0; offset < length; offset += chunkFrames) {
    const frames = Math.min(chunkFrames, length - offset);
    const planar = new Float32Array(frames * 2);
    planar.set(left.subarray(offset, offset + frames), 0);
    planar.set(right.subarray(offset, offset + frames), frames);
    const data = new AudioData({
      format: "f32-planar",
      sampleRate,
      numberOfFrames: frames,
      numberOfChannels: 2,
      timestamp: Math.round((offset / sampleRate) * 1e6),
      data: planar
    });
    encoder.encode(data);
    data.close();
    while (encoder.encodeQueueSize > 24) await wait(2);
  }
}

export async function encodeMp4(options) {
  const { canvas, audioBuffer, fps, bitrate, drawAt, duration, onProgress } = options;
  const width = canvas.width;
  const height = canvas.height;

  const codec = await pickVideoCodec(width, height, fps, bitrate);
  if (!codec) throw new Error("NO_H264");

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: "avc", width, height, frameRate: fps },
    audio: { codec: "aac", numberOfChannels: 2, sampleRate: audioBuffer.sampleRate },
    fastStart: "in-memory"
  });

  let failure = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      failure = err;
    }
  });
  videoEncoder.configure({ codec, width, height, bitrate, framerate: fps, latencyMode: "quality" });

  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      failure = err;
    }
  });
  audioEncoder.configure({
    codec: "mp4a.40.2",
    sampleRate: audioBuffer.sampleRate,
    numberOfChannels: 2,
    bitrate: 128000
  });

  await encodeAudioTrack(audioEncoder, audioBuffer);
  await audioEncoder.flush();
  audioEncoder.close();
  if (failure) throw failure;

  const totalFrames = Math.max(1, Math.round(duration * fps));
  const frameDuration = Math.round(1e6 / fps);
  const keyEvery = Math.max(1, Math.round(fps * 2));

  for (let i = 0; i < totalFrames; i++) {
    if (failure) throw failure;
    const time = i / fps;
    await drawAt(time);
    const frame = new VideoFrame(canvas, { timestamp: Math.round(time * 1e6), duration: frameDuration });
    videoEncoder.encode(frame, { keyFrame: i % keyEvery === 0 });
    frame.close();
    while (videoEncoder.encodeQueueSize > 6) await wait(4);
    if (onProgress) onProgress((i + 1) / totalFrames);
  }

  await videoEncoder.flush();
  videoEncoder.close();
  if (failure) throw failure;

  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: "video/mp4" });
}

// Only containers we can name codecs for: a bare "video/mp4" lets Chrome put VP9/Opus
// inside an .mp4, which Instagram and TikTok reject.
const RECORDER_MIMES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1.4D401E,mp4a.40.2",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm"
];

// isTypeSupported lies on some builds (it says yes for mp4/avc1+aac on Chrome builds
// without an AAC encoder), so the only honest test is building the recorder.
function createRecorder(stream, bitrate) {
  if (typeof MediaRecorder === "undefined") throw new Error("NO_RECORDER");
  for (const mime of RECORDER_MIMES) {
    let supported = false;
    try {
      supported = MediaRecorder.isTypeSupported(mime);
    } catch (err) {
      supported = false;
    }
    if (!supported) continue;
    try {
      return new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bitrate });
    } catch (err) {
      // claimed support, refused to build: try the next one
    }
  }
  throw new Error("NO_RECORDER");
}

export function recorderAvailable() {
  return (
    typeof MediaRecorder !== "undefined" &&
    typeof HTMLCanvasElement.prototype.captureStream === "function" &&
    RECORDER_MIMES.some((mime) => {
      try {
        return MediaRecorder.isTypeSupported(mime);
      } catch (err) {
        return false;
      }
    })
  );
}

// Real-time fallback: paint frames as fast as the clock allows and record the canvas + audio.
// The canvas must be in the document and already painted before any capture starts, otherwise
// the encoder receives no frames and some devices emit solid green until the first paint.
export async function recordFallback(options) {
  const { canvas, audioBuffer, fps, drawAt, duration, onProgress, bitrate } = options;

  // 1. Paint frame zero and let the compositor take it before capture begins.
  drawAt(0);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  // 2. Manual frame delivery when the browser supports it, so only painted frames are captured.
  let stream = canvas.captureStream(0);
  let videoTrack = stream.getVideoTracks()[0];
  const manualFrames = !!(videoTrack && typeof videoTrack.requestFrame === "function");
  if (!manualFrames) {
    stream = canvas.captureStream(fps);
    videoTrack = stream.getVideoTracks()[0];
  }

  const audioContext = new AudioContext();
  if (audioContext.state === "suspended") {
    try {
      await audioContext.resume();
    } catch (err) {
      // the audio track will simply stay silent
    }
  }
  const destination = audioContext.createMediaStreamDestination();
  const source = audioContext.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(destination);
  const audioTrack = destination.stream.getAudioTracks()[0];
  if (audioTrack) stream.addTrack(audioTrack);

  const recorder = createRecorder(stream, bitrate || 6_000_000);
  const chunks = [];
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size) chunks.push(event.data);
  };
  const stopped = new Promise((resolve) => {
    recorder.onstop = resolve;
  });

  // 3. Audio is the clock, so a slow first paint cannot shift the picture against the sound.
  const startAt = audioContext.currentTime + 0.15;
  source.start(startAt);
  recorder.start(250);
  if (manualFrames) videoTrack.requestFrame();

  await new Promise((resolve) => {
    const loop = () => {
      const elapsed = Math.min(duration, Math.max(0, audioContext.currentTime - startAt));
      drawAt(elapsed);
      if (manualFrames && typeof videoTrack.requestFrame === "function") videoTrack.requestFrame();
      if (onProgress) onProgress(duration > 0 ? elapsed / duration : 1);
      if (elapsed >= duration) resolve();
      else requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });

  await wait(200);
  recorder.stop();
  await stopped;
  stream.getTracks().forEach((track) => track.stop());
  await audioContext.close();

  const type = recorder.mimeType || "video/webm";
  return new Blob(chunks, { type });
}
