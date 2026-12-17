/* Live Globe: spin the globe, tap a place, watch TV, hear radio or see live cams.
   Data: Famelack public dataset (https://github.com/famelack/famelack-data, MIT),
   served with CORS at https://data.famelack.com. Override with ?data=<base-url>. */
{
const DATA = (new URLSearchParams(location.search).get('data') || 'https://data.famelack.com').replace(/\/$/, '');
const MODES = {
  tv: { label: 'TV', unit: ['channel', 'channels'], world: 'TV worldwide', change: 'Change Channel' },
  radio: { label: 'Radio', unit: ['station', 'stations'], world: 'Radio worldwide', change: 'Change Station' },
  webcams: { label: 'Live Cams', unit: ['live cam', 'live cams'], world: 'Live Cams', change: 'Switch Cameras' },
};
const ACCENT = '#e2ff4f';
const ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24"><rect x="6" y="4.5" width="4" height="15" rx="1.2"/><rect x="14" y="4.5" width="4" height="15" rx="1.2"/></svg>';
const ICON_SHUFFLE = '<svg viewBox="0 0 24 24"><path d="M3 7h3.5c4.5 0 6.5 10 11 10H21M3 17h3.5c1.6 0 2.8-1.3 3.9-3M14 9.6C15 8 16.2 7 17.5 7H21M18 4l3 3-3 3M18 14l3 3-3 3"/></svg>';
const ICON_GLOBE = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z"/></svg>';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

const state = {
  mode: store.get('lg.mode', 'tv'),
  meta: {},            // mode -> { CC: {country, capital, timeZone, channelCount} }
  lists: {},           // `${mode}/${CC}` -> Promise<items[]>
  all: {},             // mode -> Promise<items[]> (search index)
  caps: {},            // CC -> [lat, lng]
  cc: null,            // selected country
  view: 'country',     // 'country' | 'favs'
  current: null,       // { item, mode }
  favs: store.get('lg.favs', []),
};
if (!MODES[state.mode]) state.mode = 'tv';

/* ---------- data ---------- */
async function getJSON(path) {
  const r = await fetch(`${DATA}/${path}`);
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r.json();
}
function loadMeta(mode) {
  return state.meta[mode] ||= getJSON(`${mode}/countries_metadata.json`);
}
function loadCountry(mode, cc) {
  const k = `${mode}/${cc}`;
  return state.lists[k] ||= getJSON(`${mode}/countries/${cc.toLowerCase()}.json`).catch(e => { delete state.lists[k]; throw e; });
}
async function loadAll(mode, onProgress) {
  if (state.all[mode]) return state.all[mode];
  state.all[mode] = (async () => {
    const r = await fetch(`${DATA}/${mode}/categories/all.json`);
    if (!r.ok || !r.body) return r.json();
    const reader = r.body.getReader(), parts = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length; onProgress?.(got);
    }
    return JSON.parse(await new Blob(parts).text());
  })().catch(e => { delete state.all[mode]; throw e; });
  return state.all[mode];
}

/* ---------- helpers ---------- */
const cc2 = code => String(code || '').toUpperCase();
function place(meta, cc) {
  const m = meta?.[cc] || {};
  return { country: m.country || cc, city: m.capital || m.country || cc, tz: m.timeZone };
}
function localTime(tz) {
  try { return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date()); }
  catch { return ''; }
}
function abbr(name) {
  const w = String(name).replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '•';
  if (w.length === 1) return w[0].slice(0, 3).toUpperCase();
  if (w[0].length <= 3 && /^[\p{Lu}\p{N}]+$/u.test(w[0])) return (w[0] + w[1][0]).slice(0, 3).toUpperCase();
  return w.slice(0, 3).map(s => s[0]).join('').toUpperCase();
}
const count = (n, unit) => `${n.toLocaleString('en-US')} ${n === 1 ? unit[0] : unit[1]}`;
const pick = a => a[Math.floor(Math.random() * a.length)];
function dist([a, b], [c, d]) {
  const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 2 * Math.asin(Math.sqrt(x));
}
const isFav = (mode, id) => state.favs.some(f => f.mode === mode && f.item.nanoid === id);

