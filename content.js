"use strict";

// YouTube replaces the right-click menu over its player. Stopping the event before
// the page sees it leaves Firefox's own menu, which holds the download item.
let target = null;

window.addEventListener("contextmenu", (event) => {
  target = event.composedPath()[0];
  event.stopImmediatePropagation();
}, true);

// The video that was right-clicked. A watch or Shorts page names it in the address;
// elsewhere (embeds, previews, the mini player) ask the player under the pointer.
function videoLink() {
  if (/^\/(watch|shorts\/|live\/)/.test(location.pathname)) return location.href;
  const player = (target && target.closest && target.closest(".html5-video-player"))
    || document.querySelector(".html5-video-player");
  try {
    const id = player.wrappedJSObject.getVideoData().video_id;
    if (id) return `https://www.youtube.com/watch?v=${String(id)}`;
  } catch { /* no player here */ }
  return location.href;
}

browser.runtime.onMessage.addListener((message) => {
  if (message === "video-link") return Promise.resolve(videoLink());
});
