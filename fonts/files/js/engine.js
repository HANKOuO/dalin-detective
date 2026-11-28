/* 遊戲狀態與規則引擎（v5）：存檔、條件、調查事件、核心證據、證據關聯網、主線節點、行程狀態、道具、提示、寶箱。
   v5：24 個事件只看日期開放（open: "day:N"），沒做的一直留在調查池；每個事件四階段，完成時給核心證據與道具。
   同一份核心證據只拿一次；已經有了，其他路線只給補充說明與道具頁。完成的事件從道具箱重看，不占行程格、不再給獎勵。
   這個檔案不碰畫面，畫面在 js/ui.js；玩法在 js/games.js。 */
(function () {
  'use strict';
  const KEY = 'dalin-sealed-proto-v5_1';
  const D = {};
  let S = null;

  const blank = () => ({
    v: 5.1, day: 1,
    items: [], pages: {}, catalog: [], clueRec: {}, notes: {},   // v5.1：資料目錄、證據的取得事件、補充來源     // pages[I03] = ['A03','A10']：道具上每一頁對應一個完成的事件
    hints: 0, hintLog: {}, score: null,   // 提示次數；score 由 rules.json 的 hint_cost 扣（預設 0）
    phase: 'room',            // room：在事務所；running：正在跑當天行程
    plan: [], run: 0,
    facts: [], clues: [], fresh: [], done: [],
    flags: { new_game: true }, events: [],
    deds: [], freshDeds: [], combos: 0,
    locks: {}, tries: {},     // locks[id] = {step, solved, digit}；tries 只做統計，不會鎖住玩家
    asked: {}, editions: [], log: [], opened: false
  });

  // ---------- 存檔 ----------
  function hasSave() { try { return !!localStorage.getItem(KEY); } catch (e) { return false; } }
  function load() {
    try { const raw = localStorage.getItem(KEY); S = raw ? Object.assign(blank(), JSON.parse(raw)) : blank(); }
    catch (e) { S = blank(); }
    return S;
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 無痕模式：可以玩，但不能存 */ } }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) {} S = blank(); save(); return S; }

  // ---------- 條件 ----------
  // 字串："fact:x"、"clue:C02"、"flag:x"、"ded:R1"、"done:A09"
  // 物件：{all:[...]}、{any:[...]}、{count:[...], gte:n}、{clues_gte:n}
  function cond(c, st) {
    st = st || S;
    if (c == null) return true;
    if (typeof c === 'string') {
      const [k, v] = c.split(':');
      if (k === 'fact') return st.facts.includes(v);
      if (k === 'clue') return st.clues.includes(v);
      if (k === 'flag') return !!st.flags[v];
      if (k === 'ded') return st.deds.includes(v);
      if (k === 'done') return st.done.includes(v);
      if (k === 'day') return st.day >= +v;
      throw new Error('看不懂的條件：' + c);
    }
    if (c.all) return c.all.every(x => cond(x, st));
    if (c.any) return c.any.some(x => cond(x, st));
    if (c.count) return c.count.filter(x => cond(x, st)).length >= c.gte;
    if (c.clues_gte != null) return st.clues.length >= c.clues_gte;
    throw new Error('看不懂的條件：' + JSON.stringify(c));
  }

  // ---------- 片段與線索 ----------
  function addFacts(list) {
    const fresh = [];
    (list || []).forEach(f => { if (!S.facts.includes(f)) { S.facts.push(f); fresh.push(f); } });
    return fresh;
  }
  function evalClues() {
    const got = [];
    let changed = true;
    while (changed) {   // C08 需要 C07，所以重算到穩定為止
      changed = false;
      D.clues.forEach(c => {
        if (c.rule && !S.clues.includes(c.id) && cond(c.rule)) { S.clues.push(c.id); S.fresh.push(c.id); got.push(c.id); changed = true; }
      });
    }
    return got;
  }
  const clue = id => D.clues.find(c => c.id === id);
  const CORE = () => D.clues.filter(c => c.id !== 'C10').map(c => c.id);
  const coreDone = () => CORE().every(id => S.clues.includes(id));

  // ---------- 調查事件與行程 ----------
  function slotsFor(day) { const d = D.days.days.find(x => x.day === day); return d ? d.slots : D.days.default_slots; }
  function dayNote(day) { const d = D.days.days.find(x => x.day === day); return d && d.note || ''; }
  const act = id => D.acts.find(a => a.id === id);
  const place = id => D.places.find(p => p.id === id) || { name: id, scene: 'out' };
  const isOpen = a => cond(a.open);
  const exhausted = a => S.done.includes(a.id);
  function actsFor() { return D.acts.filter(a => isOpen(a) && !exhausted(a)); }
  function lockedActs() { return D.acts.filter(a => !isOpen(a) && !exhausted(a)); }

  /** 行程表狀態（企劃 A～E）。日期只有在玩家真的排了事件時才會往前走。
      A：有事件可排。B：沒有可排的事件，但事務所裡有主線節點或推理可以做。
      C：今天的調查池是空的，之後幾天還有新事件（可以直接跳到下一天）。D：九份核心證據齊了，進入寶箱最終階段。
      E：原型內容全部做完。 */
  function schedState() {
    const avail = actsFor(), locked = lockedActs();
    const canCombine = D.deds.deductions.some(d => !S.deds.includes(d.id) && d.set.every(c => S.clues.includes(c)));
    const pendingEv = D.events.some(e => !S.events.includes(e.id) && cond(e.when));
    let state;
    if (S.opened) state = 'E';
    else if (coreDone()) state = 'D';
    else if (avail.length) state = 'A';
    else if (pendingEv || canCombine) state = 'B';
    else if (locked.length) state = 'C';
    else state = 'E';
    return { state, avail, locked, canCombine, pendingEv };
  }
  function startDay(plan) {
    const n = slotsFor(S.day), avail = actsFor().map(a => a.id);
    if (!plan.length || plan.length > n || plan.some(id => !avail.includes(id)) || new Set(plan).size !== plan.length) throw new Error('行程不合法');
    S.plan = plan.slice(); S.run = 0; S.phase = 'running'; save();
  }
  /** 一個事件結束：facts 是這次拿到的片段（引擎會去掉已有的）；done 表示事件完成，之後不能再排 */
  /** 這個事件完成時給哪一份核心證據；A20（choice）、A23（theme）由玩家實際查證的內容決定，所以這裡是 null */
  function intended(a) { return a.gives === 'theme' || a.gives === 'choice' ? null : (a.gives || null); }
  /** give：玩法回傳的「實際查證到的證據」（A20、A23） */
  function finishActivity(id, facts, extra, done, give) {
    const a = act(id);
    const before = S.clues.slice();
    const newFacts = addFacts(facts);
    let newItems = [], supplement = null, partial = null;
    if (done && !S.done.includes(id)) {
      if (give && !(a.gives === 'theme' && before.includes(give))) S.flags['pick_' + id + '_' + give] = true;
      S.done.push(id);
      a.items.forEach(it => {
        if (!S.items.includes(it)) { S.items.push(it); newItems.push(it); }
        (S.pages[it] = S.pages[it] || []).includes(id) || S.pages[it].push(id);
      });
    }
    if (extra) extra(S);
    const newClues = evalClues();
    newClues.forEach(c => { S.clueRec[c] = { act: id, day: S.day }; });
    if (done) {
      const want = give || intended(a);
      if (want && before.includes(want)) { supplement = want; (S.notes[want] = S.notes[want] || []).includes(id) || S.notes[want].push(id); }   // 已經有了：補充來源
      else if (want && !S.clues.includes(want) && a.part_of) partial = { clue: want, need: a.part_of.filter(x => !S.done.includes(x)) };
    }
    S.log.push({ day: S.day, act: id, facts: newFacts, clues: newClues, items: newItems, supplement, partial, done: !!done });
    S.run++;
    save();
    return { newFacts, newClues, newItems, supplement, partial, done: !!done };
  }
  function currentAct() { return S.phase === 'running' ? act(S.plan[S.run]) : null; }
  function dayOver() { return S.phase === 'running' && S.run >= S.plan.length; }
  function dayLog(day) { return S.log.filter(l => l.day === day); }
  /** 今天的調查池是空的，但之後幾天還有事件：直接跳到下一天（不會讓日期無限空轉，因為只有 locked 有東西時才能用） */
  function skipDay() {
    if (actsFor().length || !lockedActs().length) return false;
    S.flags['day_end_' + S.day] = true; S.day++; evalClues(); save(); return true;
  }
  // ---------- 提示：代價由 rules.json 設定（預設 0） ----------
  function useHint(id, level) {
    const cost = (D.rules && D.rules.hint_cost) || 0;
    S.hints++; S.hintLog[id] = Math.max(S.hintLog[id] || 0, level);
    if (S.score == null) S.score = (D.rules && D.rules.start_score) || 100;
    S.score = Math.max(0, S.score - cost);
    save();
    return { cost, score: S.score };
  }
  const item = id => D.items.find(i => i.id === id);
  // ---------- 資料目錄 ----------
  const source = id => D.catalog.sources.find(x => x.id === id);
  function addCatalog(id) { if (id && !S.catalog.includes(id)) { S.catalog.push(id); save(); return true; } return false; }
  /** 證據卡要顯示的內容（C05 依取得事件不同） */
  function clueView(id) {
    const c = clue(id), rec = S.clueRec[id], v = c.variants && rec && c.variants[rec.act];
    return Object.assign({}, c, v || {}, { rec, notes: S.notes[id] || [] });
  }
  function endDay() {
    S.flags['day_end_' + S.day] = true;
    S.lastReport = S.day;
    S.day++; S.plan = []; S.run = 0; S.phase = 'room';
    evalClues();
    save();
  }

  // ---------- 證據關聯網：選 2–3 份證據 → 拉紅線 → 選關係 → 選結論 ----------
  const sameSet = (x, ids) => x.length === ids.length && x.every(c => ids.includes(c));
  /** D3 這類題目：關係與選項依某份證據的取得事件決定 */
  function resolve(d) {
    if (!d || !d.variants) return d;
    const rec = S.clueRec[d.by_source], key = rec && d.variants[rec.act] ? rec.act : Object.keys(d.variants)[0];
    return Object.assign({}, d, d.variants[key], { variant: key });
  }
  const ded = id => resolve(D.deds.deductions.find(d => d.id === id));
  function combine(ids) {
    S.combos++; save();
    const d = resolve(D.deds.deductions.find(x => sameSet(x.set, ids)));
    if (d) return S.deds.includes(d.id) ? { type: 'known', ded: d } : { type: 'question', ded: d };
    // 選了三份，其中兩份剛好是一組：提示玩家拿掉多的那份
    const sub = D.deds.deductions.find(x => !S.deds.includes(x.id) && x.set.length < ids.length && x.set.every(c => ids.includes(c)));
    if (sub) return { type: 'hint', text: `這條紅線牽了太多份。其中${sub.set.map(c => D.label(c)).join('、')}好像有關，拿掉多的那份試試。` };
    const h = D.deds.hints.find(x => sameSet(x.set, ids));
    return h ? { type: 'hint', text: h.text } : { type: 'miss', text: D.deds.miss };
  }
  function checkRelation(id, rel) {
    const ok = ded(id).relation === rel;
    if (!ok) { S.tries['rel_' + id] = (S.tries['rel_' + id] || 0) + 1; save(); }
    return ok;
  }
  /** 回答推理題：ok 由畫面依選項判斷（R3 的選項由 DEMO 資料計算）。答錯不扣分。 */
  function answerDed(id, ok) {
    const d = ded(id);
    if (!ok) { S.tries['ded_' + id] = (S.tries['ded_' + id] || 0) + 1; save(); return { type: 'wrong' }; }
    if (!S.deds.includes(id)) { S.deds.push(id); S.freshDeds.push(id); if (d.flag) S.flags[d.flag] = true; }
    evalClues(); save();
    return { type: 'new', ded: d };
  }

  // ---------- 主線節點 ----------
  function pendingEvent(where) { return D.events.find(e => e.where === where && !S.events.includes(e.id) && cond(e.when)) || null; }
  function markEvent(id) {
    const e = D.events.find(x => x.id === id);
    if (!S.events.includes(id)) S.events.push(id);
    if (e && e.set) S.flags[e.set] = true;
    if (id === 'ev_open') S.flags.new_game = false;
    evalClues();
    save();
  }

  // ---------- 寶箱：隨時可以觀察；取得 C10 才能正式挑戰；答錯沒有上限 ----------
  const lockDef = id => D.chest.locks.find(l => l.id === id);
  function lockInfo(id) {
    const L = lockDef(id);
    const st = S.locks[id] || { step: 0 };
    const checks = (L.checklist || []).map(([c, label]) => { const [t, x] = c.split(':'); const o = t === 'clue' ? D.clues.find(k => k.id === x) : t === 'ded' ? D.deds.deductions.find(k => k.id === x) : null;
      return { label, name: o ? (t === 'ded' ? '推理：' + o.title : o.name) : label, ok: cond(c) }; });
    if (st.solved) return { L, state: 'solved', digit: st.digit, label: st.label, checks };
    if (!cond(L.requires)) return { L, state: 'observe', checks };
    return { L, state: 'ready', step: st.step || 0, checks, tries: S.tries[id] || 0 };
  }
  /** answer：由資料算出的答案（第三道）；memo：步驟之間要記住的東西（例如點到的地塊） */
  function tryStep(id, ok, answer, memo) {
    const info = lockInfo(id);
    if (info.state !== 'ready') return { state: info.state };
    if (!ok) { S.tries[id] = (S.tries[id] || 0) + 1; save(); return { state: 'wrong', tries: S.tries[id] }; }
    const st = S.locks[id] || { step: 0 };
    st.step = (st.step || 0) + 1;
    if (memo) st.memo = Object.assign(st.memo || {}, memo);
    if (st.step >= info.L.steps.length) {
      const ans = info.L.answer === 'computed' ? answer : info.L.answer;
      st.solved = true; st.digit = ans; st.label = info.L.label.replace('{to}', ans); st.day = S.day;
    }
    S.locks[id] = st; save();
    return st.solved ? { state: 'solved', digit: st.digit } : { state: 'step', step: st.step };
  }
  const solvedCount = () => Object.values(S.locks).filter(x => x.solved).length;
  const allSolved = () => D.chest.locks.every(l => S.locks[l.id] && S.locks[l.id].solved);
  /** 最後依 C10 排出三個數字的順序 */
  function tryOpen(order) {
    const ok = allSolved() && order.length === D.chest.order.length && order.every((id, i) => id === D.chest.order[i]);
    if (ok) { S.opened = true; S.flags.opened = true; }
    else S.tries.code = (S.tries.code || 0) + 1;
    save();
    return ok;
  }

  async function loadData() {
    const j = p => Game.loadJSON(p);
    const [days, acts, places, clues, events, chest, news, inter, deds, facts, docs, maps, items, rules, catalog] = await Promise.all([
      j('data/days.json'), j('data/investigations.json'), j('data/places.json'), j('data/clues.json'), j('data/events.json'), j('data/chest.json'),
      j('data/newspaper.json'), j('data/interviews.json'), j('data/deductions.json'), j('data/facts.json'), j('data/docs.json'), j('data/maps.json'),
      j('data/items.json'), j('data/rules.json'), j('data/catalog.json')]);
    Object.assign(D, { days, acts: acts.investigations, places: places.places, clues: clues.clues, events: events.events, chest: chest.chest,
      news, inter, deds, facts: facts.facts, docs: docs.docs, maps: maps.maps, items: items.items, rules, catalog });
    // 畫面上不出現編號：句子裡的 A01／C01／D1／I01 換成名稱（純編號的欄位是程式用的參照，不動）
    const label = id => { const f = { A: () => D.acts.find(x => x.id === id), C: () => D.clues.find(x => x.id === id), D: () => D.deds.deductions.find(x => x.id === id), I: () => D.items.find(x => x.id === id) }[id[0]];
      const o = f && f(); return o ? `「${o.title || o.name}」` : id; };
    const SKIP = new Set(['_說明', 'standin', 'id', 'when', 'requires', 'set', 'need', 'order']);
    const walk = (o, k) => { if (typeof o === 'string') return /^(clue|ded|done|flag|day|fact|act):|^[ACDI]\d{1,2}$/.test(o) || SKIP.has(k) ? o : o.replace(/\b([ACI]\d\d|D\d)\b/g, label);
      if (Array.isArray(o)) return o.map(x => walk(x, k)); if (o && typeof o === 'object') { for (const kk of Object.keys(o)) o[kk] = walk(o[kk], kk); } return o; };
    ['acts', 'clues', 'events', 'chest', 'news', 'inter', 'deds', 'docs', 'maps', 'items', 'catalog', 'facts'].forEach(k => walk(D[k]));
    D.label = label;
    return D;
  }

  window.Engine = {
    D, get S() { return S; }, hasSave, load, save, reset, cond, addFacts, evalClues, clue, coreDone,
    slotsFor, dayNote, act, place, isOpen, actsFor, lockedActs, schedState, startDay, finishActivity, currentAct, dayOver, endDay,
    pendingEvent, markEvent, lockInfo, tryStep, solvedCount, allSolved, tryOpen, loadData, exhausted, combine, checkRelation, answerDed, ded, dayLog, blank,
    intended, skipDay, useHint, item, source, addCatalog, clueView
  };
})();
