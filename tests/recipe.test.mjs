/* 配方與聲音不得變動。壞掉時要講得出是哪一杯、哪一段、哪個數字，
   只丟一句「不相等」等於要人自己去翻 180 組資料。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { collect, FILE } from './golden.mjs';

const G = JSON.parse(fs.readFileSync(FILE, 'utf8')), N = collect();
const COL = ['起', '訖', '累積水量', '注水秒數', '流速', '是否注水', '動作文字', '說明文字'];
const val = (g, i, v) => i >= 6 ? g.texts[v] : v;

function diffSteps(name, a, b) {
  if (a.length !== b.length) return [`${name}：段數 ${a.length} → ${b.length}`];
  return a.flatMap((r, i) => r.map((v, c) => [val(G, c, v), val(N, c, b[i][c])]).map(([x, y], c) => x === y ? null : `${name} 第 ${i + 1} 段 ${COL[c]}：${x} → ${y}`).filter(Boolean));
}
const none = d => assert.equal(d.length, 0, '\n' + d.slice(0, 12).join('\n') + (d.length > 12 ? `\n…共 ${d.length} 處` : ''));

test('15 手法 × 4 種粉量 × 3 種風味：段落、秒數、水量、流速、文字與改動前相同', () => {
  assert.deepEqual(Object.keys(N.steps), Object.keys(G.steps));
  none(Object.keys(G.steps).flatMap(k => {
    const a = G.steps[k], b = N.steps[k];
    const head = ['水溫', '粉水比', '總水量', '總時間'].map((n, i) => a[i] === b[i] ? null : `${k} ${n}：${a[i]} → ${b[i]}`).filter(Boolean);
    if (G.texts[a[4]] !== N.texts[b[4]]) head.push(`${k} 研磨：${G.texts[a[4]]} → ${N.texts[b[4]]}`);
    return [...head, ...diffSteps(k, a[5], b[5])];
  }));
});

test('常溫水預浸：秤面目標與改動前相同', () => {
  none(Object.keys(G.pre).flatMap(k => [
    ...(G.pre[k][0] === N.pre[k][0] && G.pre[k][1] === N.pre[k][1] ? [] : [`${k} 預浸水量或總水量變了`]),
    ...diffSteps(k + '（預浸）', G.pre[k][2], N.pre[k][2]),
  ]));
});

test('水溫、粉水比、研磨矩陣（焙度 × 處理法 × 產區、濾杯）與改動前相同', () => {
  for (const sec of ['matrix', 'dripper']) none(Object.keys(G[sec]).filter(k => {
    const a = G[sec][k], b = N[sec][k];
    return !b || a[0] !== b[0] || a[1] !== b[1] || a[2] !== b[2] || G.texts[a[3]] !== N.texts[b[3]];
  }).map(k => `${k}：${JSON.stringify(G[sec][k])} → ${JSON.stringify(N[sec][k])}`));
});

test('整杯沖下來：語音、震動、嗶聲與改動前完全相同', () => {
  none(Object.keys(G.sound).flatMap(m => {
    const a = G.sound[m], b = N.sound[m], out = [];
    const sa = a.say.map(i => G.texts[i]), sb = b.say.map(i => N.texts[i]);
    sa.forEach((t, i) => { if (t !== sb[i]) out.push(`${m} 第 ${i + 1} 句：「${t}」→「${sb[i]}」`); });
    if (sb.length > sa.length) out.push(`${m} 多唸了：${sb.slice(sa.length).join('／')}`);
    if (JSON.stringify(a.beep) !== JSON.stringify(b.beep)) out.push(`${m} 嗶聲不同`);
    if (JSON.stringify(a.buzz) !== JSON.stringify(b.buzz)) out.push(`${m} 震動不同`);
    return out;
  }));
});
