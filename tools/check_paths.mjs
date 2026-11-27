// v5 依賴與可達性檢查：調查事件（只看日期開放）→ 核心證據 → 證據關聯網 → 主線節點 → 寶箱。
// 1) 每個事件的玩法設定、前置查找、三階段提示、道具都齊；2) 每份核心證據至少兩條取得路線；
// 3) 隨機模擬 2000 個玩家（每天隨機排滿當天格數），檢查最多 14 格內能湊齊九份證據的比例、最短路線，
//    以及不會停在「沒有事件可排、也沒有新的一天」卻沒破關；4) 輸出 docs/dependency.md。
// 用法：node tools/check_paths.mjs
import fs from 'fs';
const R = p => JSON.parse(fs.readFileSync(new URL('../data/' + p, import.meta.url)));
const acts = R('investigations.json').investigations, clues = R('clues.json').clues, deds = R('deductions.json').deductions,
  events = R('events.json').events, chest = R('chest.json').chest, docs = R('docs.json').docs, maps = R('maps.json').maps, news = R('newspaper.json'),
  items = R('items.json').items, days = R('days.json');
let fail = 0; const ok = (m, c) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
function cond(c, S) {
  if (c == null) return true;
  if (typeof c === 'string') { const [k, v] = c.split(':');
    return k === 'clue' ? S.clues.has(v) : k === 'flag' ? !!S.flags[v] : k === 'ded' ? S.deds.has(v) : k === 'done' ? S.done.has(v) : k === 'day' ? S.day >= +v : (() => { throw new Error(c); })(); }
  if (c.all) return c.all.every(x => cond(x, S)); if (c.any) return c.any.some(x => cond(x, S));
  throw new Error(JSON.stringify(c));
}
const CORE = clues.filter(c => c.id !== 'C10').map(c => c.id);
ok('24 個調查事件 A01–A24', acts.length === 24 && acts.every((a, i) => a.id === 'A' + String(i + 1).padStart(2, '0')));
ok('事件依日期開放：第 1–5 天各一批', [1, 2, 3, 4, 5].every(d => acts.filter(a => a.day === d).length >= 4) && acts.every(a => a.day === 1 ? a.open == null : a.open === 'day:' + a.day));
const catalog = R('catalog.json').sources, catIds = new Set(catalog.map(x => x.id));
const lkOk = a => { const l = a.lookup;
  if (l.form === '快速準備') return l.cards.length === 3 && l.answer >= 0 && l.answer < 3;
  if (l.form === '圖資查找') return l.options.every(i => catIds.has(i)) && l.need.every(i => l.options.includes(i));
  if (l.form === '深度探索') { const keys = l.groups.flatMap(g => g.cards.map(c => c.cat || c.t)); return l.groups.every(g => g.cards.every(c => !c.cat || catIds.has(c.cat))) && l.need.every(k => keys.includes(k)); }
  return false; };
ok('每個事件都有開場對話、前置查找（三種形式之一，答案找得到）、三階段提示', acts.every(a => a.intro.length && lkOk(a) && a.hints.length === 3));
ok('前置查找三種形式都有用到', ['深度探索', '圖資查找', '快速準備'].every(f => acts.some(a => a.lookup.form === f)));
ok('資料目錄每份都有驗證狀態（已驗證／待考證／DEMO／虛構劇情）', catalog.every(x => ['已驗證', '待考證', 'DEMO', '虛構劇情'].includes(x.status)));
ok('C01–C09 都記錄主張、年代、位置與驗證狀態', clues.filter(c => c.id !== 'C10').every(c => c.claim && c.year && c.place && c.status));
ok('每個事件的玩法設定都存在', acts.every(a => a.play === 'doc' ? !!docs[a.doc] : a.play === 'maptap' ? !!maps[a.map] : a.play === 'newspaper' ? news.editions.some(e => e.id === a.edition) : a.play === 'interview' ? !!a.who : a.play === 'landuse' ? !!(a.lu && a.lu.length) : a.play === 'theme' ? !!a.themes : a.play === 'choice' ? !!a.choices : a.play === 'scene'));
ok('道具 I01–I12 都有事件會給', items.every(i => acts.some(a => a.items.includes(i.id))));
ok('事件引用的道具都存在', acts.every(a => a.items.concat(a.uses || []).every(i => items.some(x => x.id === i))));
ok('寶箱地圖題的設定都存在', chest.locks.every(l => l.steps.every(s => s.type !== 'map' || !!maps[s.map])));
const rels = deds.flatMap(d => d.variants ? Object.values(d.variants).map(v => v.relation) : [d.relation]);
ok('推理 D1–D5 都必要，關係涵蓋支持／矛盾／證據不足（D3 依 C05 來源）', deds.length === 5 && deds.every(d => d.required) && ['支持', '矛盾', '證據不足'].every(r => rels.includes(r)));
CORE.forEach(id => {
  const routes = acts.filter(a => a.gives === id || (a.choices && a.choices[id])).map(a => a.part_of ? a.part_of.join('＋') : a.id);
  ok(`${id} 至少兩條取得路線（${Array.from(new Set(routes)).join('、')}；另有 A23）`, new Set(routes).size >= 2);
});

