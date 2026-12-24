"use strict";

// "Download a clip": pick start and end, and drag a crop box on the video itself.
// Uses videoLink() and target from content.js.

let clipUi = null;

function findVideo() {
  const player = target && target.closest && target.closest(".html5-video-player");
  const own = player && player.querySelector("video");
  if (own && own.videoWidth) return own;
  const shown = (v) => {
    const r = v.getBoundingClientRect();
    return Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0))
      * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
  };
  return [...document.querySelectorAll("video")]
    .filter((v) => v.videoWidth && shown(v) > 0)
    .sort((a, b) => shown(b) - shown(a))[0];
}

// Where the picture itself sits on screen, allowing for black bars or zoom-to-fill.
function pictureBox(video) {
  const r = video.getBoundingClientRect();
  const fit = getComputedStyle(video).objectFit;
  if (fit === "fill") return { left: r.left, top: r.top, width: r.width, height: r.height };
  const pick = fit === "cover" ? Math.max : Math.min;
  const scale = pick(r.width / video.videoWidth, r.height / video.videoHeight);
  const width = video.videoWidth * scale;
  const height = video.videoHeight * scale;
  return { left: r.left + (r.width - width) / 2, top: r.top + (r.height - height) / 2, width, height };
}

function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = (seconds % 60).toFixed(1).padStart(4, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function parseTime(text) {
  const parts = text.trim().split(":");
  if (parts.length > 3 || !parts.every((p) => /^\d+(\.\d+)?$/.test(p))) return NaN;
  return parts.reduce((total, p) => total * 60 + Number(p), 0);
}

function say(text) {
  browser.runtime.sendMessage({ type: "notify", text });
}

function closeClip() {
  if (!clipUi) return;
  cancelAnimationFrame(clipUi.frame);
  clipUi.host.remove();
  clipUi = null;
}

function openClip() {
  closeClip();
  const video = findVideo();
  if (!video) return say("No video found on this page.");
  if (video.closest(".ad-showing")) return say("Wait for the ad to finish, then try again.");
  const duration = video.duration;
  if (!Number.isFinite(duration)) return say("A live stream can't be clipped.");

  const link = videoLink();
  const address = location.href.split("&")[0];
  const host = document.createElement("div");
  const root = host.attachShadow({ mode: "closed" });
  const make = (tag, props = {}, parent) => {
    const element = Object.assign(document.createElement(tag), props);
    if (parent) parent.append(element);
    return element;
  };
  make("style", { textContent: `
    .layer { position: fixed; z-index: 2147483646; cursor: crosshair; overflow: hidden; outline: 2px solid #2563eb; touch-action: none; }
    .crop { position: absolute; border: 2px dashed #fff; box-shadow: 0 0 0 9999px rgba(0,0,0,.6); pointer-events: none; }
    .panel { position: fixed; z-index: 2147483647; right: 16px; top: 72px; width: 270px; box-sizing: border-box; padding: 14px;
      background: #1f2024; color: #fff; border-radius: 10px; box-shadow: 0 8px 30px rgba(0,0,0,.6); font: 13px system-ui, sans-serif; }
    .row { display: flex; gap: 6px; align-items: center; margin-top: 8px; }
    label { width: 36px; }
    input[type=text] { width: 86px; padding: 4px 6px; border-radius: 5px; border: 1px solid #555; background: #111; color: #fff; }
    input[type=range] { flex: 1; min-width: 0; }
    button { padding: 5px 9px; border: 0; border-radius: 5px; background: #3a3b41; color: #fff; cursor: pointer; }
    button.main { flex: 1; background: #2563eb; }
    .note { margin-top: 8px; color: #b9bcc4; }
    .error { color: #fca5a5; }
  ` }, root);

  const layer = make("div", { className: "layer" }, root);
  const box = make("div", { className: "crop", hidden: true }, layer);
  const panel = make("div", { className: "panel" }, root);
  make("b", { textContent: "Download a clip" }, panel);

  const timeRow = (label, value) => {
    const row = make("div", { className: "row" }, panel);
    make("label", { textContent: label }, row);
    const input = make("input", { type: "text", value: formatTime(value) }, row);
    make("button", { textContent: "Set to now", onclick: () => { input.value = formatTime(video.currentTime); } }, row);
    return input;
  };
  const start = timeRow("Start", 0);
  const end = timeRow("End", duration);

  const seekRow = make("div", { className: "row" }, panel);
  const play = make("button", { onclick: () => (video.paused ? video.play() : video.pause()) }, seekRow);
  const seek = make("input", { type: "range", min: 0, max: duration, step: 0.05 }, seekRow);
  seek.oninput = () => { video.currentTime = Number(seek.value); };

  const note = make("div", { className: "note", textContent: "Drag on the video to crop. Leave it to keep the whole picture." }, panel);
  let crop = null;
  const showCrop = () => {
    box.hidden = !crop;
    if (!crop) return;
    Object.assign(box.style, {
      left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.w * 100}%`, height: `${crop.h * 100}%`,
    });
  };

  const clearRow = make("div", { className: "row" }, panel);
  make("button", { textContent: "Clear crop", onclick: () => { crop = null; showCrop(); } }, clearRow);
  make("button", { textContent: "Cancel", onclick: closeClip }, clearRow);
  const goRow = make("div", { className: "row" }, panel);
  make("button", { className: "main", textContent: "Download clip", onclick: () => {
    const from = parseTime(start.value);
    const to = Math.min(parseTime(end.value), duration);
    if (!(from >= 0 && to > from)) {
      note.textContent = "Check the times: the end must be after the start.";
      note.className = "note error";
      return;
    }
    const whole = !crop && from < 0.05 && to > duration - 0.1;
    browser.runtime.sendMessage({ type: "clip", link, clip: whole ? undefined : { start: from, end: to, crop } });
    closeClip();
  } }, goRow);

  // Crop box, held as fractions of the picture so it fits whatever size gets downloaded.
  let anchor = null;
  const point = (event) => {
    const r = layer.getBoundingClientRect();
    const limit = (n) => Math.min(1, Math.max(0, n));
    return { x: limit((event.clientX - r.left) / r.width), y: limit((event.clientY - r.top) / r.height) };
  };
  layer.onpointerdown = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    layer.setPointerCapture(event.pointerId);
    anchor = point(event);
  };
  layer.onpointermove = (event) => {
    if (!anchor) return;
    const p = point(event);
    crop = { x: Math.min(anchor.x, p.x), y: Math.min(anchor.y, p.y), w: Math.abs(p.x - anchor.x), h: Math.abs(p.y - anchor.y) };
    showCrop();
  };
  layer.onpointerup = () => {
    anchor = null;
    if (crop && (crop.w < 0.02 || crop.h < 0.02)) crop = null;
    showCrop();
  };
  for (const element of [layer, panel]) {
    element.addEventListener("wheel", (event) => event.preventDefault(), { passive: false });
    for (const type of ["click", "dblclick", "mousedown", "mouseup", "pointerdown"]) {
      element.addEventListener(type, (event) => event.stopPropagation());
    }
  }

  (document.fullscreenElement || document.documentElement).append(host);
  clipUi = { host, frame: 0 };
  const follow = () => {
    // The page moved on to another video (next Short, autoplay, navigation).
    if (!video.isConnected || location.href.split("&")[0] !== address) return closeClip();
    const p = pictureBox(video);
    Object.assign(layer.style, { left: `${p.left}px`, top: `${p.top}px`, width: `${p.width}px`, height: `${p.height}px` });
    play.textContent = video.paused ? "Play" : "Pause";
    seek.value = video.currentTime;
    // Loop the chosen part while previewing.
    const from = parseTime(start.value);
    const to = parseTime(end.value);
    if (!video.paused && to > from && to < duration - 0.1 && video.currentTime >= to) video.currentTime = from;
    clipUi.frame = requestAnimationFrame(follow);
  };
  follow();
}

// Keep YouTube's keyboard shortcuts from firing while typing in the panel.
for (const type of ["keydown", "keypress", "keyup"]) {
  window.addEventListener(type, (event) => {
    if (!clipUi) return;
    if (event.key === "Escape") {
      event.stopImmediatePropagation();
      if (type === "keydown") closeClip();
    } else if (event.composedPath().includes(clipUi.host)) {
      event.stopImmediatePropagation();
    }
  }, true);
}

browser.runtime.onMessage.addListener((message) => {
  if (message === "open-clip") openClip();
});
