/* 每一段都能自己改：儲存、恢復、複製、套用、壞資料、日誌快照、示範播放。
   全部走面板真正的按鈕與下拉，不直接改內部資料。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadApp, FakeStorage, FakeEl } from './harness.mjs';

const KEY = 'dripmatrix_motion_v2', PREF = 'dripmatrix_motion_pref_v2', CUS = 'dripmatrix_custom_v1', LOG = 'pourmaster_logs_v1';
const NAMES = ['ed', 'moClip', 'demo', 'animRaf', 'curView', 'FIELDS', 'MODELS', 'normMotion', 'stepKeys', 'fitsStep', 'edSet', 'loadLogs', 'rawMotions', 'moveTxt', 'motionHint', 'sceneAt', 'openEditor', 'readEditor', 'canReload', 'liveTarget'];
const open = (o = {}, opt = {}) => { const a = loadApp({ expose: NAMES, ...opt }); a.setup({ master: 'threepour', ...o }); a.click('goBrew'); return a; };
const edit = (a, i) => { const row = new FakeEl(); row.className = 'pvstep'; row.dataset.i = String(i); a.$('pvSteps').dispatch('click', { target: row }); return a; };
const set = (a, f, v) => a.$('moMain').dispatch('change', { target: { value: String(v), dataset: { f } } });
const save = a => { a.click('moSave'); a.clock.tick(1); };
const more = (a, v) => { a.$('moMore').value = v; a.$('moMore').dispatch('change'); a.clock.tick(1); };
const types = a => [...a.T.P.motions].map(m => m.m.type);
const stored = a => JSON.parse(a.ls.getItem(KEY) || '{"masters":{}}').masters;
const toast = a => a.$('toast').textContent;
const recipe = a => JSON.stringify([a.T.P.steps, a.T.P.temp, a.T.P.ratio, a.T.P.total, a.T.P.plan]);

test('段落鍵：同一套手法不管粉量多少都是同一組，改一次到處都對得上', () => {
  const a = open();
  for (const master of Object.keys(a.T.MASTERS)) {
    let first = null;
    for (const dose of [12, 20, 30, 40]) for (const tweak of [-2, 0, 2]) {
      const P = a.setup({ master, dose, tweak }), keys = [...new Set(a.T.stepKeys(P.steps))].join('|');
      first = first || keys; assert.equal(keys, first, `${master} ${dose}g 風味${tweak}`);
    }
  }
  a.setup({ master: 'tetsu46' }); assert.deepEqual([...a.T.P.motions].map(m => m.key).filter(k => /等待/.test(k)), ['等待完全滴完', '等待完全滴完#2', '等待完全滴完#3', '等待完全滴完#4', '等待濾完，準備品嚐']);
});

test('改內建手法的一段：只有那一段變，配方一個數字都不動，重開 App 還在', () => {
  const a = open(), was = recipe(a), before = types(a); edit(a, 2); assert.equal(a.$('moTitle').textContent, '第一刀，由內向外螺旋');
  set(a, 'type', 'circle_large'); set(a, 'sec', 8); save(a);
  const m = a.T.P.motions[2]; assert.equal(m.m.type, 'circle_large'); assert.equal(m.m.speed.rotationPeriod, 8); assert.ok(m.own); assert.equal(recipe(a), was, '配方被改到了');
  assert.deepEqual(types(a).filter((_, i) => i !== 2), before.filter((_, i) => i !== 2)); assert.match(a.$('pvSteps').innerHTML, /大圈 · 約 8 秒\/圈 · 約 \d+ 圈<\/span><i>你設定的/);
  const b = open({}, { storage: { [KEY]: a.ls.getItem(KEY) } }); assert.equal(b.T.P.motions[2].m.type, 'circle_large');
  b.setup({ master: 'tetsu46' }); assert.ok([...b.T.P.motions].every(x => !x.own), '別的手法也被改了');
});

test('大粉量拆成兩半：改一次兩半都跟著改，別的段落不受影響', () => {
  const a = open(); edit(a, 2); set(a, 'type', 'circle_fixed'); save(a);
  const P = a.setup({ master: 'threepour', dose: 30 }); assert.equal(P.steps.length, 8);
  assert.deepEqual(types(a), ['spiral_inout', 'wait', 'circle_fixed', 'circle_fixed', 'wait', 'circle_small', 'circle_small', 'wait']);
});

test('同名的等待段：只改到點的那一段', () => {
  const a = open({ master: 'tetsu46' }); edit(a, 3); set(a, 'lvl', 67); save(a);
  assert.deepEqual([...a.T.P.motions].map((m, i) => m.own ? i : -1).filter(i => i >= 0), [3]); assert.deepEqual(Object.keys(stored(a).tetsu46), ['等待完全滴完#2']);
});

test('來源標記：只有改過的那一項變成「你設定的」', () => {
  const a = open(); edit(a, 4); set(a, 'sec', 5); assert.deepEqual({ ...a.T.ed.m.src }, { path: '●', speed: '✎', height: '△', after: '△' });
  set(a, 'type', 'circle_large'); assert.deepEqual({ ...a.T.ed.m.src }, { path: '✎', speed: '△', height: '△', after: '△' });
});

test('恢復：單段、整套、選回自動，都回到原本的樣子，儲存空間不留殘渣', () => {
  const a = open(), auto = types(a); a.ctx.confirmAnswer = true;
  edit(a, 0); set(a, 'type', 'drip'); save(a); edit(a, 2); set(a, 'type', 'figure_eight'); save(a); assert.equal(Object.keys(stored(a).threepour).length, 2);
  edit(a, 0); more(a, 'reset'); assert.equal(a.T.P.motions[0].m.type, auto[0]); assert.equal(a.T.P.motions[2].m.type, 'figure_eight');
  edit(a, 2); set(a, 'type', 'auto'); save(a); assert.deepEqual(types(a), auto); assert.deepEqual(stored(a), {});
  edit(a, 0); set(a, 'type', 'drip'); save(a); edit(a, 2); set(a, 'type', 'drip'); save(a); edit(a, 4); more(a, 'resetAll'); assert.deepEqual(types(a), auto); assert.deepEqual(stored(a), {});
});

test('複製到別套手法、套用到其他注水段；等待段不會被塞進繞圈', () => {
  const a = open(); a.ctx.confirmAnswer = true; edit(a, 2); set(a, 'type', 'circle_large'); set(a, 'sec', 6); more(a, 'copy'); more(a, 'all');
  assert.deepEqual(types(a), ['circle_large', 'wait', 'circle_large', 'wait', 'circle_large', 'wait']);
  a.setup({ master: 'lance' }); a.click('goBrew'); edit(a, 0); more(a, 'paste'); assert.equal(a.T.ed.m.type, 'circle_large'); save(a);
  assert.equal(a.T.P.motions[0].m.speed.rotationPeriod, 6); assert.equal(a.T.P.motions[0].src.path, '✎', '貼過來的不能標成配方寫明');
  edit(a, 2); assert.ok(!/貼上/.test(a.$('moMore').innerHTML), '等待段不該能貼上注水的動作');
  const b = open(); edit(b, 2); assert.equal(b.T.P.motions[2].src.path, '●'); more(b, 'copy'); b.click('moBack'); b.clock.tick(1); edit(b, 0); more(b, 'paste'); save(b);
  assert.deepEqual({ ...b.T.P.motions[0].src }, { path: '✎', speed: '✎', height: '✎', after: '✎' }, '沒改過就複製走的，貼到別段也不能說是那一段的配方寫明');
});

test('每一種動作的每一個選項：選什麼就存成什麼，不會被偷改', () => {
  const a = open(); let n = 0;
  for (const [step, pouring] of [[2, true], [3, false]]) {
    edit(a, step);
    for (const type of Object.keys(a.T.MODELS).filter(k => a.T.fitsStep({ type: k }, pouring))) for (const extra of pouring ? ['steady', 'ramp_up', 'ramp_down', 'pulse'] : ['-'])
      for (const f of a.T.FIELDS) for (const [v] of f.opts) {
        set(a, 'type', type); if (extra !== '-') set(a, 'flow', extra); if (f.id === 'trn' && pouring) set(a, 'aft', 'swirl');
        if (!f.show(a.T.ed.m, a.T.ed.T)) continue;
        set(a, f.id, v); assert.equal(f.get(a.T.ed.m), v, `${type} 的「${f.id}」選 ${v}`); n++;
      }
    a.ctx.confirmAnswer = true; a.click('moBack'); a.clock.tick(1);
  }
  assert.ok(n > 800, '只試了 ' + n + ' 種');
});

test('儲存空間滿了：面板留著、改的東西還在、明講原因', () => {
  const a = open(); edit(a, 2); set(a, 'type', 'drip'); a.ls.failWrite = true; save(a);
  assert.ok(a.T.ed, '面板不該關掉'); assert.equal(a.T.ed.m.type, 'drip'); assert.match(toast(a), /儲存失敗/); assert.equal(a.ls.getItem(KEY), null);
});

test('壞掉的動作資料：App 照常開，那一段用自動配對，並且講是第幾段', () => {
  const good = { version: 2, type: 'drip' };
  for (const [raw, n] of [['{', 'all'], ['[]', 'all'], ['null', 'all'], ['5', 'all'], ['{"version":1,"masters":{}}', 'all'], ['{"version":2,"masters":[]}', 'all'], ['{"version":2,"masters":{"threepour":5}}', ''],
    [JSON.stringify({ version: 2, masters: { threepour: { 悶蒸: good, 第一刀: { version: 2, type: '沒這種' }, 第二刀: 'x' } } }), '3、5']]) {
    const a = open({}, { storage: { [KEY]: raw } }); assert.equal(a.T.P.lostMotions === 'all' ? 'all' : a.T.P.lostMotions.join('、'), n, raw); assert.equal(a.T.P.motions[2].m.type, 'spiral_inout', raw);
    assert.equal(a.$('pvMoNote').classList.contains('hide'), n === ''); if (n) assert.match(a.$('pvMoNote').textContent, n === 'all' ? /整份讀不出來/ : /第 3、5 段/);
    if (n === '3、5') { assert.equal(a.T.P.motions[0].m.type, 'drip', '好的那一段要留著'); edit(a, 5); set(a, 'lvl', 33); save(a); assert.equal(stored(a).threepour.第二刀, 'x', '壞的那筆不該被順手刪掉'); }
  }
  const ls = new FakeStorage(); ls.failRead = true; assert.equal(open({}, { storage: ls }).T.P.lostMotions.length, 0);
});

test('自訂手法：動作跟著手法自己存；複製內建手法時，每一段的動作與來源都一樣', () => {
  const a = open();
  for (const master of Object.keys(a.T.MASTERS)) {
    a.setup({ master }); const want = JSON.stringify([...a.T.P.motions].map(m => [m.m.type, m.m.geometry, m.m.speed, m.src]));
    a.$('stepRows').innerHTML = ''; a.click('cloneCustom'); a.click('saveCustom'); assert.match(a.T.S.master, /^c:/, master + ' 沒存成功：' + toast(a));
    const got = JSON.stringify([...a.T.P.motions].map(m => { const { src, ...x } = m.m; return [x.type, x.geometry, x.speed, m.src]; }));
    assert.equal(got, want, master); a.clock.tick(5);
  }
  assert.equal(a.ls.getItem(KEY), null, '自訂手法不該寫進內建手法那一格');
  a.click('goBrew'); edit(a, 0); set(a, 'type', 'drip'); save(a); assert.equal(JSON.parse(a.ls.getItem(CUS))[0].steps[0].motion.type, 'drip');
});

test('複製出來的手法：整體快慢照樣有效；改了段名就重新配對，自己設過的留著', () => {
  const a = open(); a.click('cloneCustom'); a.click('saveCustom'); const sec = () => [...a.T.P.motions].filter(m => m.T).map(m => m.m.speed.rotationPeriod); assert.deepEqual(sec(), [3, 3, 3]);
  a.$('moPace').value = 'fast'; a.$('moPace').dispatch('change'); assert.deepEqual(sec(), [2.1, 2.1, 2.1]); a.click('cloneCustom');
  const rows = a.$('stepRows').children, name = (r, v) => { r.querySelector('.s-act').value = v; r.querySelector('.s-act').dispatch('input'); }, label = r => r.querySelector('.s-mo').textContent;
  assert.equal(rows[2].motion.speed.rotationPeriod, 3, '存的要是原本的秒數'); assert.equal(label(rows[2]), '動作：出去再回來 ▸'); name(rows[2], '第一刀，中心定點'); assert.match(label(rows[2]), /自動（中心定點）/);
  rows[4].querySelector('.s-mo').click(); set(a, 'sec', 8); save(a); name(rows[4], '第二刀，中心定點'); assert.equal(label(rows[4]), '動作：小圈 ▸', '自己設過的不該被文字蓋掉');
});

test('流程表：只改了快慢，也看得出這一段動過', () => {
  const a = open(), tags = () => [...a.$('pvSteps').innerHTML.matchAll(/<i>([^<]*)<\/i>/g)].map(x => x[1]); assert.deepEqual(tags(), ['依文字推導', '配方寫明', '配方寫明']);
  edit(a, 2); set(a, 'sec', 8); save(a); assert.deepEqual(tags(), ['依文字推導', '你設定的', '配方寫明']);
});

test('自訂手法編輯器：每一列都能改動作；注水改成等待時，原本的繞圈自動作廢', () => {
  const a = open(); a.T.openEditor(null); const rows = a.$('stepRows').children, btn = rows[0].querySelector('.s-mo'); assert.equal(btn.textContent, '動作：自動（出去再回來） ▸');
  btn.click(); assert.equal(a.T.ed.T, 30); set(a, 'type', 'circle_large'); save(a); assert.equal(btn.textContent, '動作：大圈 ▸'); assert.match(toast(a), /儲存手法/);
  a.$('cName').value = '測試'; assert.equal(a.T.readEditor().steps[0].motion.type, 'circle_large'); assert.ok(!('motion' in a.T.readEditor().steps[1]), '沒改過的不用存');
  rows[0].querySelector('.s-pour').checked = false; rows[0].querySelector('.s-pour').dispatch('change'); assert.match(btn.textContent, /自動（等待）/); assert.ok(!('motion' in a.T.readEditor().steps[0]));
});

test('圓點快慢：只影響沒改過的段落，藍字不會因此變成「慢慢繞」', () => {
  const a = open(); edit(a, 2); set(a, 'sec', 4); save(a); const hint = i => a.T.motionHint(a.T.sceneAt(a.T.P, a.T.P.steps[i].start)), was = hint(0);
  a.$('moPace').value = 'slow'; a.$('moPace').dispatch('change'); assert.equal(a.T.P.motions[0].m.speed.rotationPeriod, 4.5); assert.equal(a.T.P.motions[2].m.speed.rotationPeriod, 4); assert.equal(hint(0), was);
  a.$('moPace').value = 'fast'; a.$('moPace').dispatch('change'); assert.equal(a.T.P.motions[0].m.speed.rotationPeriod, 2.1); assert.equal(JSON.parse(a.ls.getItem(PREF)).pace, 'fast');
  assert.equal(open({}, { storage: { [PREF]: a.ls.getItem(PREF) } }).T.P.motions[0].m.speed.rotationPeriod, 2.1, '重開 App 要記得');
  /* 只改了方向，沒動秒數：這一段仍然跟著整體快慢走，換回標準要回得到原本的 3 秒 */
  edit(a, 0); set(a, 'dir', 'counterclockwise'); save(a); assert.equal(a.T.P.motions[0].m.speed.rotationPeriod, 2.1); assert.equal(stored(a).threepour.悶蒸.speed.rotationPeriod, 3);
  a.$('moPace').value = 'std'; a.$('moPace').dispatch('change'); assert.equal(a.T.P.motions[0].m.speed.rotationPeriod, 3);
  /* 動到快慢那一組，就以畫面上看到的秒數為準，不會因為改了別格而突然變快 */
  a.$('moPace').value = 'slow'; a.$('moPace').dispatch('change'); edit(a, 0); set(a, 'mov', 2); assert.equal(a.T.ed.m.speed.rotationPeriod, 4.5); save(a); assert.equal(a.T.P.motions[0].m.speed.rotationPeriod, 4.5);
  for (const bad of ['{', 'null', '5', '{"anim":"x","pace":"constructor"}']) assert.equal(open({}, { storage: { [PREF]: bad } }).T.P.motions[0].m.speed.rotationPeriod, 3, bad);
});