/* ---------- globe ---------- */
let world, labelEl;
function initGlobe() {
  const el = $('globe');
  world = Globe({ animateIn: true })(el)
    .backgroundColor('rgba(0,0,0,0)')
    .showAtmosphere(true).atmosphereColor('#4f9bff').atmosphereAltitude(0.2)
    .showGraticules(true)
    .polygonCapColor(() => '#142a55').polygonSideColor(() => 'rgba(0,0,0,0)')
    .polygonStrokeColor(() => 'rgba(120,160,230,.35)').polygonAltitude(0.004)
    .pointLat(d => d.lat).pointLng(d => d.lng).pointColor(d => d.cc === state.cc ? '#ffffff' : ACCENT)
    .pointAltitude(0.012).pointRadius(d => d.cc === state.cc ? 0.75 : 0.42 + Math.min(0.4, Math.log10(d.n + 1) * 0.12))
    .pointsMerge(false).pointsTransitionDuration(0)
    .pointLabel(d => `<div style="font:600 13px system-ui;padding:4px 8px;border-radius:8px;background:rgba(0,0,0,.7);color:#fff">${esc(d.city)} · ${esc(d.n)}</div>`)
    .onPointClick(d => select(d.cc, { fly: true }))
    .onGlobeClick(({ lat, lng }) => {
      const pts = world.pointsData(); let best = null, bd = Infinity;
      for (const p of pts) { const dd = dist([lat, lng], [p.lat, p.lng]); if (dd < bd) { bd = dd; best = p; } }
      if (best && bd < 0.09) select(best.cc, { fly: true });
    })
    .ringLat(d => d.lat).ringLng(d => d.lng).ringColor(() => t => `rgba(226,255,79,${1 - t})`)
    .ringMaxRadius(3.2).ringPropagationSpeed(2.2).ringRepeatPeriod(1300)
    .htmlLat(d => d.lat).htmlLng(d => d.lng).htmlAltitude(0.03)
    .htmlElement(d => { labelEl ||= Object.assign(document.createElement('div'), { className: 'glabel' }); labelEl.textContent = d.city; return labelEl; });

  const mat = world.globeMaterial();
  mat.color.set('#4f82c4'); mat.emissive?.set('#0b2350'); mat.shininess = 6;

  const ctl = world.controls();
  ctl.autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  ctl.autoRotateSpeed = 0.35; ctl.enableDamping = true;
  ctl.addEventListener('start', () => { ctl.autoRotate = false; });

  const size = () => { world.width(el.clientWidth).height(el.clientHeight); };
  const ro = new ResizeObserver(size); ro.observe(el); size();

  const st = document.createElement('style');
  st.textContent = `.glabel{transform:translate(-50%,-150%);background:rgba(8,14,30,.85);color:#fff;font:600 14px -apple-system,system-ui,sans-serif;padding:5px 10px;border-radius:9px;white-space:nowrap;pointer-events:none}`;
  document.head.append(st);

  fetch('https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json').then(r => r.json())
    .then(t => world.polygonsData(topojson.feature(t, t.objects.countries).features))
    .catch(() => {});
}

async function drawPoints() {
  if (!world) return;
  const meta = await loadMeta(state.mode);
  const pts = [];
  for (const [cc, m] of Object.entries(meta)) {
    const c = state.caps[cc];
    if (!c || !m.channelCount) continue;
    pts.push({ cc, lat: c[0], lng: c[1], n: m.channelCount, city: m.capital || m.country });
  }
  world.pointsData(pts);
  const sel = pts.find(p => p.cc === state.cc);
  world.ringsData(sel ? [sel] : []);
  world.htmlElementsData(sel ? [sel] : []);
}

/* ---------- sheet ---------- */
const body = $('sheetBody'), sheet = $('sheet');
function itemRow(item, mode, meta, opts = {}) {
  const cc = cc2(item.country), p = place(meta, cc);
  const playing = state.current && state.current.item.nanoid === item.nanoid;
  const sub = [opts.showCountry ? `${p.city}, ${p.country}` : p.city, MODES[mode].label]
    .concat(item.isGeoBlocked ? ['May be geo-blocked'] : []).join(' · ');
  return `<li data-id="${esc(item.nanoid)}" data-mode="${esc(mode)}" class="${playing ? 'playing' : ''}" tabindex="0">
    <span class="tile">${esc(abbr(item.name))}</span>
    <span class="t"><b>${esc(item.name)}</b><small>${esc(sub)}</small></span>
    <span class="go" aria-hidden="true">${playing ? ICON_PAUSE : ICON_PLAY}</span></li>`;
}
let rowIndex = new Map();
function remember(items, mode) { for (const it of items) rowIndex.set(`${mode}:${it.nanoid}`, { item: it, mode }); }