// ---- 模擬 ----
const slots = d => (days.days.find(x => x.day === d) || { slots: days.default_slots }).slots;
function finish(S, a) {
  if (a.gives === 'choice') { const m = Object.keys(a.choices).find(c => !S.clues.has(c)) || Object.keys(a.choices)[0]; S.flags['pick_' + a.id + '_' + m] = true; }
  if (a.gives === 'theme') { const m = CORE.find(c => !S.clues.has(c)); if (m) S.flags['pick_' + a.id + '_' + m] = true; }
  S.done.add(a.id);
  let ch = true; while (ch) { ch = false; clues.forEach(c => { if (!S.clues.has(c.id) && c.rule && cond(c.rule, S)) { S.clues.add(c.id); ch = true; } }); }
}
function play(pick) {
  const S = { day: 1, done: new Set(), clues: new Set(), deds: new Set(), flags: {} }; let used = 0, stuck = false, at = null;
  for (let guard = 0; guard < 40 && !CORE.every(c => S.clues.has(c)); guard++) {
    const pool = acts.filter(a => !S.done.has(a.id) && cond(a.open, S));
    if (!pool.length) { if (acts.some(a => !S.done.has(a.id))) { S.day++; continue; } stuck = true; break; }
    pick(pool, S).slice(0, slots(S.day)).forEach(a => { if (!CORE.every(c => S.clues.has(c))) { finish(S, a); used++; } });
    if (CORE.every(c => S.clues.has(c))) at = { day: S.day, used };
    S.day++;
  }
  return { ok: CORE.every(c => S.clues.has(c)), used, stuck, day: at && at.day };
}
let rnd = 7; const rand = () => (rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648;
const shuffle = xs => xs.map(x => [rand(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
const runs = Array.from({ length: 2000 }, () => play(pool => shuffle(pool)));
ok('隨機排程：2000 個玩家都能湊齊九份證據，沒有卡住', runs.every(r => r.ok && !r.stuck));
const used = runs.map(r => r.used).sort((a, b) => a - b), med = used[1000];
console.log(`     隨機排程用掉的事件數：最少 ${used[0]}、中位數 ${med}、最多 ${used.at(-1)}；在 14 格內湊齊的比例 ${(runs.filter(r => r.used <= 14).length / 20).toFixed(1)}%`);
// 貪心：優先排還沒拿到的證據
const greedy = play((pool, S) => pool.slice().sort((x, y) => {
  const v = a => { const c = a.gives === 'choice' ? Object.keys(a.choices).find(c => !S.clues.has(c)) : a.gives; return c && c !== 'theme' && !S.clues.has(c) && !a.part_of ? 0 : 1; };
  return v(x) - v(y);
}));
ok(`有方向的玩家：${greedy.used} 個事件、第 ${greedy.day} 天湊齊（企劃目標 12–14 個事件內）`, greedy.ok && greedy.used <= 14);
const sample = ['A01', 'A02', 'A08', 'A09', 'A10', 'A12', 'A15', 'A14', 'A17', 'A18'];
{ const S = { day: 1, done: new Set(), clues: new Set(), deds: new Set(), flags: {} }; sample.forEach(id => finish(S, acts.find(a => a.id === id)));
  ok('規則草案的最短路線範例可以湊齊九份', CORE.every(c => S.clues.has(c))); }

// ---- 依賴圖 ----
const lines = ['# v5 依賴圖', '', '由 tools/check_paths.mjs 產生。事件只看日期開放；箭頭表示「完成這個事件會給這份證據」。', '', '```mermaid', 'flowchart LR'];
[1, 2, 3, 4, 5].forEach(d => { lines.push(`  subgraph day${d}[第 ${d} 天]`); acts.filter(a => a.day === d).forEach(a => lines.push(`    ${a.id}["${a.id} ${a.title}"]`)); lines.push('  end'); });
acts.forEach(a => {
  if (a.gives === 'choice') Object.keys(a.choices).forEach(c => lines.push(`  ${a.id} -. 依查證內容 .-> ${c}`));
  else if (a.gives === 'theme') lines.push(`  ${a.id} -. 自選 .-> CORE9`);
  else if (a.gives) lines.push(`  ${a.id} ${a.part_of ? '-- 片段 -->' : '-->'} ${a.gives}`);
});
deds.forEach(d => d.set.forEach(c => lines.push(`  ${c} --- ${d.id}`)));
deds.filter(d => d.required).forEach(d => lines.push(`  ${d.id} --> C10`));
lines.push('  C10 --> chest[三道機關 → 歷史之印、地景之印、變遷之印]', '```', '');
fs.writeFileSync(new URL('../docs/dependency.md', import.meta.url), lines.join('\n'));
console.log(fail ? `\n${fail} 項失敗` : '\n全部通過');
process.exit(fail ? 1 : 0);
