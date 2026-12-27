/* 不開瀏覽器就能跑 index.html 的測試骨架。

   為什麼不拆模組：專案規定維持單檔，所以測試直接把 index.html 的 <script>
   整段抓出來，放進 node:vm 裡執行，外面包一層假的 DOM、時鐘、儲存與語音。
   這樣測到的就是使用者手上那一份程式，不是另外抄出來的副本。

   時間全部由 Clock 控制：一杯三分半的沖煮，測試裡幾毫秒就跑完，
   而且暫停、背景、換段都能精準停在想看的那一刻。 */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = process.env.INDEX_HTML || path.join(ROOT, 'index.html');

export function readIndex() { return fs.readFileSync(INDEX, 'utf8'); }
export function scriptOf(html) {
  const a = html.lastIndexOf('<script>'), b = html.lastIndexOf('</script>');
  if (a < 0 || b < a) throw new Error('index.html 裡找不到主程式 <script>');
  return html.slice(a + 8, b);
}

/* ---- 時鐘：setTimeout / setInterval / requestAnimationFrame / Date 全走這裡 ---- */
export class Clock {
  constructor(now = Date.parse('2026-12-27T08:00:00+08:00')) {
    this.now = now; this.seq = 0; this.timers = new Map(); this.frames = new Map();
    this.frameLog = [];      // 每一格實際執行了幾個 rAF 回呼，用來抓「多個迴圈同時在跑」
  }
  setTimeout(fn, ms = 0) { const id = ++this.seq; this.timers.set(id, { fn, at: this.now + Math.max(0, ms) }); return id; }
  setInterval(fn, ms = 0) { const id = ++this.seq; this.timers.set(id, { fn, at: this.now + ms, every: Math.max(1, ms) }); return id; }
  clear(id) { this.timers.delete(id); }
  raf(fn) { const id = ++this.seq; this.frames.set(id, fn); return id; }
  cancelRaf(id) { this.frames.delete(id); }
  /* 只推進計時器，不畫格：模擬 App 在背景（rAF 會被系統停掉） */
  tick(ms) {
    const end = this.now + ms;
    for (;;) {
      let next = null, id = null;
      for (const [k, t] of this.timers) if (t.at <= end && (!next || t.at < next.at)) { next = t; id = k; }
      if (!next) break;
      this.now = Math.max(this.now, next.at);
      if (next.every) next.at += next.every; else this.timers.delete(id);
      next.fn();
    }
    this.now = end;
  }
  frame(dt = 1000 / 60) {
    this.tick(dt);
    const batch = [...this.frames]; this.frames.clear();
    this.frameLog.push(batch.length);
    for (const [, fn] of batch) fn(this.now);
  }
  run(ms, dt = 1000 / 60) { const end = this.now + ms; while (this.now < end - 0.001) this.frame(Math.min(dt, end - this.now)); }
}

