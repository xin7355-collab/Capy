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

/* ---- 動作面板的版面：每一種動作、每一個欄位都翻出來量 ---- */
for (const [w, h] of [[320, 568], [375, 667], [390, 844], [402, 812]]) {
  const { ctx, page, errs, pick, shot } = await open({ w, h }); await pick({ master: 'hoffmann' }); await page.click('#goBrew');
  const r = await page.evaluate(() => {
    const o = { n: 0, wide: [], clip: [], low: [], see: [] }, pen = document.createElement('canvas').getContext('2d'), box = $('motionSheet');
    $('pvDemo').open = true; $('moAdvBox').open = true;
    if (document.documentElement.scrollWidth > innerWidth) o.wide.push('流程頁');
    P.steps.forEach((s, i) => {
      editStep(i);
      for (const type of Object.keys(MODELS).filter(k => fitsStep({ type: k }, ed.T))) for (const flow of ed.T ? ['steady', 'pulse'] : ['steady']) {
        edSet('type', type); if (flow !== 'steady') edSet('flow', flow); if (ed.T) edSet('aft', 'swirl'); o.n++; const who = `${MODELS[type].name}／${flow}`;
        if (box.scrollWidth > box.clientWidth) o.wide.push(who);
        if (getComputedStyle(box).backgroundColor !== getComputedStyle(document.body).backgroundColor && !/^rgb\(/.test(getComputedStyle(box).backgroundColor)) o.see.push(who);
        box.querySelectorAll('select').forEach(e => {
          const c = getComputedStyle(e), room = e.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight); pen.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
          if (e.getBoundingClientRect().height < 40) o.low.push(e.dataset.f || e.id);
          for (const p of e.options) if (pen.measureText(p.text).width > room + 1) o.clip.push(`${p.text}（${Math.round(pen.measureText(p.text).width)}/${Math.round(room)}）`);
        });
      }
      hideMotion();
    });
    return o;
  });
  check(`${w}×${h} 動作面板：不超出左右、選項沒被截、按得到、不透出底下的字`, !r.wide.length && !r.clip.length && !r.low.length && !r.see.length && !errs.length, [`${r.n} 種組合`, ...new Set([...r.wide, ...r.clip, ...r.low, ...r.see]), ...errs].slice(0, 5).join('；'));
  await page.evaluate(() => { showView('preview'); $('pvDemo').open = false; }); await shot(`preview-${w}x${h}`); await ctx.close();
}

/* ---- 真的動手改一段：選單、儲存、左滑、重新整理、沖煮 ---- */
{
  const { ctx, page, errs, pick, start, shot } = await open({ clock: true }), row = i => page.textContent(`#pvSteps [data-i="${i}"] .mv`), gone = () => until(page, () => !ed);
  await pick({ master: 'threepour' }); const recipe = () => page.evaluate(() => JSON.stringify([P.steps, P.temp, P.total, P.plan])), was = await recipe();
  await page.click('#goBrew'); await page.click('#pvSteps [data-i="2"]'); check('點流程表的一段，打開那一段的面板', await page.isVisible('#motionSheet') && await page.textContent('#moTitle') === '第一刀，由內向外螺旋');
  await page.selectOption('#moMain [data-f="type"]', 'circle_large'); await page.focus('#moMain [data-f="sec"]'); await page.selectOption('#moMain [data-f="sec"]', '8');
  check('換一個選項，焦點還留在原本那一格', await page.evaluate(() => document.activeElement.dataset.f) === 'sec'); await page.clock.runFor(900); await shot('panel');
  await page.click('#moSave'); await gone();
  check('存好回到流程表，那一段換成新的動作', /大圈.*約 8 秒\/圈.*你設定的/.test(await row(2)) && await page.evaluate(() => curView) === 'preview', await row(2));
  check('焦點回到剛才那一段', await page.evaluate(() => document.activeElement.dataset.i) === '2');
  check('配方一個數字都沒變', was === await recipe());
  await page.click('#pvSteps [data-i="4"]'); await page.selectOption('#moMain [data-f="type"]', 'drip'); await page.goBack(); await gone();
  check('從左緣滑回來：只收掉面板，沒存的不會偷偷存', await page.evaluate(() => curView) === 'preview' && /^小圈/.test(await row(4)) && /沒有儲存/.test(await page.textContent('#toast')));
  await page.reload(); await page.clock.runFor(100); await start({ master: 'threepour' }); await page.clock.runFor(46_000);
  check('重新整理後還在，沖煮時照改過的繞', /繞大圈/.test(await page.textContent('#circText')) && /約 8 秒/.test(await page.textContent('#actMeta')), await page.textContent('#circText')); await shot('brew-own');

  /* 沖完存進日誌，再把那一段恢復；重現那一杯要先問 */
  await page.clock.runFor(150_000); await page.click('#verdictRow [data-v="good"]'); await page.click('#stars [data-v="4"]'); await page.click('#saveLog'); await page.clock.runFor(500);
  await page.click('#goBrew'); await page.click('#pvSteps [data-i="2"]'); await page.selectOption('#moMore', 'reset'); await gone(); check('恢復這一段，回到自動配對', /出去再回來.*配方寫明/.test(await row(2)), await row(2));
  const asked = []; let answer = false; page.on('dialog', d => { asked.push(d.message()); answer ? d.accept() : d.dismiss(); });
  const recall = async yes => { answer = yes; await page.evaluate(() => { showView('settings'); document.querySelectorAll('#settingsPage details').forEach(d => { d.open = true; }); }); await page.click('#settingsPage .recall[data-i="0"]'); return page.evaluate(() => P.motions[2].m.type); };
  check('重現日誌：先問，按取消就不動', await recall(false) === 'spiral_inout' && asked.length === 1 && /動作設定跟現在不同/.test(asked[0])); check('重現日誌：同意才換回當時的動作', await recall(true) === 'circle_large' && asked.length === 2);
  check('改動作的整個過程沒有任何錯誤訊息', !errs.length, errs[0] || ''); await ctx.close();
}

