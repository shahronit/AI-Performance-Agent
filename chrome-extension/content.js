// Capture link clicks and send the destination URL to the background for recording
document.addEventListener("click", (e) => {
  const a = e.target.closest("a");
  if (!a || !a.href) return;
  try {
    const url = new URL(a.href, location.href);
    if (url.protocol !== "http:" && url.protocol !== "https:") return;
    chrome.runtime.sendMessage({ type: "RECORD_URL", url: url.href, title: a.textContent?.trim().slice(0, 200) || "" });
  } catch (_) {}
}, true);