/* ---- 假 DOM：只做 App 真的用到的部分 ---- */
class FakeClassList {
  constructor(el) { this.el = el; this.set = new Set(); }
  add(...c) { c.forEach(x => this.set.add(x)); }
  remove(...c) { c.forEach(x => this.set.delete(x)); }
  contains(c) { return this.set.has(c); }
  toggle(c, force) { const on = force === undefined ? !this.set.has(c) : !!force; on ? this.set.add(c) : this.set.delete(c); return on; }
  toString() { return [...this.set].join(' '); }
}
const unesc = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
export class FakeEl {
  constructor(tag = 'div', id = '') {
    this.tagName = tag.toUpperCase(); this.id = id; this.attrs = {}; this.dataset = {}; this.children = []; this.kids = {};
    this.style = { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } };
    this.classList = new FakeClassList(this); this.listeners = {};
    this.value = ''; this.checked = false; this.disabled = false; this.open = false; this.textContent = ''; this._html = '';
    this.clientWidth = 300; this.scrollWidth = 0; this.clientHeight = 20; this.scrollHeight = 0; this.parentNode = null;
  }
  get className() { return this.classList.toString(); }
  set className(v) { this.classList.set = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = String(v); this.children = []; this.kids = {}; }
  insertAdjacentHTML(_, h) { this._html += h; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = v; }
  setAttributeNS(_, k, v) { this.setAttribute(k, v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  hasAttribute(k) { return k in this.attrs; }
  removeAttribute(k) { delete this.attrs[k]; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  append(...c) { c.forEach(x => this.appendChild(x)); }
  remove() { if (this.parentNode) { this.parentNode.children = this.parentNode.children.filter(x => x !== this); this.parentNode = null; } }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  dispatch(type, extra = {}) {
    const e = { type, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...extra };
    if (typeof this['on' + type] === 'function') this['on' + type](e);
    (this.listeners[type] || []).forEach(fn => fn(e));
  }
  click() { this.dispatch('click'); }
  /* 只認得 App 用到的三種寫法：option[value="x"]、.class、tag。
     從 innerHTML 撈出 value / checked，讓編輯器那種「先塞 HTML 再讀欄位」的寫法也測得到。 */
  querySelector(sel) {
    const opt = sel.match(/^option\[value="(.*)"\]$/);
    if (opt) return this._html.includes(`value="${opt[1]}"`) ? new FakeEl('option') : null;
    if (!this.kids[sel]) {
      const k = new FakeEl('i'); const cls = sel.match(/\.([\w-]+)$/);
      if (cls) {
        const m = this._html.match(new RegExp(`<[^>]*class="[^"]*(?<![\\w-])${cls[1]}(?![\\w-])[^"]*"[^>]*>`));
        if (!m && this._html) return null;
        if (m) { const v = m[0].match(/\bvalue="([^"]*)"/); if (v) k.value = unesc(v[1]); k.checked = /\schecked\b/.test(m[0]); }
      }
      k.parentNode = this; this.kids[sel] = k;
    }
    return this.kids[sel];
  }
  querySelectorAll() { return []; }
  closest(sel) { const c = sel.replace(/^\./, ''); let n = this; while (n) { if (n.classList.contains(c)) return n; n = n.parentNode; } return null; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 300, bottom: 300, width: 300, height: 300 }; }
  scrollIntoView() {} focus() {} blur() {}
}

/* 可以故意弄壞的 localStorage */
export class FakeStorage {
  constructor(init = {}) { this.m = new Map(Object.entries(init)); this.failWrite = false; this.failRead = false; this.writes = []; }
  getItem(k) { if (this.failRead) throw new Error('SecurityError'); return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { if (this.failWrite) throw new Error('QuotaExceededError'); this.writes.push(k); this.m.set(k, String(v)); }
  removeItem(k) { this.writes.push('-' + k); this.m.delete(k); }
}

/* 選單與輸入框的預設值直接從 HTML 讀，不在測試裡另外抄一份 */
function initialValues(html) {
  const v = {};
  for (const m of html.matchAll(/<select id="(\w+)"[^>]*>([\s\S]*?)<\/select>/g)) {
    const s = m[2].match(/<option value="([^"]*)"[^>]*\sselected/) || m[2].match(/<option value="([^"]*)"/);
    v[m[1]] = s ? s[1] : '';
  }
  for (const m of html.matchAll(/<input[^>]*\sid="(\w+)"[^>]*>/g)) { const s = m[0].match(/\svalue="([^"]*)"/); if (s) v[m[1]] = s[1]; }
  return v;
}

/* 載入 App。expose 是要從程式內部拿出來的名字；帶 set: 前綴的另外給寫入權。 */
export function loadApp({ storage = {}, expose = [], reducedMotion = false, clock = new Clock(), confirmAnswer = false } = {}) {
  const html = readIndex(), init = initialValues(html), els = {};
  const spoken = [], beeps = [], buzzes = [], toasts = [], confirms = [];
  const ls = storage instanceof FakeStorage ? storage : new FakeStorage(storage);
  const docL = {}, winL = {};
  const byId = id => { if (!els[id]) { els[id] = new FakeEl('div', id); if (id in init) els[id].value = init[id]; } return els[id]; };
  const document = {
    visibilityState: 'visible', getElementById: byId,
    querySelector: s => byId('q:' + s), querySelectorAll: () => [],
    createElement: t => new FakeEl(t), createElementNS: (_, t) => new FakeEl(t),
    addEventListener: (t, fn) => (docL[t] = docL[t] || []).push(fn), body: new FakeEl('body'), documentElement: new FakeEl('html'),
  };
  class FakeDate extends Date { constructor(...a) { a.length ? super(...a) : super(clock.now); } static now() { return clock.now; } }
  class Osc { constructor() { this.frequency = { value: 0 }; } connect(n) { return n; } start() { beeps.push(this.frequency.value); } stop() {} }
  const reduce = { matches: reducedMotion, addEventListener(_, fn) { reduce.fn = fn; }, addListener(fn) { reduce.fn = fn; } };
  const ctx = {
    document, console, Math, JSON, Date: FakeDate,
    setTimeout: (f, m) => clock.setTimeout(f, m), setInterval: (f, m) => clock.setInterval(f, m),
    clearTimeout: i => clock.clear(i), clearInterval: i => clock.clear(i),
    requestAnimationFrame: f => clock.raf(f), cancelAnimationFrame: i => clock.cancelRaf(i),
    performance: { now: () => clock.now }, localStorage: ls, sessionStorage: new FakeStorage(),
    navigator: { userAgent: 'test', vibrate: p => { buzzes.push(p); return true; } },
    speechSynthesis: { speak: u => spoken.push(u.text), cancel() {}, getVoices: () => [{ name: '美嘉', lang: 'zh-TW' }], addEventListener() {} },
    SpeechSynthesisUtterance: class { constructor(t) { this.text = t; } },
    AudioContext: class { constructor() { this.currentTime = 0; this.destination = {}; } createOscillator() { return new Osc(); } createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect(n) { return n; } }; } },
    location: { reload() {} },
    /* 真的會前後移動的瀏覽紀錄：跟瀏覽器一樣是非同步的，要推進時鐘才會收到 popstate */
    history: { list: [null], i: 0, replaceState(s) { this.list[this.i] = s; }, pushState(s) { this.list.length = this.i + 1; this.list.push(s); this.i++; },
      go(n) { if (!this.list.hasOwnProperty(this.i + n)) return; const state = this.list[this.i += n]; clock.setTimeout(() => (winL.popstate || []).forEach(f => f({ type: 'popstate', state })), 0); },
      back() { this.go(-1); }, forward() { this.go(1); } },
    fetch: () => Promise.reject(new Error('offline')), confirm: m => { confirms.push(m); return ctx.confirmAnswer; }, prompt: () => null, confirmAnswer,
    addEventListener: (t, fn) => (winL[t] = winL[t] || []).push(fn), scrollTo() {}, innerWidth: 402, innerHeight: 812, devicePixelRatio: 3,
    getComputedStyle: () => ({ fontSize: '16px' }),
    matchMedia: q => /reduced-motion/.test(q) ? reduce : { matches: false, addEventListener() {}, addListener() {} },
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  const names = ['S', 'MASTERS', 'MX', 'calc', 'loop', 'P', 'elapsed', 'running', ...expose];
  const uniq = [...new Set(names.map(n => n.replace(/^set:/, '')))], writable = new Set(names.filter(n => n.startsWith('set:')).map(n => n.slice(4)));
  /* typeof 防呆：同一份骨架要能載入改版前後的 index.html，名字不存在就給 undefined */
  const acc = uniq.map(n => `get ${n}(){return typeof ${n}==='undefined'?undefined:${n}}` + (writable.has(n) ? `,set ${n}(v){${n}=v}` : '')).join(',');
  vm.runInContext(scriptOf(html) + `\n;globalThis.__T={${acc}};`, ctx, { filename: 'index.html' });
  const T = ctx.__T;
  const app = {
    T, ctx, clock, ls, $: byId, spoken, beeps, buzzes, toasts, confirms,
    /* 直接設定參數並重算：沒給的欄位回到固定的起點，測試之間才不會互相影響 */
    setup(o = {}) {
      Object.assign(T.S, { dose: 20, roast: 'light', process: 'washed', origin: 'africa', dripper: 'v60', master: 'threepour', tweak: 0,
        ratioOverride: null, grinder: null, preRoom: false, grindAdj: 0, tempAdj: 0, grindAdjFor: null, roastRise: null }, o);
      T.calc(); return T.P;
    },
    click: id => byId(id).click(),
    /* 目前畫面上所有的字，用來抓 NaN、undefined 這種漏出來的怪字 */
    screen: () => Object.values(els).map(e => e.innerHTML + e.textContent).join('｜'),
    visibility(v) { document.visibilityState = v; (docL.visibilitychange || []).forEach(f => f({ type: 'visibilitychange' })); },
    window(type, e = {}) { (winL[type] || []).forEach(f => f({ type, ...e })); },
    document(type, e) { (docL[type] || []).forEach(f => f({ type, preventDefault() {}, stopPropagation() {}, ...e })); },
    setReduced(v) { reduce.matches = v; if (reduce.fn) reduce.fn({ matches: v }); },
    /* 走使用者真正的路徑開始沖煮：預覽頁 → 開始 → 5 秒倒數 */
    startBrew() { byId('goBrew').click(); byId('pvStart').click(); byId('playBtn').click(); clock.run(5000); },
  };
  return app;
}
