/* 動作引擎：配對、軌跡、水位、藍字。
   下面的 PLAN 是使用者核准的對照表，刻意在這裡另外寫一份、不從程式讀 ——
   直接讀程式的表來比對，等於拿它自己驗自己，改錯了也不會紅。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './harness.mjs';

const NAMES = ['MODELS', 'MMAP', 'motion', 'normMotion', 'guessMotion', 'stepKey', 'pourPlan', 'nozzle', 'onTime', 'pouredFrac',
  'sceneAt', 'levelAt', 'motionHint', 'motionMeta', 'liveTarget', 'baseAt', 'resolveMotions'];
const app = loadApp({ expose: NAMES }), { T } = app;
const MASTERS = Object.keys(T.MASTERS), DOSES = [12, 20, 30, 40], TWEAKS = [-2, 0, 2];
const each = fn => MASTERS.forEach(master => DOSES.forEach(dose => TWEAKS.forEach(tweak => fn(app.setup({ master, dose, tweak }), `${master} ${dose}g 風味${tweak}`))));
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

/* 來源｜類型｜最大半徑｜一圈幾秒｜附註。W＝等待滴完、H＝靜止、S＝浸泡 */
const W = '●wait0', H = '●wait100', S = '●immersion';
const PLAN = {
  onepour: ['●spiral_inout 85 3', '●spiral_inout 85 3', W],
  threepour: ['○spiral_inout 85 3', W, '●spiral_inout 85 3', '●wait67', '●circle_small 50 3', W],
  balance24: ['○spiral_inout 85 3', '●spiral_inout 85 3 低●', W, '△spiral_inout 85 3 低●', W],
  slowspiral: ['●center_pour', '●spiral_inout 85 8', W, '●spiral_out 85 5', '●spiral_inout 85 5', W],
  rao: ['△spiral_inout 85 3 搖3.5', '○spiral_inout 85 3', '●swirl1.5', W],
  tetsu46: ['●spiral_inout 85 3', W, '●circle_small 22 3', W, '●spiral_inout 85 3', W, '○spiral_inout 85 2.5', W, '●center_pour', W],
  switch46: ['○spiral_inout 85 2', '○spiral_inout 85 3', W, S, W],
  hoffmann: ['△spiral_inout 85 3 搖3', '○spiral_inout 85 2', '●circle_small 50 5', '●swirl2', W],
  lance: ['△spiral_inout 85 3', '●circle_large 85 3', W],
  osmotic: ['●drip', '●drip', '●spiral_inout 50 3', '○spiral_inout 80 3', W],
  matsuya: ['●spiral_out 85 2 高●', H, '○spiral_inout 85 2 高●', H, H],
  clever: ['○spiral_inout 85 3 泡', S, S, S, W],
  dripbag: ['●circle_small 50 5 低●', W, '●circle_small 67 3', W, '●center_pour', W],
  latte: ['●circle_small 50 3', '●spiral_inout 67 5', W, '●center_pour', W, H],
  iced: ['●circle_small 50 3', '●spiral_inout 67 5', '●wait60', '○spiral_inout 67 3', H, H],
};
function describe({ m, src }) {
  const g = m.geometry;
  if (m.type === 'wait') return `${src.path}wait${g.endRadius}`;
  if (m.type === 'swirl') return `${src.path}swirl${m.rhythm.cycles}`;
  const spin = T.MODELS[m.type].spin ? ` ${Math.max(g.startRadius, g.endRadius)} ${m.speed.rotationPeriod}` : '';
  const h = m.pouring.height === 'high' ? ' 高' + src.height : src.height !== '△' ? ' 低' + src.height : '';
  const af = m.after.type === 'swirl' ? ' 搖' + m.after.turns : m.after.type === 'immersion' ? ' 泡' : '';
  return src.path + m.type + spin + h + af;
}

test('十五手法 80 段：每一段的動作都跟核准的對照表相同', () => {
  let n = 0;
  for (const master of MASTERS) {
    const P = app.setup({ master, dose: 20, tweak: 0 });
    assert.deepEqual([...P.motions].map(describe), PLAN[master], master);
    n += P.steps.length;
  }
  assert.equal(n, 80);
});

test('每一種粉量與風味都對得到對照表，大粉量拆段也是；表裡沒有用不到的列', () => {
  const used = new Set();
  each((P, id) => P.steps.forEach((s, i) => {
    const k = T.stepKey(s.action), m = app.T.S.master;
    assert.ok(T.MMAP[m][k], `${id} 第 ${i + 1} 段「${s.action}」對不到（鍵：${k}）`);
    used.add(m + '|' + k);
  }));
  const dead = Object.entries(T.MMAP).flatMap(([m, t]) => Object.keys(t).map(k => m + '|' + k)).filter(k => !used.has(k));
  assert.deepEqual(dead, []);
});