async function renderCountry() {
  if (!state.cc) return;
  const mode = state.mode, cc = state.cc, M = MODES[mode];
  const meta = await loadMeta(mode);
  const total = Object.values(meta).reduce((s, m) => s + (m.channelCount || 0), 0);
  const p = place(meta, cc);
  const n = meta[cc]?.channelCount || 0;
  rowIndex = new Map();
  body.innerHTML = `<span class="chip">${ICON_GLOBE}${esc(M.world)} · ${esc(total.toLocaleString('en-US'))}</span>
    <div class="head"><div><h1>${esc(p.city)}</h1><p>${esc([p.country, localTime(p.tz), count(n, M.unit)].filter(Boolean).join(' · '))}</p></div>
    ${n ? `<button class="shuffle" id="sShuffle">${ICON_SHUFFLE}Shuffle</button>` : ''}</div>
    <ul class="list" id="here"><li class="empty">Loading…</li></ul>
    <p class="sec">Other places</p><ul class="list" id="near"><li class="empty">Loading…</li></ul>`;
  $('sShuffle')?.addEventListener('click', () => shuffleHere());

  let items = [];
  if (n) { try { items = await loadCountry(mode, cc); } catch { items = null; } }
  if (state.mode !== mode || state.cc !== cc || state.view !== 'country') return;
  remember(items || [], mode);
  $('here').innerHTML = items === null ? `<li class="empty">Couldn't load this list. Check your connection.</li>`
    : items.length ? items.map(i => itemRow(i, mode, meta)).join('')
    : `<li class="empty">No ${esc(M.unit[1])} here yet. Try a yellow dot on the globe.</li>`;

  const near = await nearby(mode, cc, meta);
  if (state.mode !== mode || state.cc !== cc || state.view !== 'country') return;
  remember(near, mode);
  $('near').innerHTML = near.length ? near.map(i => itemRow(i, mode, meta, { showCountry: true })).join('') : '<li class="empty">—</li>';
}

async function nearby(mode, cc, meta) {
  const here = state.caps[cc]; if (!here) return [];
  const cands = Object.entries(meta).filter(([c, m]) => c !== cc && m.channelCount && state.caps[c])
    .sort((a, b) => dist(here, state.caps[a[0]]) - dist(here, state.caps[b[0]])).slice(0, 5);
  const lists = await Promise.all(cands.map(([c]) => loadCountry(mode, c).catch(() => [])));
  return lists.flatMap(l => l.slice(0, 2));
}

function renderFavs() {
  rowIndex = new Map();
  const groups = Object.keys(MODES).map(mode => {
    const fs = state.favs.filter(f => f.mode === mode);
    if (!fs.length) return '';
    remember(fs.map(f => f.item), mode);
    const meta = state.metaResolved?.[mode];
    return `<p class="sec">${esc(MODES[mode].label)}</p><ul class="list">${fs.map(f => itemRow(f.item, mode, meta, { showCountry: true })).join('')}</ul>`;
  }).join('');
  body.innerHTML = `<span class="chip"><svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-7.5-10.1A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z"/></svg>Saved on this device</span>
    <div class="head"><div><h1>Favorites</h1><p>${esc(count(state.favs.length, ['item', 'items']))}</p></div>
    <button class="shuffle" id="fBack">${ICON_GLOBE}Globe</button></div>
    ${groups || '<p class="empty">Tap the heart on Now Playing to keep a channel here.</p>'}`;
  $('fBack').addEventListener('click', () => { state.view = 'country'; renderSheet(); });
}

function renderSheet() { return state.view === 'favs' ? renderFavs() : renderCountry(); }

body.addEventListener('click', e => {
  const li = e.target.closest('li[data-id]'); if (!li) return;
  const hit = rowIndex.get(`${li.dataset.mode}:${li.dataset.id}`);
  if (hit) play(hit.item, hit.mode);
});
body.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('li[data-id]')) e.target.click(); });

