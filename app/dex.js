const $ = id => document.getElementById(id);
const store = window.dexStore || chrome.storage.local;   // desktop app or extension
const TYPES = ['Buttons', 'Cards', 'Navigation', 'Inputs', 'Modals', 'Animations', 'Others'];
const PER = 9;
let items = [], open, filter = 'All', page = 0;

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'element';
const num = it => String([...items].sort((a, b) => a.date - b.date).indexOf(it) + 1).padStart(3, '0');
const typeOf = it => it.type || [[/button|btn/, 'Buttons'], [/card/, 'Cards'], [/nav|header|menu|footer/, 'Navigation'],
  [/input|search|select|form/, 'Inputs'], [/modal|dialog|popup/, 'Modals'], [/anim|spinner|loader/, 'Animations']]
  .find(([re]) => re.test(it.name.toLowerCase()))?.[1] || 'Others';
const colors = html => [...new Set([...html.matchAll(/(?:color|background-color):rgb\((\d+), (\d+), (\d+)\)/g)]
  .map(m => '#' + m.slice(1).map(n => (+n).toString(16).padStart(2, '0')).join('').toUpperCase()))].slice(0, 4).join(', ');
const ABOUT = {
  Buttons: ['A clickable button element.', 'A button component, ready to reuse in any interface.'],
  Cards: ['A block of grouped content.', 'A card that keeps related content together in one tidy box.'],
  Navigation: ['A way to move around a site.', 'A navigation piece that helps people find their way.'],
  Inputs: ['A field that takes user input.', 'An input control for typing, choosing or switching.'],
  Modals: ['A window over the page.', 'A modal that asks for attention before people carry on.'],
  Animations: ['An element that moves.', 'A moving element, handy for loading and feedback.'],
  Others: ['A collected web element.', 'A piece of the web that fits no other shelf.'],
};
// Rarity follows how many HTML elements the piece is built from.
const rarity = it => {
  const n = it.count || new DOMParser().parseFromString(it.html, 'text/html').body.querySelectorAll('*').length;
  return n <= 3 ? 'Common' : n <= 12 ? 'Uncommon' : n <= 40 ? 'Rare' : 'Epic';
};
// Links stay put in previews: clicking one must not load the real site in the box.
const noLinks = html => html.replace(/(<(?:a|area)\b[^>]*?)\shref=/gi, '$1 data-href=');
// White or near-white text needs a dark preview behind it.
const lightText = html => [...html.matchAll(/[{;]color:\s*rgb\((\d+), (\d+), (\d+)\)/g)].some(m => +m[1] + +m[2] + +m[3] > 600);
// Dark content with no background of its own would vanish on the dark card.
const needsLight = html => !/background(-color|-image)?\s*:/.test(html) &&
  ![...html.matchAll(/color\s*:\s*rgb\((\d+), (\d+), (\d+)\)/g)].some(m => +m[1] + +m[2] + +m[3] > 384);
const icon = (id, size) => `<svg width="${size}" height="${size}" aria-hidden="true"><use href="#${id}"/></svg>`;
const write = it => store.set({ ['el:' + it.id]: it });

function preview(host, it, boxW, boxH, max) {
  const f = document.createElement('iframe');
  f.sandbox = ''; f.tabIndex = -1; f.title = it.name; f.srcdoc = noLinks(it.html);
  const w = it.w || 172, h = it.h || 112, s = Math.min(max, boxW / w, boxH / h);
  f.style.cssText = `width:${it.w > 0 ? 1440 : w}px;height:${Math.max(h, it.w > 0 ? 250 : h)}px;transform:scale(${s});left:calc(50% - ${w * s / 2}px);top:${Math.max(0, (boxH - h * s) / 2)}px`;
  host.replaceChildren(f);
}

async function load() {
  const all = await store.get(null);
  items = Object.entries(all).filter(([k]) => k.startsWith('el:')).map(([, v]) => v);
  draw();
}

function button(html, on, click) {
  const b = document.createElement('button');
  b.innerHTML = html; b.className = on ? 'on' : ''; b.onclick = click;
  return b;
}

const visible = () => {
  const q = $('search').value.toLowerCase(), by = $('sort').value;
  return items.filter(it => (filter === 'All' || typeOf(it) === filter) && `${it.name} ${it.site}`.toLowerCase().includes(q))
    .sort((a, b) => by === 'name' ? a.name.localeCompare(b.name) : by === 'old' ? a.date - b.date : b.date - a.date);
};

let shown = '', picked, lastFilter = filter;
function draw() {
  $('types').replaceChildren(...['All', ...TYPES].map((t, i) => {
    const b = button(icon(t, 40) + t, t === filter, () => { filter = t; page = 0; draw(); });
    const mid = [192, 275, 340, 403, 466, 529, 592, 651][i];   // row centres in the artwork
    const on = t === filter;
    b.style.top = mid - (on ? 39 : 28) + 'px';
    b.setAttribute('aria-label', t);
    if (!on && i) {   // inactive rows use their own slice of the artwork
      b.replaceChildren();
      b.style.background = `url(nav${i}.webp) 12px 2px / 246px 52px no-repeat`;
    }
    if (on && filter !== lastFilter) b.classList.add('fresh');
    return b;
  }));
  const count = document.createElement('div');
  count.id = 'count';
  count.innerHTML = `${icon('badge', 48)}<span>Collected<br>${items.length}</span>`;
  $('types').append(count);

  const list = visible();
  const pages = Math.max(1, Math.ceil(list.length / PER));
  page = Math.max(0, Math.min(page, pages - 1));
  $('grid').replaceChildren(...list.slice(page * PER, (page + 1) * PER).map((it, i) => {
    const card = button(`<span class="thumb"></span><span class="tag">${icon('badge', 30)}#${num(it)}</span>`, it === open, () => show(it));
    card.classList.add('card');
    card.title = it.name;
    card.setAttribute('aria-label', `#${num(it)} ${it.name}`);
    card.firstChild.classList.toggle('light', needsLight(it.html));
    preview(card.firstChild, it, 168, [112, 105, 80][Math.floor(i / 3)], 1.6);
    return card;
  }));
  if (!list.length) $('grid').innerHTML = `<p>${items.length ? 'No elements match.' : 'No elements yet.<br>Pick one with the extension,<br>or press Add to Collection.'}</p>`;

  // Deal the cards in only when the set on screen changes, not on every click.
  lastFilter = filter;
  const key = [filter, page, $('sort').value].join();
  $('grid').classList.toggle('deal', key !== shown);
  shown = key;
  [...$('grid').children].forEach((c, i) => c.style.setProperty('--wait', i * 45 + 'ms'));

  const go = p => () => { page = p; draw(); };
  const first = Math.max(0, Math.min(page - 1, pages - 3));   // window of three page numbers
  const prev = button('&lt;', false, go(page - 1)), next = button('&gt;', false, go(page + 1));
  prev.disabled = !page; next.disabled = page === pages - 1;
  prev.setAttribute('aria-label', 'Previous page'); next.setAttribute('aria-label', 'Next page');
  $('pages').replaceChildren(prev, ...Array.from({ length: Math.min(3, pages) }, (_, i) => button(first + i + 1, first + i === page, go(first + i))), next);
}

function menu(on) {
  $('actions').hidden = !on;
  $('more').setAttribute('aria-expanded', on);
}

function show(it) {
  open = it;
  menu(false);
  $('none').hidden = !!it; $('detail').hidden = !it;
  $('detail').classList.remove('fresh');
  if (it && it !== picked) { void $('detail').offsetWidth; $('detail').classList.add('fresh'); }
  picked = it;
  if (it) {
    const type = typeOf(it);
    $('no').textContent = 'No. ' + num(it);
    $('rarity').textContent = rarity(it);
    $('name').value = it.name;
    $('type').value = type;
    $('blurb').textContent = ABOUT[type][0];
    $('about').textContent = `${ABOUT[type][1]} ${it.site ? 'From ' + it.site : 'Added by hand'}, ${new Date(it.date).toLocaleDateString()}.`;
    $('size').textContent = it.w ? `${it.w} × ${it.h} px` : 'Unknown';
    $('colors').textContent = colors(it.html).split(', ').slice(0, 2).join(', ') || 'Not detected';
    $('colors').title = colors(it.html);
    $('shot').classList.toggle('light', needsLight(it.html));
    preview($('shot'), it, 440, 140, 2.2);
  }
  draw();
}

// Strip anything that could run code before the element is used on a real site.
function clean(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,iframe,object,embed,meta,base').forEach(e => e.remove());
  doc.querySelectorAll('*').forEach(e => [...e.attributes].forEach(a => {
    if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) e.removeAttribute(a.name);
  }));
  return doc.head.innerHTML + doc.body.innerHTML;
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text]));
  a.download = name;
  a.click();
}

