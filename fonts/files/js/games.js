/* 調查玩法與寶箱機關（v5）。v5 每個事件都從頭玩（不看之前事件拿過的片段），所以同一種玩法可以給不同事件用，也可以從道具箱重看。
   每個玩法是一個 async 函式：畫在 el 裡，結束時回傳 {facts, extra, done}。
   片段只在「結束」時交給引擎，所以玩到一半重新整理不會重複得分；done 為 true 的事件之後不能再排。
   玩法：newspaper 報紙調查、doc 文件查證、maptap 歷史地圖、scene 場景探索、interview 人物訪談、landuse GIS 圖層判讀。 */
(function () {
  'use strict';
  const E = () => Engine, esc = s => Game.esc(s);
  const btn = (id, label, cls) => `<button type="button" class="b ${cls || ''}" id="${id}">${label}</button>`;
  const waitClick = el => new Promise(r => el.addEventListener('click', r, { once: true }));

  // ---------- 共用 GIS ----------
  let GIS = null;
  async function gis() {
    if (!GIS) {
      const j = Game.loadJSON;
      const [rail, boundary, places, targets, luA, luB, luC] = await Promise.all([
        j('data/gis/context/rail_1939_1953.geojson'), j('data/gis/context/dalin_boundary.geojson'), j('data/gis/context/places.geojson'),
        j('data/gis/level1/level1_targets.geojson'), j('data/gis/level3/landuse_A.geojson'), j('data/gis/level3/landuse_B.geojson'), j('data/gis/level3/landuse_change.geojson')]);
      GIS = { rail, boundary, places, targets, luA, luB, luC };
    }
    return GIS;
  }
  const KX = 102016, KY = 110574;   // 大林緯度附近每度的公尺數（近似）
  const ll = c => L.latLng(c[1], c[0]);
  function distPt(a, b) { return Math.hypot((a.lng - b.lng) * KX, (a.lat - b.lat) * KY); }
  function distLine(p, feature) {
    const g = feature.geometry, parts = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    let best = Infinity;
    parts.forEach(cs => { for (let i = 1; i < cs.length; i++) {
      const ax = (cs[i - 1][0] - p.lng) * KX, ay = (cs[i - 1][1] - p.lat) * KY, bx = (cs[i][0] - p.lng) * KX, by = (cs[i][1] - p.lat) * KY;
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
    } });
    return best;
  }
  const DIRS = ['東', '東北', '北', '西北', '西', '西南', '南', '東南'];
  function direction(from, to) {
    const ang = Math.atan2((to.lat - from.lat) * KY, (to.lng - from.lng) * KX) * 180 / Math.PI;
    return DIRS[((Math.round(ang / 45) % 8) + 8) % 8];
  }
  function pin(layer, at, ok) {
    return L.circleMarker(at, { radius: 9, color: '#211a16', weight: 2, fillColor: ok ? '#a8231c' : '#efe6d3', fillOpacity: 1 }).addTo(layer);
  }
  async function swipeMap(el, leftId, rightId) {
    const cfg = await GameMap.loadBasemaps();
    const g = await gis();
    const map = GameMap.createMap(el, cfg);
    map.doubleClickZoom.disable();   // v5：點地圖就是作答，連點兩下不要縮放（也避免縮放動畫中關掉地圖出錯）
    const swipe = new GameMap.Swipe(map);
    swipe.setBasemaps(leftId, rightId);
    L.geoJSON(g.boundary, { interactive: false, style: { color: '#211a16', weight: 1.5, dashArray: '6 5', fill: false } }).addTo(map);
    setTimeout(() => map.invalidateSize(), 50);
    return { map, swipe, g };
  }
  function railLayer(g) {
    return L.geoJSON(g.rail, { interactive: false, style: f => f.properties.layer === '1939鐵路' ? { color: '#a8231c', weight: 4 }
      : { color: '#211a16', weight: f.properties.layer === '1953支線' ? 3 : 2.5, dashArray: f.properties.layer === '1953支線' ? '2 7' : null } });
  }

  /** 一個地圖步驟的判定：回傳 {ok, msg, center} */
  function checkStep(s, at, g) {
    if (s.kind === 'point') {
      const f = g.places.features.find(x => x.properties.name === s.place), c = ll(f.geometry.coordinates), d = distPt(at, c);
      return { ok: d <= s.radius, center: c, msg: `離目標大約 ${Math.round(d / 50) * 50} 公尺，答案在<b>${direction(at, c)}方</b>。` };
    }
    if (s.kind === 'target') {
      const f = g.targets.features.find(x => x.properties.task_id === s.task), c = GameMap.featureCenter(f);
      return { ok: GameMap.pointInFeature(at, f), center: c, feature: f, msg: `還沒找到。從你點的地方看，答案在<b>${direction(at, c)}方</b>。` };
    }
    if (s.kind === 'rail') {
      const fs = g.rail.features.filter(x => x.properties.layer === s.layer), d = Math.min(...fs.map(f => distLine(at, f)));
      const c = GameMap.featureCenter(fs[0]);
      return { ok: d <= s.dist, center: c, msg: `這裡離「${esc(s.layer)}」的線段還有大約 ${Math.round(d)} 公尺。` };
    }
    throw new Error('看不懂的地圖步驟：' + s.kind);
  }
  function stepTarget(s, g) {
    if (s.kind === 'point') return ll(g.places.features.find(x => x.properties.name === s.place).geometry.coordinates);
    if (s.kind === 'target') return GameMap.featureCenter(g.targets.features.find(x => x.properties.task_id === s.task));
    const f = g.rail.features.find(x => x.properties.layer === s.layer), cs = f.geometry.type === 'LineString' ? f.geometry.coordinates : f.geometry.coordinates[0];
    return ll(cs[Math.floor(cs.length / 2)]);
  }

  /** 選擇題（文件查證、地圖後的小問題、推理題共用）：答錯只給引導，可以重答 */
  function quiz(box, q, onRight) {
    box.innerHTML = `<p class="q">${esc(q.q)}</p><div class="opts">${q.options.map((o, i) => `<button type="button" class="opt" data-i="${i}">${esc(o)}</button>`).join('')}</div><p class="fb qfb" role="status"></p>`;
    const fb = box.querySelector('.qfb');
    box.dataset.answer = q.answer;   // 給自動測試用
    box.querySelectorAll('.opt').forEach(b => b.onclick = () => {
      if (+b.dataset.i === q.answer) {
        b.classList.add('right'); box.querySelectorAll('.opt').forEach(x => x.disabled = true);
        fb.innerHTML = '✓ ' + esc(q.why || ''); fb.className = 'fb qfb ok';
        onRight();
      } else { b.classList.add('wrong'); b.disabled = true; fb.textContent = q.wrong || '再想想看，這個說法有資料支持嗎？'; fb.className = 'fb qfb no'; }
    });
  }

  // ---------- 1. 歷史地圖（A03、A05、A07、A11） ----------
  async function maptap(el, ctx, act) {
    const cfg = E().D.maps[act.map], local = [];
    const have = f => local.includes(f);
    el.innerHTML = `<div class="game mapgame">
      <div class="g-task"><span class="g-step" id="step"></span><p id="task"></p></div>
      <div class="mapbox" id="gmap"></div>
      <div class="g-foot"><p id="fb" role="status" class="fb"></p><div class="qbox" id="qbox"></div>
        <div class="g-btns">${btn('hint', '提示')}${btn('leave', '離開', 'ghost')}</div></div></div>`;
    const M = await swipeMap(el.querySelector('#gmap'), cfg.left, cfg.right);
    window.__map = M.map;
    if (cfg.rail) railLayer(M.g).addTo(M.map);
    const marks = L.layerGroup().addTo(M.map), helper = L.layerGroup().addTo(M.map);
    const fb = el.querySelector('#fb'), leave = el.querySelector('#leave');
    let i = cfg.steps.findIndex(s => !have(s.fact)), hintLv = 0, quizDone = !cfg.quiz || have(cfg.quiz.fact);
    const finish = () => { leave.textContent = '完成'; leave.className = 'b'; el.querySelector('#hint').hidden = true; };
    const show = () => {
      helper.clearLayers(); hintLv = 0;
      if (i >= 0) { el.querySelector('#step').textContent = `步驟 ${i + 1}／${cfg.steps.length}`; el.querySelector('#task').textContent = cfg.steps[i].text; return; }
      el.querySelector('#step').textContent = '完成';
      el.querySelector('#task').textContent = '地圖上的目標都找到了。';
      if (cfg.measure) {
        const [a, b] = cfg.steps.map(s => stepTarget(s, M.g));
        const km = (distPt(a, b) / 1000).toFixed(1);
        L.polyline([a, b], { color: '#a8231c', weight: 2, dashArray: '6 6' }).addTo(marks);
        fb.innerHTML = `兩個現代點位的直線距離約 <b>${km} 公里</b>（由點位計算）。`; fb.className = 'fb ok';
        local.push('f_distance');
      }
      if (!quizDone) quiz(el.querySelector('#qbox'), cfg.quiz, () => { local.push(cfg.quiz.fact); quizDone = true; finish(); });
      else finish();
    };
    show();
    M.map.on('click', e => {
      if (i < 0) return;
      const s = cfg.steps[i], r = checkStep(s, e.latlng, M.g);
      if (r.ok) {
        pin(marks, e.latlng, true); local.push(s.fact);
        fb.textContent = s.ok; fb.className = 'fb ok';
        i = cfg.steps.findIndex(x => !have(x.fact)); show();
      } else { const m = pin(marks, e.latlng); setTimeout(() => marks.removeLayer(m), 1300); fb.innerHTML = r.msg; fb.className = 'fb no'; }
    });
    el.querySelector('#hint').onclick = () => {
      if (i < 0) return;
      const s = cfg.steps[i];
      if (hintLv === 0) { fb.textContent = '提示 1／2：' + s.hint; }
      else { const c = stepTarget(s, M.g); helper.clearLayers(); L.circle(c, { radius: 600, color: '#a8231c', weight: 2, dashArray: '6 6', fill: false }).addTo(helper); M.map.flyTo(c, 15, { duration: .5 }); fb.textContent = '提示 2／2：紅色虛線圈是搜尋範圍。'; }
      fb.className = 'fb'; hintLv = Math.min(hintLv + 1, 1);
    };
    await waitClick(leave);
    M.map.stop(); if (M.map._animatingZoom) M.map._onZoomTransitionEnd(); M.map.remove(); window.__map = null;
    const done = cfg.steps.every(s => have(s.fact)) && quizDone;
    return { facts: local, done };
  }

  // ---------- 2. 報紙調查（A01、A15） ----------
  async function newspaper(el, ctx, act) {
    const N = E().D.news;
    const ed = N.editions.find(x => x.id === act.edition);
    const local = [];
    const body = esc(ed.body).replace(/\{(m\d)\}/g, (_, k) => `<button type="button" class="mark" data-k="${k}">${esc(ed.marks[k].text)}</button>`);
    el.innerHTML = `<div class="game news">
      <article class="clip">
        <div class="clip-mast"><b>${esc(N.paper)}</b><span>${esc(ed.issue)}</span></div>
        <div class="fic">${esc(N.label)}</div>
        <h3>${esc(ed.headline)}</h3>
        <p class="clip-body">${body}</p>
        <p class="clip-src">內容改寫自：${esc(ed.source)}</p>
      </article>
      <div class="g-side">
        <span class="g-step" id="step">步驟 1／2</span><p id="task">${esc(ed.task)}</p>
        <ol class="order" id="order" hidden></ol>
        <p id="fb" class="fb" role="status"></p>
        <div class="g-btns">${btn('check', '確認順序')}${btn('leave', '結束這個行程', 'ghost')}</div>
      </div></div>`;
    const fb = el.querySelector('#fb'), check = el.querySelector('#check');
    check.hidden = true;
    const targets = Object.entries(ed.marks).filter(([, m]) => m.target).map(([k]) => k);
    const found = new Set();
    let items = [ed.order[2], ed.order[0], ed.order[1]];
    const drawOrder = () => {
      const ol = el.querySelector('#order');
      ol.innerHTML = items.map((it, i) => `<li><span class="yr">????</span><span class="tx">${esc(it[1])}</span>
        <span class="mv"><button type="button" data-i="${i}" data-d="-1" aria-label="上移" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" data-i="${i}" data-d="1" aria-label="下移" ${i === items.length - 1 ? 'disabled' : ''}>↓</button></span></li>`).join('');
      ol.querySelectorAll('button').forEach(b => b.onclick = () => {
        const i = +b.dataset.i, j = i + +b.dataset.d; [items[i], items[j]] = [items[j], items[i]]; drawOrder();
      });
    };
    const toOrder = () => {
      el.querySelector('#step').textContent = '步驟 2／2';
      el.querySelector('#task').textContent = ed.order_task + '（年份先遮起來了，請依文章推理）';
      el.querySelector('#order').hidden = false; check.hidden = false; drawOrder();
    };
    el.querySelectorAll('.mark').forEach(b => b.onclick = () => {
      const m = ed.marks[b.dataset.k];
      if (m.target) { b.classList.add('found'); found.add(b.dataset.k); if (m.fact) local.push(m.fact); fb.textContent = `圈起來了：${m.note}。`; fb.className = 'fb ok'; }
      else { b.classList.add('miss'); fb.textContent = m.note; fb.className = 'fb no'; }
      if (targets.every(k => found.has(k)) && el.querySelector('#order').hidden) toOrder();
    });
    check.onclick = () => {
      const ok = items.every((it, i) => it[0] === ed.order[i][0]);
      if (ok) {
        local.push(ed.order_fact);
        el.querySelectorAll('#order .yr').forEach((s, i) => s.textContent = items[i][0]);
        el.querySelectorAll('#order button').forEach(b => b.disabled = true);
        fb.textContent = '順序正確。這份剪報可以收進調查檔案了。'; fb.className = 'fb ok'; check.hidden = true;
        const lv = el.querySelector('#leave'); lv.classList.remove('ghost'); lv.textContent = '完成';
      } else { fb.textContent = '順序不太對。回頭看看文章裡哪件事先發生。'; fb.className = 'fb no'; }
    };
    await waitClick(el.querySelector('#leave'));
    const done = local.includes(ed.order_fact);
    return { facts: local, done, extra: s => { if (done && !s.editions.includes(ed.id)) s.editions.push(ed.id); } };
  }

  // ---------- 3. 人物訪談（A09） ----------
  async function interview(el, ctx, act) {
    const who = act.who;
    const I = E().D.inter, p = I.people[who], S = E().S;
    const before = [], now = [], local = [];   // v5：每個事件是一次獨立的訪談
    void S;
    const need = act.need || 2;
    const total = () => before.length + now.length;
    const draw = () => {
      const rest = p.topics.filter(t => !before.includes(t.id) && !now.includes(t.id));
      const left = Math.max(0, need - total());
      el.innerHTML = `<div class="game talk">
        <div class="who-card"><b>${esc(p.name)}</b><span>${esc(p.role)}</span><small>以下是劇情證詞，不是史料</small></div>
        <p class="g-lead">${left ? `還可以問 <b>${left}</b> 個問題。` : '時間到了，林伯要去巡田了。'}</p>
        <div class="topics">${p.topics.map(t => {
          const asked = before.includes(t.id) || now.includes(t.id);
          return `<button type="button" class="topic" data-t="${t.id}" ${asked || !left ? 'disabled' : ''}>${esc(t.label)}${asked ? '<i>已問過</i>' : ''}</button>`; }).join('')}</div>
        <div class="g-btns">${btn('leave', left ? '先不問了，結束訪談' : '完成，結束訪談', left ? 'ghost' : '')}</div></div>`;
      el.querySelectorAll('.topic:not([disabled])').forEach(b => b.onclick = async () => {
        const t = p.topics.find(x => x.id === b.dataset.t);
        now.push(t.id); local.push(t.fact);
        await ctx.say([['me', t.label]].concat(t.lines.map(l => [who, l])));
        draw();
      });
      void rest;
    };
    await ctx.say([[who, p.greet]]);
    draw();
    await new Promise(r => el.addEventListener('click', e => { if (e.target.id === 'leave') r(); }));
    return { facts: local, done: total() >= need, extra: s => { s.asked[who] = Array.from(new Set(before.concat(now))); } };
  }

  // ---------- 4. 文件查證（A02、A06、A08、A10、A13、A14、A16） ----------
  let LU = null;
  /** DEMO 土地利用統計：由兩期圖層的 area_m2 加總計算，不寫死答案 */
  async function landuseStats() {
    if (LU) return LU;
    const g = await gis();
    const sum = fc => fc.features.reduce((m, f) => { const t = f.properties.landuse_type; m[t] = (m[t] || 0) + f.properties.area_m2; return m; }, {});
    const A = sum(g.luA), B = sum(g.luB), classes = Array.from(new Set(Object.keys(A).concat(Object.keys(B))));
    const diff = Object.fromEntries(classes.map(c => [c, (B[c] || 0) - (A[c] || 0)]));
    const byDiff = classes.slice().sort((x, y) => diff[y] - diff[x]);
    LU = { A, B, classes, diff, maxInc: byDiff[0], maxDec: byDiff[byDiff.length - 1], yA: g.luA.features[0].properties.year, yB: g.luB.features[0].properties.year };
    return LU;
  }
  async function computedQuestion(q) {
    const s = await landuseStats();
    const options = s.classes.slice();
    const key = q.computed === 'max_increase' ? s.maxInc : s.maxDec;
    return Object.assign({}, q, { options, answer: options.indexOf(key), wrong: '再看一次表格，用後一年的面積減前一年的面積。' });
  }
  async function dedQuestion(d) {
    if (d.computed !== 'landuse') return d;
    const s = await landuseStats();
    return Object.assign({}, d, { answer: 0, options: [
      `（DEMO）兩份互相支持：${s.maxInc}增加最多，${s.maxDec}減少最多`, `（DEMO）${s.maxDec}增加最多，${s.maxInc}減少最多`, '兩個年代的土地利用沒有改變'] });
  }
  async function doc(el, ctx, act) {
    const cfg = E().D.docs[act.doc], S = E().S, local = [];
    if (cfg.intro && cfg.intro.length) await ctx.say(cfg.intro);
    const qs = [];
    for (const q of cfg.questions) qs.push(q.computed ? await computedQuestion(q) : q);
    let table = '';
    if (cfg.computed === 'landuse') {
      const s = await landuseStats(), ha = v => (v / 10000).toFixed(1);
      table = `<article class="dcard demo-doc"><span class="kind">DEMO 資料</span><b>土地利用面積統計（公頃）</b>
        <table class="lu"><thead><tr><th>類別</th><th>${s.yA} 年</th><th>${s.yB} 年</th></tr></thead><tbody>${s.classes.map(c => `<tr><td>${esc(c)}</td><td>${ha(s.A[c] || 0)}</td><td>${ha(s.B[c] || 0)}</td></tr>`).join('')}</tbody></table>
        <small>由 landuse_A、landuse_B 兩期圖層的 area_m2 加總。分類是示範資料，正式版換成組員的 QGIS 判釋成果。</small></article>`;
    }
    el.innerHTML = `<div class="game docgame">
      <section class="docs">${table}${cfg.docs.map(d => `<article class="dcard ${d.kind === '文獻' ? 'lit' : d.kind === '待補' ? 'todo' : /DEMO/.test(d.kind) ? 'demo-doc' : 'fic-doc'}"><span class="kind">${esc(d.kind)}</span><b>${esc(d.title)}</b><p>${esc(d.text).replace(/\n/g, '<br>')}</p><small>來源：${esc(d.source)}</small></article>`).join('')}</section>
      <section class="g-side"><span class="g-step" id="step"></span><div class="qbox" id="qbox"></div>
        <div class="g-btns">${btn('nextq', '下一題')}${btn('leave', '離開', 'ghost')}</div></section></div>`;
    let i = 0;
    const nextq = el.querySelector('#nextq'), leave = el.querySelector('#leave');
    const show = () => {
      nextq.hidden = true;
      if (i >= qs.length) {
        el.querySelector('#step').textContent = '完成';
        el.querySelector('#qbox').innerHTML = '<p class="q">這幾份資料都查證完了。</p>';
        leave.textContent = '完成'; leave.className = 'b';
        return;
      }
      el.querySelector('#step').textContent = `問題 ${i + 1}／${qs.length}`;
      quiz(el.querySelector('#qbox'), qs[i], () => { if (qs[i].fact) local.push(qs[i].fact); i++; if (i < qs.length) nextq.hidden = false; else show(); });
    };
    nextq.onclick = show;
    show();
    await waitClick(leave);
    const done = i >= qs.length;
    if (done && cfg.done_fact) local.push(cfg.done_fact);
    void S;
    return { facts: local, done };
  }

  // ---------- 5. 場景探索（A04）：示意插畫，不是實景 ----------
  const SCENE = [
    { id: 'chimney', x: 1108, y: 150, w: 60, h: 380, fact: 'f_scene_chimney', label: '煙囪', ok: '高聳的煙囪。製糖要靠鍋爐，煙囪是判斷工場用途的線索之一。（示意場景，不代表大林糖廠現況）' },
    { id: 'rail', x: 560, y: 560, w: 300, h: 60, fact: 'f_scene_rail', label: '進廠的鐵軌', ok: '一段伸進廠門的鐵軌。鐵軌說明原料或產品可能靠鐵路運輸，但是哪一種鐵路還要查證。' },
    { id: 'sign', x: 880, y: 440, w: 130, h: 60, fact: 'f_scene_sign', label: '門口的標示牌', ok: '門口的牌子寫著管理單位與用途。實地調查時，標示牌是確認現況用途最直接的線索。' },
    { id: 'bike', x: 300, y: 590, w: 120, h: 70, label: '腳踏車', miss: '這是路人停的腳踏車，跟建築的用途沒有關係。' },
    { id: 'tree', x: 1300, y: 300, w: 220, h: 300, label: '大樹', miss: '圍牆邊的樹很老，但光看樹看不出建築的用途或年代。' }];
  function sceneSVG() {
    return `<svg viewBox="0 0 1600 700" class="scenesvg" role="img" aria-label="糖廠圍牆外（示意插畫）">
      <rect width="1600" height="700" fill="#e6ad62"/><rect y="300" width="1600" height="400" fill="#d0844a"/><rect y="460" width="1600" height="240" fill="#9a5236"/>
      <circle cx="420" cy="420" r="80" fill="#f3d79a"/>
      <path d="M1130 150Q1100 100 1140 66Q1180 32 1150 0" fill="none" stroke="#2a1d19" stroke-opacity=".3" stroke-width="22" stroke-linecap="round"/>
      <path d="M0 520H120V470L190 430V470L260 430V470L330 430V520H470V440H760V520H980V470H1110V170H1150V470H1260V430H1600V700H0Z" fill="#2a1d19"/>
      <rect x="0" y="500" width="1600" height="30" fill="#3a2a22"/>
      <rect x="560" y="470" width="300" height="90" fill="#6b4a36"/><path d="M560 470H860" stroke="#a98a4e" stroke-width="6"/>
      <path d="M600 620L660 560M820 620L760 560" stroke="#efe6d3" stroke-width="5"/><g stroke="#efe6d3" stroke-width="4">${[0,1,2,3].map(i => `<path d="M${620 + i * 8} ${600 - i * 12}H${800 - i * 8}"/>`).join('')}</g>
      <rect x="890" y="450" width="110" height="40" fill="#efe6d3" stroke="#211a16" stroke-width="3"/><path d="M905 465H985M905 476H960" stroke="#211a16" stroke-width="3"/>
      <g fill="none" stroke="#2a1d19" stroke-width="8"><circle cx="330" cy="640" r="24"/><circle cx="400" cy="640" r="24"/><path d="M330 640L360 605H395L400 640M360 605L350 590"/></g>
      <g fill="#2a1d19"><circle cx="1400" cy="330" r="110"/><circle cx="1320" cy="400" r="80"/><circle cx="1480" cy="410" r="80"/><rect x="1385" y="400" width="30" height="200"/></g>
    </svg>`;
  }
  async function scene(el, ctx, act) {
    const local = [];
    const have = f => local.includes(f);
    el.innerHTML = `<div class="game scenegame"><p class="g-lead">點畫面裡能透露建築用途的東西。找到三樣就完成。<span class="demo">示意場景</span></p>
      <div class="sbox">${sceneSVG()}${SCENE.map(h => `<button type="button" class="spot ${h.fact && have(h.fact) ? 'got' : ''}" data-id="${h.id}" style="left:${h.x / 16}%;top:${h.y / 7}%;width:${h.w / 16}%;height:${h.h / 7}%" aria-label="${esc(h.label)}"></button>`).join('')}</div>
      
      <p id="fb" class="fb" role="status"></p><p class="g-step" id="cnt"></p>
      <div class="g-btns">${btn('leave', '離開', 'ghost')}</div></div>`;
    const fb = el.querySelector('#fb'), targets = SCENE.filter(h => h.fact), leave = el.querySelector('#leave');
    const count = () => {
      const n = targets.filter(h => have(h.fact)).length;
      el.querySelector('#cnt').textContent = `找到 ${n}／${targets.length}`;
      if (n === targets.length) { leave.textContent = '完成'; leave.className = 'b'; }
    };
    count();
    el.querySelectorAll('.spot').forEach(b => b.onclick = () => {
      const h = SCENE.find(x => x.id === b.dataset.id);
      if (h.fact) { if (!have(h.fact)) local.push(h.fact); b.classList.add('got'); fb.textContent = `${h.label}：${h.ok}`; fb.className = 'fb ok'; }
      else { fb.textContent = h.miss; fb.className = 'fb no'; }
      count();
    });
    await waitClick(leave);
    return { facts: local, done: targets.every(h => have(h.fact)) };
  }

  // ---------- 6. GIS 土地利用圖層（A12）＋田格機關 ----------
  const LU_COLORS = { '農業用地': '#9bb06a', '糖業工業用地': '#8a3b2a', '建成區': '#c9a77a', '綠地水域': '#5f8a86', '能源設施': '#2f3a4a' };
  async function landuseMap(el) {
    const cfg = await GameMap.loadBasemaps(), g = await gis();
    const map = GameMap.createMap(el, cfg, { center: L.geoJSON(g.luA).getBounds().getCenter(), zoom: 15 });
    const base = GameMap.baseLayer('OSM'); if (base) base.addTo(map);
    map.doubleClickZoom.disable();
    const style = (key) => f => ({ color: '#211a16', weight: 1, fillOpacity: .62, fillColor: key === 'C' ? (f.properties.changed ? '#d0844a' : '#8b8478') : LU_COLORS[f.properties.landuse_type] || '#999' });
    const layers = { A: L.geoJSON(g.luA, { interactive: false, style: style('A') }), B: L.geoJSON(g.luB, { interactive: false, style: style('B') }), C: L.geoJSON(g.luC, { interactive: false, style: style('C') }) };
    setTimeout(() => map.invalidateSize(), 50);
    window.__map = map;
    return { map, g, layers };
  }
  const featAt = (fc, at) => fc.features.find(f => GameMap.pointInFeature(at, f));
  const legend = () => `<div class="lu-legend">${Object.entries(LU_COLORS).map(([k, c]) => `<span><i style="background:${c}"></i>${esc(k)}</span>`).join('')}</div>`;
  /** 土地分類判讀（A12、A16）與變遷疊圖（A24）。步驟寫在事件的 lu：
      {year:'A'|'B', type}＝在某一期圖上點某一類；{layer:'C', test:'changed'|'same'}＝在變遷圖上點有改變／沒改變的地塊 */
  const LU_TEST = { changed: p => p.changed, same: p => !p.changed };
  async function landuse(el, ctx, act) {
    const local = [];
    const have = f => local.includes(f);
    const steps = act.lu;
    const change = steps.some(s => s.layer === 'C'), years = Array.from(new Set(steps.filter(s => s.year).map(s => s.year)));
    const YL = { A: '1966 年', B: '2025 年' };
    el.innerHTML = `<div class="game mapgame lugame">
      <div class="g-task"><span class="g-step" id="step"></span><p id="task"></p><span class="demo">DEMO 土地利用資料</span>
        ${change ? '<div class="lu-legend"><span><i style="background:#d0844a"></i>有改變</span><span><i style="background:#8b8478"></i>沒有改變</span></div>'
          : `<div class="yr-tg" role="group" aria-label="切換年代">${['A', 'B'].map(y => `<button type="button" class="b ${y === years[0] ? '' : 'ghost'}" data-y="${y}">${YL[y]}</button>`).join('')}</div>${legend()}`}</div>
      <div class="mapbox" id="gmap"></div>
      <div class="g-foot"><p id="fb" role="status" class="fb"></p><div class="g-btns">${btn('leave', '離開', 'ghost')}</div></div></div>`;
    const M = await landuseMap(el.querySelector('#gmap'));
    let year = change ? 'C' : years[0];
    const setYear = y => { year = y; Object.values(M.layers).forEach(l => M.map.removeLayer(l)); M.layers[y].addTo(M.map); el.querySelectorAll('[data-y]').forEach(b => b.className = 'b' + (b.dataset.y === y ? '' : ' ghost')); };
    el.querySelectorAll('[data-y]').forEach(b => b.onclick = () => setYear(b.dataset.y));
    setYear(year);
    const fb = el.querySelector('#fb'), leave = el.querySelector('#leave');
    let i = 0;
    const show = () => {
      if (i >= steps.length) { el.querySelector('#step').textContent = '完成'; el.querySelector('#task').textContent = change ? '改變與沒改變的地塊都找到了。' : '這一期的分類看過了。'; leave.textContent = '完成'; leave.className = 'b'; return; }
      el.querySelector('#step').textContent = `步驟 ${i + 1}／${steps.length}`; el.querySelector('#task').textContent = steps[i].text;
    };
    show();
    M.map.on('click', e => {
      if (i >= steps.length) return;
      const s = steps[i], fc = year === 'A' ? M.g.luA : year === 'B' ? M.g.luB : M.g.luC, f = featAt(fc, e.latlng);
      if (!f) { fb.textContent = '這裡不在研究範圍的地塊裡。'; fb.className = 'fb no'; return; }
      const p = f.properties;
      if (s.layer === 'C') {
        const desc = `這塊從「${p.from_type}」${p.changed ? `變成「${p.to_type}」` : '維持不變'}（DEMO）。`;
        if (LU_TEST[s.test](p)) { local.push(s.fact); fb.textContent = '沒錯。' + desc; fb.className = 'fb ok'; i++; show(); }
        else { fb.textContent = desc + '再讀一次題目。'; fb.className = 'fb no'; }
        return;
      }
      if (year !== s.year) { fb.textContent = `這是 ${p.year} 年的「${p.landuse_type}」。題目要看的是另一個年代，先切換年代。`; fb.className = 'fb no'; return; }
      if (p.landuse_type === s.type) { local.push(s.fact); fb.textContent = `沒錯，這塊在 ${p.year} 年是「${p.landuse_type}」（DEMO）。`; fb.className = 'fb ok'; i++; show(); }
      else { fb.textContent = `這塊在 ${p.year} 年是「${p.landuse_type}」，不是「${s.type}」。對照圖例再找找。`; fb.className = 'fb no'; }
    });
    await waitClick(leave);
    M.map.stop(); if (M.map._animatingZoom) M.map._onZoomTransitionEnd(); M.map.remove(); window.__map = null;
    return { facts: local, done: steps.every(s => have(s.fact)) };
  }

  // ---------- A23 補充調查（v5.1）：挑一份還缺的證據 → 選對資料 → 回答查證問題，才會取得 ----------
  const THEME_SRC = { C01: 'K_history', C02: 'M_1921', C03: 'P_field', C04: 'M_1953', C05: 'F_lin', C06: 'M_corona', C07: 'L_lu', C08: 'L_change', C09: 'K_dashiji' };
  function srcCard(id, i) { const x = E().source(id); return `<button type="button" class="lk-card" data-i="${i}" data-id="${id}"><span class="kind">${esc(x.kind)}・<i class="st st-${x.status}">${esc(x.status)}</i></span><b>${esc(x.title)}</b><small>${esc(x.desc)}</small></button>`; }
  async function theme(el, ctx, act) {
    const S = E().S, D = E().D;
    const missing = D.clues.filter(c => c.id !== 'C10' && !S.clues.includes(c.id));
    const list = missing.length ? missing : D.clues.filter(c => c.id !== 'C10');
    const local = []; let chosen = null;
    el.innerHTML = `<div class="game themegame">
      <p class="g-lead">${missing.length ? `證據板上還有 <b>${missing.length}</b> 個問號。挑一個今天要補的主題。` : '九份核心證據都齊了。挑一個主題複習，這次只會補充來源。'}</p>
      <div class="topics">${list.map(c => `<button type="button" class="topic" data-c="${c.id}">${esc(c.name)}<i>${esc(c.form)}</i></button>`).join('')}</div>
      <div id="step2"></div><div class="qbox" id="qbox"></div><p class="fb" id="fb" role="status"></p>
      <div class="g-btns">${btn('leave', '離開', 'ghost')}</div></div>`;
    const leave = el.querySelector('#leave'), fb = el.querySelector('#fb');
    el.querySelectorAll('.topic').forEach(b => b.onclick = () => {
      if (chosen) return;
      chosen = b.dataset.c; el.querySelectorAll('.topic').forEach(x => { x.disabled = true; x.classList.toggle('on', x === b); });
      const right = THEME_SRC[chosen], others = Object.values(THEME_SRC).filter(x => x !== right);
      const k = chosen.charCodeAt(2) % others.length, opts = [others[k], right, others[(k + 3) % others.length]];
      const st2 = el.querySelector('#step2');
      st2.innerHTML = `<p class="q">第一步：補查「${esc(D.clues.find(c => c.id === chosen).name)}」要用哪一份資料？</p><div class="lk-cards">${opts.map(srcCard).join('')}</div>`;
      st2.dataset.answer = right;
      st2.querySelectorAll('.lk-card').forEach(c => c.onclick = () => {
        if (c.dataset.id !== right) { c.classList.add('wrong'); fb.textContent = '這份資料和這個主題對不上。看看它的年代和種類。'; fb.className = 'fb no'; return; }
        c.classList.add('right'); st2.querySelectorAll('.lk-card').forEach(x => x.disabled = true);
        E().addCatalog(right); fb.textContent = '找到了，已經存進資料目錄。第二步：回答查證問題。'; fb.className = 'fb ok';
        const t = act.themes[chosen];
        quiz(el.querySelector('#qbox'), { q: t.q, options: t.options, answer: t.answer, why: '', wrong: '再想想：哪一種資料可以查證？' }, () => {
          local.push('f_theme'); leave.textContent = '完成'; leave.className = 'b';
        });
      });
    });
    await waitClick(leave);
    const done = local.includes('f_theme');
    return { facts: local, done, give: done ? chosen : null };
  }
  // ---------- A20：選一面牌子查證，依查證內容給 C03 或 C09 相關證據 ----------
  async function choice(el, ctx, act) {
    const local = []; let chosen = null;
    el.innerHTML = `<div class="game themegame"><p class="g-lead">要查哪一面牌子？查到什麼，就記成哪一種證據。</p>
      <div class="topics">${Object.entries(act.choices).map(([c, x]) => `<button type="button" class="topic" data-c="${c}">${esc(x.label)}</button>`).join('')}</div>
      <div class="qbox" id="qbox"></div><div class="g-btns">${btn('leave', '離開', 'ghost')}</div></div>`;
    const leave = el.querySelector('#leave');
    el.querySelectorAll('.topic').forEach(b => b.onclick = () => {
      if (chosen) return;
      chosen = b.dataset.c; el.querySelectorAll('.topic').forEach(x => { x.disabled = true; x.classList.toggle('on', x === b); });
      const t = act.choices[chosen];
      quiz(el.querySelector('#qbox'), { q: t.q, options: t.options, answer: t.answer, why: '', wrong: '這個說法沒有資料支持。' }, () => { local.push('f_choice'); leave.textContent = '完成'; leave.className = 'b'; });
    });
    await waitClick(leave);
    const done = local.includes('f_choice');
    return { facts: local, done, give: done ? chosen : null };
  }

  // ---------- 寶箱機關（v5 草案）：每道機關是幾個步驟（地圖題、選擇題、點地塊、由資料算出的轉換題） ----------
  // 沒有答錯上限。答錯時告訴玩家方向，並引導回到證據板或提示；可以先回事務所，進度會保留。
  async function lockChallenge(el, ctx, lockId) {
    const LK = E().lockInfo(lockId).L, g = await gis();
    const cur = () => (E().S.locks[lockId] || { step: 0 }).step || 0;
    el.innerHTML = `<div class="game mapgame lockgame">
      <div class="g-task"><span class="g-step" id="step"></span><p id="prompt"></p></div>
      <div class="mapbox" id="gmap" hidden></div><div class="qbox" id="qbox"></div>
      <div class="g-foot"><p id="fb" role="status" class="fb"></p></div>
      <div class="g-btns">${btn('hint', '看提示')}${btn('board', '翻開證據板', 'alt')}${btn('back', '先回事務所', 'ghost')}</div></div>`;
    const fb = el.querySelector('#fb'), box = el.querySelector('#gmap'), qbox = el.querySelector('#qbox'), hint = el.querySelector('#hint');
    let M = null, finish;
    const kill = () => { if (M) { M.map.stop(); if (M.map._animatingZoom) M.map._onZoomTransitionEnd(); M.map.remove(); M = null; window.__map = null; } box.innerHTML = ''; box.className = 'mapbox'; };
    const done = new Promise(r => finish = r);
    const solved = r => {
      fb.innerHTML = `機關翻開了，你取得了 <b class="digit">${esc(r.digit)}</b>。`; fb.className = 'fb ok';
      const back = el.querySelector('#back'); back.textContent = '回到寶箱'; back.className = 'b'; back.onclick = () => finish('solved'); hint.hidden = true;
    };
    const after = (r, okText) => {
      if (r.state === 'solved') return solved(r);
      fb.innerHTML = `${okText}<br><button type="button" class="b" id="nextstep">接著解下一題</button>`; fb.className = 'fb ok';
      el.querySelector('#nextstep').onclick = () => { fb.textContent = ''; setup(); };
    };
    async function setup() {
      kill(); qbox.innerHTML = ''; hint.hidden = false;
      const k = cur(), s = LK.steps[k];
      el.querySelector('#step').textContent = `第 ${k + 1} 題／共 ${LK.steps.length} 題`;
      if (s.type === 'map') {
        const c = E().D.maps[s.map], st = c.steps[0];
        el.querySelector('#prompt').textContent = st.text; box.hidden = false;
        M = await swipeMap(box, c.left, c.right); window.__map = M.map;
        const helper = L.layerGroup().addTo(M.map);
        hint.onclick = () => { const t = stepTarget(st, g); L.circle(t, { radius: 600, color: '#a8231c', weight: 2, dashArray: '6 6', fill: false }).addTo(helper); M.map.flyTo(t, 15, { duration: .5 }); fb.textContent = '提示：' + st.hint + '紅色虛線圈是搜尋範圍。'; fb.className = 'fb'; };
        M.map.on('click', e => {
          const chk = checkStep(st, e.latlng, g), r = E().tryStep(lockId, chk.ok);
          if (r.state === 'wrong') { const m = pin(M.map, e.latlng); setTimeout(() => M && M.map.removeLayer(m), 1500); fb.innerHTML = `機關沒有轉動。${chk.msg}<br>`; fb.className = 'fb no'; }
          else { pin(M.map, e.latlng, true); after(r, '刻紋喀一聲轉正了。'); }
        });
      } else if (s.type === 'quiz') {
        el.querySelector('#prompt').textContent = '依你查到的證據回答。'; box.hidden = true;
        hint.onclick = () => { fb.textContent = '提示：' + s.wrong; fb.className = 'fb'; };
        quiz(qbox, { q: s.q, options: s.options, answer: s.answer, why: '', wrong: s.wrong }, () => after(E().tryStep(lockId, true), '答對了。'));
        qbox.querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => { if (+b.dataset.i !== s.answer) E().tryStep(lockId, false); }));
      } else if (s.type === 'lu') {
        el.querySelector('#prompt').textContent = s.text; box.hidden = false;
        M = await landuseMap(box); M.layers.C.addTo(M.map);
        hint.onclick = () => { fb.textContent = '提示：' + s.hint; fb.className = 'fb'; };
        M.map.on('click', e => {
          const f = featAt(M.g.luC, e.latlng);
          if (!f) { fb.textContent = '這裡不在研究範圍的地塊裡。'; fb.className = 'fb no'; return; }
          const p = f.properties, ok = p.changed && p.from_type === s.from;
          const r = E().tryStep(lockId, ok, null, ok ? { parcel: p.change_id } : null);
          const desc = `這塊從「${p.from_type}」${p.changed ? '改變了' : '維持不變'}（DEMO）。`;
          if (r.state === 'wrong') { fb.innerHTML = `機關沒有轉動。${esc(desc)}<br>再讀一次題目，或翻開證據板看 D4。（DEMO 資料）`; fb.className = 'fb no'; }
          else after(r, `${esc(desc)}田格的一格亮了。`);
        });
      } else if (s.type === 'luquiz') {
        box.hidden = true;
        const st = E().S.locks[lockId] || {}, id = st.memo && st.memo.parcel;
        const f = g.luC.features.find(x => x.properties.change_id === id), s2 = await landuseStats();
        const ans = f.properties.to_type, options = s2.classes.slice();
        el.querySelector('#prompt').textContent = `你點的地塊在 ${f.properties.from_year} 年是「${f.properties.from_type}」。`;
        hint.onclick = () => { fb.textContent = '提示：回想 A24 的變遷圖，或翻開證據板看 C08。'; fb.className = 'fb'; };
        quiz(qbox, { q: s.q, options, answer: options.indexOf(ans), why: '', wrong: '這塊地不是變成這一類。翻開證據板看 C08 的轉換表。' }, () => after(E().tryStep(lockId, true, ans), '答對了。'));
        qbox.querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => { if (+b.dataset.i !== options.indexOf(ans)) E().tryStep(lockId, false); }));
      }
    }
    el.querySelector('#back').onclick = () => finish('back');
    el.querySelector('#board').onclick = async () => { await ctx.peekBoard(); };
    await setup();
    const result = await done;
    kill();
    return result;
  }

  window.Games = { _stepTarget: async s => { const t = stepTarget(s, await gis()); return [t.lat, t.lng]; }, maptap, newspaper, interview, doc, scene, landuse, theme, choice, lockChallenge, quiz, dedQuestion, landuseStats, _gis: gis, _dist: { distPt, distLine } };
})();
