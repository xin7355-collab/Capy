/* 計時與動畫同步：暫停、繼續、歸零、完成、離開、切到背景。
   全部走使用者真正會按的按鈕，時間由假時鐘控制。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';

const NAMES = ['animRaf', 'nozzle', 'onTime', 'sceneAt', 'levelAt', 'liveTarget', 'brewSecs', 'pausedAt', 'curView', 'loadLogs'];
const brew = (o = {}, opt = {}) => { const a = loadApp({ expose: NAMES, ...opt }); a.setup({ master: 'threepour', ...o }); return a; };
const tip = a => a.$('stage').querySelector('.ms-tip').attrs.transform;
const txt = (a, id) => a.$(id).textContent;
const grams = a => parseInt(a.$('liveG').innerHTML, 10);
const loops = a => a.clock.frames.size;

test('整杯沖下來，任何一刻都只有一個動畫迴圈；沖完就停', () => {
  const a = brew(); assert.equal(loops(a), 0, '還沒開始就在跑動畫');
  a.startBrew(); a.clock.frameLog.length = 0; a.clock.run(a.T.P.plan * 1000 - 500);
  assert.ok(a.clock.frameLog.length > 1000); assert.ok(a.clock.frameLog.every(n => n === 1), '同時有多個迴圈');
  a.clock.run(1500); assert.equal(loops(a), 0, '沖完還在跑動畫'); assert.equal(a.$('stage').attrs['data-kind'], 'done');
});

test('圓點位置只由時間決定：任何時刻都等於公式算出來的位置', () => {
  const a = brew(); a.startBrew();
  for (const sec of [3, 9.9, 50, 61.3, 120]) {
    a.clock.run((sec - a.T.elapsed()) * 1000); const t = a.T.elapsed(), sc = a.T.sceneAt(a.T.P, t);
    if (sc.kind !== 'spin') continue;
    const [x, y] = a.T.nozzle(sc.mo.m, sc.mo.p, a.T.onTime(sc.mo.p, sc.tau).e);
    assert.equal(tip(a), `translate(${x.toFixed(1)} ${y.toFixed(1)})`, `第 ${sec} 秒`);
  }
});

test('暫停：動畫凍結、沒有迴圈在跑；過一分鐘再繼續，從同一個位置接著走', () => {
  const a = brew(); a.startBrew(); a.clock.run(52_345);
  a.click('playBtn'); const at = tip(a), t = a.T.elapsed(), g = grams(a);
  assert.equal(loops(a), 0); assert.equal(a.T.running, false);
  a.clock.run(60_000); assert.equal(tip(a), at); assert.equal(a.T.elapsed(), t);
  a.click('playBtn'); assert.equal(loops(a), 1);
  assert.ok(Math.abs(a.T.elapsed() - t) < .001, '繼續時時間跳掉了'); assert.equal(tip(a), at, '繼續時圓點跳掉了');
  assert.ok(Math.abs(grams(a) - g) <= 1);
  a.clock.run(1000); assert.notEqual(tip(a), at, '繼續後圓點沒有動'); assert.equal(loops(a), 1);
});

test('連續暫停、繼續十次也不會疊出第二個迴圈或第二個計時器', () => {
  const a = brew(); const idle = a.clock.timers.size; a.startBrew(); a.clock.run(3000);
  for (let i = 0; i < 20; i++) { a.click('playBtn'); a.clock.run(200); }
  assert.equal(a.T.running, true); assert.equal(loops(a), 1);
  a.click('playBtn'); assert.equal(loops(a), 0); assert.ok(a.clock.timers.size <= idle + 1, '計時器沒清乾淨');
});

test('歸零：停下來、回到第一段的起點', () => {
  const a = brew(); a.startBrew(); a.clock.run(70_000); a.click('resetBtn');
  assert.equal(loops(a), 0); assert.equal(a.T.elapsed(), 0); assert.equal(tip(a), 'translate(0.0 0.0)');
  assert.equal(txt(a, 'timer'), '00:00'); assert.equal(grams(a), 0); assert.match(txt(a, 'circText'), /螺旋/);
});

test('倒數中歸零或離開：倒數取消，不會自己開始', () => {
  for (const how of ['resetBtn', 'leave']) {
    const a = brew(); a.click('goBrew'); a.click('pvStart'); a.click('playBtn'); a.clock.run(2000);
    if (how === 'leave') a.window('popstate', { state: { view: 'preview' } }); else a.click(how);
    a.clock.run(10_000); assert.equal(a.T.running, false, how); assert.equal(loops(a), 0, how);
  }
});

test('離開導航頁：動畫與計時都停，回來是重新開始', () => {
  const a = brew(); a.startBrew(); a.clock.run(30_000); a.window('popstate', { state: { view: 'preview' } });
  assert.equal(a.T.curView, 'preview'); assert.equal(loops(a), 0); assert.equal(a.T.running, false);
  a.clock.run(5000); assert.equal(loops(a), 0);
  a.click('pvStart'); assert.equal(a.T.elapsed(), 0); assert.equal(loops(a), 0);
});

test('切到背景：動畫停、計時不停；回來立刻對時，不用等下一次更新', () => {
  const a = brew(); a.startBrew(); a.clock.run(10_000); a.visibility('hidden'); assert.equal(loops(a), 0);
  a.clock.tick(45_000); assert.equal(loops(a), 0, '背景裡又自己跑起來');
  a.visibility('visible'); assert.equal(loops(a), 1); assert.ok(Math.abs(a.T.elapsed() - 55) < .1);
  const sc = a.T.sceneAt(a.T.P, a.T.elapsed()), [x, y] = a.T.nozzle(sc.mo.m, sc.mo.p, a.T.onTime(sc.mo.p, sc.tau).e);
  assert.equal(tip(a), `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  a.click('playBtn'); a.visibility('hidden'); a.visibility('visible'); assert.equal(loops(a), 0, '暫停中從背景回來不該自己動');
});

test('暫停過的一杯，日誌記到的是真正的總秒數', () => {
  const a = brew(); a.startBrew(); a.clock.run(60_000); a.click('playBtn'); a.clock.run(30_000); a.click('playBtn');
  a.clock.run((a.T.P.plan - 60 + 1) * 1000); assert.ok(a.$('finishBox').classList.contains('show'));
  assert.equal(a.T.brewSecs, a.T.P.plan); assert.equal(txt(a, 'secsChip'), '03:08');
  a.click('saveLog'); assert.equal(a.T.loadLogs()[0].secs, a.T.P.plan);
});

test('沖完再按開始：從頭倒數，不會從上次暫停的地方接著跑', () => {
  const a = brew(); a.startBrew(); a.clock.run(60_000); a.click('playBtn'); a.clock.run(1000); a.click('playBtn');
  a.clock.run((a.T.P.plan - 60 + 1) * 1000); a.click('fsClose'); a.click('playBtn');
  assert.equal(txt(a, 'playBtn'), '準備'); assert.equal(a.T.elapsed(), 0); assert.match(txt(a, 'circText'), /螺旋/, '畫面還停在上一杯的最後一段');
  a.clock.run(6000); assert.ok(a.T.running && a.T.elapsed() < 2); assert.equal(loops(a), 1);
});

test('常溫水預浸：第一段從秤上已有的水量起跳，不是 0', () => {
  const a = brew({ preRoom: true }); assert.equal(a.T.P.preRoom.g, 40); assert.equal(a.T.liveTarget(0, 0), 40);
  a.startBrew(); a.clock.run(300); assert.ok(grams(a) >= 40 && grams(a) <= 42, '起跳 ' + grams(a));
  const [s, mo] = [a.T.P.steps[0], a.T.P.motions[0]]; a.clock.run((mo.T / 2) * 1000 - 300);
  assert.ok(Math.abs(grams(a) - (40 + (s.target - 40) / 2)) <= 1, '一半的時候應該倒到一半'); a.clock.run(mo.T * 500 + 300); assert.equal(grams(a), s.target);
  assert.ok(Math.abs(mo.flow - (s.target - 40) / s.pourSec) < 1e-9);
});

test('水倒完：藍字立刻變成停手、流速變成「—」、圓點不再出現', () => {
  const a = brew(); a.startBrew(); const T0 = a.T.P.motions[0].T; a.clock.run(T0 * 1000 - 400);
  assert.match(txt(a, 'circText'), /螺旋/); assert.match(txt(a, 'flowText'), /g\/s/); assert.equal(a.$('stage').attrs['data-kind'], 'spin');
  a.clock.run(700); assert.equal(txt(a, 'circText'), '停手，等它滴完。'); assert.equal(txt(a, 'flowText'), '—'); assert.equal(a.$('stage').attrs['data-kind'], 'wait');
});

test('動作卡：段名與動作分開放，右上角是每圈秒數、方向、高度', () => {
  const a = brew({ master: 'tetsu46' }); a.click('goBrew'); a.click('pvStart');
  assert.equal(txt(a, 'actTag'), '第一注·悶蒸'); assert.equal(txt(a, 'actText'), '中心向外螺旋'); assert.equal(txt(a, 'actMeta'), '約 3 秒/圈 · 順時針 · 貼近粉面');
  const b = brew({ master: 'hoffmann' }); b.click('goBrew'); b.click('pvStart'); assert.equal(txt(b, 'actTag'), '動作指示'); assert.equal(txt(b, 'actText'), '悶蒸 + 拿起濾杯搖晃');
});

test('系統開了減少動態效果：沒有動畫迴圈，只在換段與水倒完時更新，中途切換也有效', () => {
  const a = brew({}, { reducedMotion: true }); a.startBrew(); assert.equal(loops(a), 0);
  let writes = 0; const st = a.$('stage'), org = st.setAttribute; st.setAttribute = function (k, v) { writes++; return org.call(this, k, v); };
  a.clock.run(a.T.P.plan * 1000 + 500, 100); assert.equal(loops(a), 0); assert.equal(st.attrs['data-kind'], 'done');
  assert.ok(writes > 4 && writes < 60, '底圖重畫了 ' + writes + ' 次屬性');
  const b = brew(); b.startBrew(); b.clock.run(2000); assert.equal(loops(b), 1); b.setReduced(true); assert.equal(loops(b), 0); b.setReduced(false); assert.equal(loops(b), 1);
});

test('十五手法整杯跑完：畫面一路都有動作，最後停在完成', () => {
  for (const master of Object.keys(brew().T.MASTERS)) {
    const a = brew({ master }); a.startBrew(); const seen = new Set();
    while (a.T.running) { a.clock.run(500, 100); seen.add(a.$('stage').attrs['data-kind']); }
    assert.ok(seen.has('done'), master); assert.equal(loops(a), 0, master); assert.equal(a.T.brewSecs, a.T.P.plan, master);
  }
});
