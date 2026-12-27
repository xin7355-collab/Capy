/* 配方基準：把「改動前的 App 算出來的東西」存成檔案，之後每次測試都逐段比對。

   沖煮參數都是有來源的配方，改版時最怕的不是壞掉，是悄悄變了一個數字。
   所以這裡存的是結果，不是公式：段落起訖、累積水量、注水秒數、流速、動作與說明文字，
   以及一整杯沖下來唸出的每一句話、每次震動與嗶聲。

   重新產生（只有在使用者確認要改配方之後才可以做）：
     node tests/golden.mjs --write                                              */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadApp, ROOT } from './harness.mjs';

export const FILE = path.join(ROOT, 'tests', 'golden.json');
const DOSES = [12, 20, 30, 40], TWEAKS = [-2, 0, 2];

const row = (s, text) => [s.start, s.end, s.target, s.pourSec, s.flow, s.pour ? 1 : 0, text(s.action), text(s.tip)];

export function collect() {
  const app = loadApp({ expose: ['ROASTS', 'PROCESSES', 'ORIGINS', 'DRIPPERS'] }), { T } = app;
  const masters = Object.keys(T.MASTERS), texts = [], idx = new Map();
  const text = t => { t = t || ''; if (!idx.has(t)) { idx.set(t, texts.length); texts.push(t); } return idx.get(t); };
  const out = { steps: {}, pre: {}, matrix: {}, dripper: {}, sound: {} };

  for (const m of masters) {
    for (const dose of DOSES) for (const tweak of TWEAKS) {
      const P = app.setup({ master: m, dose, tweak });
      out.steps[`${m}|${dose}|${tweak}`] = [P.temp, P.ratio, P.total, P.plan, text(P.grind), P.steps.map(s => row(s, text))];
    }
    const Q = app.setup({ master: m, preRoom: true });
    out.pre[m] = [Q.preRoom.g, Q.total, Q.steps.map(s => row(s, text))];
  }
  for (const r of Object.keys(T.ROASTS)) for (const p of Object.keys(T.PROCESSES)) for (const o of Object.keys(T.ORIGINS)) {
    const P = app.setup({ roast: r, process: p, origin: o }); out.matrix[`${r}|${p}|${o}`] = [P.temp, P.ratio, P.total, text(P.grind)];
  }
  for (const d of Object.keys(T.DRIPPERS)) { const P = app.setup({ dripper: d }); out.dripper[d] = [P.temp, P.ratio, P.total, text(P.grind)]; }

  /* 一整杯的聲音與震動：每個手法用全新的 App 跑，避免上一杯的狀態殘留 */
  for (const m of masters) {
    const a = loadApp(); a.setup({ master: m }); a.startBrew(); a.clock.run((a.T.P.plan + 2) * 1000, 100);
    out.sound[m] = { say: a.spoken.map(text), beep: a.beeps, buzz: a.buzzes };
  }
  return { texts, ...out };
}

/* 存檔時每筆一行：之後真的有人改配方，git diff 才看得出改了哪一杯 */
function stringify(g) {
  const sec = (k, v) => `${JSON.stringify(k)}:{\n${Object.entries(v).map(([a, b]) => `${JSON.stringify(a)}:${JSON.stringify(b)}`).join(',\n')}\n}`;
  return `{"texts":[\n${g.texts.map(t => JSON.stringify(t)).join(',\n')}\n],\n${['steps', 'pre', 'matrix', 'dripper', 'sound'].map(k => sec(k, g[k])).join(',\n')}}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes('--write')) { console.error('要重新產生基準請加 --write（只有配方確認要改時才這樣做）'); process.exit(1); }
  const g = collect(); fs.writeFileSync(FILE, stringify(g));
  JSON.parse(fs.readFileSync(FILE, 'utf8'));
  console.log(`已寫入 ${path.relative(ROOT, FILE)}：${Object.keys(g.steps).length} 組配方、${Object.keys(g.matrix).length} 組水溫矩陣、${Object.keys(g.sound).length} 杯聲音`);
}
