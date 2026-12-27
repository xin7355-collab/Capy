/* 真瀏覽器測試：npm run test:browser（會先建置，測的就是會上線的那一份）

   npm test 用的是假 DOM，看不到「字有沒有被截」「圓環多大」「能不能捲動」「離線打不打得開」，
   那些只有真的排版過才知道。找不到瀏覽器時會明講跳過，不會假裝有測過。
   想看畫面：SHOTS=資料夾 npm run test:browser */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { ROOT } from './harness.mjs';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); }
catch { console.log('⚠ 這台機器沒有 Playwright，瀏覽器測試整個跳過（不等於通過）'); process.exit(0); }

const SHOTS = process.env.SHOTS; if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const golden = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/golden.json'), 'utf8'));
const server = await preview({ root: ROOT, logLevel: 'error', preview: { port: 4179 } });
const URL0 = server.resolvedUrls.local[0], browser = await chromium.launch();
let bad = 0, total = 0;
const check = (name, ok, detail = '') => { total++; if (!ok) bad++; console.log(`${ok ? '✔' : '✘'} ${name}${detail === '' ? '' : '｜' + detail}`); };

/* 假時鐘暫停時，Playwright 內建的 waitForFunction 也會跟著停住，所以自己輪詢 */
const until = async (page, fn) => { for (let i = 0; i < 60; i++) { if (await page.evaluate(fn)) return true; await new Promise(r => setTimeout(r, 50)); } return false; };

/* 固定的豆況：跟配方基準同一組，語音才比得起來 */
const BEAN = { dose: 20, roast: 'light', process: 'washed', origin: 'africa', dripper: 'v60', tweak: 0 };
async function open({ w = 402, h = 812, store = {}, clock = false, ...opt } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, serviceWorkers: 'block', ...opt });
  const page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await page.addInitScript(st => {
    window.__said = [];
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: u => window.__said.push(u.text), cancel() {}, getVoices: () => [], addEventListener() {} } });
    for (const k in st) if (localStorage.getItem(k) === null) localStorage.setItem(k, st[k]);
  }, store);
  if (clock) await page.clock.install({ time: new Date('2026-12-27T08:00:00+08:00') });
  await page.goto(URL0);
  if (clock) await page.clock.pauseAt(new Date('2026-12-27T08:01:00+08:00'));
  const pick = o => page.evaluate(o => { showView('setup'); Object.assign(S, o); calc(); }, { ...BEAN, ...o });
  const start = async o => { await pick(o); await page.click('#goBrew'); await page.click('#pvStart'); await page.click('#playBtn'); await page.clock.runFor(5000); };
  const shot = async n => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, n + '.png') }); };
  return { ctx, page, errs, pick, start, shot, tip: () => page.$eval('#stage .ms-tip', e => e.getAttribute('transform')), kind: () => page.$eval('#stage', e => e.dataset.kind) };
}

/* ---- 版面：四種尺寸，加上你的手機從主畫面開啟（頂端多讓 30px） ----
   最後一欄是改版前的圓環直徑，新版不能更小 */