/* ---- 示範播放 ---- */
{
  const { ctx, page, errs, pick, shot } = await open({ clock: true }); await pick({ master: 'threepour' }); await page.click('#goBrew'); await page.click('#pvDemo summary'); await page.clock.runFor(200);
  const tip = () => page.$eval('#demoStage .ms-tip', e => e.getAttribute('transform')), a = await tip(); await page.clock.runFor(1500); check('展開示範就開始播', a !== await tip()); await shot('demo');
  const names = new Set(); for (let i = 0; i < 80 && await page.evaluate(() => demo.on); i++) { await page.clock.runFor(1000); names.add((await page.textContent('#demoName')).slice(0, 3)); }
  check('示範六段都演完就停，不計時、不出聲、不寫日誌', names.size === 6 && await page.evaluate(() => !animRaf && !running && elapsed() === 0 && !window.__said.length && !loadLogs().length), [...names].join(' '));
  await page.click('#demoPlay'); await page.clock.runFor(500); await page.click('#pvStart'); check('示範到一半按開始沖煮，示範就停', await page.evaluate(() => !demo.on && curView === 'brew')); check('示範沒有任何錯誤訊息', !errs.length, errs[0] || ''); await ctx.close();
}

/* ---- 設定頁的兩個下拉、自訂手法編輯器裡的動作 ---- */
{
  const { ctx, page, errs, start, shot } = await open({ clock: true }); await page.click('#goSettings'); await page.selectOption('#moPace', 'slow'); await page.selectOption('#moAnim', 'still'); await shot('settings-motion');
  await page.reload(); await page.clock.runFor(100); await start({ master: 'threepour' }); await page.clock.runFor(2000);
  check('設定「靜止」「慢一點」：重開還記得，沖煮時沒有動畫迴圈', await page.evaluate(() => !animRaf) && await page.getAttribute('#stage', 'data-still') === '1' && /約 4.5 秒/.test(await page.textContent('#actMeta')), await page.textContent('#actMeta'));
  await page.evaluate(() => { showView('settings'); }); await page.selectOption('#moAnim', 'full'); await page.selectOption('#moPace', 'std'); await page.click('summary:has-text("我的手法")'); await page.click('#cloneCustom'); await page.click('#stepRows .step-row:nth-child(3) .s-mo');
  await page.selectOption('#moMain [data-f="type"]', 'circle_fixed'); await page.click('#moSave'); await until(page, () => !ed); check('自訂手法編輯器：改完回到同一列', await page.textContent('#stepRows .step-row:nth-child(3) .s-mo') === '動作：固定半徑 ▸' && await page.evaluate(() => curView) === 'settings'); await shot('custom-editor');
  await page.click('#saveCustom'); check('存成新手法並套用', await page.evaluate(() => /^c:/.test(S.master) && P.motions[2].m.type === 'circle_fixed' && P.motions[4].m.type === 'circle_small')); check('設定與編輯器沒有任何錯誤訊息', !errs.length, errs[0] || ''); await ctx.close();
}