test('水倒完就停手：注水秒數一過，畫面不再是任何一種注水動作', () => {
  const POUR = ['spin', 'center', 'drip', 'fill']; let after = 0;
  each((P, id) => P.steps.forEach((s, i) => {
    const mo = P.motions[i];
    if (!mo.T) { assert.ok(!POUR.includes(T.sceneAt(P, s.start + .01).kind), `${id} 第 ${i + 1} 段不注水卻在演注水`); return; }
    assert.ok(POUR.includes(T.sceneAt(P, s.start + .01).kind));
    assert.ok(POUR.includes(T.sceneAt(P, s.start + mo.T - .01).kind));
    if (s.end - s.start > mo.T + .05) {
      const sc = T.sceneAt(P, s.start + mo.T + .02);
      assert.ok(!POUR.includes(sc.kind), `${id} 第 ${i + 1} 段水倒完了還在演 ${sc.kind}`);
      assert.match(T.motionHint(sc), /^停手/);
      after++;
    }
  }));
  assert.ok(after > 200, '應該要檢查到很多段');
});

test('壺嘴永遠在粉床裡面；含圓點外圈也碰不到圓弧', () => {
  each((P, id) => P.motions.forEach((mo, i) => {
    if (!mo.T) return;
    const lift = { low: 2.5, medium: 5.5, high: 9 }[mo.m.pouring.height];
    for (let k = 0; k <= 400; k++) {
      const [x, y] = T.nozzle(mo.m, mo.p, mo.p.Te * k / 400), r = Math.hypot(x, y);
      assert.ok(r + 11 + lift < 107, `${id} 第 ${i + 1} 段跑到 ${r.toFixed(1)}`);
    }
  }));
});

test('螺旋的半徑真的在變，圓圈的半徑不變，定點不動', () => {
  const R = (type, o, T0 = 20) => { const m = T.motion(type, o), p = T.pourPlan(m, T0); return u => { const [x, y] = T.nozzle(m, p, u * p.Te); return Math.hypot(x, y); }; };
  const out = R('spiral_out'), inn = R('spiral_in'), io = R('spiral_inout', { sec: 3 }, 15), big = R('circle_large'), sm = R('circle_small'), c = R('center_pour');
  for (let u = 0; u < 1; u += .05) { assert.ok(out(u + .05) > out(u)); assert.ok(inn(u + .05) < inn(u)); assert.ok(near(big(u), 85)); assert.ok(near(sm(u), 50)); assert.equal(c(u), 0); }
  assert.ok(near(out(0), 0) && near(out(1), 85) && near(inn(0), 85) && near(inn(1), 0));
  assert.ok(near(io(0), 0) && near(io(.5), 85) && near(io(1), 0, 1e-4), '出去再回來：一半的時候在最外面，結束時回到中心');
});

test('方向：順時針往右轉、逆時針往左轉', () => {
  for (const type of Object.keys(T.MODELS).filter(k => T.MODELS[k].spin && k !== 'figure_eight')) {
    const m = T.motion(type), p = T.pourPlan(m, 20), e = p.Te * .5;
    const cross = mm => { const [a, b] = T.nozzle(mm, p, e), [c, d] = T.nozzle(mm, p, e + .01); return a * d - b * c; };
    assert.ok(cross(m) > 0, type + ' 預設應為順時針');
    assert.ok(cross({ ...m, geometry: { ...m.geometry, direction: 'counterclockwise' } }) < 0, type + ' 逆時針');
  }
});

test('每圈秒數說到做到：8／5／3／2.5／2 秒各轉一圈剛好回到原角度', () => {
  for (const sec of [8, 5, 3, 2.5, 2]) {
    const m = T.motion('circle_large', { sec }), p = T.pourPlan(m, 40), [x0, y0] = T.nozzle(m, p, 1), [x1, y1] = T.nozzle(m, p, 1 + sec), [x2, y2] = T.nozzle(m, p, 1 + sec / 2);
    assert.ok(near(x0, x1, 1e-6) && near(y0, y1, 1e-6)); assert.ok(near(x0, -x2, 1e-6) && near(y0, -y2, 1e-6));
  }
  /* 編輯器裡挑類型時帶入的預設：大圈慢、小圈快、螺旋居中 */
  assert.deepEqual(['circle_large', 'spiral_inout', 'circle_small'].map(k => T.MODELS[k].sec), [5, 3, 2]);
});