for (const [w, h, min, pad] of [[320, 568, 133], [375, 667, 221], [390, 844, 324], [402, 812, 329], [402, 812, 329, 30]]) {
  const { ctx, page, errs, shot } = await open({ w, h }), name = `${w}×${h}${pad ? '（主畫面模式）' : ''}`;
  if (pad) await page.addStyleTag({ content: `.btop{padding-top:${pad}px!important}` });      // Chromium 不吃 iPhone 專用的那段 @supports
  const r = await page.evaluate(BEAN => {
    const o = { ring: new Set(), cut: [], tag: [], hint: [], scroll: 0, out: 0, n: 0 };
    Object.assign(S, BEAN);
    for (const master of Object.keys(MASTERS)) for (const dose of [12, 20, 30, 40]) {
      S.master = master; S.dose = dose; calc(); $('goBrew').onclick(); $('pvStart').onclick();
      P.steps.forEach((s, i) => {
        for (const t of [s.start + .1, s.start + s.pourSec + .1]) {
          if (t >= s.end) continue;
          pausedAt = t; lastIdx = -1; loop(); o.n++;
          o.ring.add(+document.querySelector('.ring-bg').getBoundingClientRect().width.toFixed(1));
          const a = $('actText'), g = $('actTag'), c = $('circText'), b = $('brewPage'), who = `${master} ${dose}g「${s.action}」`;
          if (a.scrollWidth > a.clientWidth + 1 || a.scrollHeight > a.clientHeight + 2) o.cut.push(who);
          if (g.scrollWidth > g.clientWidth + 1 || g.getBoundingClientRect().right > $('actMeta').getBoundingClientRect().left) o.tag.push(who);
          if (c.scrollHeight > c.clientHeight + 2) o.hint.push(who + ' ' + c.textContent);
          if (b.scrollHeight > b.clientHeight + 1 || document.documentElement.scrollHeight > innerHeight + 1) o.scroll++;
          if ($('playBtn').getBoundingClientRect().bottom > innerHeight) o.out++;
        }
      });
      pausedAt = 0; showView('setup');
    }
    o.ring = [...o.ring]; o.wide = [];
    const wide = n => { if (document.documentElement.scrollWidth > innerWidth) o.wide.push(n); };
    ['這杯', '這包豆', '器材'].forEach((n, i) => { selTab(i); wide(n); });
    selTab(0); ['settings', 'preview', 'brew'].forEach(v => { showView(v); wide(v); }); showView('setup');
    return o;
  }, BEAN);
  check(`${name} 圓環大小固定，且不小於改版前的 ${min}px`, r.ring.length === 1 && r.ring[0] >= min, `${r.n} 個畫面都是 ${r.ring.join('/')}px`);
  check(`${name} 動作標題、段名、藍字都沒被截斷`, !r.cut.length && !r.tag.length && !r.hint.length, [...r.cut, ...r.tag, ...r.hint].slice(0, 3).join('；'));
  check(`${name} 導航頁不能捲動、按鈕在畫面內、每一頁都沒有超出左右`, !r.scroll && !r.out && !r.wide.length, r.wide.join('、'));
  await page.evaluate(() => { S.master = 'threepour'; S.dose = 20; calc(); $('goBrew').onclick(); $('pvStart').onclick(); pausedAt = 51; lastIdx = -1; loop(); });
  await shot(`brew-${w}x${h}${pad ? '-home' : ''}`);
  check(`${name} 沒有任何錯誤訊息`, !errs.length, errs[0] || ''); await ctx.close();
}

/* ---- 實際沖一杯：用使用者真的會按的按鈕，時間由瀏覽器的假時鐘推進 ---- */
{
  const { ctx, page, errs, start, tip, kind, shot } = await open({ clock: true });
  await start({ master: 'threepour' }); await page.clock.runFor(3000);
  const a = await tip(); await page.clock.runFor(500); const b = await tip();
  check('沖煮中圓點會動', a !== b, `${a} → ${b}`);
  await page.click('#playBtn'); const c = await tip(); await page.clock.runFor(30000);
  check('暫停 30 秒，圓點停在原地', c === await tip()); await page.click('#playBtn'); await page.clock.runFor(1000);
  check('繼續之後圓點接著動', c !== await tip()); await page.clock.runFor(10000);
  check('水倒完就停手', await kind() === 'wait' && /停手/.test(await page.textContent('#circText')), await page.textContent('#circText')); await shot('brew-wait');
  const cdp = await ctx.newCDPSession(page), touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p.map(([x, y], id) => ({ x, y, id })) });
  const zoom = () => page.$eval('#brewPage', e => e.style.transform);
  await touch('touchStart', [[150, 300], [250, 300]]); await touch('touchMove', [[110, 300], [290, 300]]); await page.clock.runFor(50); const z = await zoom();
  await touch('touchEnd', []); await page.clock.runFor(500);   // 放手後 0.4 秒內 App 會擋掉點擊，避免誤觸
  check('兩指撐開會放大，放手就復原', /scale\(1\.[1-9]/.test(z) && !(await zoom()), z);
  await page.click('#backBtn'); check('離開導航頁，動畫與計時都停', await until(page, () => curView === 'preview') && await page.evaluate(() => !running && !animRaf));

  await page.evaluate(() => { window.__said.length = 0; }); await page.click('#pvStart'); await page.click('#playBtn'); await page.clock.runFor(5000 + 190_000);
  const want = golden.sound.threepour.say.map(i => golden.texts[i]), said = await page.evaluate(() => window.__said);
  check('整杯唸出來的句子跟改版前一字不差', JSON.stringify(said) === JSON.stringify(want), said.length + ' 句');
  check('沖完跳出評鑑，動畫停止', await page.isVisible('#finishBox') && await kind() === 'done' && await page.evaluate(() => !animRaf)); await shot('finish');
  await page.click('#verdictRow [data-v="sour"]'); await page.click('#bodyRow [data-b="ok"]'); await page.click('#stars [data-v="4"]'); await page.click('#saveLog'); await page.clock.runFor(500);
  const log = await page.evaluate(() => loadLogs()); check('日誌存了一筆，總秒數正確', log.length === 1 && log[0].secs === 188 && log[0].verdict === 'sour', JSON.stringify([log[0]?.secs, log[0]?.verdict]));
  check('回到首頁，看得到下一杯的調整建議', await page.isVisible('#calibBox')); check('整個過程沒有任何錯誤訊息', !errs.length, errs[0] || ''); await ctx.close();
}