test('省電：每秒大約 15 格；靜止：沒有動畫迴圈', () => {
  const run = anim => { const a = open({}, { storage: { [PREF]: JSON.stringify({ anim }) } }); a.click('pvStart'); a.click('playBtn'); a.clock.run(6000); const st = a.$('stage').querySelector('.ms-tip'), org = st.setAttribute; let n = 0;
    st.setAttribute = function (k, v) { if (k === 'transform') n++; return org.call(this, k, v); }; a.clock.run(2000); return [n, a.clock.frames.size, a.$('stage').querySelector('.ms-trail').attrs.d]; };
  const full = run('full'), eco = run('eco'), still = run('still');
  assert.ok(full[0] > 110 && full[2]); assert.ok(eco[0] >= 28 && eco[0] <= 32 && !eco[2], '省電畫了 ' + eco[0]); assert.deepEqual([still[0], still[1]], [0, 0]);
});

test('漸強：畫面顯示模擬流速，本段目標與秒數不變；穩定注水不多顯示任何數字', () => {
  const a = open(), was = recipe(a); edit(a, 2); set(a, 'flow', 'ramp_up'); assert.match(a.$('moInfo').innerHTML, /模擬流速約 1\.8 → 5\.\d g\/s，總水量不變/); save(a); assert.equal(recipe(a), was);
  const s = a.T.P.steps[2], T = a.T.P.motions[2].T; assert.equal(a.T.liveTarget(s.start, 2), 40); assert.equal(a.T.liveTarget(s.start + T, 2), s.target);
  a.click('pvStart'); a.click('playBtn'); a.clock.run(5000 + (s.start + 2) * 1000); assert.equal(a.$('flowLbl').textContent, '漸強'); const lo = parseFloat(a.$('flowText').textContent.slice(2)); a.clock.run((T - 4) * 1000); const hi = parseFloat(a.$('flowText').textContent.slice(2)); assert.ok(lo < 2.6 && hi > 4.4, `${lo} → ${hi}`);
  const b = open(); b.click('pvStart'); b.click('playBtn'); b.clock.run(5000 + 50_000); assert.equal(b.$('flowLbl').textContent, '流速'); assert.equal(b.$('flowText').textContent, b.T.P.steps[2].flow);
});