test('配方裡慢的真的比較慢：新手慢繞 8 秒，上帝的食譜第一注 2 秒', () => {
  const speed = (master, i) => { const P = app.setup({ master }), mo = P.motions[i]; let len = 0, a = T.nozzle(mo.m, mo.p, 0); for (let k = 1; k <= 2000; k++) { const b = T.nozzle(mo.m, mo.p, mo.p.Te * k / 2000); len += Math.hypot(b[0] - a[0], b[1] - a[1]); a = b; } return len / mo.T; };
  const slow = speed('slowspiral', 1), mid = speed('threepour', 2), fast = speed('switch46', 0);
  assert.ok(slow * 2 < mid && mid * 1.3 < fast, `移動速度 ${slow.toFixed(0)}／${mid.toFixed(0)}／${fast.toFixed(0)}`);
});

test('零秒、負值、無限大、非數字都不會算出壞座標', () => {
  for (const type of Object.keys(T.MODELS)) for (const T0 of [0, -5, NaN, Infinity, 1, 600]) for (const bad of [0, -1, NaN, Infinity, undefined]) {
    const m = T.motion(type); m.speed.rotationPeriod = bad; m.rhythm.cycles = bad; m.rhythm.pauseMs = bad;
    const fixed = T.normMotion(m), p = T.pourPlan(fixed, T0);
    for (const tau of [-1, 0, .5, 9999]) {
      const { e } = T.onTime(p, tau), xy = T.nozzle(fixed, p, e);
      assert.ok(xy.every(Number.isFinite), `${type} T=${T0} 參數=${bad} t=${tau} → ${xy}`);
      const f = T.pouredFrac(fixed, p, tau); assert.ok(f >= 0 && f <= 1);
    }
  }
});

test('流速變化：起點 0、終點 1、只增不減，穩定注水跟原本的算法完全相同', () => {
  for (const flowProfile of ['steady', 'ramp_up', 'ramp_down', 'pulse']) {
    const m = T.motion('spiral_inout'); m.pouring.flowProfile = flowProfile; const p = T.pourPlan(m, 24); let last = 0;
    assert.equal(T.pouredFrac(m, p, 0), 0); assert.ok(near(T.pouredFrac(m, p, 24), 1));
    for (let t = 0; t <= 24; t += .1) { const f = T.pouredFrac(m, p, t); assert.ok(f >= last - 1e-12); last = f; }
  }
  each((P, id) => P.steps.forEach((s, i) => {
    const prev = i ? P.steps[i - 1].target : 0;
    for (let t = s.start; t < s.end; t += .25) {
      const old = !s.pour || s.target <= prev ? s.target : Math.round(prev + (s.target - prev) * Math.min(1, Math.max(0, (t - s.start) / s.pourSec)));
      assert.equal(T.liveTarget(t, i), old, `${id} 第 ${i + 1} 段 ${t} 秒`);
    }
  }));
});

test('脈衝：停的時候水停、圓點也停，全部停頓加起來不超過六成', () => {
  const m = T.motion('pulse_circle'), p = T.pourPlan(m, 24);
  assert.ok(p.n >= 2 && p.gap > 0);
  const mid = p.on + p.gap / 2, a = T.onTime(p, mid), b = T.onTime(p, mid + .2);
  assert.ok(a.off && b.off && a.e === b.e); assert.equal(T.pouredFrac(m, p, mid), T.pouredFrac(m, p, mid + .2));
  assert.ok(T.pouredFrac(m, p, p.on * .5) > 0);
  m.rhythm.cycles = 20; m.rhythm.pauseMs = 10000; const q = T.pourPlan(m, 10); assert.ok(q.on > 0 && q.gap * (q.n - 1) <= 6.0001);
});

test('水位：連續不中斷、不超出範圍，等待時只降不升', () => {
  each((P, id) => {
    let last = 0;
    for (let t = 0; t < P.plan; t += .25) {
      const v = T.levelAt(P.levels, t), k = T.sceneAt(P, t).kind;
      assert.ok(v >= 0 && v <= 100, `${id} ${t}s 水位 ${v}`);
      assert.ok(Math.abs(v - last) < 12, `${id} ${t}s 水位從 ${last.toFixed(0)} 跳到 ${v.toFixed(0)}`);
      if (k === 'wait' && T.sceneAt(P, Math.max(0, t - .25)).kind === 'wait') assert.ok(v <= last + 1e-9);
      if (k === 'soak' && T.sceneAt(P, Math.max(0, t - .25)).kind === 'soak') assert.ok(near(v, last));
      last = v;
    }
  });
});