/* ---- 儲存的動作壞掉 ---- */
{
  const { ctx, page, errs, pick } = await open({ store: { dripmatrix_motion_v2: '{"version":2,"masters":{"threepour":{"第一刀":{"version":2,"type":"沒這種"}}}}' } }); await pick({ master: 'threepour' }); await page.click('#goBrew');
  check('動作資料壞掉：照樣能沖，並講是第幾段', /第 3 段/.test(await page.textContent('#pvMoNote')) && await page.isVisible('#pvMoNote') && !errs.length, await page.textContent('#pvMoNote')); await ctx.close();
}

/* ---- 存檔壞掉：在真的瀏覽器裡也要打得開（選單吃到不存在的值會變空白、選擇器會語法錯誤，假 DOM 看不到） ---- */
{
  const { ctx, page, errs } = await open(), dead = []; let n = 0;
  const base = { dose: 20, roast: 'med-light', process: 'washed', origin: 'africa', dripper: 'v60', tweak: 0, grinder: { name: 'C40', min: 18, max: 30 }, roastDate: '2026-12-01', roastRise: 15, latteStrength: '7', milkRatio: '1.5', icePct: '0.40' };
  const trial = async (key, raw, why) => {
    n++; errs.length = 0; await page.evaluate(([k, v]) => { localStorage.clear(); localStorage.setItem(k, v); }, [key, raw]); await page.reload();
    const ok = await page.evaluate(() => { try { return [P.temp, P.total, P.ratio, P.plan].every(x => Number.isFinite(x) && x > 0) && !!ROASTS[S.roast] && ['roast', 'process', 'origin', 'dripper', 'master', 'latteStrength', 'milkRatio', 'icePct'].every(i => $(i).value) && !/NaN|undefined|\[object/.test(document.body.innerText); } catch { return false; } });
    if (!ok || errs.length) dead.push(`${why}${errs[0] ? ' ' + errs[0] : ''}`);
  };
  for (const [k, master] of [['roast', 'threepour'], ['process', 'threepour'], ['dripper', 'threepour'], ['master', ''], ['dose', 'threepour'], ['grinder', 'threepour'], ['roastDate', 'threepour'], ['latteStrength', 'latte'], ['icePct', 'iced']])
    for (const v of [null, -1, 'x', 'a"]b', {}, [1]]) await trial('pourmaster_setting_v1', JSON.stringify({ ...base, master, [k]: v }), `${k}=${JSON.stringify(v)}`);
  for (const raw of ['{', '{}', '[null]', '[{"rating":-1}]', '[{"rating":1e9,"cfg":5}]']) await trial('pourmaster_logs_v1', raw, '日誌=' + raw);
  check('設定或日誌壞掉，App 照樣打得開，選單不會變空白', !dead.length, dead.slice(0, 3).join('；') || `${n} 種壞法`); await ctx.close();
}

/* ---- Safari 裡按重新整理再往回滑 ---- */
{
  const { ctx, page, errs } = await open(); await page.click('#goBrew'); await page.click('#pvSteps [data-i="0"]'); await page.reload(); await page.goBack(); await page.waitForFunction(() => curView === 'preview');
  check('面板開著時重新整理再往回滑，流程頁不會是空的', await page.evaluate(() => $('pvSteps').children.length === P.steps.length) && !errs.length); await ctx.close();
}

/* ---- 退出後改了豆量，再往前滑回導航頁 ---- */
{
  const { ctx, page, errs } = await open(); await page.click('#goBrew'); await page.click('#pvStart'); await page.click('#backBtn'); await page.waitForFunction(() => curView === 'preview');
  await page.click('#pvBack'); await page.waitForFunction(() => curView === 'setup'); await page.evaluate(() => { S.dose = 30; syncDoseChips(); calc(); });
  await page.goForward(); await page.waitForFunction(() => curView === 'preview'); await page.goForward(); await page.waitForFunction(() => curView === 'brew');
  const r = await page.evaluate(() => ({ sub: $('bwSub').textContent, want: `30g · 1:${P.ratio} · ${P.total}g`, goal: $('stepGoal').textContent, btn: $('playBtn').textContent }));
  check('退出改了豆量再往前滑，導航頁頂端與段落目標都是新的', r.sub.startsWith(r.want) && r.goal.includes('90') && r.btn === '開始' && !errs.length, r.sub + '｜' + r.goal); await ctx.close();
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