test('脈衝：停的時候畫面寫「停」，換算後每次出水比較快', () => {
  const a = open(); edit(a, 2); set(a, 'type', 'pulse_circle'); assert.match(a.$('moInfo').innerHTML, /每次出水約/); save(a); a.click('pvStart'); a.click('playBtn'); a.clock.run(5000 + a.T.P.steps[2].start * 1000);
  const seen = new Set(); for (let i = 0; i < 60; i++) { a.clock.run(250); seen.add(a.$('flowText').textContent); } assert.ok(seen.has('停')); assert.ok([...seen].some(x => /^約 /.test(x)));
});

test('改過動作之後，整杯的語音、震動、嗶聲仍跟改版前一樣', () => {
  const g = JSON.parse(fs.readFileSync(new URL('./golden.json', import.meta.url), 'utf8')), want = g.sound.threepour, a = open({}, { storage: { [KEY]: JSON.stringify({ version: 2, masters: { threepour: { 第一刀: { version: 2, type: 'pulse_circle' } } } }) } });
  assert.ok(a.T.P.motions[2].own); a.spoken.length = a.beeps.length = a.buzzes.length = 0; a.click('pvStart'); a.click('playBtn'); a.clock.run(5000 + a.T.P.plan * 1000 + 1000);
  assert.deepEqual(a.spoken, want.say.map(i => g.texts[i])); assert.deepEqual(a.beeps, want.beep); assert.deepEqual(JSON.parse(JSON.stringify(a.buzzes)), want.buzz);
});