test('藍字：注水段都有、放得進兩行、「沿杯壁」只有一種講法，也不會自相矛盾', () => {
  each((P, id) => P.steps.forEach((s, i) => {
    if (!P.motions[i].T) return;
    const h = T.motionHint(T.sceneAt(P, s.start + .01));
    assert.ok(h, `${id} 第 ${i + 1} 段沒有提示`);
    /* 全形算 1、半形算 0.55；最窄的手機一行約 23 個全形字 */
    const w = [...h].reduce((a, c) => a + (/[ -~]/.test(c) ? .55 : 1), 0);
    assert.ok(w <= 44, `${id} 第 ${i + 1} 段提示太長（${w.toFixed(0)}）：${h}`);
    if (h.includes('沿杯壁')) assert.ok(h.includes('沿杯壁（約 1 公分）'), h);
    assert.ok(!(/一半|三分之二|硬幣/.test(h) && h.includes('沿杯壁')), `自相矛盾：${h}`);
  }));
});

test('自訂手法的文字規則', () => {
  const kind = (t, pour = true) => { const [src, type, o = {}] = T.guessMotion(t, pour); return `${src}${type}${o.r && o.r !== 85 ? ' ' + o.r : ''}${o.sec ? ' ' + o.sec + '秒' : ''}${o.after ? ' ' + o.after + o.turns : ''}${o.h ? ' ' + o.h : ''}`; };
  const CASES = [
    ['中心定點注水', '○center_pour'], ['悶蒸，不要繞圈', 'center_pour'], ['水柱貼近粉面，這段不繞', 'center_pour low'], ['不是浸泡，隨意繞', '△spiral_inout'],
    ['一滴一滴點滴', 'drip'], ['關閥浸泡', 'immersion'], ['50 元硬幣小圈', 'circle_small 22'], ['縮小範圍小圈', 'circle_small 50'],
    ['中央三分之二螺旋', 'spiral_inout 67'], ['由內向外螺旋', '○spiral_inout'], ['由外向內螺旋', 'spiral_in'], ['沿杯壁大圈', 'circle_large'],
    ['大水流快速注滿', 'immersion 2秒'], ['特別慢地繞', '△spiral_inout 5秒'], ['中大水流', '△spiral_inout'], ['極慢繞圈', '8秒'],
    ['悶蒸後拿起濾杯輕搖 3 到 4 圈', 'swirl3.5'], ['第 1 段', '△spiral_inout'], ['', '△spiral_inout'],
  ];
  for (const [t, want] of CASES) assert.ok(kind(t).includes(want), `「${t}」→ ${kind(t)}，應含 ${want}`);
  assert.equal(kind('中大水流'), '△spiral_inout', '「中大水流」不算大水流');
  const idle = [['等待濾乾', '○wait'], ['搖晃濾杯 2 圈', 'swirl'], ['取下濾杯，搖晃下壺', 'wait'], ['靜置浸泡', 'immersion'], ['開閥排空', 'wait'], ['', '△wait']];
  for (const [t, want] of idle) assert.ok(kind(t, false).includes(want), `不注水「${t}」→ ${kind(t, false)}，應含 ${want}`);
  assert.ok(!kind('取下濾杯，搖晃下壺', false).includes('swirl'), '搖下壺不是搖濾杯');
});

test('壞掉的動作設定：類型不認得就整份作廢，單一數字壞掉只換那一個', () => {
  for (const bad of [null, undefined, 0, 'x', [], {}, { version: 2 }, { version: 2, type: 'nope' }, { version: 2, type: 'constructor' }, { version: 2, type: '__proto__' }, { version: 3, type: 'drip' }, { type: 'drip' }])
    assert.equal(T.normMotion(bad), null, JSON.stringify(bad));
  const m = T.normMotion({ version: 2, type: 'spiral_out', geometry: { endRadius: '85', startRadius: NaN, direction: 'sideways' }, speed: { rotationPeriod: 7, easing: 'bounce' }, pouring: null, rhythm: 'x', after: { type: 'explode', turns: 1e9 }, src: { path: '●', speed: 'x' } });
  assert.deepEqual(JSON.parse(JSON.stringify(m)), { version: 2, type: 'spiral_out', geometry: { startRadius: 0, endRadius: 85, direction: 'clockwise' }, speed: { rotationPeriod: 7, movementSpeed: 1, easing: 'linear' }, pouring: { flowProfile: 'steady', height: 'low' }, rhythm: { pauseMs: 0, cycles: 0 }, after: { type: 'wait', turns: 10 }, src: { path: '●', speed: '✎', height: '✎', after: '✎' } });
  for (const type of Object.keys(T.MODELS)) { const { src, ...rest } = T.normMotion(T.motion(type)); assert.equal(JSON.stringify(rest), JSON.stringify(T.motion(type)), type + ' 正常的設定不該被改動'); }
});
