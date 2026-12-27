/* 手機裡存的資料壞掉時，App 還是要打得開。
   在 iPhone 主畫面開的 App 沒有「清除網站資料」的簡單方法，
   一旦因為一筆壞資料打不開，使用者就完全沒辦法自己救回來。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';

const SET = 'pourmaster_setting_v1', LOG = 'pourmaster_logs_v1', CUS = 'dripmatrix_custom_v1', PRE = 'dripmatrix_pref_v1', MO = 'dripmatrix_motion_v2', MP = 'dripmatrix_motion_pref_v2';
const NAMES = ['loadLogs', 'ROASTS', 'applySettings'];
const GOOD = { dose: 20, roast: 'med-light', process: 'washed', origin: 'africa', dripper: 'v60', master: 'threepour', tweak: 0, ratioOverride: null, grinder: { name: 'C40', min: 18, max: 30 }, preRoom: false, grindAdj: 0, tempAdj: 0, grindAdjFor: null, roastDate: '2026-12-01', thawDate: null, storage: 'room', roastRise: 15, latteStrength: '7', milkRatio: '1.5', icePct: '0.40' };
const WEIRD = [null, 0, -1, 1e9, 1e999, 'x', '', 'constructor', '__proto__', 'a"]b', '<img src=x>', true, [], [1], {}, { a: 1 }, { min: 'a', max: 'b' }, { min: 1, max: {} }];

/* 打得開＝算得出正常的配方，而且真的能從頭沖到完 */
function usable(storage, why) {
  let a; try { a = loadApp({ storage, expose: NAMES }); } catch (e) { assert.fail(`打不開：${why} → ${e.message}`); }
  const { P, S, ROASTS } = a.T;
  for (const [k, v] of Object.entries({ 水溫: P.temp, 總水量: P.total, 粉水比: P.ratio, 總時間: P.plan })) assert.ok(typeof v === 'number' && isFinite(v) && v > 0, `${why}：${k}＝${v}`);
  assert.ok(P.steps.length > 0 && P.steps.every(s => [s.start, s.end, s.target].every(isFinite) && s.end > s.start), why + '：段落壞掉');
  assert.ok(S.grinder === null || (isFinite(S.grinder.min) && S.grinder.max > S.grinder.min), `${why}：設定裡留著壞的磨豆機範圍 ${JSON.stringify(S.grinder)}`);
  assert.ok(ROASTS[S.roast] && typeof S.master === 'string', `${why}：設定裡留著壞值 ${JSON.stringify([S.roast, S.master])}`);
  const odd = a.screen().match(/.{0,20}(NaN|undefined|\[object).{0,20}/); assert.ok(!odd, `${why}：畫面上出現怪字「${odd && odd[0]}」`);
  return a;
}
const brew = a => { a.click('goBrew'); a.click('pvStart'); a.click('playBtn'); a.clock.run(5000 + a.T.P.plan * 1000 + 1000); assert.ok(a.$('finishBox').classList.contains('show'), '沖不完'); a.click('saveLog'); };

test('設定檔整份壞掉：一律用預設值打開，而且沖得完', () => {
  for (const raw of ['{', '', 'null', '5', '"x"', 'true', '[]', '[1,2]', '{}']) brew(usable({ [SET]: raw }, `設定＝${raw}`));
});

test('設定檔某一格壞掉：只有那一格不採用，其他照舊', () => {
  for (const k of Object.keys(GOOD)) for (const v of WEIRD) {
    const raw = JSON.stringify({ ...GOOD, [k]: v }).replace('null1e999', '1e999'), why = `${k}＝${JSON.stringify(v)}`, a = usable({ [SET]: raw }, why);
    if (k !== 'roast' && k !== 'roastRise') assert.equal(a.T.S.roast, 'med-light', why + '：焙度被連累');
    if (k !== 'master') assert.equal(a.T.S.master, 'threepour', why + '：手法被連累');
  }
});

test('日誌壞掉：App 照常開；好的那幾筆還看得到，刪除改名也對得上', () => {
  const ok = { date: '12/1', roast: '淺焙', master: '三刀流', temp: 93, total: 300, rating: 4, cfg: GOOD, secs: 188, plan: 188, verdict: 'sour', body: 'thin' };
  for (const raw of ['{', '{}', '5', '"x"', 'true', 'null', '{"length":3}']) { const a = usable({ [LOG]: raw }, `日誌＝${raw}`); brew(a); assert.equal(a.T.loadLogs().length, 1, raw); }
  for (const bad of [null, 5, 'x', [], {}, { rating: -1 }, { rating: 1e9 }, { rating: 'x', cfg: 5 }, { cfg: { master: 5 } }, { cfg: { master: 'x' }, motion: 5 }, { verdict: 'constructor' }, { secs: 'x', verdict: 'sour' }]) {
    for (const logs of [[bad, ok], [ok, bad]]) { const why = '日誌含 ' + JSON.stringify(bad), a = usable({ [LOG]: JSON.stringify(logs) }, why); assert.ok(a.T.loadLogs().some(l => l.rating === 4), why + '：好的那筆不見了'); assert.match(a.$('logList').innerHTML, /淺焙·三刀流/); }
  }
});

test('偏好設定壞掉也打得開', () => { for (const raw of ['{', '5', 'null', '[]', '{"buzz":"x","voice":{}}']) for (const k of [PRE, MO, MP, CUS]) usable({ [k]: raw }, `${k}＝${raw}`); });

test('整份讀不出來的日誌與手法：會講，而且存新的之前先把原文搬到旁邊，不直接蓋掉', () => {
  const a = usable({ [LOG]: '[{"rating":4', [CUS]: '{"壞":1}' }, '兩份都壞'); a.click('goSettings');
  assert.match(a.$('logCount').textContent, /讀不出來.*沒有刪除/); assert.match(a.$('customList').innerHTML, /以前存的手法讀不出來/);
  a.click('setBack'); a.clock.tick(1); brew(a); assert.equal(a.ls.getItem(LOG + '_broken'), '[{"rating":4'); assert.equal(a.T.loadLogs().length, 1); assert.match(a.$('logCount').textContent, /共 1 筆/);
  a.$('stepRows').innerHTML = ''; a.click('cloneCustom'); a.click('saveCustom'); assert.equal(a.ls.getItem(CUS + '_broken'), '{"壞":1}'); assert.ok(!/讀不出來/.test(a.$('customList').innerHTML));
  brew(a); assert.equal(a.ls.getItem(LOG + '_broken'), '[{"rating":4', '第二次存不能把備份蓋成別的');
  const b = usable({}, '全新'); brew(b); assert.equal(b.ls.getItem(LOG + '_broken'), null, '沒壞就不該多一份');
});

test('自訂手法的某一格壞掉：粉水比、水溫讀不懂就交給引擎算', () => {
  const steps = [{ action: '悶蒸', dur: 30, pct: 15, pour: true }, { action: '注水', dur: 40, pct: 100, pour: true }], c = { id: 'u1', name: '我的', ratio: 15, temp: 92, grind: '中細', note: '', steps };
  const one = o => usable({ [CUS]: JSON.stringify([{ ...c, ...o }]), [SET]: JSON.stringify({ master: 'c:u1' }) }, JSON.stringify(o));
  assert.deepEqual([one({}).T.P.ratio, one({}).T.P.temp], [15, 92]);
  for (const k of ['ratio', 'temp', 'grind', 'note']) for (const v of WEIRD) { const a = one({ [k]: v }); assert.equal(a.T.S.master, 'c:u1'); a.click('goSettings'); assert.ok(!/NaN|\[object/.test(a.$('customList').innerHTML), `${k}＝${JSON.stringify(v)}`); }
});

test('重現舊日誌：缺的欄位不動現在的設定，刪掉的手法退回三刀流', () => {
  const a = usable({ [SET]: JSON.stringify({ ...GOOD, preRoom: true, ratioOverride: 17 }) }, '正常'), { S, applySettings } = a.T;
  assert.deepEqual([S.preRoom, S.ratioOverride, S.grinder.max, S.roastDate, S.roastRise], [true, 17, 30, '2026-12-01', 15]);
  applySettings({ dose: 30, roast: 'dark', master: 'c:沒了' }); assert.deepEqual([S.dose, S.roast, S.master, S.process, S.preRoom, S.ratioOverride, S.grinder.max], [30, 'dark', 'threepour', 'washed', true, 17, 30]);
  applySettings({ ratioOverride: null, grinder: null, preRoom: false }); assert.deepEqual([S.ratioOverride, S.grinder, S.preRoom], [null, null, false], '明確存成「沒有」的就要清掉');
});