/* sheet drag on phones */
{
  const g = $('grab'); let y0 = null;
  const sizes = ['short', '', 'tall'];
  const cur = () => sheet.classList.contains('tall') ? 2 : sheet.classList.contains('short') ? 0 : 1;
  const set = i => { sheet.classList.remove('short', 'tall'); if (sizes[i]) sheet.classList.add(sizes[i]); };
  g.addEventListener('pointerdown', e => { y0 = e.clientY; g.setPointerCapture(e.pointerId); });
  g.addEventListener('pointerup', e => {
    if (y0 === null) return; const d = e.clientY - y0; y0 = null;
    if (d < -30) set(Math.min(2, cur() + 1)); else if (d > 30) set(Math.max(0, cur() - 1)); else set((cur() + 1) % 3);
  });
}

/* ---------- selection ---------- */
async function select(cc, { fly } = {}) {
  state.cc = cc; state.view = 'country'; store.set('lg.cc', cc);
  drawPoints();
  const c = state.caps[cc];
  if (fly && c && world) {
    world.controls().autoRotate = false;
    world.pointOfView({ lat: c[0], lng: c[1], altitude: innerWidth < 900 ? 2.4 : 2.0 }, 900);
  }
  if (sheet.classList.contains('short')) sheet.classList.remove('short');
  renderSheet();
}
async function shuffleHere() {
  const items = await loadCountry(state.mode, state.cc).catch(() => []);
  if (items.length) play(pick(items), state.mode);
}
async function shuffleWorld(mode = state.mode) {
  const meta = await loadMeta(mode);
  const entries = Object.entries(meta).filter(([, m]) => m.channelCount);
  let r = Math.random() * entries.reduce((s, [, m]) => s + Math.sqrt(m.channelCount), 0);
  let cc = entries[0][0];
  for (const [c, m] of entries) { r -= Math.sqrt(m.channelCount); if (r <= 0) { cc = c; break; } }
  const items = await loadCountry(mode, cc).catch(() => []);
  if (!items.length) return;
  if (mode === state.mode && cc !== state.cc) select(cc, { fly: true });
  play(pick(items), mode);
}

/* ---------- player ---------- */
const P = { hls: null, el: null, yt: null, tries: [], timer: 0, paused: false };
const media = $('media'), msg = $('pMsg');

function ytId(u) { const m = String(u).match(/(?:embed\/|v=|youtu\.be\/)([\w-]{6,})/); return m && m[1]; }
function stopMedia() {
  clearTimeout(P.timer);
  P.hls?.destroy(); P.hls = null;
  if (P.el) { P.el.pause?.(); P.el.removeAttribute('src'); P.el.load?.(); }
  P.el = null; P.yt = null; media.innerHTML = '';
}
function showMsg(html) { msg.innerHTML = html; msg.hidden = false; }
function setPaused(v) {
  P.paused = v; $('player').classList.toggle('paused', v);
  $('pPlay').innerHTML = v ? ICON_PLAY : ICON_PAUSE;
}

function startSource(mode, item) {
  stopMedia(); msg.hidden = true; setPaused(false);
  const yts = item.sources.youtube || [], streams = item.sources.streams || [];
  if (yts.length && !streams.length) {
    const u = new URL(yts[0]);
    Object.entries({ autoplay: 1, playsinline: 1, enablejsapi: 1, rel: 0, modestbranding: 1 }).forEach(([k, v]) => u.searchParams.set(k, v));
    const f = document.createElement('iframe');
    f.src = u.href; f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'; f.allowFullscreen = true;
    f.title = item.name; media.append(f); P.yt = f;
    const id = ytId(yts[0]);
    setSource('YouTube', id ? `https://www.youtube.com/watch?v=${id}` : yts[0]);
    return;
  }
  P.tries = streams.slice();
  nextStream(mode, item);
}

