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

function notify(message) {
  browser.notifications.create({ type: "basic", iconUrl: "icon.svg", title: "Video Download", message });
}

async function send(tab, raw, clip) {
  const link = youtubeLink(raw);
  if (!link) {
    notify("That isn't a YouTube video or playlist.");
    return status(tab.id, "?", "Not a YouTube video or playlist link", "#b45309");
  }
  if (busy) return;
  busy = true;
  try {
    await status(tab.id, "…", "Sending to Open Video Downloader", "#2563eb");
    if (clip) {
      const hello = await browser.runtime.sendNativeMessage(HOST, { ping: true });
      if (!hello || hello.version !== 2) throw new Error("Clips need the new setup. Run install.bat from the latest zip.");
    }
    const reply = await browser.runtime.sendNativeMessage(HOST, { url: link, clip });
    if (!reply || !reply.ok) throw new Error((reply && reply.error) || "No answer from the helper");
    await status(tab.id, "✓", "Sent to Open Video Downloader", "#15803d");
    setTimeout(() => status(tab.id, "", DEFAULT_TITLE), 4000);
  } catch (e) {
    const message = /unexpected error|no such native/i.test(e.message)
      ? "The one-time setup hasn't been run. Extract send-to-ovd-setup.zip and double-click install.bat."
      : e.message;
    await status(tab.id, "!", `Failed: ${message}`, "#b91c1c");
    notify(`Download not started. ${message}`);
  } finally {
    busy = false;
  }
}

browser.action.onClicked.addListener((tab) => send(tab, tab.url));

// Right-click menu: one item for links on any page, one for the video or page on YouTube.
const TITLE = "Download with Open Video Downloader";
const YOUTUBE = ["*://*.youtube.com/*", "*://*.youtube-nocookie.com/*", "*://youtu.be/*"];
browser.runtime.onInstalled.addListener(async () => {
  await browser.contextMenus.removeAll();
  browser.contextMenus.create({ id: "send-link", title: TITLE, contexts: ["link"], targetUrlPatterns: YOUTUBE });
  browser.contextMenus.create({
    id: "send-video", title: TITLE, contexts: ["page", "video", "frame"], documentUrlPatterns: YOUTUBE,
  });
  browser.contextMenus.create({
    id: "clip-video", title: "Download a clip…", contexts: ["page", "video", "frame"], documentUrlPatterns: YOUTUBE,
  });
});

browser.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "send-link") return send(tab, info.linkUrl);
  if (info.menuItemId === "clip-video") {
    try {
      await browser.tabs.sendMessage(tab.id, "open-clip", { frameId: info.frameId || 0 });
    } catch {
      notify("Reload the YouTube page, then try again.");
    }
    return;
  }
  let link = null;
  try {
    link = await browser.tabs.sendMessage(tab.id, "video-link", { frameId: info.frameId || 0 });
  } catch { /* page opened before the extension was installed */ }
  send(tab, link || info.frameUrl || info.pageUrl);
});

browser.runtime.onMessage.addListener((message, sender) => {
  if (message.type === "clip") send(sender.tab, message.link, message.clip);
  if (message.type === "notify") notify(message.text);
});