test('日誌記下當時的動作；重現時跟現在不同就先問，舊日誌不問也不動', () => {
  const a = open(); edit(a, 2); set(a, 'type', 'drip'); save(a); a.click('pvStart'); a.click('playBtn'); a.clock.run(5000 + a.T.P.plan * 1000 + 1000); a.click('saveLog');
  assert.equal(JSON.parse(a.ls.getItem(LOG))[0].motion.第一刀.type, 'drip');
  const recall = i => { const b = new FakeEl('button'); b.className = 'btn-mini recall'; b.dataset.i = String(i); a.confirms.length = 0; a.document('click', { target: b }); return a.confirms.length; };
  assert.equal(recall(0), 0, '一樣就不用問'); a.click('goBrew'); edit(a, 2); set(a, 'type', 'circle_large'); save(a);
  a.ctx.confirmAnswer = false; assert.equal(recall(0), 1); assert.equal(a.T.P.motions[2].m.type, 'circle_large', '按取消要保留現在的');
  a.ctx.confirmAnswer = true; assert.equal(recall(0), 1); assert.equal(a.T.P.motions[2].m.type, 'drip');
  const logs = a.T.loadLogs(); delete logs[0].motion; a.ls.setItem(LOG, JSON.stringify(logs)); a.click('goBrew'); edit(a, 2); set(a, 'type', 'circle_small'); save(a); assert.equal(recall(0), 0); assert.equal(a.T.P.motions[2].m.type, 'circle_small');
});

