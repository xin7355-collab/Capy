/* 動作引擎沒打算改到的功能：確認它們還是原來的樣子。
   配方、語音、震動、嗶聲的逐句比對在 recipe.test.mjs；這裡測開關、日誌、評鑑與升級。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadApp, FakeEl } from './harness.mjs';

const SET = 'pourmaster_setting_v1', LOG = 'pourmaster_logs_v1', CUS = 'dripmatrix_custom_v1', PRE = 'dripmatrix_pref_v1', VOI = 'dripmatrix_voice_v1';
const golden = JSON.parse(fs.readFileSync(new URL('./golden.json', import.meta.url), 'utf8')).sound.threepour;
const NAMES = ['loadLogs', 'loadCustoms', 'curView', 'demo', 'animRaf'];
const open = (opt = {}) => { const a = loadApp({ expose: NAMES, ...opt }); a.setup({ master: 'threepour' }); return a; };
const whole = a => { a.spoken.length = a.beeps.length = a.buzzes.length = 0; a.startBrew(); a.clock.run(a.T.P.plan * 1000 + 1000); };
const mini = (a, cls, i) => { const b = new FakeEl('button'); b.className = 'btn-mini ' + cls; b.dataset.i = String(i); a.document('click', { target: b }); };

test('關掉語音：一句都不唸，震動與嗶聲照舊；下次開 App 還是關的', () => {
  const a = open(); a.click('tglVoice'); whole(a); assert.equal(a.spoken.length, 0); assert.deepEqual(a.beeps, golden.beep); assert.deepEqual(JSON.parse(JSON.stringify(a.buzzes)), golden.buzz);
  const b = open({ storage: { [PRE]: a.ls.getItem(PRE) } }); whole(b); assert.equal(b.spoken.length, 0);
});

test('關掉震動：不震，語音照唸', () => { const a = open(); a.click('tglBuzz'); a.buzzes.length = 0; whole(a); assert.equal(a.buzzes.length, 0); assert.equal(a.spoken.length, golden.say.length); });

test('螢幕恆亮：開始沖才要求，離開就放掉；沒開就不要求', async () => {
  for (const on of [true, false]) {
    const a = open(); let ask = 0, rel = 0; a.ctx.navigator.wakeLock = { request: async () => { ask++; return { release() { rel++; } }; } };
    if (on) a.click('tglWake'); await null; await null; ask = 0; a.startBrew(); await null; await null; assert.equal(ask > 0, on); a.click('backBtn'); a.clock.tick(1); assert.equal(rel > 0, on);
  }
});

test('評鑑與日誌：存、改名、刪除、下一杯的調整建議', () => {
  const a = open(); whole(a);
  a.$('verdictRow').dispatch('click', { target: Object.assign(new FakeEl(), { dataset: { v: 'sour' } }) }); a.$('bodyRow').dispatch('click', { target: Object.assign(new FakeEl(), { dataset: { b: 'thin' } }) }); a.$('stars').dispatch('click', { target: Object.assign(new FakeEl(), { dataset: { v: '4' } }) });
  assert.match(a.$('fsAdjust').innerHTML, /典型萃取不足.*研磨調細 1 格/s); a.$('brewName').value = '早上那杯'; a.click('saveLog');
  let [l] = a.T.loadLogs(); assert.deepEqual([l.name, l.rating, l.verdict, l.body, l.secs, l.plan], ['早上那杯', 4, 'sour', 'thin', 188, 188]); assert.match(a.$('calibBox').innerHTML, /依上一杯校準/); assert.match(a.$('logList').innerHTML, /早上那杯.*★★★★/s);
  a.ctx.prompt = () => '改過的名字'; mini(a, 'rename', 0); assert.equal(a.T.loadLogs()[0].name, '改過的名字');
  a.ctx.confirmAnswer = false; mini(a, 'del', 0); assert.equal(a.T.loadLogs().length, 1); a.ctx.confirmAnswer = true; mini(a, 'del', 0); assert.equal(a.T.loadLogs().length, 0);
});

/* 舊版存下來的五個鍵，照當時的格式寫一份 */
test('從舊版升級：設定、日誌、自訂手法、偏好、嗓音都沿用，原始資料一個字都不改', () => {
  const steps = [{ action: '悶蒸', dur: 30, pct: 15, pour: true }, { action: '繞小圈注水', dur: 40, pct: 100, pour: true }, { action: '等待濾乾', dur: 45, pct: 100, pour: false }];
  const cfg = { dose: 18, roast: 'med-dark', process: 'natural', origin: 'central', dripper: 'v60', master: 'c:u1', tweak: 1, ratioOverride: null, grinder: null, preRoom: false, grindAdj: -1, tempAdj: 0, grindAdjFor: null, latteStrength: '7', milkRatio: '1.5', icePct: '0.40' };
  const old = { [SET]: JSON.stringify(cfg), [LOG]: JSON.stringify([{ date: '12/20 08:10', roast: '中深焙', master: '三刀流', temp: 88, total: 270, rating: 5, cfg: { ...cfg, master: 'threepour' } }]), [CUS]: JSON.stringify([{ id: 'u1', name: '我的三段', ratio: 15, temp: 92, grind: null, steps }]), [PRE]: JSON.stringify({ buzz: true, wake: false, zhint: true, voice: true }), [VOI]: '美嘉' };
  const a = loadApp({ expose: NAMES, storage: { ...old } }); assert.deepEqual([a.T.S.dose, a.T.S.roast, a.T.S.master, a.T.S.tweak, a.T.S.grindAdj, a.T.P.ratio, a.T.P.temp], [18, 'med-dark', 'c:u1', 1, -1, 15, 92]);
  a.click('goBrew'); a.$('pvDemo').open = true; a.$('pvDemo').dispatch('toggle'); a.clock.run(3000); a.startBrew(); a.clock.run(20_000); a.click('backBtn'); a.clock.tick(1);
  for (const k of [LOG, CUS, PRE, VOI]) assert.equal(a.ls.getItem(k), old[k], k + ' 被改到了'); const now = JSON.parse(a.ls.getItem(SET)); for (const k in cfg) assert.deepEqual(now[k], cfg[k], '設定 ' + k);
  assert.ok(![...a.ls.m.keys()].some(k => /motion|_broken/.test(k)), '什麼都沒改，不該多出新的資料'); mini(a, 'recall', 0); assert.deepEqual([a.T.S.master, a.T.S.roast, a.confirms.length], ['threepour', 'med-dark', 0]);
});

