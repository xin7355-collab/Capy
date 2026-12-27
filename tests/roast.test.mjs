/* 一爆後升幾度 → 焙度。對照表是使用者自己的告示：+10 淺、+15 中淺、+20 中、+25 中深、+30 深。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';

const SET = 'pourmaster_setting_v1', NAMES = ['riseRoast', 'loadLogs', 'applySettings', 'ROASTS', 'loadSettings'];
const open = (setting, extra = {}) => loadApp({ storage: { ...(setting ? { [SET]: JSON.stringify(setting) } : {}), ...extra }, expose: NAMES });
const type = (a, v) => { a.$('roastRise').value = v; a.$('roastRise').dispatch('input'); };
const saved = a => JSON.parse(a.ls.getItem(SET));

test('照告示換算：取最接近的一格，剛好在中間取較深', () => {
  const { T } = open();
  const want = { 0: 'light', 9: 'light', 10: 'light', 10.6: 'light', 11: 'light', 12.4: 'light', 12.5: 'med-light', 13: 'med-light', 15: 'med-light', 17.4: 'med-light', 17.5: 'medium',
    20: 'medium', 22.5: 'med-dark', 25: 'med-dark', 27.5: 'dark', 30: 'dark', 35: 'dark', 40: 'dark' };
  for (const [n, rk] of Object.entries(want)) assert.equal(T.riseRoast(+n), rk, `升 ${n} 度`);
  for (const bad of [41, 199.8, -1, NaN, Infinity, '11', null, undefined]) assert.equal(T.riseRoast(bad), null, String(bad));
});

test('設定頁：填數字就把焙度設好，水溫跟著變，也會存起來', () => {
  const a = open(); a.setup({ roast: 'dark' }); type(a, '10.6');
  assert.equal(a.T.S.roast, 'light'); assert.equal(a.$('roast').value, 'light'); assert.equal(saved(a).roastRise, 10.6); assert.match(a.$('riseHint').textContent, /\+10.*淺焙/);
  const light = a.T.P.temp; type(a, '20'); assert.equal(a.T.S.roast, 'medium'); assert.ok(a.T.P.temp < light);
});

test('填成豆溫：不亂猜，焙度不動，直接說該填什麼', () => {
  const a = open(); a.setup({ roast: 'medium' }); type(a, '199.8');
  assert.equal(a.T.S.roast, 'medium'); assert.equal(a.T.S.roastRise, null); assert.match(a.$('riseHint').textContent, /不是豆溫/);
  type(a, ''); assert.equal(a.T.S.roast, 'medium'); assert.match(a.$('riseHint').textContent, /照你的告示換算/);
});

test('自己改焙度：這一格清空，不會繼續說「照這個數字設的」', () => {
  const a = open(); type(a, '11'); a.$('roast').value = 'dark'; a.$('roast').dispatch('change');
  assert.equal(a.T.S.roastRise, null); assert.equal(a.$('roastRise').value, ''); assert.equal(a.T.S.roast, 'dark');
});

test('舊設定（店名｜刻度）：開 App 時換算一次，之後不再重來', () => {
  for (const [n, was, now] of [[9, 'light', 'light'], [11, 'med-light', 'light'], [13, 'medium', 'med-light'], [15, 'med-dark', 'med-light']]) {
    const a = open({ dose: 18, roast: was, process: 'natural', roasterScale: `Daily Wu's Coffee|${n}` });
    assert.equal(a.T.S.roast, now, n + '℃'); assert.equal(a.T.S.roastRise, n); assert.equal(a.T.S.dose, 18, '其他設定要留著');
    assert.ok(!('roasterScale' in saved(a)), '舊欄位應該換掉'); assert.match(a.$('toast').textContent, new RegExp(`升 ${n} 度`));
    const b = open(saved(a)); assert.equal(b.T.S.roast, now); assert.equal(b.$('toast').textContent, '', '第二次開不該再提示');
  }
});

test('Daily Wu\'s 15℃：水溫由 87°C 變 91°C 起算（使用者已知道並同意）', () => {
  const { T } = open(); assert.equal(T.ROASTS['med-dark'].baseTemp, 87); assert.equal(T.ROASTS[T.riseRoast(15)].baseTemp, 91);
});

test('日誌的舊紀錄：重現時照當時的焙度，不回頭改', () => {
  const a = open(); type(a, '11');
  a.T.applySettings({ dose: 20, roast: 'med-dark', process: 'washed', origin: 'africa', dripper: 'v60', master: 'threepour', tweak: 0, roasterScale: "Daily Wu's Coffee|15" }, true);
  assert.equal(a.T.S.roast, 'med-dark'); assert.equal(a.T.S.roastRise, null, '不能留著現在這包豆的數字');
  a.T.applySettings({ dose: 20, roast: 'light', process: 'washed', origin: 'africa', dripper: 'v60', master: 'threepour', tweak: 0, roastRise: 11 }, true);
  assert.equal(a.T.S.roastRise, 11);
});

test('沒用過這個欄位的舊設定：焙度原封不動，也不會跳提示', () => {
  const a = open({ dose: 20, roast: 'med-dark', process: 'washed', origin: 'africa', dripper: 'v60', master: 'tetsu46', tweak: 1 });
  assert.equal(a.T.S.roast, 'med-dark'); assert.equal(a.T.S.roastRise, null); assert.equal(a.$('toast').textContent, '');
});