test('示範播放：不計時、不出聲、不寫日誌；只有一個動畫迴圈；播完停下來可以重播', () => {
  const a = open(); a.spoken.length = 0; a.$('pvDemo').open = true; a.$('pvDemo').dispatch('toggle'); assert.ok(a.T.demo.on); assert.equal(a.clock.frames.size, 1);
  const names = new Set(); a.clock.frameLog.length = 0; while (a.T.demo.on) { a.clock.run(250); names.add(a.$('demoName').textContent); assert.ok(a.clock.now < Date.parse('2026-12-27T08:03:00+08:00')); }
  assert.equal(names.size, 6, '應該六段都演到'); assert.ok(a.clock.frameLog.every(n => n <= 1)); assert.equal(a.$('demoPlay').textContent, '↻ 重播'); assert.equal(a.clock.frames.size, 0);
  assert.equal(a.T.running, false); assert.equal(a.T.elapsed(), 0); assert.equal(a.spoken.length, 0); assert.equal(a.ls.getItem(LOG), null);
  a.click('demoPlay'); a.clock.run(3000); a.click('demoPlay'); const at = a.T.demo.at, tip = a.$('demoStage').querySelector('.ms-tip').attrs.transform; assert.ok(Math.abs(at - 3) < .1); a.clock.run(5000); assert.equal(a.T.demo.at, at); a.click('demoPlay'); assert.equal(a.$('demoStage').querySelector('.ms-tip').attrs.transform, tip, '繼續時跳位了');
  a.click('demoNext'); assert.match(a.$('demoName').textContent, /^1/); a.clock.run(50); assert.match(a.$('demoName').textContent, /^2/);
});

