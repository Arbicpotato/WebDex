# WebDex

Pick an element on any web page and collect it in a pixel-art desktop library.

![WebDex: title screen, then collected elements in the library](docs/demo.gif)

| Folder | What it is |
|---|---|
| `app/` | Desktop app (Electron) |
| `extension/` | Chrome extension that grabs elements |

## Desktop app

```powershell
cd app
npm.cmd install
npm.cmd start
npm.cmd run build   # Windows .exe in app\dist
```

## Extension

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `extension` folder.
3. Click the extension icon, then click an element on the page. Press Esc to cancel.

Keep the desktop app open to receive grabbed elements.

## What gets captured

HTML, CSS, hover and focus effects, animations, a few pictures of the element in motion, and the fonts and images that can be downloaded.
A site's JavaScript and server behaviour are not captured. Check the licence before reusing another site's design or assets.
