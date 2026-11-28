/* 畫面（v5：四階段事件、道具箱與重看、提示、證據關聯網、新寶箱）。原 v3 說明：封面、事務所（A 大正浪漫）、證據板與推理（B 調查檔案）、行程表與調查日報（B）、
   糖廠探索（C 文藝懸疑）、寶箱觀察、挑戰與開箱（A 黃銅）、原型結束畫面。規則都交給 Engine，這裡只負責畫和接按鈕。 */
(function () {
  'use strict';
  const E = Engine, esc = s => Game.esc(s);
  const $ = s => document.querySelector(s);
  const NAMES = { alan: ['阿蘭', '助手'], lin: ['林伯', '虛構角色'], chen: ['陳小姐', '虛構角色'], huang: ['黃阿姨', '虛構角色'], me: ['偵探', '你'], narr: ['', ''] };
  const PORTRAIT = { alan: 1, lin: 1, chen: 1, huang: 1 };   // 立繪素材進來前，用剪影＋名牌代替
  const ctx = (o) => Object.assign({ say, toast, peekBoard }, o || {});
  const actName = a => a.title;
  const cName = id => (E.D.clues.find(c => c.id === id) || {}).name || id;
  /** 機關答案的短寫：年份照寫，其他（第三道的土地類別）寫「今日」 */
  const sealOf = id => (E.D.chest.locks.find(l => l.id === id) || {}).seal || '';

  // ---------- 小工具 ----------
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 2600);
  }
  /** 對話：信紙（C）＋黃銅名牌（A），所有場景共用同一個元件 */
  function say(lines) {
    const vn = $('#vn');
    return new Promise(resolve => {
      let i = 0;
      const show = () => {
        const [who, text] = lines[i], n = NAMES[who] || [who, ''];
        const w = vn.querySelector('.who'), por = vn.querySelector('.por');
        por.hidden = !PORTRAIT[who]; por.className = 'por por-' + who;
        if (PORTRAIT[who]) por.innerHTML = `${silhouette(who)}<span>${esc(n[0])}</span>`;
        w.innerHTML = n[0] ? `${esc(n[0])}<small>${esc(n[1])}</small>` : ''; w.hidden = !n[0];
        vn.classList.toggle('narr', !n[0]);
        vn.querySelector('.tx').textContent = text;
        vn.querySelector('.nx').textContent = i < lines.length - 1 ? '輕點繼續 ▸' : '輕點關閉 ■';
      };
      const next = e => {
        if (e.type === 'keydown' && !['Enter', ' '].includes(e.key)) return;
        e.preventDefault(); i++;
        if (i >= lines.length) { vn.hidden = true; vn.removeEventListener('click', next); document.removeEventListener('keydown', next); resolve(); }
        else show();
      };
      vn.hidden = false; show(); vn.focus();
      vn.addEventListener('click', next); document.addEventListener('keydown', next);
    });
  }
  /** 立繪佔位：剪影（不是正式角色設計） */
  function silhouette(who) {
    const hair = { alan: 'M30 34Q30 12 50 12Q70 12 70 34Q72 52 64 58H36Q28 52 30 34Z', lin: 'M34 30Q36 16 50 16Q64 16 66 30Z', chen: 'M28 36Q28 10 50 10Q72 10 72 36V62H66V38H34V62H28Z', huang: 'M30 30Q32 12 50 12Q68 12 70 30Q74 22 66 14Q50 4 34 14Q26 22 30 30Z' }[who] || '';
    return `<svg viewBox="0 0 100 120" aria-hidden="true"><path d="M14 120Q16 84 50 80Q84 84 86 120Z" fill="currentColor"/><circle cx="50" cy="42" r="20" fill="currentColor"/><path d="${hair}" fill="currentColor"/></svg>`;
  }
  function openPanel(title, sub, closable = true, skin = '') {
    const p = $('#panel');
    p.hidden = false; p.className = 'panel ' + skin; document.body.classList.add('has-panel');
    $('#panel-t').innerHTML = esc(title) + (sub ? `<small>${esc(sub)}</small>` : '');
    $('#panel-x').hidden = !closable;
    $('#panel-x').onclick = () => { closePanel(); showRoom(); };
    const b = $('#panel-b'); b.innerHTML = ''; b.scrollTop = 0;
    return b;
  }
  function closePanel() { $('#panel').hidden = true; document.body.classList.remove('has-panel'); $('#panel-b').innerHTML = ''; }

  function renderBar() {
    const S = E.S, bar = $('#bar');
    if (!S) { bar.innerHTML = ''; return; }
    const run = S.phase === 'running' ? `<span>行程<b>${Math.min(S.run + 1, S.plan.length)}</b>／${S.plan.length}</span>` : '';
    bar.innerHTML = `<span class="t">塵封的財富<i>Case No.1</i></span><span>第<b>${S.day}</b>日</span><span>事件<b>${S.done.length}</b>／${E.D.acts.length}</span><span>證據<b>${S.clues.length}</b>／10</span><span>推理<b>${S.deds.length}</b>／${E.D.deds.deductions.length}</span><span>目錄<b>${S.catalog.length}</b></span><span>道具<b>${S.items.length}</b>／${E.D.items.length}</span><span>機關<b>${E.solvedCount()}</b>／3</span>${run}<span class="saved">自動存檔</span>`;
  }

  // ---------- 封面 ----------
  let mapSVG = '';
  async function ensureMap() {
    if (!mapSVG) { try { const g = await GameSVGMap.load(); mapSVG = GameSVGMap.render(g.rail, g.boundary, g.places, { extent: { lon0: 120.40, lon1: 120.52, lat0: 23.565, lat1: 23.665 } }); } catch (e) { mapSVG = ''; } }
    return mapSVG;
  }
  async function showTitle() {
    closePanel(); $('#bar').innerHTML = '';
    const has = E.hasSave();
    $('#view').innerHTML = `<section class="cover">
      <div class="cover-bg" aria-hidden="true"><img src="assets/img/room.jpg" alt=""><div class="vignette"></div></div>
      <header class="cover-title"><div class="case"><i></i>大林糖廠事件<i></i></div><h1>塵封的財富</h1><div class="issue">CASE No. 1</div></header>
      <figure class="arch"><div class="frame">${await ensureMap()}</div>
        <figcaption>拱窗裡是組員依歷史地圖數化的真實圖資：1939 年（紅）與 1953 年（墨）的鐵路、大林鎮界、糖廠與車站。</figcaption></figure>
      <div class="side">
        <div class="no">No. 1<span>案件第一號・可玩原型 v5.1</span></div>
        <h2>一只打不開的箱子，<br>和一座工場留下的記憶。</h2>
        <p>委託人沒有留下名字，只留下一封信與一只上了三道鎖的木箱。第一個答案在地圖裡，第二個在建築裡，第三個在變化的土地裡。</p>
        ${has ? '<button type="button" class="plate" id="go-cont">繼續調查<small>從上次的進度接著玩</small></button>' : ''}
        <button type="button" class="plate ${has ? 'alt' : ''}" id="go-new">${has ? '重新開始' : '接受委託'}<small>${has ? '再按一次確認，會清除進度' : '進入偵探事務所'}</small></button>
        <p class="note">人物與劇情為虛構；史料與圖資標示驗證狀態。</p>
      </div></section>`;
    if (has) $('#go-cont').onclick = () => { E.load(); resume(); };
    let armed = !has;
    $('#go-new').onclick = e => {
      if (!armed) { armed = true; e.currentTarget.querySelector('small').textContent = '確定要清除進度？再按一次'; return; }
      E.reset(); showRoom();
    };
  }
  function resume() { if (E.S.phase === 'running') runField(true); else showRoom(); }

  // ---------- 事務所（A：大正浪漫，側面的沉浸場景） ----------
  // v4：房間改用美術素材 assets/img/room.jpg；會隨進度變化的東西（線索紙卡、紅線、鎖上的數字、開箱光）疊在上面
  const BOARD = { x0: 530, dx: 110, y0: 126, dy: 142, w: 86, h: 112 };
  const LOCKPOS = { frame: [121, 690], chimney: [212, 722], field: [304, 690] };
  function roomOverlay(S) {
    const ids = E.D.clues.map(c => c.id);
    const at = k => [BOARD.x0 + (k % 5) * BOARD.dx, BOARD.y0 + Math.floor(k / 5) * BOARD.dy];
    const paper = ['#f5e4bf', '#e9c5a4', '#deb580', '#f2e4c6', '#ead2a6'];
    const cards = ids.map((id, k) => {
      const [x, y] = at(k), rot = [-3, 2, -1, 3, -2][k % 5];
      if (!S.clues.includes(id)) return `<g opacity=".75"><rect x="${x}" y="${y}" width="${BOARD.w}" height="${BOARD.h}" fill="none" stroke="#e8d2a2" stroke-width="2" stroke-dasharray="7 6"/><text x="${x + BOARD.w / 2}" y="${y + 64}" text-anchor="middle" font-family="Georgia,serif" font-size="20" fill="#e8d2a2">？</text></g>`;
      return `<g transform="rotate(${rot} ${x + BOARD.w / 2} ${y + BOARD.h / 2})" class="${S.fresh.includes(id) ? 'pinned-new' : ''}"><rect x="${x + 2}" y="${y + 4}" width="${BOARD.w}" height="${BOARD.h}" fill="#2f3b29" opacity=".55"/><rect x="${x}" y="${y}" width="${BOARD.w}" height="${BOARD.h}" fill="${paper[k % 5]}" stroke="#a46d48" stroke-width="1.5"/><text x="${x + BOARD.w / 2}" y="${y + 50}" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="21" fill="#61392b"></text><path d="M${x + 24} ${y + 66}H${x + 62}M${x + 24} ${y + 74}H${x + 62}" stroke="#a9705390" stroke-width="2"/><circle cx="${x + BOARD.w / 2}" cy="${y + 4}" r="6" fill="#b3503c" stroke="#78402f" stroke-width="1.5"/></g>`;
    }).join('');
    const pin = id => { const [x, y] = at(ids.indexOf(id)); return [x + BOARD.w / 2, y + 4]; };
    const strings = S.deds.map(d => { const p = E.ded(d).set.slice(0, 2).map(pin); return `<path d="M${p[0][0]} ${p[0][1]}Q${(p[0][0] + p[1][0]) / 2} ${Math.max(p[0][1], p[1][1]) + 46} ${p[1][0]} ${p[1][1]}" stroke="#c74037" stroke-width="3" fill="none" stroke-linecap="round"/>`; }).join('');
    const locks = E.D.chest.locks.map(l => {
      const st = S.locks[l.id], [cx, cy] = LOCKPOS[l.id] || [0, 0];
      return st && st.solved ? `<g><circle cx="${cx}" cy="${cy + 58}" r="19" fill="#ad454c" stroke="#ffe1a0" stroke-width="2.5"/><text x="${cx}" y="${cy + 67}" text-anchor="middle" font-family="ThenKhung,Georgia,serif" font-weight="700" font-size="24" fill="#fff1d2">${esc(sealOf(l.id))}</text></g>` : '';
    }).join('');
    const glow = S.opened ? '<ellipse cx="190" cy="660" rx="150" ry="40" fill="#ffe1a0" opacity=".55"><animate attributeName="opacity" values=".35;.7;.35" dur="3s" repeatCount="indefinite"/></ellipse>' : '';
    return `<svg class="ov" viewBox="0 0 1600 900" aria-hidden="true">${glow}${cards}${strings}${locks}</svg>`;
  }
  function roomArt(S) {
    return `<img class="bgimg" src="assets/img/room.jpg" alt="" aria-hidden="true">${roomOverlay(S)}
      <img class="desk-item env" src="assets/img/envelope.svg" alt="" aria-hidden="true"><img class="desk-item jrn" src="assets/img/journal.svg" alt="" aria-hidden="true">
      <div class="vignette" aria-hidden="true"></div><div class="gframe" aria-hidden="true"></div>`;
  }
  const planLabel = st => ({ A: '排行程', B: '先整理證據', C: '今天沒有新調查', D: '寶箱最終階段', E: '原型內容已完成' })[st];
  async function showRoom() {
    closePanel(); closePeek();
    const S = E.S; renderBar();
    const badge = (S.fresh.length || S.freshDeds.length) ? '<i>新</i>' : '';
    const st = E.schedState();
    $('#view').innerHTML = `<section class="room"><div class="box">${roomArt(S)}
      <button class="hot" data-go="board" style="left:31%;top:9%;width:38%;height:39%" aria-label="證據板：整理與比對線索"></button>
      <button class="hot desk" data-go="letter" style="left:47.5%;top:59.5%;width:10%;height:7.5%" aria-label="委託信"></button>
      <button class="hot desk" data-go="plan" style="left:58.5%;top:59%;width:12%;height:8.5%" aria-label="調查日誌：安排今日行程"></button>
      <button class="hot" data-go="chest" style="left:2.8%;top:66%;width:20.5%;height:24%" aria-label="寶箱：觀察機關"></button>
      <button class="hot" data-go="plan" style="left:78%;top:12%;width:18%;height:74%" aria-label="門：排好行程後出發"></button>
      <span class="tag" style="left:50%;top:48.5%">證據板<small>${S.clues.length}/10</small>${badge}</span>
      <span class="tag" style="left:51%;top:53.4%">委託信</span>
      <span class="tag" style="left:66%;top:53.4%">調查日誌<small>第 ${S.day} 日</small></span>
      <span class="tag" style="left:13%;top:61%">寶箱<small>${S.opened ? '已打開' : E.solvedCount() + '/3'}</small></span>
      <span class="tag" style="left:87%;top:7.5%">往大林糖廠</span>
      <button class="hot" data-go="items" style="left:24%;top:72%;width:12%;height:14%" aria-label="道具箱：查看道具、重看做過的調查"></button>
      <span class="tag" style="left:30%;top:69%">道具箱<small>${S.items.length}/${E.D.items.length}</small></span>
      <button class="hot" data-go="catalog" style="left:37%;top:72%;width:9%;height:12%" aria-label="資料目錄：查閱過的資料"></button>
      <span class="tag" style="left:41.5%;top:73.5%">資料目錄<small>${S.catalog.length}</small></span>
    </div>
    <nav class="objlist" aria-label="事務所物件">
      <button data-go="plan">調查日誌<small>第 ${S.day} 日</small></button>
      <button data-go="board">證據板<small>${S.clues.length}/10</small></button>
      <button data-go="chest">寶箱<small>${S.opened ? '已打開' : E.solvedCount() + '/3'}</small></button>
      <button data-go="catalog">資料目錄<small>${S.catalog.length}</small></button>
      <button data-go="items">道具箱<small>${S.items.length}/${E.D.items.length}</small></button>
      <button data-go="letter">委託信</button>
    </nav></section>`;
    document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => ({ board: openBoard, letter: openLetter, plan: openSchedule, chest: openChest, items: openItems, catalog: openCatalog })[b.dataset.go]());
    await runEvents();
  }
  async function runEvents() {
    let ev, any = false;
    while ((ev = E.pendingEvent('room'))) {
      E.markEvent(ev.id); any = true;
      await say(ev.lines);
      if (ev.letter) { await openLetter(true); await say(ev.after || []); }
      renderBar();
    }
    if (any) { const box = $('.room .box'); if (box) { const S = E.S; box.querySelector('svg.ov').outerHTML = roomOverlay(S); } }
    const S = E.S;
    if (S.fresh.length) toast('證據板上有新線索');
    else if (E.schedState().canCombine) toast('證據板上有線索可以比對了');
  }

  // ---------- 委託信 ----------
  function openLetter(wait) {
    const b = openPanel('委託信', '劇情文件', true, 'doc letterp');
    b.innerHTML = `<article class="letter"><div class="paper-kicker">大林糖廠事件　／　CASE No. 1</div><p>致願意追尋真相的人：</p><p>這只箱子裡收藏著我留下的財富。<br>但開啟它的人，必須先理解一座工廠留下的記憶。</p>
      <p>三道鎖分別藏著三個答案。<br>第一個答案在地圖裡。<br>第二個答案在建築裡。<br>第三個答案，在變化的土地裡。</p><p>從嘉義的大林糖廠開始吧。</p>
      <p class="sign">一位不願署名的委託人</p><p class="fic">這封信是遊戲劇情，委託人為虛構角色，身分與箱中財富尚未定稿。</p>
      <footer class="paper-footer"><img src="assets/img/camellia.svg" alt="" aria-hidden="true">${wait ? '<button type="button" class="plate" id="letter-ok">收起信<small>打開調查日誌</small></button>' : ''}</footer></article>`;
    if (!wait) return Promise.resolve();
    return new Promise(r => { $('#letter-ok').onclick = () => { closePanel(); r(); }; $('#panel-x').onclick = () => { closePanel(); r(); }; });
  }

  // ---------- 證據板（B：調查檔案）＋證據關聯網：選 2–3 份 → 拉紅線 → 選關係 → 選結論 ----------
  function boardHTML(S) {
    const D = E.D;
    const cards = D.clues.map(c => {
      const got = S.clues.includes(c.id), isNew = S.fresh.includes(c.id), v = got ? E.clueView(c.id) : c;
      return got ? `<button type="button" class="card got ${isNew ? 'new' : ''}" data-id="${c.id}" aria-pressed="false"><span class="hd"><span class="form">${esc(c.form)}</span>${isNew ? '<span class="stamp">新</span>' : ''}</span>
          <b class="nm">${esc(c.name)}</b>${v.status ? `<i class="st st-${v.status}">${esc(v.status)}</i>` : ''}<span class="tx">${esc(v.claim || v.text)}</span>
          <details class="more" onclick="event.stopPropagation()"><summary>來源</summary><dl class="rec"><dt>年代</dt><dd>${esc(v.year || '—')}</dd><dt>位置</dt><dd>${esc(v.place || '—')}</dd><dt>取得</dt><dd>${v.rec ? esc(E.act(v.rec.act).title) + `（第 ${v.rec.day} 天）` : '—'}${v.notes.length ? `；補充：${v.notes.map(x => esc(E.act(x).title)).join('、')}` : ''}</dd><dt>來源</dt><dd>${esc(c.source)}</dd></dl></details></button>`
        : `<div class="card empty"><span class="hd"><span class="form">${esc(c.form)}</span></span><b class="nm">？</b></div>`;
    }).join('');
    const deds = D.deds.deductions.map(d0 => { let d = d0;
      const got = S.deds.includes(d.id), isNew = S.freshDeds.includes(d.id);
      const tag = '';
      d = E.ded(d.id);
      return got ? `<li class="ded got ${isNew ? 'new' : ''}">${tag}<span class="rel rel-${d.relation}">${esc(d.relation)}</span><b>${esc(d.title)}</b><p>${esc(d.conclusion)}</p><span class="pair">${d.set.map(cName).join(' — ')}</span>${isNew ? '<span class="stamp">成立</span>' : ''}</li>`
        : `<li class="ded open"><b>？</b></li>`;
    }).join('');
    return `<div class="board2">
      <section class="files"><h3>證據<span>${S.clues.length}／10</span></h3><div class="cards">${cards}</div></section>
      <section class="reason"><h3>證據關聯網<span>${S.deds.length}／${D.deds.deductions.length}</span></h3>
        <div class="compare"><div class="sel" id="sel"></div><button type="button" class="plate" id="cmp" disabled>拉紅線<small></small></button><p class="fb" id="cfb" role="status"></p><div class="relbox" id="rel"></div><div class="qbox dq" id="dq"></div></div>
        <ol class="deds">${deds}</ol></section></div>`;
  }
  function wireBoard(root, after) {
    let pick = [];
    const sel = root.querySelector('#sel'), cmp = root.querySelector('#cmp'), fb = root.querySelector('#cfb'), dq = root.querySelector('#dq'), rel = root.querySelector('#rel');
    const draw = () => {
      root.querySelectorAll('.card.got').forEach(c => { const on = pick.includes(c.dataset.id); c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
      sel.innerHTML = [0, 1, 2].map(i => `<span class="${i === 2 ? 'opt3' : ''}">${pick[i] ? esc(cName(pick[i])) : (i === 2 ? '（可選）' : '－')}</span>`).join('<span class="x">—</span>');
      cmp.disabled = pick.length < 2; cmp.querySelector('small').textContent = '';
    };
    root.querySelectorAll('.card.got').forEach(c => c.onclick = () => {
      const id = c.dataset.id;
      pick = pick.includes(id) ? pick.filter(x => x !== id) : pick.concat(id).slice(-3);
      fb.textContent = ''; dq.innerHTML = ''; rel.innerHTML = ''; draw();
    });
    const conclude = async d => {
      const q = await Games.dedQuestion(d);
      Games.quiz(dq, { q: q.question, options: q.options, answer: q.answer, why: '', wrong: '這個說法超出了證據能證明的範圍。再讀一次這幾份證據。' }, async () => {
        E.answerDed(d.id, true);
        renderBar();
        const pt = $('#panel-t small'); if (pt && root.id === 'panel-b') pt.textContent = `證據 ${E.S.clues.length}／10・推理 ${E.S.deds.length}`;
        root.innerHTML = boardHTML(E.S); wireBoard(root, after);
        const nf = root.querySelector('#cfb'); nf.textContent = '推理成立'; nf.className = 'fb ok';
        await say([['alan', d.conclusion]]);
        if (after) after();
      });
      dq.querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => { if (+b.dataset.i !== q.answer) E.answerDed(d.id, false); }));
    };
    cmp.onclick = () => {
      const r = E.combine(pick.slice());
      dq.innerHTML = ''; rel.innerHTML = '';
      if (r.type === 'question') {
        const keep = pick.slice(), d = r.ded; pick = []; draw();
        fb.textContent = ''; fb.className = 'fb';
        rel.innerHTML = `<p class="q">這幾份證據是什麼關係？</p><div class="opts rels">${E.D.deds.relations.map(x => `<button type="button" class="opt rel-${x}" data-r="${x}">${x}</button>`).join('')}</div>`;
        rel.dataset.answer = d.relation;   // 給自動測試用
        rel.querySelectorAll('[data-r]').forEach(b => b.onclick = () => {
          if (E.checkRelation(d.id, b.dataset.r)) {
            b.classList.add('right'); rel.querySelectorAll('[data-r]').forEach(x => x.disabled = true);
            fb.textContent = ''; fb.className = 'fb ok';
            conclude(d);
          } else { b.classList.add('wrong'); b.disabled = true; fb.textContent = E.D.deds.wrong_relation; fb.className = 'fb no'; }
        });
        return;
      }
      fb.className = r.type === 'known' ? 'fb' : 'fb no';
      fb.textContent = r.type === 'known' ? '已經拉過了。' : r.type === 'miss' ? '看不出關聯。' : r.text;
      pick = []; draw();
    };
    draw();
  }
  function openBoard() {
    const S = E.S;
    const b = openPanel('證據板', '', true, 'doc archive');
    b.innerHTML = boardHTML(S);
    wireBoard(b);
    S.fresh = []; S.freshDeds = []; E.save(); renderBar();
  }
  function peekBoard() {
    return new Promise(resolve => {
      const p = $('#peek'); p.hidden = false;
      p.querySelector('.peek-b').innerHTML = boardHTML(E.S);
      wireBoard(p.querySelector('.peek-b'));
      p.querySelector('.peek-x').onclick = () => { closePeek(); resolve(); };
    });
  }
  function closePeek() { const p = $('#peek'); if (p) { p.hidden = true; p.querySelector('.peek-b').innerHTML = ''; } }

  // ---------- 行程表（B：調查日誌）：狀態 A～E，沒有事件時不會讓日期空轉 ----------
  function openSchedule() {
    const S = E.S;
    if (S.phase === 'running') return runField(true);
    const st = E.schedState(), n = E.slotsFor(S.day);
    if (st.state === 'E') return showEnd();
    const b = openPanel(`第 ${S.day} 日`, `${n} 格`, true, 'book');
    let plan = [];
    const banner = {
      A: '',
      B: `<div class="state st-b"><b>今天沒有可排的調查。</b><button type="button" class="plate" id="go-board">${st.canCombine ? '去證據板比對' : '回到事務所'}<small>日期不會往前走</small></button></div>`,
      C: `<div class="state st-c"><b>調查池空了。</b><button type="button" class="plate" id="skip">直接到第 ${S.day + 1} 日<small>今天先休息</small></button></div>`,
      D: `<div class="state st-d"><b>九份證據齊了。</b><button type="button" class="plate" id="go-final">${E.S.clues.includes('C10') ? '去看寶箱' : '去證據板整理'}<small>日期不會往前走</small></button></div>` }[st.state];
    const draw = () => {
      const total = plan.reduce((t, id) => t + (E.act(id).minutes || 0), 0);
      const all = E.D.acts.slice().sort((x, y) => (E.exhausted(x) - E.exhausted(y)) || (E.isOpen(y) - E.isOpen(x)) || (x.day - y.day));
      b.innerHTML = `<div class="sched">${banner}
        <section class="acts"><h3>調查事件<span>${S.done.length}／${E.D.acts.length}</span></h3><ul>${all.map(a => {
          const open = E.isOpen(a), done = E.exhausted(a), used = plan.includes(a.id);
          const ok = open && !done && !used;
          return `<li title="${esc(a.desc)}" class="act ${!open ? 'off' : ''} ${done ? 'done' : ''} ${used ? 'used' : ''}" draggable="${ok}" data-id="${a.id}">
            <div><b>${esc(actName(a))}</b><span class="kind">${esc(E.place(a.place).name)}</span>${a.demo ? '<span class="demo">DEMO</span>' : ''}${!open && !done ? `<p class="when">第 ${a.day} 天開放</p>` : ''}</div>
            <button type="button" class="b add" data-id="${a.id}" ${!ok || plan.length >= n ? 'disabled' : ''}>${used ? '已排' : done ? '完成' : !open ? '—' : '排入'}</button></li>`; }).join('')}</ul></section>
        <section class="slots"><h3>今日行程<span>${plan.length}／${n}</span></h3><ol>${Array.from({ length: n }, (_, i) => {
          const a = plan[i] && E.act(plan[i]);
          return a ? `<li class="slot full" data-i="${i}"><span class="no">${i + 1}</span><b>${esc(actName(a))}</b><span class="mv">
            <button type="button" data-mv="${i}" data-d="-1" aria-label="上移" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" data-mv="${i}" data-d="1" aria-label="下移" ${i === plan.length - 1 ? 'disabled' : ''}>↓</button><button type="button" data-rm="${i}" aria-label="移除">✕</button></span></li>`
            : `<li class="slot" data-i="${i}"><span class="no">${i + 1}</span><span class="empty"></span></li>`; }).join('')}</ol>
          ${plan.length ? `<p class="rule">約 ${total} 分鐘</p>` : ''}
          ${st.avail.length ? `<button type="button" class="plate" id="depart" ${plan.length ? '' : 'disabled'}>出發調查<small></small></button>` : ''}</section></div>`;
      b.querySelectorAll('.add').forEach(x => x.onclick = () => { plan.push(x.dataset.id); draw(); });
      b.querySelectorAll('[data-mv]').forEach(x => x.onclick = () => { const i = +x.dataset.mv, j = i + +x.dataset.d; [plan[i], plan[j]] = [plan[j], plan[i]]; draw(); });
      b.querySelectorAll('[data-rm]').forEach(x => x.onclick = () => { plan.splice(+x.dataset.rm, 1); draw(); });
      b.querySelectorAll('.act[draggable="true"]').forEach(li => li.ondragstart = e => e.dataTransfer.setData('text/plain', 'add:' + li.dataset.id));
      b.querySelectorAll('.slot.full').forEach(li => { li.draggable = true; li.ondragstart = e => e.dataTransfer.setData('text/plain', 'mv:' + li.dataset.i); });
      b.querySelectorAll('.slot').forEach(li => {
        li.ondragover = e => { e.preventDefault(); li.classList.add('over'); };
        li.ondragleave = () => li.classList.remove('over');
        li.ondrop = e => {
          e.preventDefault(); const [k, v] = e.dataTransfer.getData('text/plain').split(':'), to = Math.min(+li.dataset.i, plan.length);
          if (k === 'add' && !plan.includes(v) && plan.length < n) plan.splice(to, 0, v);
          if (k === 'mv') { const [x] = plan.splice(+v, 1); plan.splice(Math.min(to, plan.length), 0, x); }
          draw();
        };
      });
      const dep = b.querySelector('#depart'); if (dep) dep.onclick = () => { E.startDay(plan); runField(false); };
      const gb = b.querySelector('#go-board'); if (gb) gb.onclick = () => st.canCombine ? openBoard() : showRoom();
      const gf = b.querySelector('#go-final'); if (gf) gf.onclick = () => E.S.clues.includes('C10') ? openChest() : openBoard();
      const sk = b.querySelector('#skip'); if (sk) sk.onclick = () => { E.skipDay(); showRoom(); };
    };
    draw();
  }

  /** 行程表上的小標：這個事件給什麼（已經有的話標「補充」） */
  function giveLabel(a) {
    const S = E.S;
    if (a.gives === 'theme') return '補查';
    if (a.gives === 'choice') return 'C03／C09';
    const c = E.intended(a);
    if (!c) return '補充';
    if (a.part_of) return `${c} 片段`;
    return S.clues.includes(c) ? `${c}（已有）` : c;
  }

  // ---------- 糖廠探索（C：文藝懸疑的黃昏場景） ----------
  function fieldSVG(a) {
    const pl = a ? E.place(a.place) : { name: '大林', scene: 'out' }, kind = pl.scene;
    // v4：室內的地點用美術素材（事務所書桌用房間圖，其他室內地點用圖書室圖）；戶外與榕樹下還沒有素材，維持程式畫的剪影
    if (kind === 'archive') {
      const img = pl.id === 'desk' ? ['room.jpg', '56% 70%'] : ['library.jpg', '50% 60%'];
      return `<img class="scene-img" src="assets/img/${img[0]}" style="object-position:${img[1]}" alt="${esc(pl.name)}（插畫，不代表特定建築）">
      <div class="vignette" aria-hidden="true"></div><div class="place"><span>現在位置</span><b>${esc(pl.name)}</b></div><p class="cap">插畫示意，不代表特定建築</p>`;
    }
    const sky = `<rect width="1600" height="700" fill="#e6ad62"/><rect y="300" width="1600" height="400" fill="#d0844a"/><rect y="460" width="1600" height="240" fill="#9a5236"/>`;
    const far = `<path d="M0 520H120V470L190 430V470L260 430V470L330 430V520H470V460H600V520H760V480H980V520H1110V170H1150V520H1260V470H1400V430H1600V700H0Z" fill="#2a1d19"/>`;
    const smoke = `<path d="M1130 150Q1100 100 1140 66Q1180 32 1150 0" fill="none" stroke="#2a1d19" stroke-opacity=".3" stroke-width="22" stroke-linecap="round"/>`;
    let art, fx;
    if (kind === 'archive') {
      fx = '50%';
      art = `<rect width="1600" height="700" fill="#2a1d19"/>
        <svg x="520" y="110" width="560" height="450" viewBox="700 0 900 700" preserveAspectRatio="xMidYMax slice">${sky}<circle cx="900" cy="470" r="80" fill="#f3d79a"/>${smoke}${far}</svg>
        <path d="M520 335H1080M800 110V560" stroke="#2a1d19" stroke-width="14"/><rect x="505" y="560" width="590" height="18" fill="#4a3329"/>
        <g fill="#3a2a22"><rect x="60" y="90" width="360" height="560"/><rect x="1180" y="90" width="360" height="560"/></g>
        <g fill="#6b2430">${[0, 1, 2, 3].map(r => [0, 1, 2, 3, 4, 5, 6, 7].map(c => `<rect x="${78 + c * 42}" y="${122 + r * 136 + (c + r) % 3 * 10}" width="${28 + (c * 7 + r) % 9}" height="${86 - (c + r) % 3 * 10}"/>`).join('')).join('')}</g>
        <g fill="#a98a4e" opacity=".8">${[0, 1, 2, 3].map(r => [0, 1, 2, 3, 4, 5, 6, 7].map(c => `<rect x="${1198 + c * 42}" y="${122 + r * 136 + (c * 3 + r) % 4 * 6}" width="30" height="${86 - (c * 3 + r) % 4 * 6}"/>`).join('')).join('')}</g>
        <g stroke="#a98a4e" stroke-width="6">${[0, 1, 2, 3].map(r => `<path d="M60 ${218 + r * 136}H420M1180 ${218 + r * 136}H1540"/>`).join('')}</g>
        <rect x="380" y="600" width="840" height="22" fill="#4a3329"/><path d="M600 600l30-26h170l26 26z" fill="#efe6d3"/><path d="M713 574v26" stroke="#2a1d19" stroke-width="3"/>`;
    } else if (kind === 'talk') {
      fx = '24%';
      art = `${sky}<circle cx="1220" cy="470" r="80" fill="#f3d79a"/>${smoke}${far}
        <g fill="#2a1d19">${[[90, 60, 150], [260, 40, 140], [420, 90, 120], [150, 200, 130], [340, 190, 120], [40, 240, 90], [500, 200, 80]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>
        <path d="M270 700V330M270 420Q210 380 170 300M280 380Q340 330 380 270" stroke="#2a1d19" stroke-width="40" fill="none" stroke-linecap="round"/>
        <g stroke="#2a1d19" stroke-width="4">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => `<path d="M${120 + i * 38} 280V${380 + (i * 37) % 90}"/>`).join('')}</g>`;
    } else {
      fx = '68%';
      art = `${sky}<circle cx="420" cy="460" r="90" fill="#f3d79a"/>${smoke}${far}
        <g fill="#2a1d19">${Array.from({ length: 16 }, (_, i) => `<rect x="${i * 100 + 20}" y="540" width="10" height="60"/>`).join('')}</g><path d="M0 552H1600M0 580H1600" stroke="#2a1d19" stroke-width="5"/>
        <g fill="none" stroke="#2a1d19" stroke-width="6" stroke-linecap="round"><path d="M40 700Q50 630 20 590M40 700Q80 640 130 620M100 700Q110 650 170 630M1480 700Q1500 640 1570 610M1540 700Q1540 640 1510 600M1580 700Q1600 660 1600 650"/></g>`;
    }
    return `<svg viewBox="0 0 1600 700" preserveAspectRatio="xMidYMax slice" style="--fx:${fx}" aria-label="${esc(pl.name)}（插畫，不代表特定建築）" role="img">${art}</svg>
      <div class="place"><span>現在位置</span><b>${esc(pl.name)}</b></div><p class="cap">插畫示意，不代表特定建築</p>`;
  }
  async function runField(resumed) {
    closePanel(); renderBar();
    const S = E.S;
    const draw = () => {
      const a = E.currentAct();
      $('#view').innerHTML = `<section class="field"><div class="scene">${fieldSVG(a)}</div>
        <aside class="ticket"><h3>第 ${S.day} 日行程</h3><ol>${S.plan.map((id, i) => `<li class="${i < S.run ? 'done' : i === S.run ? 'now' : ''}">${esc(actName(E.act(id)))}</li>`).join('')}</ol></aside></section>`;
      renderBar();
    };
    draw();
    if (resumed && S.run > 0 && !E.dayOver()) toast(`從第 ${S.run + 1} 個行程繼續`);
    while (!E.dayOver()) {
      const a = E.currentAct();
      draw();
      const res = await runEvent(a, `行程 ${S.run + 1}／${S.plan.length}`);
      const r = E.finishActivity(a.id, res.facts, res.extra, res.done, res.give);
      await showResult(a, r);
    }
    const d = S.day;
    E.endDay();
    showReport(d);
  }
  /** 四階段事件：① 發現疑問（對話）→ ② 前置查找（三張資料卡選一張）→ ③ 正式操作（一個主要玩法）→ ④ 保存成果（自動）。
      replay＝從道具箱重看：一樣四階段，但不給獎勵。 */
  const STAGES = ['發現疑問', '前置查找', '正式操作', '保存成果'];
  function stageBar(a, k, replay) {
    const used = E.S.hintLog[a.id] || 0;
    return `<div class="stagebar"><ol class="stages">${STAGES.map((t, i) => `<li class="${i < k ? 'done' : i === k ? 'now' : ''}"><i>${i + 1}</i>${t}</li>`).join('')}</ol>
      ${replay ? '<span class="replay-tag">重看</span>' : ''}
      ${k < 3 ? `<button type="button" class="b ghost hintb" id="ev-hint">提示 ${Math.min(used + 1, 3)}／3</button>` : ''}<p class="hint-tx" id="ev-hint-tx" role="status"></p></div>`;
  }
  function wireHint(root, a) {
    const b = root.querySelector('#ev-hint'); if (!b) return;
    let lv = E.S.hintLog[a.id] || 0;
    const tx = root.querySelector('#ev-hint-tx');
    if (lv) tx.textContent = a.hints.slice(0, lv).map((h, i) => `提示 ${i + 1}：${h}`).join('　');
    b.onclick = () => {
      if (lv >= 3) { tx.textContent = a.hints.map((h, i) => `提示 ${i + 1}：${h}`).join('　'); return; }
      const cost = (E.D.rules.hint_cost || 0);
      lv++; const r = E.useHint(a.id, lv);
      tx.textContent = a.hints.slice(0, lv).map((h, i) => `提示 ${i + 1}：${h}`).join('　') + (cost ? `（${E.D.rules.hint_cost_label} −${cost}，目前 ${r.score}）` : '');
      b.textContent = lv >= 3 ? '提示都看過了' : `提示 ${lv + 1}／3`;
    };
  }
  async function runEvent(a, where, replay) {
    const sub = E.place(a.place).name;
    // ① 發現疑問
    await say(a.intro && a.intro.length ? a.intro : [['alan', a.desc]]);
    // ② 前置查找（v5.1 三種形式）：深度探索＝打開幾個地方翻找；圖資查找＝從圖資目錄調出需要的；快速準備＝三選一。可以操作很多次，選錯不扣分。
    let el = openPanel(actName(a), sub, false, 'doc');
    const lk = a.lookup, uses = (a.uses || []).filter(i => E.S.items.includes(i));
    const ent = c => { if (c.cat) { const x = E.source(c.cat); return { key: c.cat, cat: c.cat, title: x.title, kind: x.kind, desc: x.desc, status: x.status, year: x.year }; } return { key: c.t, title: c.t, kind: c.k, desc: c.d, ok: c.ok }; };
    let entries, need;
    if (lk.form === '圖資查找') { entries = lk.options.map(id => ent({ cat: id })); need = lk.need; }
    else if (lk.form === '深度探索') { entries = lk.groups.flatMap((g, gi) => g.cards.map(c => Object.assign(ent(c), { g: gi }))); need = lk.need; }
    else { entries = lk.cards.map((c, i) => Object.assign(ent(c), { key: 'q' + i })); need = ['q' + lk.answer]; }
    const card = (x) => `<button type="button" class="lk-card" data-k="${esc(x.key)}"><span class="kind">${esc(x.kind)}${x.status ? `・<i class="st st-${x.status}">${esc(x.status)}</i>` : ''}${x.cat && E.S.catalog.includes(x.cat) ? '<i class="have">已查過</i>' : ''}</span><b>${esc(x.title)}</b><small>${esc(x.year && x.year !== '—' ? x.year : x.desc)}</small></button>`;
    const body = lk.form === '深度探索'
      ? `<div class="drawers">${lk.groups.map((g, gi) => `<section class="drawer" data-g="${gi}"><button type="button" class="drawer-h" data-open="${gi}" aria-expanded="false">${esc(g.name)}</button><div class="lk-cards" hidden>${entries.filter(x => x.g === gi).map(card).join('')}</div></section>`).join('')}</div>`
      : lk.form === '圖資查找' ? `<div class="lk-cards maplist">${entries.map(card).join('')}</div>` : `<div class="lk-cards">${entries.map(card).join('')}</div>`;
    el.innerHTML = `${stageBar(a, 1, replay)}<div class="lookup form-${lk.form}"><p class="q">${esc(lk.q)}</p>
      ${uses.length ? `<p class="carry">${uses.map(i => `<span class="chip">${esc(E.item(i).name)}</span>`).join('')}</p>` : ''}
      ${body}<p class="lk-need"><b id="lk-n">0</b>／${need.length}</p>
      <p class="fb" id="lk-fb" role="status"></p><button type="button" class="plate" id="lk-go" hidden>開始調查<small></small></button></div>`;
    const lkEl = el.querySelector('.lookup');
    lkEl.dataset.need = JSON.stringify(need);   // 給自動測試用
    wireHint(el, a);
    el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => { const box = b.nextElementSibling; box.hidden = !box.hidden; b.setAttribute('aria-expanded', !box.hidden); });
    await new Promise(res => {
      const fb = el.querySelector('#lk-fb'), found = new Set();
      el.querySelectorAll('.lk-card').forEach(b => b.onclick = () => {
        const x = entries.find(e => e.key === b.dataset.k);
        if (need.includes(x.key)) {
          b.classList.add('right'); b.disabled = true; found.add(x.key);
          const saved = x.cat && E.addCatalog(x.cat);
          el.querySelector('#lk-n').textContent = found.size;
          if (found.size >= need.length) {
            fb.textContent = ''; fb.className = 'fb ok';
            const go = el.querySelector('#lk-go'); go.hidden = false; go.onclick = res;
          } else { void saved; fb.textContent = ''; }
        } else {
          b.classList.add('wrong');
          fb.textContent = '用不上。'; fb.className = 'fb no';
        }
      });
    });
    // ③ 正式操作
    el = openPanel(actName(a), sub, false, 'doc');
    el.innerHTML = `${stageBar(a, 2, replay)}<div class="stage-b"></div>`;
    wireHint(el, a);
    const res = await Games[a.play](el.querySelector('.stage-b'), ctx({ replay }), a);
    if (res.done && a.outro) await say(a.outro);
    return res;
  }
  function showResult(a, r) {
    const last = E.dayOver();
    const b = openPanel(actName(a), '', false, 'doc');
    const clues = r.newClues.map(id => E.clue(id));
    const items = r.newItems.map(id => E.item(id)), pages = r.done ? a.items.filter(i => !r.newItems.includes(i)) : [];
    b.innerHTML = `${stageBar(a, 3)}<div class="result">
      ${r.done ? '' : '<p class="lead">未完成，留在日誌裡。</p>'}
      ${clues.map(c => `<article class="card got new drop"><span class="hd"><span class="form">${esc(c.form)}</span><span class="stamp">新</span></span><b class="nm">${esc(c.name)}</b>${c.status ? `<i class="st st-${c.status}">${esc(c.status)}</i>` : ''}<span class="tx">${esc(E.clueView(c.id).claim || c.text)}</span></article>`).join('')}
      ${r.supplement ? `<p class="small sup">${esc(cName(r.supplement))}：補充來源</p>` : ''}
      ${r.partial ? `<p class="small sup">${esc(cName(r.partial.clue))}：還差一部分（${r.partial.need.map(x => esc(E.act(x) ? E.act(x).title : x)).join('、')}）</p>` : ''}
      ${items.length || pages.length ? `<div class="items-got">${items.map(i => `<span class="chip new">${esc(i.name)}</span>`).join('')}${pages.map(i => `<span class="chip">${esc(E.item(i).name)} ＋1 頁</span>`).join('')}</div>` : ''}

      <button type="button" class="plate" id="next">${last ? '結束今天的調查' : '前往下一站'}<small></small></button></div>`;
    return new Promise(res => $('#next').onclick = res);
  }
  /** 每日調查結算：B 的報紙版面「調查日報」 */
  function showReport(day) {
    const logs = E.dayLog(day), S = E.S;
    const b = openPanel(`第 ${day} 日・日報`, '', false, 'doc');
    const newClues = logs.flatMap(l => l.clues);
    const ready = E.D.deds.deductions.filter(d => !S.deds.includes(d.id) && d.set.every(c => S.clues.includes(c)));
    const st = E.schedState();
    const newToday = E.D.acts.filter(a => a.day === S.day).length;
    const next = { A: `明天有 ${st.avail.length} 個調查可以排${newToday ? `（其中 ${newToday} 個是新加入的）` : ''}，可以排 ${E.slotsFor(S.day)} 格。`, B: '明天沒有新的調查可排，先回事務所整理證據。', C: '調查池暫時空了，之後幾天還有新的調查。', D: '九份核心證據齊了，進入寶箱最終階段。', E: '原型的調查內容都完成了。' }[st.state];
    b.innerHTML = `<article class="report">
      <header class="rp-mast"><b>調查日報</b><span>第 ${day} 日・大林</span></header>
      <ul class="rp-list">${logs.map(l => `<li><b>${esc(actName(E.act(l.act)))}</b>${l.clues.length ? ` → ${l.clues.map(x => esc(cName(x))).join('、')}` : l.supplement ? `（補充${esc(cName(l.supplement))}）` : l.done ? '' : '（未完成）'}</li>`).join('')}</ul>
      <div class="rp-sum"><div><span>完成事件</span><b>${S.done.length}</b>／${E.D.acts.length}</div><div><span>新證據</span><b>${newClues.length}</b></div><div><span>證據合計</span><b>${S.clues.length}</b>／10</div><div><span>推理</span><b>${S.deds.length}</b>／${E.D.deds.deductions.length}</div></div>

      ${ready.length ? '<p class="next">證據板上可以拉紅線了。</p>' : ''}
      <button type="button" class="plate" id="home">回到事務所<small></small></button></article>`;
    $('#home').onclick = () => showRoom();
  }

  // ---------- 資料目錄（v5.1）：查閱過的資料與驗證狀態 ----------
  function openCatalog() {
    const S = E.S, all = E.D.catalog.sources;
    const b = openPanel('資料目錄', `${S.catalog.length}／${all.length}`, true, 'doc archive');
    b.innerHTML = `<div class="itembox"><p class="how">${E.D.catalog.statuses.map(x => `<i class="st st-${x}">${x}</i>`).join(' ')}</p>
      <ul class="items cat">${all.map(x => S.catalog.includes(x.id) ? `<li class="item got"><span class="kind">${esc(x.kind)}・<i class="st st-${x.status}">${esc(x.status)}</i></span><b>${esc(x.title)}</b>
        <p class="small">${esc(x.year)}</p><details class="more"><summary>說明</summary><p class="itx">${esc(x.desc)}</p><p class="small">來源：${esc(x.source)}</p></details></li>`
        : `<li class="item off"><span class="kind">${esc(x.kind)}</span><b>尚未查閱</b></li>`).join('')}</ul></div>`;
  }

  // ---------- 道具箱：道具 I01–I12（文字由 Sammi 撰寫）＋重看做過的調查（不占行程格、不給獎勵） ----------
  function openItems() {
    const S = E.S;
    const b = openPanel('道具箱', `${S.items.length}／${E.D.items.length}`, true, 'doc archive');
    b.innerHTML = `<div class="itembox">
      <ul class="items">${E.D.items.map(it => {
        const got = S.items.includes(it.id), pages = S.pages[it.id] || [];
        return got ? `<li class="item got"><b>${esc(it.name)}</b>
          ${it.text ? `<p class="itx">${esc(it.text)}</p>` : ''}
          <ol class="pages">${pages.map(id => `<li><span>${esc(actName(E.act(id)))}</span><button type="button" class="b ghost" data-replay="${id}">重看</button></li>`).join('')}</ol></li>`
          : `<li class="item off"><b>？</b></li>`;
      }).join('')}</ul></div>`;
    b.querySelectorAll('[data-replay]').forEach(x => x.onclick = async () => {
      const a = E.act(x.dataset.replay);
      await runEvent(a, '重看', true);
      const r = openPanel('重看結束', actName(a), false, 'doc');
      r.innerHTML = `<div class="result"><button type="button" class="plate" id="back-items">回到道具箱<small></small></button></div>`;
      $('#back-items').onclick = openItems;
    });
  }

  // ---------- 寶箱（A：黃銅機關）：觀察、正式挑戰、排出密碼、開箱 ----------
  function openChest() {
    const S = E.S;
    const b = openPanel('上鎖的木箱', S.opened ? '已打開' : `機關 ${E.solvedCount()}／3`, true, 'brass');
    const rows = E.D.chest.locks.map(l => {
      const i = E.lockInfo(l.id);
      const head = { solved: `已取得<b class="digit">${esc(i.label || i.digit)}</b>`, ready: `可以正式挑戰${i.step ? `（已解 ${i.step}／${l.steps.length} 題）` : ''}`, observe: '尚未鬆動' }[i.state];
      return `<li class="lock ${i.state}"><div class="lk-h"><span class="nm">${esc(l.name)}<small>${esc(l.subtitle)}</small></span><span class="st">${head}</span>${i.state === 'ready' ? `<button type="button" class="plate" data-lock="${l.id}">挑戰<small></small></button>` : ''}</div>
        
        <ul class="need">${i.checks.map(c => `<li class="${c.ok ? 'ok' : ''}">${c.ok ? '✓' : '○'} ${esc(c.name)}</li>`).join('')}</ul>
        ${l.note ? `<details class="more"><summary>資料狀態</summary><p class="small">${esc(l.note)}</p></details>` : ''}</li>`;
    }).join('');
    const code = E.allSolved() && !S.opened;
    const pic = `<div class="chest-pic" aria-hidden="true">${E.D.chest.locks.map(l => { const st = S.locks[l.id]; return `<span class="lk lk-${l.id} ${st && st.solved ? 'on' : ''}">${st && st.solved ? esc(sealOf(l.id)) : ''}</span>`; }).join('')}${S.opened ? '<span class="lit"></span>' : ''}</div>`;
    b.innerHTML = `<div class="chest">${pic}
      <ul class="locks">${rows}</ul>
      ${code ? '<section class="code" id="code"></section>' : ''}
      ${S.opened ? '<button type="button" class="plate" id="see-end">看箱子裡的東西<small>結局尚未定稿</small></button>' : ''}</div>`;
    b.querySelectorAll('[data-lock]').forEach(x => x.onclick = async () => {
      const l = E.D.chest.locks.find(k => k.id === x.dataset.lock);
      const el = openPanel(`${l.name}機關`, '正式挑戰', false, 'doc');
      const r = await Games.lockChallenge(el, ctx(), l.id);
      renderBar();
      if (r === 'solved') {
        openChest();
        await say([['alan', `開了一道！我們拿到「${E.S.locks[l.id].label}」。`]].concat(E.allSolved() ? [['alan', '三枚印記都到手了。最後的調查手稿寫著順序：歷史之印、地景之印、變遷之印。']] : []));
      }
      else { await showRoom(); toast('進度已保留，想好再回來挑戰。'); }
    });
    if (code) codePanel(b.querySelector('#code'));
    const se = b.querySelector('#see-end'); if (se) se.onclick = showEnd;
  }
  function codePanel(box) {
    const locks = E.D.chest.locks;
    let order = locks.map(l => l.id).reverse();
    const draw = (msg, cls) => {
      box.innerHTML = `<h3>放入印記</h3>
        <ol class="order dial">${order.map((id, i) => { const l = locks.find(k => k.id === id); return `<li><span class="yr seal">${esc(sealOf(id))}</span><span class="tx">${esc(E.S.locks[id].label)}</span><span class="mv"><button type="button" data-i="${i}" data-d="-1" aria-label="上移" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" data-i="${i}" data-d="1" aria-label="下移" ${i === order.length - 1 ? 'disabled' : ''}>↓</button></span></li>`; }).join('')}</ol>
        <p class="fb ${cls || ''}" id="codefb" role="status">${msg || ''}</p><button type="button" class="plate" id="open-box">按下凹槽<small></small></button>`;
      box.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const i = +b.dataset.i, j = i + +b.dataset.d; [order[i], order[j]] = [order[j], order[i]]; draw(); });
      box.querySelector('#open-box').onclick = async () => {
        if (E.tryOpen(order)) { await say([['narr', '喀。三枚印記嵌進凹槽的瞬間，箱蓋鬆開了。']]); showEnd(); }
        else draw('凹槽沒有反應。再翻開最後的調查手稿，看看印記的順序。', 'no');
      };
    };
    draw();
  }

  // ---------- 原型結束畫面（企劃 E 狀態）：不讓玩家無限推進空白的日期 ----------
  function showEnd() {
    const S = E.S, end = E.D.chest.ending;
    const b = openPanel(S.opened ? '箱子打開了' : '原型內容到這裡', '原型結束', true, 'doc');
    const missing = E.D.clues.filter(c => !S.clues.includes(c.id));
    b.innerHTML = `<article class="report ending">
      <header class="rp-mast"><b>${S.opened ? '結案報告' : '調查暫停'}</b><span>第 ${S.day} 日</span></header>
      ${S.opened ? `<div class="end-slot"><p class="tag2">結局：${esc(end.status)}</p><p>${end.text ? esc(end.text) : '箱子裡的財富、委託人的身分與結局文字，依企劃保留為可修改內容，尚未定稿。'}</p><p class="small">${esc(end.note)}</p></div>`
        : '<p>原型目前能玩的調查都做完了。完整版的後續內容還沒有製作，所以日期不會再往前推。</p>'}
      <div class="rp-sum"><div><span>完成事件</span><b>${S.done.length}</b>／${E.D.acts.length}</div><div><span>證據</span><b>${S.clues.length}</b>／10</div><div><span>推理</span><b>${S.deds.length}</b>／${E.D.deds.deductions.length}</div><div><span>道具</span><b>${S.items.length}</b>／${E.D.items.length}</div><div><span>資料目錄</span><b>${S.catalog.length}</b>／${E.D.catalog.sources.length}</div><div><span>調查天數</span><b>${S.day - (S.phase === 'room' ? 1 : 0)}</b></div><div><span>看過提示</span><b>${S.hints}</b> 次</div></div>
      ${missing.length ? `<p><b>還沒取得：</b>${missing.map(c => esc(c.name)).join('、')}</p>` : ''}
      <details class="more"><summary>資料狀態</summary><p class="small">仍是 DEMO 或待補：C07、C08 的土地利用資料；A03、A10、A14、A20 的實景照片（11/28 拍攝）；1939／1953 鐵路是否為糖鐵；第二道機關的目標（待核對）；道具說明文字；人物立繪；圖磚的公開展示授權。</p></details>
      <button type="button" class="plate" id="home">回到事務所<small></small></button></article>`;
    $('#home').onclick = () => showRoom();
  }

  async function boot() {
    try { await E.loadData(); }
    catch (e) {
      $('#view').innerHTML = `<p class="err">資料讀取失敗：${esc(e.message)}<br>請用本機伺服器開啟（在這個資料夾執行 <code>python3 -m http.server 8769</code>，再打開 http://localhost:8769/）。直接雙擊 HTML 檔，瀏覽器會擋住資料讀取。</p>`;
      return;
    }
    E.load(); showTitle();
  }
  window.UI = { say, toast, showRoom, showTitle, openBoard, openSchedule, openChest, showEnd, openItems };
  document.addEventListener('DOMContentLoaded', boot);
})();