test('示範中離開、切到背景、開面板：示範都會停，不會兩個動畫一起跑', () => {
  const start = a => { a.$('pvDemo').open = true; a.$('pvDemo').dispatch('toggle'); a.clock.run(500); assert.ok(a.T.demo.on); };
  let a = open(); start(a); a.click('pvStart'); assert.ok(!a.T.demo.on); assert.equal(a.clock.frames.size, 0);
  a = open(); start(a); a.visibility('hidden'); assert.ok(!a.T.demo.on); a.visibility('visible'); assert.equal(a.clock.frames.size, 0);
  a = open(); start(a); edit(a, 2); assert.ok(!a.T.demo.on); assert.equal(a.clock.frames.size, 1); a.clock.frameLog.length = 0; a.clock.run(1000); assert.ok(a.clock.frameLog.every(n => n === 1));
  a.visibility('hidden'); assert.equal(a.clock.frames.size, 0); a.visibility('visible'); assert.equal(a.clock.frames.size, 1); a.click('moBack'); a.clock.tick(1); assert.equal(a.clock.frames.size, 0);
});

test('面板：左滑只收掉面板、留在流程表；沒存會說；返回鍵會先問；連按儲存不會多退一頁', () => {
  let a = open(); a.T.openEditor(null); assert.equal(a.T.canReload(), true, '編輯器留在看不見的設定頁，不該永遠擋住更新'); a.click('goSettings'); assert.equal(a.T.canReload(), false, '正在編輯手法'); a.click('cancelCustom'); assert.equal(a.T.canReload(), true);
  a = open(); edit(a, 2); set(a, 'type', 'drip'); assert.equal(a.T.canReload(), false, '編輯中不能自動重載');
  a.ctx.history.back(); a.clock.tick(1); assert.equal(a.T.ed, null); assert.equal(a.T.curView, 'preview'); assert.match(toast(a), /沒有儲存/); assert.equal(a.T.P.motions[2].own, false); assert.equal(a.T.canReload(), true);
  edit(a, 2); set(a, 'type', 'drip'); a.ctx.confirmAnswer = false; a.click('moBack'); a.clock.tick(1); assert.ok(a.T.ed, '按取消要留在面板'); a.ctx.confirmAnswer = true; a.click('moBack'); a.clock.tick(1); assert.equal(a.T.ed, null);
  edit(a, 2); set(a, 'type', 'drip'); a.click('moSave'); a.click('moSave'); a.click('moBack'); a.clock.tick(5); assert.equal(a.T.curView, 'preview'); assert.equal(a.T.P.motions[2].m.type, 'drip');
  edit(a, 2); a.confirms.length = 0; a.click('moBack'); a.clock.tick(1); assert.equal(a.confirms.length, 0, '沒改就不用問');
});