function nextStream(mode, item) {
  clearTimeout(P.timer); P.hls?.destroy(); P.hls = null;
  const url = P.tries.shift();
  if (!url) {
    showMsg(`<div>This stream isn't answering right now${item.isGeoBlocked ? ', or it is blocked in your region' : ''}.<br><button id="mShuffle">Shuffle</button></div>`);
    $('mShuffle').onclick = () => shuffleWorld(mode);
    setPaused(true);
    return;
  }
  setSource(new URL(url).hostname.replace(/^www\./, ''), url);
  const audio = mode === 'radio';
  if (!P.el) {
    P.el = document.createElement(audio ? 'audio' : 'video');
    P.el.autoplay = true; P.el.playsInline = true; P.el.setAttribute('playsinline', '');
    if (audio) {
      media.innerHTML = `<div class="radioviz"><div class="eq"><i></i><i></i><i></i><i></i><i></i></div><div class="nm">${esc(item.name)}</div></div>`;
    }
    media.append(P.el);
    P.el.addEventListener('playing', () => { clearTimeout(P.timer); msg.hidden = true; setPaused(false); });
    P.el.addEventListener('pause', () => setPaused(true));
    P.el.addEventListener('error', () => { if (!P.hls) nextStream(mode, item); });
  }
  const el = P.el;
  const hlsUrl = /\.m3u8(\?|$)/i.test(url);
  if (hlsUrl && window.Hls?.isSupported()) {
    const h = P.hls = new Hls({ lowLatencyMode: true, maxBufferLength: 20 });
    h.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) nextStream(mode, item); });
    h.loadSource(url); h.attachMedia(el);
  } else {
    el.src = url;
  }
  el.play?.().catch(err => {
    if (err?.name === 'NotAllowedError') { setPaused(true); showMsg('<div>Tap play to start.<br><button id="mPlay">Play</button></div>'); $('mPlay').onclick = () => { msg.hidden = true; el.play().catch(() => {}); }; }
  });
  P.timer = setTimeout(() => { if (el.readyState < 3) nextStream(mode, item); }, 15000);
}

function setSource(name, link) { $('pSource').textContent = `Source: ${name}`; $('pLink').href = link; }

let clock = 0;
async function play(item, mode) {
  state.current = { item, mode };
  const meta = await loadMeta(mode);
  const p = place(meta, cc2(item.country));
  const pl = $('player'); pl.hidden = false; pl.scrollTop = 0;
  $('pTitle').textContent = item.name;
  const sub = () => { $('pSub').textContent = `${p.country} · ${p.city}   Local time ${localTime(p.tz)}`; };
  sub(); clearInterval(clock); clock = setInterval(sub, 20000);
  $('pListLabel').textContent = MODES[mode].change;
  $('pNote').textContent = item.isGeoBlocked ? 'This source limits viewing in some regions.' : '';
  $('pFav').classList.toggle('on', isFav(mode, item.nanoid));
  startSource(mode, item);
  body.querySelectorAll('li.playing').forEach(li => li.classList.remove('playing'));
  if (state.cc !== cc2(item.country) && mode === state.mode) { state.cc = cc2(item.country); drawPoints(); renderSheet(); }
  else {
    body.querySelectorAll('li[data-id] .go').forEach(g => { g.innerHTML = ICON_PLAY; });
    const li = body.querySelector(`li[data-id="${CSS.escape(item.nanoid)}"]`);
    if (li) { li.classList.add('playing'); li.querySelector('.go').innerHTML = ICON_PAUSE; }
  }
}
function closePlayer() {
  stopMedia(); clearInterval(clock); state.current = null; $('player').hidden = true;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  renderSheet();
}

$('pBack').addEventListener('click', closePlayer);
$('pList').addEventListener('click', () => { closePlayer(); sheet.classList.remove('short'); sheet.classList.add('tall'); });
$('pShuffle').addEventListener('click', () => shuffleWorld(state.current?.mode || state.mode));
$('pPlay').addEventListener('click', () => {
  if (P.yt) {
    P.yt.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: P.paused ? 'playVideo' : 'pauseVideo', args: [] }), '*');
    setPaused(!P.paused);
  } else if (P.el) { if (P.el.paused) P.el.play().catch(() => {}); else P.el.pause(); }
  else if (state.current) startSource(state.current.mode, state.current.item);
});
$('pFull').addEventListener('click', () => {
  const v = P.el && P.el.tagName === 'VIDEO' ? P.el : null;
  const scr = $('screen');
  if (document.fullscreenElement) return document.exitFullscreen().catch(() => {});
  if (scr.requestFullscreen) scr.requestFullscreen().catch(() => v?.webkitEnterFullscreen?.());
  else v?.webkitEnterFullscreen?.();
});
$('pFav').addEventListener('click', () => {
  const c = state.current; if (!c) return;
  const on = isFav(c.mode, c.item.nanoid);
  state.favs = on ? state.favs.filter(f => !(f.mode === c.mode && f.item.nanoid === c.item.nanoid)) : [{ mode: c.mode, item: c.item }, ...state.favs];
  store.set('lg.favs', state.favs);
  $('pFav').classList.toggle('on', !on);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('search').hidden) closeSearch(); else if (!$('player').hidden) closePlayer(); } });

