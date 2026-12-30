chrome.action.onClicked.addListener(tab =>
  chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['pick.js'] }));

chrome.runtime.onMessage.addListener((url, sender, reply) => {
  if (url.save) {
    const id = crypto.randomUUID();
    chrome.storage.local.set({ ['el:' + id]: { ...url.save, id } })
      .then(sync)
      .then(sent => sent.includes(id) || chrome.tabs.create({ url: 'dex.html#' + id }))   // app closed: show in Chrome
      .then(() => reply(true), () => reply(false));
    return true;
  }
  if (url.asset) {   // a font or image, returned as data so it travels with the element
    fetch(url.asset, { credentials: 'omit' })
      .then(r => r.ok ? r.blob() : null)
      .then(blob => {
        if (!blob || blob.size > 2e6) return reply(null);
        const reader = new FileReader();
        reader.onload = () => reply(reader.result);
        reader.readAsDataURL(blob);
      })
      .catch(() => reply(null));
    return true;
  }
  if (url.shot) {   // one picture of the picked element, as it looks right now
    const tab = { tabId: sender.tab.id };
    attach(tab)
      .then(() => chrome.debugger.sendCommand(tab, 'Page.captureScreenshot', { format: 'jpeg', quality: 75, clip: url.shot }))
      .then(r => reply('data:image/jpeg;base64,' + r.data), () => reply(null));
    return true;
  }
  if (typeof url === 'object') {   // { width }: emulate that screen width, 0 restores
    resize({ tabId: sender.tab.id }, url.width).then(() => reply(true), () => reply(false));
    return true;
  }
  if (!/^https?:/.test(url)) return reply(null);
  fetch(url, { credentials: 'omit' })
    .then(r => r.ok ? r.text() : null)
    .then(reply, () => reply(null));
  return true;   // reply comes later
});

function attach(tab) {
  return chrome.debugger.attach(tab, '1.3').catch(e => { if (!/already attached/i.test(e.message)) throw e; });
}

async function resize(tab, width) {
  if (!width) return chrome.debugger.detach(tab);
  await attach(tab);
  await chrome.debugger.sendCommand(tab, 'Emulation.setDeviceMetricsOverride',
    { width, height: 900, deviceScaleFactor: 0, mobile: false });
}

// Send anything the desktop app hasn't received yet. Stops quietly if the app is closed.
async function sync() {
  const all = await chrome.storage.local.get(null), sent = [];
  for (const [key, item] of Object.entries(all)) {
    if (!key.startsWith('el:') || item.synced) continue;
    const ok = await fetch('http://127.0.0.1:47653', { method: 'POST', body: JSON.stringify(item) }).then(r => r.ok, () => false);
    if (!ok) continue;
    await chrome.storage.local.set({ [key]: { ...item, synced: true } });
    sent.push(item.id);
  }
  return sent;
}
