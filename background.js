"use strict";

const HOST = "send_to_ovd";

// Returns a clean link to send, or null if this is not a YouTube video or playlist.
function youtubeLink(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  let id = null;
  if (host === "youtu.be") {
    id = u.pathname.split("/")[1];
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (u.pathname === "/watch") {
      id = u.searchParams.get("v");
    } else if (u.pathname === "/playlist") {
      const list = u.searchParams.get("list");
      return /^[\w-]+$/.test(list || "") ? `https://www.youtube.com/playlist?list=${list}` : null;
    } else {
      const m = u.pathname.match(/^\/(shorts|live|embed)\/([\w-]+)/);
      id = m && m[2];
    }
  }
  return /^[\w-]{11}$/.test(id || "") ? `https://www.youtube.com/watch?v=${id}` : null;
}

async function status(tabId, badge, title, color) {
  await browser.action.setBadgeText({ tabId, text: badge });
  if (color) await browser.action.setBadgeBackgroundColor({ tabId, color });
  await browser.action.setTitle({ tabId, title });
}

const DEFAULT_TITLE = "Download with Open Video Downloader (Alt+Shift+Y)";
let busy = false;

async function send(tab, raw) {
  const link = youtubeLink(raw);
  if (!link) return status(tab.id, "?", "Not a YouTube video or playlist link", "#b45309");
  if (busy) return;
  busy = true;
  try {
    await status(tab.id, "…", "Sending to Open Video Downloader", "#2563eb");
    const reply = await browser.runtime.sendNativeMessage(HOST, { url: link });
    if (!reply || !reply.ok) throw new Error((reply && reply.error) || "No answer from the helper");
    await status(tab.id, "✓", "Sent to Open Video Downloader", "#15803d");
    setTimeout(() => status(tab.id, "", DEFAULT_TITLE), 4000);
  } catch (e) {
    await status(tab.id, "!", `Failed: ${e.message}`, "#b91c1c");
  } finally {
    busy = false;
  }
}

browser.action.onClicked.addListener((tab) => send(tab, tab.url));

// Right-click a YouTube link on any page to send it without opening it.
browser.runtime.onInstalled.addListener(() => {
  browser.contextMenus.create({
    id: "send-link",
    title: "Download with Open Video Downloader",
    contexts: ["link"],
    targetUrlPatterns: ["*://*.youtube.com/*", "*://youtu.be/*"],
  });
});
browser.contextMenus.onClicked.addListener((info, tab) => send(tab, info.linkUrl));
