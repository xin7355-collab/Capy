/* 自訂手法：舊資料照常能用；壞掉的資料不能讓 App 打不開，也不能被默默刪掉。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, FakeStorage } from './harness.mjs';

const KEY = 'dripmatrix_custom_v1';
/* 這一版之前存下來的樣子：每段只有四個欄位，沒有動作 */
const OLD = { id: 'u1', name: '我的三段', ratio: 15, temp: 92, grind: null, steps: [
  { action: '悶蒸', dur: 30, pct: 15, pour: true }, { action: '繞小圈注水', dur: 40, pct: 100, pour: true }, { action: '等待濾乾', dur: 45, pct: 100, pour: false }] };
const NAMES = ['loadCustoms', 'renderCustoms', 'pausedAt'];
const open = (raw, extra = {}) => loadApp({ storage: { [KEY]: typeof raw === 'string' ? raw : JSON.stringify(raw), ...extra }, expose: NAMES });
const list = a => { a.T.renderCustoms(); return a.$('customList').innerHTML; };

test('舊的自訂手法：段落、水量、秒數照舊，動作自動配好', () => {
  const a = open([OLD]), P = a.setup({ master: 'c:u1' });
  assert.deepEqual([...P.steps].map(s => [s.start, s.end, s.target, s.pourSec, s.flow]), [[0, 30, 45, 30, '1-2 g/s'], [30, 70, 300, 40, '6-7 g/s'], [70, 115, 300, 0, '—']]);
  assert.deepEqual([...P.motions].map(m => m.m.type), ['spiral_inout', 'circle_small', 'wait']);
  assert.equal(P.temp, 92); assert.match(list(a), /我的三段/); assert.ok(!/資料不完整/.test(list(a)));
  a.startBrew(); a.clock.run(116_000); assert.equal(a.T.running, false);
});

test('壞掉的手法：App 照常開、其他手法照常用、壞的那筆還留在儲存空間', () => {
  const BAD = [null, 5, 'x', {}, { id: 'b1', name: '沒有段落' }, { id: 'b2', name: '段落不是陣列', steps: 'x' }, { id: 'b3', name: '空段落', steps: [] },
    { id: 'b4', name: '段落裡有空的', steps: [null] }, { id: 'b5', name: '秒數不是數字', steps: [{ action: '注水', dur: 'abc', pct: 100, pour: true }] },
    { id: 'b6', name: '動作不是文字', steps: [{ action: { a: 1 }, dur: 30, pct: 100, pour: true }] }, { id: 7, name: 8, steps: OLD.steps }];
  for (const bad of BAD) {
    const a = open([bad, OLD]), id = JSON.stringify(bad);
    assert.ok(a.T.P.steps.length, id + '：首頁沒有算出配方'); assert.match(list(a), /我的三段/, id + '：好的手法也不見了');
    assert.deepEqual(Object.keys(a.T.MX).filter(k => k.startsWith('c:')), ['c:u1'], id);
    if (bad && typeof bad === 'object') assert.match(list(a), /有 1 套手法的資料不完整/, id + '：沒有告訴使用者');
    assert.equal(a.ls.getItem(KEY), JSON.stringify([bad, OLD]), id + '：原始資料被改掉了');
  }
});

test('刪除或新增手法時，壞掉的那筆不會跟著消失', () => {
  const bad = { id: 'b1', name: '沒有段落' }, a = open([bad, OLD]); a.ctx.confirm = () => true;
  const btn = a.ctx.document.createElement('button'); btn.className = 'btn-mini del cdel'; btn.dataset.id = 'u1';
  a.document('click', { target: btn }); assert.deepEqual(JSON.parse(a.ls.getItem(KEY)), [bad]);
});

test('整包資料壞掉：JSON 斷掉、不是陣列、讀不到，都當成還沒有自訂手法', () => {
  for (const raw of ['{', '{"a":1}', '5', 'null', '"x"', '[']) { const a = open(raw); assert.ok(a.T.P.steps.length, raw); assert.match(list(a), /尚未建立自訂手法/, raw); }
  const ls = new FakeStorage(); ls.failRead = true; const a = loadApp({ storage: ls, expose: NAMES }); assert.ok(a.T.P.steps.length); assert.match(list(a), /尚未建立自訂手法/);
});

test('上次用的手法已經壞掉：退回三刀流，不會卡在打不開', () => {
  const a = open([{ id: 'b1', name: '沒有段落' }], { pourmaster_setting_v1: JSON.stringify({ master: 'c:b1', dose: 18 }) });
  assert.equal(a.T.S.master, 'threepour'); assert.equal(a.T.S.dose, 18); assert.ok(a.T.P.steps.length);
});