// The element as a custom HTML tag.
function component() {
  const tag = 'dex-' + slug(open.name);
  // Shadow DOM keeps the grabbed styles from leaking into your site.
  return `// <script src="FILE.js"></script>  then  <${tag}></${tag}>
customElements.define('${tag}', class extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' }).innerHTML = ${JSON.stringify(clean(open.html))};
  }
});
`;
}

// A plain uncompressed zip, so sharing needs no library.
function zip(files) {
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = bytes => (bytes.reduce((c, b) => table[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;
  const pack = (...fields) => {   // [value, size in bytes], little-endian
    const out = [];
    for (let [v, size] of fields) while (size--) { out.push(v & 255); v >>>= 8; }
    return new Uint8Array(out);
  };
  const parts = [], index = [];
  let offset = 0;
  for (const [path, body] of files) {
    const name = new TextEncoder().encode(path), data = typeof body === 'string' ? new TextEncoder().encode(body) : body;
    const info = [[20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [crc(data), 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]];
    parts.push(pack([0x04034b50, 4], ...info), name, data);
    index.push(pack([0x02014b50, 4], [20, 2], ...info, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), name);
    offset += 30 + name.length + data.length;
  }
  const size = index.reduce((n, p) => n + p.length, 0);
  return new Blob([...parts, ...index, pack([0x06054b50, 4], [0, 4], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2])]);
}

$('type').append(...TYPES.map(t => new Option(t)));
$('newType').append(...TYPES.map(t => new Option(t)));
$('newType').value = 'Others';
$('search').oninput = () => { page = 0; draw(); };
$('sort').onchange = draw;
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
document.querySelectorAll('[data-w]').forEach(b => b.onclick = () => {
  $('view').style.width = b.dataset.w + 'px'; $('view').style.background = lightText(open.html) ? '#0f0f14' : '#fff'; $('view').srcdoc = noLinks(open.html); $('box').showModal();
});
$('name').onchange = async () => { open.name = $('name').value.trim() || open.name; await write(open); show(open); };
$('type').onchange = async () => { open.type = $('type').value; await write(open); show(open); };
// Footer messages type themselves out.
new MutationObserver(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  $('msg').animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
    { duration: 700, easing: `steps(${$('msg').textContent.length})` });
}).observe($('msg'), { childList: true });
$('more').onclick = () => menu($('actions').hidden);
addEventListener('click', e => { if (!e.target.closest('#actions, #more')) menu(false); });
addEventListener('keydown', e => e.key === 'Escape' && menu(false));
if (window.dexWin) for (const el of [document.documentElement, document.body]) el.classList.add('desktop');
document.querySelectorAll('[data-win]').forEach(b => b.onclick = () => window.dexWin?.(b.dataset.win));
const fit = () => {
  const s = Math.min(innerWidth / 1672, innerHeight / 941);
  $('stage').style.transform = `translate(${(innerWidth - 1672 * s) / 2}px, ${(innerHeight - 941 * s) / 2}px) scale(${s})`;
};
addEventListener('resize', fit);
fit();
// Splash: shown on a normal start, skipped when a fresh grab opens the Dex.
const splash = $('splash');
const ready = () => { splash.remove(); $('app').inert = false; };
const still = matchMedia('(prefers-reduced-motion: reduce)');
const leave = () => {
  splash.addEventListener('animationend', a => a.target === splash && ready());
  splash.classList.add('leave');
};
// Pixel break-up: red blocks cover the zoomed button, darken, then clear onto the app.
function pixels() {
  const canvas = $('pixels'), c = canvas.getContext('2d'), size = 76, frames = 18;
  const cells = [];
  for (let y = 0; y < 941; y += size) for (let x = 0; x < 1672; x += size) cells.push([x, y, Math.random(), Math.random()]);
  canvas.hidden = false;
  splash.remove();
  let n = 0;
  const frame = () => {
    c.clearRect(0, 0, 1672, 941);
    const t = n / frames;
    for (const [x, y, a, b] of cells) {
      const gone = .35 + a * .65;               // when this cell opens onto the app
      if (t >= gone) continue;
      c.fillStyle = '#070b1c';
      c.fillRect(x, y, size, size);
      const red = (.25 + b * .5 - t) * 2.5;     // the red block shrinking inside it
      if (red <= 0) continue;
      const s = Math.min(1, red) * size;
      c.fillStyle = b > .45 ? '#f4303d' : '#b51f2c';
      c.fillRect(x + (size - s) / 2, y + (size - s) / 2, s, s);
    }
    if (++n <= frames) setTimeout(frame, 60); else { canvas.hidden = true; $('app').inert = false; }
  };
  frame();
}
function start(e) {
  if (e.type === 'keydown') {
    // leave Alt+F4, shortcuts, Tab and the window buttons alone
    if (e.ctrlKey || e.altKey || e.metaKey || e.key === 'Tab' || e.target.closest('#dots')) return;
    e.preventDefault();
  }
  removeEventListener('keydown', start);
  splash.onclick = null;
  if (still.matches) return leave();
  splash.classList.add('go');
  setTimeout(pixels, 800);
}
if (location.hash.slice(1)) ready();
else {
  splash.onclick = start;
  addEventListener('keydown', start);
  splash.focus({ focusVisible: false });
}
$('add').onclick = () => { $('newName').value = $('code').value = $('file').value = ''; $('form').showModal(); };
$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  let text = await file.text(), name = file.name.replace(/(\.webdex)?\.(html|json)$/i, '');
  if (/\.json$/i.test(file.name)) {
    try {
      const d = JSON.parse(text);
      if (typeof d.html !== 'string') throw 0;
      text = d.html; name = String(d.name || name);
      if (TYPES.includes(d.type)) $('newType').value = d.type;
      $('code').dataset.size = JSON.stringify([+d.w || 0, +d.h || 0]);
    } catch { return alert('That is not a shared WebDex file.'); }
  } else delete $('code').dataset.size;
  $('code').value = text; $('newName').value = name;
};
$('save').onclick = async () => {
  const html = $('code').value.trim();
  if (!html) return alert('Paste some HTML or choose a file first.');
  const [w, h] = JSON.parse($('code').dataset.size || '[0,0]');
  const it = { id: crypto.randomUUID(), name: $('newName').value.trim() || 'element', type: $('newType').value, html, w, h, date: Date.now() };
  await write(it);
  delete $('code').dataset.size;
  items.push(it); filter = 'All'; page = 0; $('search').value = '';
  $('form').close(); show(it);
  $('msg').textContent = `You've discovered a new element: ${it.name}!`;
};
$('share').onclick = () => {
  const { name, html, w, h, site, url } = open, base = slug(name);
  const doc = new DOMParser().parseFromString(clean(html), 'text/html'), assets = [];
  const styles = [...doc.querySelectorAll('style')];
  let css = styles.map(s => s.textContent).join('\n');
  styles.forEach(s => s.remove());
  // Fonts and images packed inside the code become real files again.
  const unpack = text => text.replace(/data:[\w.+\/-]*;base64,([A-Za-z0-9+\/=]+)/g, (all, data) => {
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0)), head = String.fromCharCode(...bytes.slice(0, 12));
    const ext = [['wOF2', 'woff2'], ['wOFF', 'woff'], ['PNG', 'png'], ['GIF8', 'gif'], ['WEBP', 'webp'], ['<svg', 'svg'],
      ['\xFF\xD8', 'jpg'], ['\x00\x01\x00\x00', 'ttf'], ['OTTO', 'otf']].find(([mark]) => head.includes(mark))?.[1] || 'bin';
    const path = `assets/file-${assets.length + 1}.${ext}`;
    assets.push([path, bytes]);
    return path;
  });
  css = unpack(css);
  const page = `<!doctype html>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<link rel="stylesheet" href="style.css">\n${unpack(doc.body.innerHTML.trim())}\n`;
  // Pictures of the original, and instructions that coding agents look for by themselves.
  const shots = (open.frames || []).map((f, i) => [`captures/${String(i + 1).padStart(2, '0')}.jpg`,
    Uint8Array.from(atob(f.split(',')[1]), c => c.charCodeAt(0))]);
  const motion = shots.length > 1
    ? `The element moves. captures/ holds ${shots.length} frames in order, roughly 0.3 s or more apart. Compare them to work out the motion, then write the code for it: the export has no JavaScript.`
    : shots.length ? 'captures/ holds one picture of the original. No movement was seen while recording.'
    : 'There are no captures of the original, so ask before inventing any behaviour.';
  const agents = `# Rebuild this element\n\nBuild a demo page with the "${base}" element from this folder. index.html, style.css and assets/ are a still snapshot of its look.\n\n${motion}\n\nClick behaviour and sound were not recorded. Read actions.md, and ask about anything it does not cover. Open your result in a browser and compare it with the captures.\n`;
  download(base + '.zip', zip([
    ['AGENTS.md', agents], ['CLAUDE.md', 'Follow AGENTS.md.\n'],
    ['actions.md', '# Actions\n\nAdd what the element does when used.\n\n| Action | What happens |\n|---|---|\n| Hover | |\n| Click | |\n| Drag | |\n'],
    ...shots,
    ['index.html', page], ['style.css', css], [base + '.component.js', component()],
    [base + '.webdex.json', JSON.stringify({ name, type: typeOf(open), html, w, h, site, url })], ...assets,
  ]));
  $('msg').textContent = 'Zip saved: code, captures and agent notes.';
};
$('copy').onclick = async () => { await navigator.clipboard.writeText(open.html); $('msg').textContent = 'Code copied.'; };
$('html').onclick = () => download(slug(open.name) + '.html', open.html);
$('comp').onclick = () => download('dex-' + slug(open.name) + '.js', component());
$('del').onclick = async () => {
  if (!confirm(`Delete ${open.name}?`)) return;
  await store.remove('el:' + open.id);
  items = items.filter(x => x !== open);
  show(visible()[0]);
};

load().then(() => {
  const it = items.find(x => x.id === location.hash.slice(1));
  if (it) $('msg').textContent = "You've discovered a new element!";
  show(it || visible()[0]);
});
