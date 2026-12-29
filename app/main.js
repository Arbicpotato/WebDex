const { app, BrowserWindow, ipcMain, screen } = require('electron');
let small;   // bounds to return to after maximizing
const fs = require('fs'), path = require('path'), http = require('http');
let win, dir;

const file = key => {
  const id = String(key).replace(/^el:/, '');
  if (!/^[\w-]+$/.test(id)) throw new Error('bad id');
  return path.join(dir, id + '.json');
};
// Window size in the artwork's proportions, never larger than the screen.
const fit = wanted => {
  const area = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.floor(Math.min(wanted, area.width, area.height * 1672 / 941));
  return { width, height: Math.round(width * 941 / 1672) };
};
const save = item => fs.writeFileSync(file(item.id), JSON.stringify(item));
const show = id => win.loadFile('dex.html', { query: { t: String(Date.now()) }, hash: id });

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(() => {
  dir = path.join(app.getPath('documents'), 'ElementDex');
  fs.mkdirSync(dir, { recursive: true });
  ipcMain.handle('get', () => Object.fromEntries(fs.readdirSync(dir).filter(f => f.endsWith('.json'))
    .map(f => ['el:' + f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(dir, f)))])));
  ipcMain.handle('set', (e, items) => Object.values(items).forEach(save));
  ipcMain.handle('remove', (e, key) => fs.rmSync(file(key), { force: true }));
  win = new BrowserWindow({ ...fit(1280), useContentSize: true, frame: false, transparent: true, resizable: false, hasShadow: false, title: 'WebDex', icon: path.join(__dirname, 'icon.png'), backgroundColor: '#00000000', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js') } });
  ipcMain.on('win', (e, action) => {
    if (action === 'close') win.close();
    else if (action === 'min') win.minimize();
    else if (action === 'max') {   // see-through windows can't use the normal maximize
      const area = screen.getDisplayMatching(win.getBounds()).workArea, size = fit(Infinity);
      const next = small || { ...size, x: area.x + Math.round((area.width - size.width) / 2), y: area.y + Math.round((area.height - size.height) / 2) };
      small = small ? null : win.getBounds();
      win.setResizable(true);
      win.setBounds(next);
      win.setResizable(false);
    }
  });
  win.loadFile('dex.html');
  app.on('second-instance', () => { win.restore(); win.focus(); });

  // The extension sends new grabs here. Web pages are refused: they cannot fake this Origin.
  http.createServer((req, res) => {
    if (req.method !== 'POST' || !req.headers.origin?.startsWith('chrome-extension://')) return res.writeHead(403).end();
    const parts = [];
    req.on('data', d => parts.push(d));
    req.on('end', () => {
      try {
        const item = JSON.parse(Buffer.concat(parts));
        save(item);
        res.writeHead(200).end();
        show(item.id); win.restore(); win.show(); win.focus();
      } catch { res.writeHead(400).end(); }
    });
  }).listen(47653, '127.0.0.1');
});
app.on('window-all-closed', () => app.quit());