/* ---- 設定頁：一爆後升幾度、舊的自訂手法 ---- */
{
  const OLD = [{ id: 'u1', name: '我的三段', ratio: 15, temp: 92, grind: null, steps: [{ action: '悶蒸', dur: 30, pct: 15, pour: true }, { action: '繞小圈注水', dur: 40, pct: 100, pour: true }, { action: '等待濾乾', dur: 45, pct: 100, pour: false }] }, { id: 'b1', name: '壞掉的' }];
  const { ctx, page, errs, shot } = await open({ store: { dripmatrix_custom_v1: JSON.stringify(OLD) } });
  await page.click('#tabBean'); await page.fill('#roastRise', '10.6');
  check('填 10.6 → 淺焙', await page.inputValue('#roast') === 'light', await page.textContent('#riseHint')); await shot('bean');
  await page.selectOption('#roast', 'dark'); check('自己改焙度 → 那一格清空', await page.inputValue('#roastRise') === '');
  await page.click('#goSettings'); await page.click('summary:has-text("我的手法")'); check('壞掉的自訂手法不影響其他手法，也有說明', await page.isVisible('.cuse[data-id="u1"]') && /1 套手法的資料不完整/.test(await page.textContent('#customList'))); await shot('settings');
  await page.click('.cuse[data-id="u1"]'); await page.click('#goBrew'); await page.click('#pvStart');
  check('舊的自訂手法照常沖', await page.textContent('#actText') === '悶蒸' && await page.getAttribute('#stage', 'data-kind') === 'spin'); check('設定頁沒有任何錯誤訊息', !errs.length, errs[0] || ''); await ctx.close();
}

/* ---- 系統開了「減少動態效果」 ---- */
{
  const { ctx, page, errs, start, tip } = await open({ clock: true, reducedMotion: 'reduce' }); await start({ master: 'lance' }); await page.clock.runFor(2000);
  const a = await tip(); await page.clock.runFor(3000);
  check('減少動態效果：只給靜態路徑圖，沒有動畫迴圈', a === await tip() && await page.getAttribute('#stage', 'data-still') === '1' && await page.evaluate(() => !animRaf) && !errs.length); await ctx.close();
}

/* ---- 效能：處理器放慢 6 倍，模擬舊 iPhone ---- */
{
  const { ctx, page } = await open(); const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const r = await page.evaluate(BEAN => {
    Object.assign(S, BEAN, { master: 'slowspiral' }); calc(); $('goBrew').onclick(); $('pvStart').onclick(); const st = P.steps.findIndex(s => /第一段/.test(s.action)), n0 = document.querySelectorAll('#stage *').length, ms = [];
    for (let i = 0; i < 600; i++) { const t = performance.now(); brewStage.draw(P, P.steps[st].start + i / 60, {}); ms.push(performance.now() - t); }
    ms.sort((a, b) => a - b); return { avg: ms.reduce((a, b) => a + b) / ms.length, p95: ms[570], same: document.querySelectorAll('#stage *').length === n0 };
  }, BEAN);
  check('處理器放慢 6 倍，每格仍低於 4 毫秒，而且不增減任何元素', r.p95 < 4 && r.same, `平均 ${r.avg.toFixed(2)}、95% 在 ${r.p95.toFixed(2)} 毫秒內`); await ctx.close();
}

/* ---- PWA：裝起來之後斷網也要打得開 ---- */
{
  const { ctx, page } = await open({ serviceWorkers: 'allow' }); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await ctx.setOffline(true); await page.reload(); check('離線也打得開，配方照算', await page.evaluate(() => P.steps.length > 0 && !!navigator.serviceWorker.controller));
  const mf = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/manifest.webmanifest'), 'utf8')); check('可以加入主畫面（名稱、圖示、全螢幕）', mf.display === 'standalone' && mf.icons.length >= 2 && mf.name === 'DRIP MATRIX'); await ctx.close();
}

await browser.close(); await server.close();
console.log(bad ? `\n✘ ${total} 項裡有 ${bad} 項沒過` : `\n✔ ${total} 項全部通過`);
process.exit(bad ? 1 : 0);
