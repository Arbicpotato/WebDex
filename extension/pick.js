(() => {
  if (window.__grab) return;
  window.__grab = true;
  const make = css => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;z-index:2147483647;' + css;
    document.documentElement.append(d);
    return d;
  };
  // The shield stops the page from seeing hover or clicks while picking.
  const shield = make('inset:0;cursor:crosshair');
  const box = make('pointer-events:none;outline:2px solid #ff3d7f');
  let target;
  const stop = () => { shield.remove(); box.remove(); window.__grab = false; removeEventListener('keydown', esc); };
  const esc = e => e.key === 'Escape' && stop();
  addEventListener('keydown', esc);
  shield.onmousemove = e => {
    shield.style.pointerEvents = 'none';
    target = document.elementFromPoint(e.clientX, e.clientY);
    shield.style.pointerEvents = '';
    const r = target.getBoundingClientRect();
    Object.assign(box.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  };
  shield.onclick = () => {
    if (!target) return;
    box.remove();
    shield.onclick = shield.onmousemove = null;
    setTimeout(async () => {          // let hover transitions settle back
      try {
        const { html, name, count, blocked, stills } = await capture(target);
        await navigator.clipboard.writeText(html).catch(() => {});
        const r = target.getBoundingClientRect();
        const saved = await chrome.runtime.sendMessage({ save: {
          name, html, count, blocked, frames: stills, w: Math.round(r.width), h: Math.round(r.height),
          site: location.hostname.replace(/^www\./, ''), url: location.origin + location.pathname, date: Date.now(),
        } });
        if (!saved) throw new Error('could not save it to the Dex.');
      } catch (e) { alert(`Could not grab: ${e.message}`); }
      stop();
    }, 700);
  };

  // [emulated width, media query it covers]
  const SIZES = [
    [1440, '(min-width:1024px)'],
    [768, '(min-width:600px) and (max-width:1023.98px)'],
    [390, '(max-width:599.98px)'],
  ];
  const resize = async width => {
    if (!await chrome.runtime.sendMessage({ width })) throw new Error('could not resize the page.');
  };

  async function capture(root) {
    // One element list for every width, so data-g numbers always match.
    const originals = [root, ...root.querySelectorAll('*')];
    const clone = root.cloneNode(true);
    const copies = [clone, ...clone.querySelectorAll('*')];
    const used = new Set();
    const names = originals.map(el => {
      const base = (el.getAttribute('aria-label') || el.id || el.classList[0] || el.localName)
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^[^a-z]+|-+$/g, '') || el.localName.toLowerCase();
      let name = base, n = 2;
      while (used.has(name)) name = `${base}-${n++}`;
      used.add(name);
      return name;
    });
    originals.forEach((el, i) => {
      const c = copies[i];
      for (const a of [...c.attributes]) if (/^on/.test(a.name) || /^(class|style|id)$/.test(a.name) && !c.closest('svg')) c.removeAttribute(a.name);
      c.setAttribute('class', names[i]);
      if (el.src) c.setAttribute('src', el.src);
      if (el.href && typeof el.href === 'string') c.setAttribute('href', el.href);
      if (el.type === 'password' || el.type === 'hidden') c.removeAttribute('value');
    });
    clone.querySelectorAll('script').forEach(s => s.remove());

    const shots = [], fetched = new Map();
    const before = await extract(originals, fetched);   // the page as you see it now
    let stills = [];
    try {
      stills = await record(root);   // before resizing, which can restart animations
      for (const [width] of SIZES) {
        await resize(width);
        await new Promise(r => setTimeout(r, 800));   // let the page re-layout
        shots.push(await extract(originals, fetched));
      }
    } finally { await resize(0).catch(() => {}); }

    // Some sites (YouTube) rebuild icons when resized, which would save them as hidden.
    // Anything missing at every width keeps the look it had before resizing.
    for (const i of before.rules.keys()) {
      const el = originals[+i.match(/\d+/)[0]];
      if (el.isConnected || !shots.every(s => s.gone.has(el)) || before.gone.has(el)) continue;
      shots.forEach(s => s.rules.set(i, before.rules.get(i)));
    }

    // A see-through element takes the colour behind it, or light text ends up on nothing.
    const clear = c => c === 'transparent' || c === 'rgba(0, 0, 0, 0)';
    if (clear(getComputedStyle(root).backgroundColor)) {
      let el = root.parentElement;
      while (el && clear(getComputedStyle(el).backgroundColor)) el = el.parentElement;
      if (el) {
        const bg = `background-color:${getComputedStyle(el).backgroundColor};`;
        shots.forEach(s => s.rules.set('[data-g="0"]', (s.rules.get('[data-g="0"]') || '') + bg));
      }
    }

    // Rules identical at every width are written once; the rest go in their @media block.
    const same = (sel, body) => shots.every(s => s.rules.get(sel) === body);
    const group = list => {
      const by = new Map();
      for (const [sel, body] of list) by.set(body, [...(by.get(body) || []), sel]);
      return [...by].map(([body, sels]) => `${sels.join(',')}{${body}}`).join('\n');
    };
    const shared = group([...shots[0].rules].filter(r => same(...r)));
    const media = shots.map((s, i) =>
      `@media ${SIZES[i][1]}{\n${group([...s.rules].filter(r => !same(...r)))}\n${s.states}}`).join('\n');
    // Only the animations this element uses, not every one on the site.
    const moving = new Set([...(shared + media).matchAll(/animation(?:-name)?:([^;}!]+)/g)].flatMap(m => m[1].split(/[\s,]+/)));
    const frames = [...new Set(shots.flatMap(s => s.frames))].filter(f => moving.has(f.match(/@(?:-\w+-)?keyframes\s+([^\s{]+)/)?.[1])).join('\n');
    const css = `body{margin:0}\n${shared}\n${media}\n${frames}`.replace(/\[data-g="(\d+)"\]/g, (m, i) => `.${names[i]}`);
    const faces = fontFaces(shots.flatMap(s => s.fonts), css, root.textContent);
    const html = await embed(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${faces}\n${css}</style>\n${clone.outerHTML}`);
    return { html, stills, name: names[0], count: originals.length, blocked: Math.max(...shots.map(s => s.blocked)) };
  }

  // About 3 seconds of pictures, so motion drawn by the site's scripts can be seen.
  async function record(el) {
    const frames = [];
    for (let i = 0; i < 10; i++) {
      const r = el.getBoundingClientRect();
      const x = Math.max(0, r.left), y = Math.max(0, r.top);
      const width = Math.min(innerWidth, r.right) - x, height = Math.min(innerHeight, r.bottom) - y;
      if (width < 1 || height < 1) break;
      const shot = await chrome.runtime.sendMessage({ shot: { x: x + scrollX, y: y + scrollY, width, height,
        scale: Math.min(1, 600 / width) / devicePixelRatio } });
      if (shot) frames.push(shot);
      await new Promise(done => setTimeout(done, 300));
    }
    // The first picture is mid-attach, while the debugging bar may still be moving the page.
    if (frames.length > 1) frames.shift();
    return new Set(frames).size > 1 ? frames : frames.slice(0, 1);   // nothing moved: one is enough
  }

  // The @font-face rules this element needs: a family it names, covering characters it shows.
  function fontFaces(fonts, css, text) {
    const used = [...css.matchAll(/font-family:([^;}]+)/g)].flatMap(m => m[1].split(',')).map(plain);
    const codes = [...new Set(text)].map(c => c.codePointAt(0));
    const covers = range => !range || range.split(',').some(part => {
      const [from, to] = part.trim().slice(2).split('-');
      const low = parseInt(from.replace(/\?/g, '0'), 16), high = parseInt(to || from.replace(/\?/g, 'F'), 16);
      return codes.some(c => c >= low && c <= high);
    });
    return [...new Set(fonts.filter(({ rule }) => used.includes(plain(rule.style.getPropertyValue('font-family')))
      && covers(rule.style.getPropertyValue('unicode-range')))
      .map(({ rule, from }) => {
        // One source is enough; woff2 first. Addresses are relative to their stylesheet.
        const src = rule.style.getPropertyValue('src');
        const urls = [...src.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map(m => m[1]);
        const best = urls.find(u => /woff2/.test(u)) || urls[0];
        return best ? rule.cssText.replace(/src:[^;]*(?:;base64[^;]*)?;/, `src:url("${new URL(best, from).href}");`) : '';
      }))].join('\n');
  }
  function plain(name) { return name.trim().replace(/^["']|["']$/g, '').toLowerCase(); }

  // Swap web addresses of fonts and images for the files themselves.
  async function embed(html) {
    const found = [...html.matchAll(/url\((?:"|'|&quot;)?(https?:[^"')]+?)(?:"|'|&quot;)?\)|<(?:img|source|image)\b[^>]*?\s(?:src|href)="(https?:[^"]+)"/g)]
      .map(m => m[1] || m[2]);
    for (const address of new Set(found)) {
      const data = await chrome.runtime.sendMessage({ asset: address.replace(/&amp;/g, '&') });
      if (data) html = html.split(address).join(data);
    }
    return html;
  }

  async function extract(originals, fetched) {
    const frame = document.createElement('iframe');
    frame.style.display = 'none';
    document.body.append(frame);
    const blank = frame.contentDocument;
    const defaults = {};
    const base = tag => {
      if (!defaults[tag]) {
        const el = blank.body.appendChild(blank.createElement(tag));
        const cs = frame.contentWindow.getComputedStyle(el);
        defaults[tag] = Object.fromEntries([...cs].map(p => [p, cs.getPropertyValue(p)]));
        el.remove();
      }
      return defaults[tag];
    };
    const inherited = /^(color|font|line-height|letter-spacing|text-|white-space|visibility|cursor|list-style|word-)/;
    const DUPLICATE = /(^|-)(block|inline)(-|$)|^(perspective|transform)-origin$/;
    const SIZE = /^((min-|max-)?(width|height)|top|right|bottom|left)$/;
    const diff = (cs, def, parent, el, top) => [...cs].filter(p => !p.startsWith('--') && !DUPLICATE.test(p)).map(p => {
      let v = cs.getPropertyValue(p);
      if (p !== 'color' && p.endsWith('color') && v === cs.color) return '';
      if (el && SIZE.test(p) && !/^(img|svg|video|canvas|iframe|input)$/.test(el.localName)) {
        const set = el.computedStyleMap().get(p)?.toString() || v;   // "auto" or "%" survives
        if (!(top && set.includes('%'))) v = set;   // the picked element has no parent to be a % of
        if (v === 'auto') return '';
      }
      // A child that only inherits visibility must keep inheriting, or it stays hidden when its menu opens.
      if (p === 'visibility' && parent && v === parent.getPropertyValue(p)) return '';
      const keep = inherited.test(p) && parent ? v !== parent.getPropertyValue(p) || v !== def[p] : v !== def[p];
      return keep ? `${p}:${v};` : '';
    }).join('');

    const rules = new Map(), gone = new Set();
    const add = (body, sel) => body && rules.set(sel, body);
    originals.forEach((el, i) => {
      if (!el.isConnected) {   // removed by the page at this width
        gone.add(el);
        return add('display:none;', `[data-g="${i}"]`);
      }
      const cs = getComputedStyle(el);
      let body = diff(cs, base(el.localName), i ? getComputedStyle(el.parentElement) : null, el, !i);
      if (!i && /absolute|fixed/.test(cs.position)) body += 'position:relative;inset:auto;';
      add(body, `[data-g="${i}"]`);
      for (const pseudo of ['::before', '::after']) {
        const ps = getComputedStyle(el, pseudo);
        if (ps.content !== 'none' && ps.content !== 'normal') add(diff(ps, base('span')), `[data-g="${i}"]${pseudo}`);
      }
    });

    // Hover/focus rules and keyframes come from the stylesheets themselves.
    let blocked = 0, states = '';
    const frames = [], fonts = [];
    let from = location.href;
    const STATE = /:(hover|focus-visible|focus-within|focus|active|checked)/g;
    const walk = rules => {
      for (const rule of rules) {
        if (rule instanceof CSSMediaRule && !matchMedia(rule.media.mediaText).matches) continue;
        if (rule instanceof CSSFontFaceRule) fonts.push({ rule, from });
        else if (rule instanceof CSSKeyframesRule) frames.push(rule.cssText);
        else if (rule.selectorText && STATE.test(rule.selectorText)) {
          STATE.lastIndex = 0;
          for (const sel of rule.selectorText.split(/,(?![^(]*\))/)) {
            const state = sel.match(STATE);
            if (!state) continue;
            try {   // e.g. ":not(:hover)" splits into an invalid selector: skip it, not the whole sheet
            // split "A:hover B" into the hovered part A and the affected part B
            const at = sel.indexOf(state[0]);
            const rest = sel.slice(at).match(/^(?::[\w-]+)*/)[0];
            const head = sel.slice(0, at).trim() || '*';
            const after = sel.slice(at + rest.length);
            const pseudo = after.match(/::?(before|after)\s*$/)?.[0] || '';
            const tail = after.slice(0, after.length - pseudo.length);
            const join = tail.trim().match(/^[+~>]/)?.[0] || ' ';
            originals.forEach((el, i) => {
              if (!el.matches(head)) return;
              const full = (head + tail).trim();
              originals.forEach((other, j) => {
                if (other.matches(full) && (tail.trim() ? el !== other : el === other)) {
                  const body = rule.style.cssText.replace(/var\((--[\w-]+)[^)]*\)/g,
                    (m, n) => getComputedStyle(other).getPropertyValue(n) || m);
                  states += `[data-g="${i}"]${rest}${i === j ? '' : `${join}[data-g="${j}"]`}${pseudo}{${body.replace(/;/g, ' !important;')}}\n`;
                }
              });
            });
            } catch {}
          }
        } else if (rule.cssRules) walk(rule.cssRules);
        STATE.lastIndex = 0;
      }
    };
    for (const sheet of document.styleSheets) {
      let list;
      from = sheet.href || location.href;
      try { list = sheet.cssRules; } catch {
        // Cross-origin: the page may not read it, but the extension may download it.
        try {
          if (!fetched.has(sheet.href)) fetched.set(sheet.href, await chrome.runtime.sendMessage(sheet.href));
          const css = fetched.get(sheet.href);
          const copy = new CSSStyleSheet();
          copy.replaceSync(css);
          if (css != null) list = copy.cssRules;
        } catch {}
      }
      if (list) walk(list); else blocked++;
    }
    frame.remove();
    return { rules, gone, states, frames, fonts, blocked };
  }
})();