/* ---------- modes, favorites, search ---------- */
function setMode(mode) {
  state.mode = mode; store.set('lg.mode', mode); state.view = 'country';
  document.querySelectorAll('#modes button').forEach(b => { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-selected', b.dataset.mode === mode); });
  drawPoints(); renderSheet();
}
$('modes').addEventListener('click', e => { const b = e.target.closest('button[data-mode]'); if (b) setMode(b.dataset.mode); });
$('btnFav').addEventListener('click', async () => {
  state.metaResolved = Object.fromEntries(await Promise.all(Object.keys(MODES).map(async m => [m, await loadMeta(m).catch(() => ({}))])));
  state.view = 'favs'; sheet.classList.remove('short'); renderSheet();
});

let qTimer = 0, qIndex = new Map();
function closeSearch() { $('search').hidden = true; }
$('btnSearch').addEventListener('click', () => {
  $('search').hidden = false; $('q').focus(); $('q').placeholder = `Search ${MODES[state.mode].label} by name or country`;
  runSearch();
});
$('qClose').addEventListener('click', closeSearch);
$('q').addEventListener('input', () => { clearTimeout(qTimer); qTimer = setTimeout(runSearch, 180); });
async function runSearch() {
  const mode = state.mode, q = $('q').value.trim().toLowerCase();
  const info = $('qInfo'), list = $('qList');
  const meta = await loadMeta(mode);
  if (!q) { info.textContent = `Type a channel name or a country. ${MODES[mode].label} only.`; list.innerHTML = ''; return; }
  info.textContent = 'Loading index…';
  let all;
  try { all = await loadAll(mode, n => { info.textContent = `Loading index… ${(n / 1048576).toFixed(1)} MB`; }); }
  catch { info.textContent = "Couldn't load the search index. Check your connection."; return; }
  if (q !== $('q').value.trim().toLowerCase()) return;
  const ccs = new Set(Object.entries(meta).filter(([, m]) => `${m.country} ${m.capital}`.toLowerCase().includes(q)).map(([c]) => c));
  const hits = all.filter(i => i.name.toLowerCase().includes(q) || ccs.has(cc2(i.country)));
  info.textContent = hits.length > 100 ? `Showing 100 of ${hits.length.toLocaleString('en-US')}` : `${hits.length} found`;
  qIndex = new Map(hits.slice(0, 100).map(i => [i.nanoid, i]));
  list.innerHTML = [...qIndex.values()].map(i => itemRow(i, mode, meta, { showCountry: true })).join('');
}
$('qList').addEventListener('click', e => {
  const li = e.target.closest('li[data-id]'); const it = li && qIndex.get(li.dataset.id);
  if (it) { closeSearch(); play(it, state.mode); }
});

/* ---------- boot ---------- */
async function boot() {
  document.querySelectorAll('#modes button').forEach(b => { b.classList.toggle('on', b.dataset.mode === state.mode); b.setAttribute('aria-selected', b.dataset.mode === state.mode); });
  state.caps = await fetch('capitals.json').then(r => r.json()).catch(() => ({}));
  try { initGlobe(); } catch (e) { $('loading').textContent = 'This device could not start the 3D globe. The list still works.'; }
  $('loading').hidden = !!world;
  let meta;
  try { meta = await loadMeta(state.mode); }
  catch { body.innerHTML = `<p class="empty">Couldn't reach the channel data. Check your connection and reload.</p>`; return; }
  let cc = store.get('lg.cc', null);
  if (!meta[cc]) {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    cc = Object.keys(meta).find(c => meta[c].timeZone === tz && meta[c].channelCount) || 'FR';
  }
  select(cc, { fly: true });
  setInterval(() => { if (state.view === 'country' && $('player').hidden) renderCountry(); }, 60000);
}
boot();
}