/* 往前滑（iPhone 從右緣往左）不經過預覽頁的「開始」按鈕，畫面卻要跟按了一樣 */
test('退出後往前滑回導航頁：從頭開始，頂端的克數跟著現在的配方走', () => {
  for (const pause of [false, true]) {
    const a = open(); a.click('goBrew'); a.click('pvStart'); a.click('playBtn'); a.clock.run(25_000); if (pause) a.click('playBtn');
    const go = dir => { a.ctx.history[dir](); a.clock.tick(1); }; go('back'); go('back'); assert.equal(a.T.curView, 'setup');
    a.setup({ dose: 30 }); go('forward'); assert.equal(a.T.curView, 'preview'); assert.match(a.$('pvStat').innerHTML + a.$('pvSteps').innerHTML, new RegExp(String(a.T.P.total)), '流程頁還是舊的水量');
    go('forward'); assert.equal(a.T.curView, 'brew'); assert.equal(a.$('bwSub').textContent, `30g · 1:${a.T.P.ratio} · ${a.T.P.total}g · ${a.T.P.temp}°C`);
    assert.deepEqual([a.T.running, a.T.elapsed(), a.$('playBtn').textContent, a.clock.frames.size], [false, 0, '開始', 0]);
    a.click('playBtn'); a.clock.run(6000); assert.equal(a.T.running, true); assert.ok(a.T.elapsed() < 2, '從上一杯停住的地方接著跑'); assert.match(a.$('stepGoal').textContent, new RegExp(String(a.T.P.steps[0].target)));
  }
});

test('示範在「靜止」時：沒有動畫，用左右鍵逐段看；播到一半系統改成減少動態，也會停', () => {
  const a = loadApp({ expose: NAMES, storage: { dripmatrix_motion_pref_v2: '{"anim":"still"}' } }); a.setup({ master: 'threepour' }); a.click('goBrew'); a.$('pvDemo').open = true; a.$('pvDemo').dispatch('toggle');
  assert.equal(a.clock.frames.size, 0); assert.ok(a.$('demoPlay').classList.contains('hide'), '沒有東西可以播，就不要給播放鍵'); const seen = [a.$('demoName').textContent]; for (let i = 0; i < 6; i++) { a.click('demoNext'); seen.push(a.$('demoName').textContent); } assert.deepEqual(seen.map(x => x[0]), ['1', '2', '3', '4', '5', '6', '6']);
  const b = open(); b.click('goBrew'); b.$('pvDemo').open = true; b.$('pvDemo').dispatch('toggle'); b.clock.run(2000); b.setReduced(true); assert.equal(b.T.demo.on, false); assert.equal(b.clock.frames.size, 0); assert.ok(b.$('demoPlay').classList.contains('hide'));
});
