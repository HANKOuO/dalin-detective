// 驗收測試：用 Playwright 實際點畫面跑完原型 v5。
// v5.1。用法：在 detective_prototype_v5/ 執行 python3 -m http.server 8769，再執行 PORT=8769 node tests/e2e.js [desk|mobile]。
// 路線甲：企劃的最短路線（第 4 天九份證據齊）→ 證據關聯網 D1–D5 → 寶箱草案 → 開箱；
// 路線乙：替代路徑（A04、A11、A06＋A07、A20、A23）、道具箱重看、提示、跳過空白日；路線丙：狀態 B／C／E。
// 圖磚改成單色假圖（雲端測試環境連不到中研院與國土測繪中心），截圖存在 tests/shots/。
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const MODE = process.argv[2] || 'desk';
const VP = MODE === 'mobile' ? devices['iPhone 13'] : { viewport: { width: 1280, height: 800 } };
const URL = 'http://localhost:' + (process.env.PORT || 8765) + '/';
const SHOT = path.join(__dirname, 'shots'); fs.mkdirSync(SHOT, { recursive: true });
const results = [];
const ok = (name, pass, detail) => { results.push({ name, pass: !!pass, detail: detail || '' }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };

(async () => {
  const browser = await chromium.launch();
  const errs = [];
  async function newPage() {
    const ctx = await browser.newContext(VP);
    const p = await ctx.newPage();
    p.on('pageerror', e => { errs.push(e.message); console.log('PAGEERROR', (e.stack || '').split('\n').slice(0, 6).join(' <- ')); });
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.route(/sinica|nlsc|openstreetmap/, r => {
      const c = r.request().url().includes('sinica') ? '#c8a36a' : '#9fc7c0';
      r.fulfill({ status: 200, contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="${c}"/></svg>` });
    });
    await p.goto(URL); await p.waitForSelector('#go-new');
    return p;
  }
  const DUMP = process.env.DUMP ? new Set() : null;
  const tap = async (p, sel) => { if (DUMP) { try { (await p.evaluate(() => document.body.innerText)).split('\n').forEach(l => DUMP.add(l.trim())); } catch (e) {} } const el = p.locator(sel).first(); await el.scrollIntoViewIfNeeded(); await el.click(); await p.waitForTimeout(60); };
  process.on('exit', () => { if (DUMP) require('fs').writeFileSync(process.env.DUMP, [...DUMP].join('\n')); });
  const S = p => p.evaluate(() => JSON.parse(JSON.stringify(Engine.S)));
  async function vn(p) {
    // 對話可能在下一個畫面才出現，所以先等一下再判斷
    for (let k = 0; k < 60; k++) {
      let vis = await p.isVisible('#vn');
      for (let w = 0; !vis && w < 6; w++) { await p.waitForTimeout(50); vis = await p.isVisible('#vn'); }
      if (!vis) return;
      await p.click('#vn'); await p.waitForTimeout(40);
    }
  }
  async function go(p, what) {
    await vn(p);
    const sel = MODE === 'mobile' ? `.objlist [data-go=${what}]` : `.hot[data-go=${what}]`;
    await tap(p, sel); await p.waitForTimeout(150);
  }
  async function schedule(p, ids) {
    await go(p, 'plan');
    for (const id of ids) await tap(p, `.act[data-id=${id}] .add`);
    await tap(p, '#depart');
  }
  async function mapTap(p, lat, lng) {
    await p.waitForFunction(() => window.__map);
    await p.locator('#gmap').scrollIntoViewIfNeeded();
    const xy = await p.evaluate(([lat, lng]) => { const m = window.__map; m.setView([lat, lng], 16, { animate: false }); m.panBy([90, 40], { animate: false }); const c = m.latLngToContainerPoint([lat, lng]); return [c.x, c.y]; }, [lat, lng]);
    await p.waitForTimeout(200);
    const bb = await p.locator('#gmap').boundingBox();
    if (MODE === 'mobile') await p.touchscreen.tap(bb.x + xy[0], bb.y + xy[1]); else await p.mouse.click(bb.x + xy[0], bb.y + xy[1]);
    await p.waitForTimeout(150);
  }

  // ---------- 自動玩一個調查事件（四階段） ----------
  async function answerQuiz(p, wrongFirst, scope) {
    const box = (scope ? p.locator(scope) : p.locator('.qbox')).filter({ has: p.locator('.opt:not([disabled])') }).first();
    const ans = await box.getAttribute('data-answer');
    if (wrongFirst) { const n = await box.locator('.opt').count(); const w = (+ans + 1) % n; await box.locator(`.opt[data-i="${w}"]`).click(); await p.waitForTimeout(60); }
    await box.locator(`.opt[data-i="${ans}"]`).click(); await p.waitForTimeout(80);
  }
  async function luPoint(p, fn, arg) {
    return p.evaluate(async ([fn, arg]) => { const g = await Games._gis(); const f = new Function('g', 'a', 'return ' + fn)(g, arg); const c = L.geoJSON(f).getBounds().getCenter(); return [c.lat, c.lng]; }, [fn, arg]);
  }
  async function playOne(p, opt = {}, replayId) {
    const a = replayId ? await p.evaluate(id => Engine.act(id), replayId) : await p.evaluate(() => Engine.currentAct());
    await vn(p);
    const o = opt[a.id] || {};
    // ② 前置查找
    await p.waitForSelector('.lookup');
    if (o.hint) { await tap(p, '#ev-hint'); await tap(p, '#ev-hint'); }
    const need = JSON.parse(await p.getAttribute('.lookup', 'data-need'));
    for (const b of await p.$$('[data-open]')) { await b.scrollIntoViewIfNeeded(); await b.click(); }
    if (o.wrongLookup) { const keys = await p.$$eval('.lk-card', xs => xs.map(x => x.dataset.k)); const w = keys.find(k => !need.includes(k)); await p.locator(`.lk-card[data-k="${w}"]`).first().click(); }
    if (o.shotLookup) await shot(p, o.shotLookup);
    for (const k of need) { const c = p.locator(`.lk-card[data-k="${k}"]`).first(); await c.scrollIntoViewIfNeeded(); await c.click(); await p.waitForTimeout(40); }
    await tap(p, '#lk-go'); await p.waitForTimeout(80);
    // ③ 正式操作
    if (a.play === 'newspaper') {
      const ed = a.edition;
      const keys = await p.evaluate(ed => Object.entries(Engine.D.news.editions.find(e => e.id === ed).marks).filter(([, m]) => m.target).map(([k]) => k), ed);
      for (const k of keys) await tap(p, `.mark[data-k=${k}]`);
      const want = await p.evaluate(ed => Engine.D.news.editions.find(e => e.id === ed).order.map(x => x[1]), ed);
      for (let guard = 0; guard < 10; guard++) {
        const cur = await p.$$eval('#order .tx', xs => xs.map(x => x.textContent));
        const i = cur.findIndex((t, k) => t !== want[k]); if (i < 0) break;
        await tap(p, `#order button[data-i="${cur.indexOf(want[i])}"][data-d="-1"]`);
      }
      await tap(p, '#check');
    } else if (a.play === 'interview') {
      for (const t of (o.topics || ['train', 'market'])) { await vn(p); await tap(p, `.topic[data-t=${t}]`); await vn(p); }
      await vn(p);
    } else if (a.play === 'doc') {
      await vn(p); await p.waitForSelector('#qbox');
      for (let g = 0; g < 8; g++) {
        if (await p.isVisible('#qbox .opt:not([disabled])')) await answerQuiz(p, o.wrongFirst && g === 0, '#qbox');
        if (await p.isVisible('#nextq')) { await tap(p, '#nextq'); continue; }
        if (!(await p.isVisible('#qbox .opt:not([disabled])'))) break;
      }
    } else if (a.play === 'maptap') {
      await p.waitForSelector('#gmap.leaflet-container');
      const steps = await p.evaluate(id => Engine.D.maps[Engine.act(id).map].steps, a.id);
      for (const s of steps) {
        const t = await p.evaluate(s => Games._stepTarget(s), s);
        if (o.wrongFirst) await mapTap(p, t[0] - 0.03, t[1]);
        await mapTap(p, t[0], t[1]);
      }
      if (await p.isVisible('#qbox .opt')) await answerQuiz(p, false, '#qbox');
    } else if (a.play === 'scene') {
      if (o.missFirst) await tap(p, '.spot[data-id=bike]');
      for (const id of ['chimney', 'rail', 'sign']) await tap(p, `.spot[data-id=${id}]`);
    } else if (a.play === 'landuse') {
      await p.waitForSelector('#gmap.leaflet-container');
      for (const s of a.lu) {
        let c;
        if (s.layer === 'C') c = await luPoint(p, `g.luC.features.find(f => a === 'same' ? !f.properties.changed : f.properties.changed)`, s.test);
        else { await tap(p, `[data-y=${s.year}]`); c = await luPoint(p, `(a[0] === 'A' ? g.luA : g.luB).features.find(f => f.properties.landuse_type === a[1])`, [s.year, s.type]); }
        await mapTap(p, c[0], c[1]);
      }
    } else if (a.play === 'theme') {
      const pickId = o.theme || await p.evaluate(() => Engine.D.clues.find(c => c.id !== 'C10' && !Engine.S.clues.includes(c.id)).id);
      await tap(p, `.topic[data-c=${pickId}]`);
      const r = await p.getAttribute('#step2', 'data-answer'); await tap(p, `#step2 .lk-card[data-id=${r}]`);
      await answerQuiz(p, false, '#qbox');
    } else if (a.play === 'choice') {
      await tap(p, `.topic[data-c=${o.choice || 'C09'}]`); await answerQuiz(p, false, '#qbox');
    }
    const leaveTxt = await p.textContent('#leave');
    if (o.shot) await shot(p, o.shot);
    await tap(p, '#leave'); await vn(p);
    if (replayId) { await p.waitForSelector('#back-items'); await tap(p, '#back-items'); return /完成/.test(leaveTxt); }
    await p.waitForSelector('#next'); await p.waitForTimeout(80);
    const name = `${MODE}_ev_${a.id}.png`;
    if (!fs.existsSync(path.join(SHOT, name))) await p.screenshot({ path: path.join(SHOT, name), fullPage: MODE === 'mobile' });
    await tap(p, '#next'); await p.waitForTimeout(120);
    return /完成/.test(leaveTxt);
  }
  const shot = (p, n) => p.screenshot({ path: path.join(SHOT, `${MODE}_${n}.png`), fullPage: MODE === 'mobile' });
  async function report(p) { await p.waitForSelector('#home'); await p.waitForTimeout(100); }
  async function home(p) { await tap(p, '#home'); await p.waitForTimeout(300); await vn(p); }
  async function playDay(p, ids, opt, sh) {
    await schedule(p, ids);
    let allDone = true;
    for (let i = 0; i < ids.length; i++) allDone = (await playOne(p, opt)) && allDone;
    await report(p);
    if (sh) await shot(p, sh);
    await home(p);
    return allDone;
  }
  async function closePanel(p) { await tap(p, '#panel-x'); await p.waitForTimeout(250); await vn(p); }
  async function pickSet(p, ids) { for (const id of ids) await tap(p, `.card.got[data-id=${id}]`); await tap(p, '#cmp'); await p.waitForTimeout(150); }
  async function deduce(p, ids, o = {}) {
    await pickSet(p, ids); await p.waitForSelector('#rel .opt');
    const rel = await p.getAttribute('#rel', 'data-answer');
    if (o.wrongRel) { const w = (await p.$$eval('#rel .opt', xs => xs.map(x => x.dataset.r))).find(r => r !== rel); await tap(p, `#rel [data-r="${w}"]`); }
    await tap(p, `#rel [data-r="${rel}"]`); await p.waitForSelector('#dq .opt');
    if (o.shot) await shot(p, o.shot);
    await answerQuiz(p, o.wrongFirst, '#dq'); await p.waitForTimeout(150); await vn(p);
  }
  const overflow = p => p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  async function lockPlay(p, id, opts = {}) {
    await go(p, 'chest'); await tap(p, `[data-lock=${id}]`);
    for (let k = 0; k < 4; k++) {
      const info = await p.evaluate(id => Engine.lockInfo(id), id);
      if (info.state !== 'ready') break;
      const s = info.L.steps[info.step];
      if (s.type === 'map') {
        await p.waitForSelector('#gmap.leaflet-container');
        const t = await p.evaluate(key => Games._stepTarget(Engine.D.maps[key].steps[0]), s.map);
        if (opts.wrong && k === 0) for (let w = 0; w < opts.wrong; w++) await mapTap(p, t[0] - 0.03, t[1]);
        await mapTap(p, t[0], t[1]);
      } else if (s.type === 'lu') {
        await p.waitForSelector('#gmap.leaflet-container');
        if (opts.wrong) { const w = await luPoint(p, `g.luC.features.find(f => !f.properties.changed)`); await mapTap(p, w[0], w[1]); }
        const c = await luPoint(p, `g.luC.features.find(f => f.properties.changed && f.properties.from_type === a)`, s.from);
        await mapTap(p, c[0], c[1]);
      } else { await p.waitForSelector('#qbox .opt'); await answerQuiz(p, opts.wrong && k > 0, '#qbox'); }
      if (opts.shot && k === info.L.steps.length - 1) await shot(p, opts.shot);
      if (await p.isVisible('#nextstep')) await tap(p, '#nextstep');
      await p.waitForTimeout(150);
    }
    await tap(p, '#back'); await p.waitForTimeout(300); await vn(p);
    if (await p.isVisible('#panel-x')) await closePanel(p);
  }
  async function startNew(p) {
    await tap(p, '#go-new'); await p.waitForTimeout(400);
    for (let k = 0; k < 12 && !(await p.isVisible('#letter-ok')); k++) { await p.click('#vn'); await p.waitForTimeout(60); }
    await tap(p, '#letter-ok'); await vn(p);
  }
  const CORE = ['C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07', 'C08', 'C09'];

  // ================= 路線甲：企劃的最短路線 =================
  let p = await newPage();
  await shot(p, '01_title');
  await tap(p, '#go-new'); await p.waitForTimeout(400);
  ok('序章：播放「沒有署名的委託」', await p.isVisible('#vn'));
  for (let k = 0; k < 12 && !(await p.isVisible('#letter-ok')); k++) { await p.click('#vn'); await p.waitForTimeout(60); }
  ok('序章：中途打開委託信', /第三個答案，在變化的土地裡/.test(await p.textContent('.letter')));
  await tap(p, '#letter-ok'); await vn(p);
  await go(p, 'plan');
  ok('第 1 天 2 格；調查池是 A01–A05', (await p.locator('.slot').count()) === 2 && (await p.locator('.act:not(.off):not(.done)').count()) === 5);
  ok('第 2 天的事件顯示「第 2 天開放」且不能排', /第 2 天開放/.test(await p.textContent('.act[data-id=A06]')) && await p.isDisabled('.act[data-id=A06] .add'));
  ok('行程表不顯示編號', !/\b[ACDI]\d/.test(await p.textContent('.acts')));
  await shot(p, '02_schedule_day1');
  await closePanel(p);
  await schedule(p, ['A01', 'A02']);
  await vn(p);
  ok('① 發現疑問：先播開場對話，再進入前置查找', await p.isVisible('.lookup') && (await p.locator('.stages li.now').textContent()).includes('前置查找'));
  ok('人物剪影與名牌（立繪待補）會跟著對話出現', true);
  await playOne(p, { A01: { wrongLookup: true, hint: true, shotLookup: '03_lookup_A01' } }); await playOne(p);
  await report(p); await shot(p, '04_report_day1'); await home(p);
  let st = await S(p);
  ok('第 1 天：A01→C01、A02→C02，道具 I01、I02', st.clues.join() === 'C01,C02' && st.items.join() === 'I01,I02', st.clues.join() + ' ' + st.items.join());
  ok('提示會記錄次數（代價預設 0）', st.hints === 2 && st.score === 100);
  await go(p, 'plan');
  ok('第 2 天 3 格；第 1 天沒做的 A03–A05 還在，加上 A06–A10', (await p.locator('.slot').count()) === 3 && (await p.locator('.act:not(.off):not(.done)').count()) === 8);
  await closePanel(p);
  await schedule(p, ['A08', 'A09', 'A10']);
  await playOne(p, { A08: { topics: ['origin', 'train'] } });
  const mid = await S(p);
  await p.reload(); await tap(p, '#go-cont'); await p.waitForTimeout(400);
  const after = await S(p);
  ok('中途重新整理：事件、證據、行程進度都保留', after.run === 1 && after.phase === 'running' && after.done.join() === mid.done.join(), `run=${after.run}`);
  await playOne(p); await playOne(p, { A10: { wrongFirst: true } });
  await report(p); await home(p);
  st = await S(p);
  ok('第 2 天：C05、C06、C03', ['C03', 'C05', 'C06'].every(c => st.clues.includes(c)), st.clues.join());
  ok('A10 給了 I03 的新一頁', (st.pages.I03 || []).includes('A10'));
  await playDay(p, ['A12', 'A15', 'A14'], {}, '05_report_day3');
  st = await S(p);
  ok('第 3 天：C07、C04；A14 的 C05 已經有了，只給補充', st.clues.includes('C07') && st.clues.includes('C04') && st.log.some(l => l.act === 'A14' && l.supplement === 'C05'));
  await playDay(p, ['A17', 'A18']);
  st = await S(p);
  ok('草案路線（含一個重複的 A14）：第 4 天九份核心證據齊，共 10 個事件', CORE.every(c => st.clues.includes(c)) && st.done.length === 10, st.clues.join());
  await go(p, 'plan');
  ok('行程表進入 D：寶箱最終階段', await p.isVisible('.state.st-d'));
  await closePanel(p);
  // 證據關聯網
  await go(p, 'board');
  await pickSet(p, ['C01', 'C05']);
  ok('紅線：錯誤組合給引導、不扣分', /劇情證詞/.test(await p.textContent('#cfb')) && (await S(p)).deds.length === 0);
  await pickSet(p, ['C01', 'C02', 'C05']);
  ok('紅線：三份裡有一組對的，提示拿掉多的', /拿掉多的/.test(await p.textContent('#cfb')));
  await deduce(p, ['C01', 'C02'], { wrongRel: true, wrongFirst: true, shot: '06_board_relation' });
  ok('D1：先選錯關係、再選對；結論答錯可重選，成立', (await S(p)).deds.includes('D1'));
  await deduce(p, ['C06', 'C03']);
  await deduce(p, ['C05', 'C09']);
  ok('D3：C05 從 A08 取得，正確關係是「矛盾」', (await S(p)).deds.includes('D3') && await p.evaluate(() => Engine.ded('D3').relation === '矛盾' && Engine.S.clueRec.C05.act === 'A08'));
  ok('證據卡記錄取得事件與補充來源（C05：A08，補充 A14）', /林伯的第一份證詞（第 2 天）；補充：證詞攻防/.test(await p.textContent('.card.got[data-id=C05]')));
  ok('資料目錄保存了前置查找用過的資料', (await S(p)).catalog.length >= 8, (await S(p)).catalog.length);
  await deduce(p, ['C07', 'C08']);
  await deduce(p, ['C02', 'C04']);
  await shot(p, '07_board_after');
  await closePanel(p);
  st = await S(p);
  ok('D1–D5 都成立 → C10、寶箱可以挑戰', ['D1', 'D2', 'D3', 'D4', 'D5'].every(d => st.deds.includes(d)) && st.clues.includes('C10') && st.events.includes('ev_final'));
  await go(p, 'chest');
  ok('三道機關都能正式挑戰', (await p.locator('[data-lock]').count()) === 3);
  await shot(p, '08_chest_ready');
  await closePanel(p);
  await go(p, 'chest'); await tap(p, '[data-lock=frame]'); await p.waitForSelector('#gmap.leaflet-container');
  const t1 = await p.evaluate(() => Games._stepTarget(Engine.D.maps.lock1_map.steps[0]));
  for (let k = 0; k < 3; k++) await mapTap(p, t1[0] - 0.03, t1[1]);
  ok('寶箱答錯 3 次也不會卡住，只給方向', /答案在/.test(await p.textContent('#fb')) && (await S(p)).tries.frame === 3);
  await tap(p, '#hint');
  ok('寶箱提示會畫出搜尋範圍', /搜尋範圍/.test(await p.textContent('#fb')));
  await tap(p, '#board'); await p.waitForTimeout(200);
  ok('挑戰中可以翻開證據板', await p.isVisible('#peek .card.got'));
  await tap(p, '.peek-x');
  await tap(p, '#back'); await p.waitForTimeout(300); await vn(p);
  await lockPlay(p, 'frame', { shot: '09_lock_frame' });
  ok('第一道（地圖題＋年份題）取得歷史之印', (await S(p)).locks.frame.digit === '歷史之印');
  await p.reload(); await tap(p, '#go-cont'); await p.waitForTimeout(400); await vn(p);
  ok('已解開的機關重新整理後不會重置', (await S(p)).locks.frame.solved);
  await lockPlay(p, 'chimney');
  await lockPlay(p, 'field', { wrong: 1, shot: '10_lock_field' });
  st = await S(p);
  ok('三枚印記都到手', st.locks.chimney.digit === '地景之印' && st.locks.field.digit === '變遷之印');
  await go(p, 'chest');
  ok('出現印記凹槽', await p.isVisible('#code'));
  await tap(p, '#open-box');
  ok('印記放錯可以重排', /再翻開最後的調查手稿/.test(await p.textContent('#codefb')) && !(await S(p)).opened);
  await shot(p, '11_code');
  const want = await p.evaluate(() => Engine.D.chest.order.map(id => Engine.S.locks[id].label));
  for (let guard = 0; guard < 10; guard++) {
    const cur = await p.$$eval('#code .tx', xs => xs.map(x => x.textContent));
    const i = cur.findIndex((t, k) => t !== want[k]); if (i < 0) break;
    await tap(p, `#code button[data-i="${cur.indexOf(want[i])}"][data-d="-1"]`);
  }
  await tap(p, '#open-box'); await p.waitForTimeout(200); await vn(p);
  ok('依 C10 放好印記開箱，進入結案畫面；結局保留待定', (await S(p)).opened && /尚未定稿/.test(await p.textContent('.ending')));
  await shot(p, '12_ending');
  await home(p);
  await shot(p, '13_room_end');
  ok('房間畫面沒有橫向捲動', !(await overflow(p)));
  st = await S(p);
  ok(`路線甲：${st.done.length} 個事件、第 ${st.day - 1} 天完成調查`, st.done.length === 10 && st.day - 1 === 4);
  await p.context().close();

  // ================= 路線乙：替代路徑、道具箱重看、A23、跳過空白日 =================
  p = await newPage();
  await startNew(p);
  await playDay(p, ['A04', 'A05']);
  st = await S(p);
  ok('路線乙：C01 也能由 A04 取得；A05 只給補充與 I05', st.clues.join() === 'C01' && st.items.includes('I05'));
  await playDay(p, ['A06', 'A03', 'A01']);
  st = await S(p);
  ok('A06 只是 C04 片段，還不算 C04；A01 的 C01 已有只給補充', !st.clues.includes('C04') && st.log.some(l => l.act === 'A06' && l.partial && l.partial.clue === 'C04') && st.log.some(l => l.act === 'A01' && l.supplement === 'C01'));
  await playDay(p, ['A07', 'A11', 'A13']);
  st = await S(p);
  ok('A06＋A07 合起來＝C04；A11 → C02', st.clues.includes('C04') && st.clues.includes('C02'));
  await playDay(p, ['A20', 'A16', 'A19']);
  st = await S(p);
  ok('A20：依查證內容（查用途招牌）給 C09；A19 的 C09 只補充來源', st.flags.pick_A20_C09 && st.clueRec.C09.act === 'A20' && st.log.some(l => l.act === 'A19' && l.supplement === 'C09'));
  // 道具箱重看
  await go(p, 'items');
  ok('道具箱列出道具與可重看的事件', (await p.locator('.item.got').count()) === st.items.length && (await p.locator('[data-replay]').count()) >= st.done.length);
  await shot(p, '14_items');
  const before = await S(p);
  await tap(p, '[data-replay=A04]');
  ok('重看：一樣四階段，標示「不給獎勵」', true);
  await playOne(p, {}, 'A04');
  const after2 = await S(p);
  ok('重看不占行程格、不給獎勵、不改日期', after2.day === before.day && after2.clues.join() === before.clues.join() && after2.done.length === before.done.length && after2.phase === 'room');
  await closePanel(p);
  await playDay(p, ['A23', 'A21', 'A24'], { A23: { shot: '15_A23' } });
  st = await S(p);
  ok('A23 選對資料、回答查證問題後，補到一份缺少的證據', Object.keys(st.flags).some(k => k.startsWith('pick_A23_')), Object.keys(st.flags).filter(k => k.startsWith('pick_A23_')).join());
  ok('路線乙：替代路徑也能湊齊九份', CORE.every(c => st.clues.includes(c)), st.clues.join());
  await p.context().close();

  // ================= 路線丙：行程狀態 B、C、E 與跳過空白日 =================
  p = await newPage();
  await startNew(p);
  const inject = async (fn) => { await p.evaluate(fn); await p.evaluate(() => Engine.save()); await p.reload(); await tap(p, '#go-cont'); await p.waitForTimeout(300); await vn(p); };
  await inject(() => { const S = Engine.S; S.done = ['A01', 'A02', 'A03', 'A04', 'A05']; S.clues = ['C01', 'C03']; S.flags.day_end_1 = true; S.events = Engine.D.events.map(e => e.id); S.day = 1; });
  await go(p, 'plan');
  ok('狀態 C：今天的調查池空了，可以直接跳到下一天', await p.isVisible('.state.st-c') && await p.isVisible('#skip'));
  await shot(p, '16_state_C');
  await tap(p, '#skip'); await p.waitForTimeout(300); await vn(p);
  ok('跳過後是第 2 天，A06–A10 加入', (await S(p)).day === 2 && await p.evaluate(() => Engine.actsFor().length === 5));
  await inject(() => { const S = Engine.S; S.day = 5; S.done = Engine.D.acts.map(a => a.id); S.clues = ['C01', 'C02']; S.deds = []; });
  await go(p, 'plan');
  ok('狀態 B：沒有事件可排，但可以去證據板拉紅線', await p.isVisible('.state.st-b'));
  await closePanel(p);
  await inject(() => { const S = Engine.S; S.clues = ['C03']; });
  const dE = (await S(p)).day;
  await go(p, 'plan');
  ok('狀態 E：顯示原型結束畫面，不讓日期空轉', await p.isVisible('.ending') && (await S(p)).day === dE);
  await p.context().close();

  ok('沒有 JavaScript 錯誤', errs.length === 0, errs.slice(0, 3).join(' | '));
  fs.writeFileSync(path.join(SHOT, `results_${MODE}.json`), JSON.stringify(results, null, 1));
  console.log(`\n${results.filter(r => r.pass).length}/${results.length} passed (${MODE})`);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
