'use strict';
/*
 * 「腳本對官方遊戲的依賴清單」。兩個地方會用到：
 *   - 單元測試（test/unit/09-security）：確認腳本實際用到的每個 id、選擇器都在這份清單裡，
 *     而且清單裡沒有腳本已經不用的項目（清單永遠等於腳本的真實依賴）。
 *   - 契約測試（test/contract）：對「官方遊戲目前的網頁與設定」逐項確認這些依賴還在。
 *     官方改版後哪一項消失，就是腳本可能壞掉的地方。
 * game：要在官方 index.html 裡找到的文字（原樣比對）。
 */
module.exports = {
  // 腳本用 document.getElementById / $() 取得的元素
  ids: [
    { id: 'storageText', game: ['id="storageText"'] }, // 倉庫容量文字「倉庫 54/1,000」
    { id: 'storageBtn', game: ['id="storageBtn"'] }, // 開倉庫按鈕（滿了會加 full class）
    { id: 'modal', game: ['id="modal"'] }, // 遊戲的視窗（每日簽到、倉庫…）
    { id: 'modalTitle', game: ['id="modalTitle"'] },
    { id: 'modalClose', game: ['id="modalClose"'] },
    { id: 'modalTabs', game: ['id="modalTabs"', "$('modalTabs').hidden = true;"] }, // 視窗的分頁列（浮島雜貨店打開時會藏起來：腳本用它認出「店開了」）
    { id: 'pick53', game: ["POP53.id = 'pick53'"] }, // 地圖上的小選單
    { id: 'hold2726', game: ["HOLDC2726.id = 'hold2726'; HOLDC2726.hidden = true;", 'HOLDC2726.hidden = false;'] }, // 進農場時「正在確認雲端存檔…」的蓋板：開著就暫停
    { id: 'ask47', game: ["box.id = 'ask47'"] }, // 確認視窗
    { id: 'fullCancel', game: ['id="fullCancel"'] }, // 「農產倉庫滿了」的「先不收成」
    { id: 'status', game: ['id="status"'] }, // 左上狀態列：擴地模式時會放「擴地模式：點虛線區塊購買」
  ],

  // 腳本用的選擇器。prefix＝程式碼裡字面值的開頭（有用變數組字的只列到變數之前）
  selectors: [
    { prefix: '#trayTabs button[data-tab="rail"]', game: ['data-tab="${c.id}"'] }, // 「建設」的「鐵道」分頁（匯入鐵軌規劃）
    { prefix: '#dock .tool[data-tool="build"]', game: ['dataset.tool'] }, // 「建設」工具：收回軌道後品項列是空的，再按一次讓遊戲重畫
    { prefix: 'button[data-j246="0"]', game: ['<button data-j246="0">'] }, // 鋪軌時問「要不要接上旁邊的軌道」的「不接」
    { prefix: '#modalTabs button[data-k="shop"]', game: ['id="modalTabs"', "['shop','飼料商店']"] }, // 舊版：倉庫的「飼料商店」分頁（2.70 起被拿掉，改成浮島雜貨店；腳本兩種都支援）
    { prefix: '#modalBody button[data-buy="', game: ['data-buy="${id}" data-q="${q}"'] }, // 飼料商店／浮島雜貨店的「買 10／50 個」
    { prefix: '#modalBody button[data-buy]', game: ['data-buy="${id}" data-q="${q}"'] }, // 店真的開了（裡面有任何「買」按鈕）
    { prefix: '#modalTabs button[data-k="deco"]', game: ['id="modalTabs"', "if (k === 'deco') queueMicrotask(() => { try { visitCard270(el);"] }, // 倉庫的「裝飾倉庫」分頁（店還收在倉庫時，進店的入口在這裡）
    { prefix: '#modalBody [data-vs270]', game: ['<button class="btn" data-vs270>'] }, // 裝飾倉庫最上面的「進去逛逛」（浮島雜貨店）
    { prefix: '#modalBody #cBox61', game: ['id="cBox61"', "el.querySelector('#cBox61')"] }, // 「抓到昆蟲」視窗的「放進飼育箱」
    { prefix: '#modalBody #cRel61', game: ['id="cRel61"', "el.querySelector('#cRel61').onclick = () => { pendingPrompt = null; closeModal(); release(); afterAction(); }"] }, // 同一個視窗的「放生」
    { prefix: '#modalBody #ob61', game: ['<canvas id="ob61"></canvas>', "obLoop61(el.querySelector('#ob61'), T, X);"] }, // 飼育箱面板的玻璃箱畫布
    { prefix: '#modalBody .r61-', game: ['<span class="pill r61-${D.rarity}">'] }, // 同一個視窗的稀有度標籤
    { prefix: '#modalTabs button[data-k="produce"]', game: ['id="modalTabs"', 'data-k='] },
    { prefix: '#modalBody tr[data-bs259] input.cb259', game: ['id="modalBody"', 'data-bs259', 'cb259'] },
    { prefix: '#modalBody tr[data-bs259]', game: ['data-bs259'] },
    { prefix: 'input.cb259', game: ['cb259'] },
    { prefix: '#bsbar259 [data-bsclr259]', game: ['bsbar259', 'data-bsclr259'] },
    { prefix: '#bsbar259 [data-bsgo259]', game: ['bsbar259', 'data-bsgo259'] },
    { prefix: '#ask47 .bs259 #ask47y', game: ['cf47 bs259', 'id="ask47y"'] },
    { prefix: '#ask47 .bs259 #ask47c', game: ['cf47 bs259', 'id="ask47c"'] },
    // 賣出確認視窗的逐列數量：要留雜草給堆肥桶時，腳本用雜草那一列的「−」把數量調成「庫存 − 保留量」，再逐列回讀確認
    { prefix: '#ask47 .bs259 .r259', game: ['class="r259 on259" data-id="${id}"'] },
    { prefix: 'button[data-d="-1"]', game: ['data-d="-1"'] },
    { prefix: 'input[type=number]', game: ['<input type="number" min="0" max="${R[id].max}" value="${R[id].max}"'] },
    { prefix: 'input.rc259', game: ['class="rc259"'] },
    // 買耗材時遊戲先跳的「確定要買嗎？」購買確認視窗（沒有 .bs259）；腳本核對標題、價格後才按「確定購買」
    { prefix: '#ask47 #ask47y', game: ['id="ask47y"'] },
    { prefix: '#ask47 #ask47c', game: ['id="ask47c"'] },
    { prefix: '#ask47 #ask47no', game: ['id="ask47no"'] }, // 「以後不再詢問」勾選框：只讀，絕不去勾
    { prefix: '#ask47 h3', game: ['<h3>${I.title}</h3>'] },
    { prefix: '#ask47 .tot47', game: ['<div class="tot47"><span>${I.priceLabel || \'價格\'}</span>'] },
    { prefix: '#ask47 .bs259', game: ['cf47 bs259'] }, // 賣出確認視窗：看到它就不能當成購買確認去按
    { prefix: '#dock .tool[data-tool="', game: ['id="dock"', 'data-tool='] },
    { prefix: '#tray .item[data-id="', game: ['id="tray"', 'data-id='] },
    // 種子列的分頁（設施／作物／果樹／花苗／蝴蝶園）與作物分類（穀物、豆類…）：腳本要像真人一樣一步一步切到「作物 → 穀物 → 玉米」
    { prefix: 'button[data-af2672="bath"]', game: ['data-af2672="${v}"', "b('bath', img('ui_tool_water'), L.bath,"] }, // 點髒了的寵物跳出的小選單（#pick53）裡的「梳毛」（貓）／「洗澡」（狗）
    { prefix: '#trayTabs button[data-tab="', game: ["TTAB.id = 'trayTabs'", 'data-tab="${c.id}"'] },
    { prefix: '#trayTabs button[data-tab="timber"]', game: ['data-tab="${c.id}"', "tabsBar(TTABS.seed, 'timber', seedTabPick);"] }, // 補種樹苗：「播種 → 木材樹」分頁
    { prefix: '#cgrp62 button[data-cg62="', game: ["CGB62.id = 'cgrp62'", 'data-cg62="${c.id}"'] },
    { prefix: 'button[data-oe2543="tile"]', game: ['data-oe2543="tile"'] }, // 「這一格有：」選單
    { prefix: 'button[data-ck248="feed"]', game: ['data-ck248'] }, // 餓了的雞鴨小選單
    { prefix: 'button[data-m61="', game: ['data-m61'] }, // 機器小選單
    { prefix: 'button[data-on277="take"]', game: ['<button data-on277="${id}"', "o.push(['take',"] }, // 溫泉小選單的「收硫磺」
    { prefix: '#maps button[data-map="', game: ['id="maps"', 'data-map='] }, // 右側「農場 N」切島按鈕（多座島）
    { prefix: '#modalBody .sw84 button[data-sw84]', game: ['sw84', 'data-sw84'] }, // 重型機器人「要換耗材」卡片的按鈕
    { prefix: '#modalBody .sw84', game: ["box.className = 'pcard span2 sw84'"] },
    { prefix: '#modalBody .partcard button[data-part="', game: ['data-part="${id}" data-q="${q}"'] }, // 「耗材」卡片的「買 1／5／10」
    { prefix: '#modalBody .partcard', game: ['pcard span2 partcard'] },
    { prefix: 'canvas', game: [] },
  ],

  // 腳本依賴的遊戲行為（官方原始碼裡看得到的特徵）
  behaviors: [
    { name: '除錯入口 window.__farm18（S 是 getter、act 轉呼叫最新版）', game: ['window.__farm18 = {', 'get S(){ return S; }', 'act: (x, y) => act(x, y)'] },
    { name: '除錯入口 window.__farm218（CFG、inMap）', game: ['window.__farm218'] },
    { name: '播種／照顧工具切換後要先選一個（none49）', game: ['none49', 'function noSelBlocks49'] },
    {
      name: '老鼠與寵物都畫在 canvas 上：遊戲每個畫面把目前這座島上可以點的東西記在 RT.critHit（世界座標）；點到老鼠 3 下（同一處）抓 1 隻；點到寵物（沒睡著）跳小選單',
      game: [
        "RT.critHit.push({ x: rx, y: ry - 4, r: 10, kind: 'rat', key: sp.key, i }); }",
        "RT.critHit.push({ x: c.cx, y: c.cy - 10, r: 14, kind: 'pet', P }); }",
        "if (best.kind === 'rat'){ const key = 'rat:' + best.key;",
        "if (RT.ratTap.n >= (RATC.catchTaps || 3)){ RT.ratTap = null; catchRat(best.key, best.x, best.y); }",
        "get n(){ return S.rats.barn || 0; }, set n(v){ S.rats.barn = v; }",
        "set n(v){ s.T.rats = v; }",
        "if (!(ag && ag.sleep)){ sfx('click'); greet2672(X); menu2672(X, best); return true; }",
      ],
    },
    {
      name: '小選單剛跳出來 350 毫秒內，點裡面的按鈕不算（RT.pop272＝跳出的時間）：腳本點小選單按鈕前先等過這段',
      game: [
        "{ const _sp = showPop53; showPop53 = function(...a){ const r = _sp(...a); RT.pop272 = performance.now(); return r; }; }",
        "POP53.addEventListener('click', e => { if (performance.now() - (RT.pop272 || 0) < 350){ e.stopImmediatePropagation(); e.preventDefault(); } }, true);",
      ],
    },
    {
      name: '浮島雜貨店（2.70 起）：倉庫的飼料商店分頁拿掉，改成店舖 building shop；點店舖或裝飾倉庫的「進去逛逛」打開同樣的商店畫面（標題「浮島雜貨店」、分頁藏起來）',
      game: [
        "if (!RT.inShop270){ tabs = tabs.filter(t => t[0] !== 'shop');",
        "if (T && T.t === 'building' && T.id === 'shop'){ openShop270(); return; }",
        "d.querySelector('[data-vs270]').onclick = e => { e.stopPropagation(); openShop270(); };",
        "h.dataset.real = '倉庫';",
      ],
    },
    {
      name: '倉庫的「已用／上限」：遊戲寫「倉庫 54/1,000」，2.72.10 起畫面攔下來只顯示百分比、完整數字放在 #storageBtn 的 data-tip210（腳本讀上限靠這個）',
      game: [
        "$('storageText').textContent = `倉庫 ${fmtN(invUsed())}/${fmtN(invCap())}`; $('storageBtn').classList.toggle('full', invFree() === 0);",
        "if (e.dataset.tip210 !== t) e.dataset.tip210 = t;",
        "const STB210 = $('storageBtn'), STT210 = $('storageText');",
        "const t = `${tx210('storage', '倉庫')} ${fmtN(u)} / ${fmtN(c)}`; tip210(STB210, t);",
      ],
    },
    {
      name: '島間運輸：主島以外的島收成先放那座島的轉運貨架，沒設好或放不下就不讓收（shWhy269(島, 份數)，null＝可以）；糞便、雜草照舊進農產倉庫',
      game: [
        "window.__farm269 = { TP269, shs269, shOf269, shCap269, shUsed269, shFree269, shPlaced269, portals269, ptTo269, paired269, missing269, ready269,",
        "openGuide269, shWhy269, MAIN269,",
        "function shWhy269(mi, need){ if (mi === MAIN269) return null; const m = missing269(mi);",
        "if (J.mi !== MAIN269 && J.goods.length) deliverShelf(J); else deliverFarm(J);",
        "const why = shWhy269(mi, goods.reduce((a,g) => a + g.qty, 0) + bonus);",
        "toast(why, false, 4200); RT.blk269",
        "delete M.tiles[k]; invAdd(POOP.item || 'poop', 1);",
        "if (invFree() >= 1){ invAdd(WEED.item, 1);",
      ],
    },
    {
      name: '垃圾車：每天 16:00 起輪流停靠，停妥（trucksHere65）時用收成／播種工具點垃圾站＝倒垃圾（handDump，付垃圾費、拿回收獎勵，付款不檢查金幣夠不夠）；車不在時點＝開垃圾站面板',
      game: [
        "window.__farm2688 = { trucksHere65: (mi, t) => trucksHere65(mi, t) };",
        "if (isTrashSt(T) && (tool === 'hand' || tool === 'seed')){ if (trucksHere65(S.cur, Date.now())) handDump({ mi: S.cur, k, x, y, T }); else openTrash(S.cur, k); return; }",
        "const fee = (L.g || 0) * (F.generalPerBag || 5) * m + (L.s || 0) / 100 * (F.sewagePer100Drops || 1) * m;",
        "const money = dumpMoney(L, overdue); S.player.coins += money;",
      ],
    },
    {
      name: '掃地機器人基座的集塵袋：用滿了倉庫有備品就自己換、沒有就 needBag（停工、頭上「換集塵袋」）；基座面板的「耗材」卡片有集塵袋',
      game: [
        "for (const b of basesOf('sweeper_dock')) if (b.T.needBag && invTake(partItem('dustbag'), 1)){ b.T.needBag = false; b.T.bagUse = 0;",
        "if (baseId === 'sweeper_dock') ids.add('dustbag');",
        "bubble(cx, cy - 60, '換集塵袋', 'ui_part_dustbag', '#ffe6dc');",
      ],
    },
    {
      name: '天敵（S.preds）：出現後 until 毫秒才動手；點到牠（RT.critHit 的 kind "pred"，半徑 16）每一下 Pd.taps +1，滿 chaseTaps 設 fleeAt 與 by="player"；有狗在趕的天敵一出現就設好 by／fleeAt（腳本不碰）；時間到還沒 fleeAt＝得手；牠打的動物不見了就結束',
      game: [
        "const predList = () => (S.preds = S.preds || []);",
        "RT.critHit.push({ x: c.cx, y: c.cy - 10, r: 16, kind: 'pred', Pd }); }",
        "if (Pd.mi !== mi || (Pd.done && !Pd.fleeAt)) continue;",
        "if (best.kind === 'pred'){ const Pd = best.Pd; Pd.taps = (Pd.taps || 0) + 1;",
        "if (Pd.taps >= (PREDC.chaseTaps || 3)){ Pd.fleeAt = Date.now(); Pd.by = 'player';",
        "(PREDC.approachSeconds || 60)) * 1000, taps: 0, fx: from[0], fy: from[1] };",
        "if (ok){ Pd.by = D.id; Pd.byName = D.name; Pd.fleeAt = t + (3 + Math.random() * 5) * 1000; break; }",
        "if (!Pd.fleeAt && t >= Pd.until){ Pd.done = t; Pd.ok = true; predHit(Pd, M, T, t); } }",
        "if (!T || T.t !== 'animal'){ Pd.done = t; continue; }",
        "if (Pd.by && Pd.by !== 'player'){ stat('guard');",
      ],
    },
    {
      name: '寵物鳥（S.birds40，每隻 { house＝鳥屋那格的 uid, hungry?, aff2672 }）也會髒、也能洗：沒有 kind 欄位的就是鳥（kindOf2672）；一天 15% 自己弄髒；點到飛在外面的鳥（RT.critHit 的 kind "bird2543"，半徑 13）跳小選單，髒了才有「洗羽毛」；只有鳥屋在目前這座島、不餓、白天沒下雨下雪才飛出來（畫面上才點得到）',
      game: [
        "RT.critHit.push({ x: c.cx + (A.mode === 'fly' ? 0 : (B.born % 3 - 1) * 6), y: c.cy - lift - 4, r: 13, kind: 'bird2543', B }); } } catch(e){}",
        "const X = best && (best.kind === 'pet' ? best.P : best.kind === 'bird2543' ? best.B : null);",
        "const kindOf2672 = X => X && X.kind === 'dog' ? 'dog' : X && X.kind === 'cat' ? 'cat' : 'bird';",
        "bird: { pet: '輕撫羽毛', play: '吹口哨', bath: '洗羽毛'",
        "function allPals2672(){ return [...(S.pets || []), ...(S.birds40 || [])].filter(Boolean); }",
        "if (A.dd !== t){ A.dd = t; if (Math.random() < AFF.dirtyPerDay) A.dirty = true; }",
        "${A.dirty ? b('bath', img('ui_tool_water'), L.bath,",
        "function birdOut40(B, t){ if (B.hungry) return false; if (farmRain(t) || farmSnow(t)) return false;",
        "for (const B of L){ const rg = birdRange40(B); if (!rg || rg.mi !== S.cur){ delete RT.bAg40[B.id]; continue; }",
        "const isBirdHouse40 = T => !!T && T.t === 'deco' && T.id === 'bird_house';",
        "house: h.T.uid, born: Date.now()",
      ],
    },
    {
      name: '受傷的動物（狐狸咬的，T.hurt＝好起來的毫秒時間，停產停長）：用「收成」或「照顧」工具點牠一律只做救護（T.hurt＝0，免費，不收蛋、不餵、不出貨）；「照顧」工具點沒受傷的動物只會跳一句提示（careAt 沒有作物的田就 return）——腳本用照顧工具救護',
      game: [
        "if (T && T.t === 'animal' && T.hurt > Date.now() && ((PREDC.rescueTools || ['hand', 'care']).includes(tool))){",
        "T.hurt = 0; stat('nurse'); spriteFx('fx_rescue', cx, cy - 10); floatText(cx, cy - 30, '救護好了！'",
        "if (tool === 'care'){ careAt(M, k, T, cx, cy); afterAction(); return; }",
        "if (!H){ toast('照顧要點有作物的田或果樹'); return; }",
        "if (T.hurt > t || T.scared > t) return; if (T.hurt) T.hurt = 0; if (T.scared) T.scared = 0;",
        "else if (Pd.kind === 'fox'){ T.hurt = t + (P.injureSeconds || 3600) * 1000;",
      ],
    },
    {
      name: '寵物髒了：P.aff2672.dirty；小選單的「梳毛／洗澡」按下去 → act2672(X, "bath")：髒的標記清掉、好感度 +3',
      game: [
        "const A = X.aff2672 = X.aff2672 || { p: 0, last: 0 };",
        "else if (what === 'bath'){ if (!A.dirty) return; A.dirty = false;",
        "${A.dirty ? b('bath', img('ui_tool_water'), L.bath,",
        "bath: '梳毛'",
      ],
    },
    {
      name: '腳本點動物用的兩個除錯入口：window.__farm.worldToScreen（世界座標→螢幕座標）、window.__farm222.meteorTap（只判斷點到哪隻動物，不會接著點地圖格子）',
      game: [
        'openUnitPanel, worldToScreen, reconcilePools',
        'meteorTap: (x, y) => meteorTap(x, y)',
        "if (!meteorTap(e.clientX, e.clientY)){ const tl = (useAnimal && animalHit(e.clientX, e.clientY)) || toTileAny(e.clientX, e.clientY); act(tl.x, tl.y); }",
      ],
    },
    {
      name: '垃圾站只能用收成／播種工具點開，而垃圾車在這座島時那一下會變成「倒垃圾」（所以腳本不點垃圾站去抓老鼠）',
      game: ["if (isTrashSt(T) && (tool === 'hand' || tool === 'seed')){ if (trucksHere65(S.cur, Date.now())) handDump({ mi: S.cur, k, x, y, T }); else openTrash(S.cur, k); return; }"],
    },
    {
      name: '種子列：所有分頁、分類的品項都一直在畫面結構裡，沒顯示的只是 hidden（所以點看不見的品項不會切分頁／分類）',
      game: [
        'for (const el of items) el.hidden = CGOF62[el.dataset.id] !== g;',
        "tray.querySelectorAll('.item').forEach(el => { const isT = !!CFG.trees[el.dataset.id]; el.hidden = tab === 'trees' ? !isT : isT; });",
        "const g = b.dataset.cg62; if (g === subNow62()) return;",
      ],
    },
    {
      name: '種子列兩排（2.72.24 起）：第一排亮著的分頁有 groups 才有第二排，而且只放那個分頁的分類；蔬果、香草的 S.sel.seedTab 也記 crops；亮著的分頁、分類按鈕有 on；點分頁會回到上次的分類、點分類後要再點一次品項（none49）',
      game: [
        'const SEEDPAR = {}; for (const t of TTABS.seed || []) for (const g of t.groups || []) SEEDPAR[g] = t.id;',
        "const seedTabOn = () => SEEDPAR[curGroup62()] || 'crops';",
        "tabsBar(TTABS.seed, tab === 'crops' ? seedTabOn() : tab, seedTabPick);",
        "else { S.sel.seedTab = 'crops'; S.sel.cropGrp62 = g;",
        'if (t && t.groups){ const m = S.sel.seedGrp || {}; seedGroupPick(t.groups.includes(m[k]) ? m[k] : t.groups[0]); return; }',
        "CGB62.innerHTML = P.groups.map(id => id === 'flower' ? FLG62 : CGLIST62.find(c => c.id === id))",
        '<button data-tab="${c.id}" class="${c.id === cur ? \'on\' : \'\'}">',
        '<button data-cg62="${c.id}" class="${c.id === g ? \'on\' : \'\'}">',
        'seedGroupPick(g); S.sel.none49 = true; UIbuildTray(); updateHint(); });',
      ],
    },
    {
      name: '爬藤（2.71 起）只放在播種的「爬藤」分頁：哪些是爬藤看分頁設定的 ids（沒列才看 vine 記號）、分頁代號是 vines、作物分頁裡看不到、也沒有分類',
      game: [
        "const VINES271 = (((CFG.ui.trayTabs || {}).seed || []).find(t => t.id === 'vines') || {}).ids || Object.keys(CFG.crops).filter(id => CFG.crops[id].vine);",
        "seedKeep(); S.sel.seedTab = k;",
        "else if (k === 'vines'){ if (!isVine271(S.sel.seed)) S.sel.seed = firstVine271(); }",
        'for (const el of items) el.hidden = !VINE271.has(el.dataset.id);',
        "tray.querySelectorAll('.item').forEach(el => { if (VINE271.has(el.dataset.id)) el.hidden = true; });",
        'for (const id of VINE271) delete CGOF62[id]; }',
      ],
    },
    {
      name: '新作物的「連點防誤選」（2.71 起）只擋真人的點擊（isTrusted），輔助點選項列不受影響',
      game: ["window.addEventListener('click', e => { if (!e.isTrusted || !S || !e.target.closest) return; const now = performance.now(), cap = e.target.closest('#cap2522'), it = e.target.closest('#tray .item')"],
    },
    {
      name: '播種工具停在「設施」分頁時，點地圖會被當成蓋設施（會花錢、不是播種）——所以腳本播種前一定要先切回「作物」分頁',
      game: ["if (tool === 'seed' && S.sel.seedTab === 'facility' && S.sel.seedFac) return withTool('build', { build: S.sel.seedFac }, () => act(x, y));"],
    },
    {
      name: '播種工具停在「蝴蝶園」分頁時，點地圖會被當成種寄主植物（會花錢、不是播種）',
      game: ["if (S && !UI.expand && S.sel.tool === 'seed' && S.sel.seedTab === 'bfgarden'){"],
    },
    {
      name: '照顧工具的「有機肥」：只能施在田裡還在長、沒枯萎、這一季沒施過的作物；每次扣倉庫 1 個有機肥，作物仍是有機（H.fert = org）',
      game: [
        "if (T.t !== 'soil'){ toast('肥料只能用在田裡的作物'); return; }",
        "if (H.wither){ toast('作物枯萎了，先澆水救回來'); return; }",
        "if (H.prog >= CFG.crops[H.id].growSeconds){ toast('已經成熟了，收成後下一季再施肥'); return; }",
        "invTake('organic_fert', 1); H.fert = 'org';",
        "S.sel.care = id; UIbuildTray(); updateHint();",
      ],
    },
    { name: '全部隱藏（ui-hide）時點擊會被忽略', game: ["classList.contains('ui-hide')"] },
    {
      name: '擴地模式（UI.expand）：狀態列有「擴地模式」標籤；此時點地圖一律當成擴地點擊；切換工具或 Esc 才結束',
      game: [
        'if (UI.expand) st.push(`<div class="chip">擴地模式：點虛線區塊購買</div>`);',
        'if (UI.expand){ tryExpandAt(x, y); return; }',
        'S.sel.tool = id; UI.expand = false;',
        "else if (UI.expand){ UI.expand = false; renderHUD(); }",
      ],
    },
    {
      name: '多座島：所有島一直在運作，但點擊只作用在目前顯示的島；點「農場 N」切島（只換 S.cur、結束擴地模式）；動物位置只在顯示的那座更新',
      game: [
        "$('maps').addEventListener('click', e => { const b = e.target.closest('button[data-map]'); if (!b) return; S.cur = +b.dataset.map; UI.expand = false; fitCamera(); renderHUD(); });",
        "const curMap = () => S.maps[S.cur];",
        "const maps = S.maps.map((M,i) => `<button class=\"${i === S.cur ? 'on' : ''}\" data-map=\"${i}\">農場 ${i+1}</button>`).join('');",
        "function animalAwayFrom(k){ const ag = RT.agents && RT.agents[`${S.cur}:${k}`];",
        "const mi = S.cur, reg = regionsFor(mi), dt = Math.min(.1, RT.frameDt || .016);",
        'const bonus = bonusMap(mi), cover = S.snow.cover, G = M.glass || {};',
      ],
    },
    {
      name: '貓、狗（寵物）自己從倉庫扣狗飼料／貓飼料，沒有就餓著（沒有「點牠餵食」）；飼料只能在倉庫的飼料商店買，買 10／50 個先跳確認視窗，標題是「名稱 ×數量」',
      game: [
        "function petEat(P){ const item = P.kind === 'dog' ? 'dog_food' : 'cat_food';",
        'if (invTake(item, 1)) return true;',
        "P.hungry = true;",
        "const petList = () => (S.pets = S.pets || []);",
        "if (d.buy && CFG.feedShop && CFG.feedShop[d.buy]){ const q = +d.q || 1;",
        "return { cat: 'shop', title: `${itemName(d.buy)} ×${q}`,",
        '狗飼料、貓飼料只能在這裡買',
      ],
    },
    {
      name: '寵物鳥（S.birds40，住在鳥屋 B.house 才吃）每 8 小時自己從倉庫扣 1 份鳥飼料，沒有就 B.hungry、不出門',
      game: [
        "function birdEat40(){ const it = (BR40.food || {}).item || 'bird_food'; if (invTake(it, 1)) return true;",
        'for (const B of L){ const D = birdSp40(B), rg = birdRange40(B); if (!rg) continue;',
        'function birdOut40(B, t){ if (B.hungry) return false;',
      ],
    },
    {
      name: '昆蟲飼育箱：T.t device／T.id bug_box，內容 T.bx.list[].sp；每箱每天從倉庫扣 1 個昆蟲果凍（糞金龜吃糞便），沒有就停止成長、下一步有了再扣',
      game: [
        "const isBox61 = T => !!T && T.t === 'device' && T.id === 'bug_box';",
        "const grp61 = sp => (SP61[sp] || {}).group || 'stag';",
        "const foodOf267 = sp => grp61(sp) === 'dung' ? ((BOX61.food || {}).dungEats || 'poop') : ((BOX61.food || {}).item || 'bug_jelly');",
        'for (const f of foods){ if (X.fedF.ok[f]) continue; if (invTake(f, (BOX61.food || {}).perDay || 1)) X.fedF.ok[f] = 1; else hungry = true; }',
        'X.hungry = hungry;',
      ],
    },
    {
      name: '抓到野外昆蟲：收成／昆蟲工具點到就只抓蟲（那一格的事沒做），跳「抓到昆蟲」視窗；關閉＝放生；放不進去時按鈕是灰的，下一行寫原因；蜻蜓沒有這顆按鈕',
      game: [
        "const W = bugAt61(s.wild, S.cur, x, y, t); if (W){ catchWild61(W, cx, cy); return; }",
        'pendingPrompt = () => release();',
        "openModal('抓到昆蟲', null,",
        "`<button class=\"btn\" id=\"cBox61\" ${bx ? '' : 'disabled'}>放進飼育箱</button>`}<button class=\"btn ghost\" id=\"cRel61\">放生</button></div>\n      <p class=\"small\">",
        "X.list.push({ id: nid61(), sp, st: 'adult', p: 0, life: 0 });",
        "const first = register61(W.sp, 'got')", // 跳視窗之前就記進圖鑑：放生不會少
        's.rel.push(R);',
        "$('modalClose').onclick = () => { closeModal(); if (pendingPrompt){ const cb = pendingPrompt; pendingPrompt = null; cb('cancel'); } };",
      ],
    },
    {
      name: '飼育箱裡的遺體：T.bx.dead；點畫布 #ob61 上最近的那隻，第一具畫在寬度 50%、土面（ground 約 .63）上，活的在土面上方；點到活的只是選牠',
      game: [
        "const T0 = M.tiles[k]; if (!isBox61(T0)) return; RT.box61 = { M, k, pick: null };",
        "openModal('飼育箱', null,",
        "if (tool !== 'remove' && tool !== 'store' && tool !== 'move'){ openBox61(M, k); return; } }",
        "const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, bd = 1e9;",
        "const x = W * (.5 + i * .08), y = gy + 10 * K;",
        "slots.push({ id: 'dead:' + i, x, y: y - 10 * K });",
        "const gy = H * (A.ground || .63), x0 = W * .27, x1 = W * .76, K = W / 330, slots = []",
        "X.dead.splice(X.dead.indexOf(d), 1); addSpec61(d.sp);",
        "X.pick = best.id; if (el && bx) renderBox61(el, bx.M, bx.k); };",
        "X.dead.push({ sp, t });",
      ],
    },
    {
      name: '地上的昆蟲遺體：S.bug261.dead {sp, mi, x, y, t}，收成工具點那一格就先撿（同一格全部），做成標本存在 bug261.spec，不進農產倉庫',
      game: [
        "s.dead.push({ sp: R.sp, mi: R.mi, x: R.x, y: R.y, t: R.die });",
        "if (tool === 'hand' && s.dead.some(d => d.mi === S.cur && d.x === x && d.y === y)){ collectDead61(S.cur, x, y, cx, cy); return; } }",
        "s.dead = s.dead.filter(d => !here.includes(d)); for (const d of here) addSpec61(d.sp);",
        "s.spec[sp] = (s.spec[sp] || 0) + n;",
        "const deadHere = s.dead.some(d => d.mi === S.cur && d.x === x && d.y === y)", // 有遺體的空地不會改開昆蟲面板
        "const GATES2726 = Object.keys(CFG.decos).filter(id => CFG.decos[id].fenceGate);", // 柵欄門先跳小選單，不撿
      ],
    },
    {
      name: '放生的昆蟲、上岸的青蛙會先搶走點擊（開資訊面板）：點老鼠、天敵要避開 RT.critHit 裡的 rel66／frog66',
      game: [
        "for (const h of RT.critHit){ if (h.kind !== 'rel66' && h.kind !== 'frog66') continue; const d = Math.hypot(wx - h.x, wy - h.y); if (d < h.r && d < bd){ bd = d; best = h; } }",
        "r: df ? 18 : 14, kind: 'rel66', R: B });",
      ],
    },
    { name: '動物走離家時點牠的家無效，要有 lastAnimalTap 記號', game: ['function animalAwayFrom', 'lastAnimalTap', 'lastAnimalTapAt'] },
    { name: '歪掉的裝飾、倒下的柵欄點一下就扶正（任何非移除／收回的工具）', game: ['T.tilt = 0', 'T.fallen = false'] },
    { name: '沿邊柵欄：收成工具先跳「這一格有：」選單', game: ['function objEdgeMenu2543', 'data-oe2543="tile"'] },
    { name: '機器小選單的按鈕（投放材料／收成／產出效能／升級）與灰掉的樣式', game: ['data-m61', 'off61', 'function machineMenu61'] },
    { name: '餓了的雞鴨點下去先跳小選單（要按餵食）', game: ['data-ck248', 'function ckHungry248'] },
    { name: '魚池用播種工具直接 tapPool、收成工具跳小選單', game: ['function tapPool', 'data-p56'] },
    {
      name: '蜂箱：收成工具點有蜂蜜的蜂箱整箱收進倉庫，沒有蜂蜜才開蜂箱面板',
      game: [
        "const isHive = T => T && T.t === 'device' && DEV[T.id] && DEV[T.id].kind === 'hive';",
        'const honeyStored = T => Object.values(T.honey || {}).reduce((a, b) => a + b, 0);',
        "if (tool === 'hand' && isHive(T)){ if (!collectHoney(T, cx, cy)) openHive(M, k, T);",
        'deliver(goods, cx, cy, () => { T.honey = {}; sfx(\'harvest\'); });',
      ],
    },
    {
      name: '菇菇室（2.71 起）：有可以收的菇時點一下整間一次收（每包 perFlush 朵），沒有才開面板；收完那一包 ready 變回 false',
      game: [
        "const isMR271 = T => !!T && T.t === 'building' && T.id === 'mushroom_room';",
        'if (R.bags.some(b => b.ready)){ harvestMr271(mi, k, afterAction); return; }',
        'ready = R.bags.filter(b => b.ready && MU271.bags[b.id]);',
        'goods[B.item] = (goods[B.item] || 0) + (B.perFlush || 1);',
        'b.n++; b.ready = false;',
      ],
    },
    {
      name: '松露（2.71 起）：在橡樹格的 T.tf271；除了移除、收回、搬移、建設，任何工具點那棵橡樹都先撿松露（1 顆），不做別的',
      game: [
        "const isOak271 = T => !!T && T.t === 'deco' && T.id === 'oak';",
        "if (isOak271(T) && T.tf271 && !['remove', 'store', 'move', 'build'].includes(tool) && !RT.mv){ const { cx, cy } = center(x, y); pickTruf271(M, k, T, cx, cy); return; }",
        'deliver([{ id, qty: 1 }], cx, cy, () => { delete T.tf271;',
      ],
    },
    {
      name: '隕石碎塊（2.72 起）：S.met272.gnd [{ k, n, f }]，只在主島；任何工具點那一格都先撿（不進農產倉庫），但要已經落地（__farm272c.state(k) 是 land），還沒落地就照原本的動作走',
      game: [
        "function pickAt272(x, y){ if (!S || !S.met272 || S.cur !== MAIN269 || RT.fac270) return false; const s = sh272(), k = tkey(x, y), i = s.gnd.findIndex(g => g.k === k);",
        "if (i < 0 || gstate272(s.gnd[i], performance.now()).st !== 'land') return false;",
        "s.gnd.splice(i, 1); gain272('m', 1);",
        "if (!RT.mv && !RT.mv254 && !RT.mv246 && !RT.gmv && !(typeof UI !== 'undefined' && UI.expand) && pickAt272(x, y)) return; }",
        "s.gnd.push({ k, n: evn, f: f++ });",
        "s.isl = { mi: MAIN269, bx: c.bx, by: c.by, dx: c.dx, dy: c.dy, size: 0, sc: {} };",
        "state: k => { const g = sh272().gnd.find(q => q.k === k); return g ? gstate272(g, performance.now()).st : null; }",
        "return { st: 'land' }; }",
      ],
    },
    {
      name: '加工廠、練習場：RT.fac270 有值時點格子一律改送給加工廠（腳本看到就暫停）；RT.prac270 有值時 S 是練習用的農場',
      game: [
        "{ const _a270k = act; act = function(x, y, ...a){ if (RT.fac270){ facTap270(x, y); return; } return _a270k(x, y, ...a); }; }",
        "RT.fac270 = { cam0: { x: cam.x, y: cam.y, z: cam.z } };",
        "if (!P) return; RT.fac270 = null;",
        "S = sb; RT.prac270 = { step: 0,",
      ],
    },
    {
      name: '多選溫泉（2.77 起）：RT.osel277 有值時點格子一律變成選溫泉格，切換工具不會結束；拿起、取消、Esc 才清掉',
      game: [
        'if (onTap277(M, x, y, k, T, tool, cx, cy)) return;',
        'if (RT.osel277){ oselTap277(M, x, y); return true; }',
        "RT.osel277 = null; osel277(); if (a === 'lift' && G.cells.size) lift277(M, [...G.cells], G.first); else toast('已取消多選'); });",
        "if (e.key === 'Escape' && RT.osel277){ RT.osel277 = null; osel277();",
      ],
    },
    {
      name: '回憶（離開超過 30 分鐘再回來）：從開始到「歡迎回來！」蓋板收掉，RT.rc272g 都有值；收掉或「直接進農場」才變回 null',
      game: [
        'const RCMIN272g = 30 * 60e3,',
        'RT.rc272g = R; S.lastSim = from;',
        'rcHide272g(true, () => { if (RT.rc272g !== R) return; RT.rc272g = null;',
        'rcEnd2771(el, RT.rc272g, () => { el.hidden = true; then && then(); }); }',
        'RT.rc272g = null; let dead = 0, bill = null;',
      ],
    },
    {
      name: '放煙火（2.78 起）：RT.fw278 從開始放（或除夕倒數）到放完都有值，放完約 1 秒內變回 null；鏡頭會移過去、不在那座島時會切過去',
      game: [
        'A = cur || (RT.fw278 = { S, mi: o.mi,',
        'if (pn - A.end > 800){ RT.fw278 = null; }',
        'function fwStage278(list, w, dim){ if (S.cur !== w.mi) goIsland63(w.mi); fwPlay278(list, { ...w, dim }); }',
        'if (A.S !== S){ RT.fw278 = null; return; }',
        "const nx = A.q[0]; if (nx && pn - A.t0 > ",
      ],
    },
    {
      name: '播種工具停在「木材樹」分頁（2.79 起）時，點空林地會花錢種樹苗、點空田只跳提示，品項列也沒有作物——腳本播種前會先切回「作物」分頁',
      game: [
        "timTab279 = () => !!S && S.sel.tool === 'seed' && S.sel.seedTab === 'timber';",
        'act = function(x, y){ if (timTab279() && !RT.mv && timberAct279(x, y)) return;',
        "if (timTab279() && !RT.borrow34){ timberTray279(); return; }",
      ],
    },
    {
      name: '林地（2.79 起）：T.t＝grove，T.w＝{ id 樹種, up 長好的時間, s 樹樁 }，空的是 null；收成工具點長好的就砍，沒留樹樁時 w 變回 null',
      game: [
        "const isGrove279 = T => !!T && T.t === 'grove';",
        "M.tiles[k] = { t: 'grove', w: null };",
        'const left279 = (W, now = Date.now()) => Math.max(0, Math.min(TIM279[W.id].seconds, (W.up - now) / 1000));',
        'const ready279 = T => isGrove279(T) && !!T.w && left279(T.w) <= 0;',
        "if (['hand', 'seed', 'plow'].includes(tool)){ if (ready279(T)){ chop279(T, cx, cy); afterAction(); } else info279(M, k, T); return true; }",
        'putWood279(mi, n); const st = Math.random() < (FRC279.stumpChance || 0); T.w = st ? grow279(id, 1) : null;',
      ],
    },
    {
      name: '砍樹的木材放哪裡（__farm279.room）：副島先礦產貨架、再建材小屋；兩邊合起來放不下就不砍並跳視窗',
      game: [
        'function room279(mi){ const o = oreOf194(mi); return { ore: o && o.k != null ? oreFree194(o) : 0, shed: shedOf84(mi) ? Math.max(0, fullCap194(mi) - used84(mi)) : 0 }; }',
        'if (R0.ore + R0.shed < n){ noRoom279(mi, id); return; }',
        'window.__farm279 = { left: left279, ready: ready279, room: room279,',
      ],
    },
    {
      name: '還沒長好的樹樁點了會跳「剷掉樹樁」確認視窗（腳本只點長好的）',
      game: ["if (W.s && lf > D.seconds / 2) ask279(`${D.name}樹樁`"],
    },
    {
      name: '補種樹苗：播種工具＋「木材樹」分頁＋選好樹苗（S.sel.seedTimber、沒有 none49）點空林地，花 D.cost 金幣',
      game: [
        "if (isGrove279(T) && !T.w){ if (S.sel.none49) toast('先從下面選一種樹苗，再點林地'); else { plantTimber279(M, k, T, cx, cy); afterAction(); } return true; }",
        'spend(D.cost), [])) return; T.w = grow279(id);',
        "el = trayItem('timber', id, D.name,",
        'S.sel.seedTimber = id; S.sel.none49 = false; UIbuildTray(); updateHint(); }; tray.appendChild(el); }',
      ],
    },
    {
      name: '成就獎牌：拿到的階級記在 S.ach.got[成就代號][bronze／silver／gold／platinum]；作物的成就 stat 是 crop:作物代號',
      game: [
        "const TIERS39 = ['bronze', 'silver', 'gold', 'platinum'];",
        "if (st.startsWith('crop:')) return s[st] || 0;",
        'if (v >= need && !G[tier]){ G[tier] = Date.now();',
        'function ach39(){ const A = S.ach = S.ach || {}; A.s = A.s || {}; A.got = A.got || {};',
      ],
    },
    {
      name: '農場時間：遊戲每秒補一次（S.lastSim＝補到哪），落後 30 分鐘以上才改成演回憶；輔助用它判斷「剛睡醒、遊戲還沒補」',
      game: [
        'setInterval(() => { if (!S) return; simulateTo(Date.now());',
        'S.lastSim = toMs;',
        'if (toMs - from >= RCMIN272g){ rcStart272g(from, toMs, (toMs - S.lastSim) / 1000); return; }',
      ],
    },
    {
      name: '溫泉的硫磺（2.77 起）：S.on277.q 是結好的份數；收成工具點溫泉格跳小選單，按 data-on277="take" 收進那座島的建材小屋，收不下的留著',
      game: [
        "if (['hand', 'build', 'deco', 'fish'].includes(tool)){ onMenu277(M, k, T, x, y, false); return true; }",
        "q = Math.floor(on277().q), L = pllAt56(M, k), o = []; RT.pick53 = { mi: S.cur, k, hl: 'obj' };",
        "if (!mv && info277().n) o.push(['take', q ? `收硫磺（${q} 份）` : '收硫磺', 'ui_mat_sulfur', () => take277(cx, cy), q ? '' : '還沒結出來']);",
        '<button data-on277="${id}" class="${why ? \'off61\' : \'\'}">',
        "const n = addMat84(I.mi, 'sulfur', q);",
        'o.q -= n;',
        'window.__farm277o = { info: () => info277(),',
        'I.cells = [...I.set].sort(',
      ],
    },
    {
      name: '匯出地圖用的欄位：軌道接法 cm／待命站 st246／通行板 xp、小屋方向 dir254、採集點、地形 ter242、列車 rail246（車頭單獨出去記在 sl）、運輸列車 tr269、機器人住處「島|格子|位子」',
      game: [
        "const isRail89 = T => !!(T && T.t === 'deco' && T.id === 'rail');",
        "const r246 = mi => { S.rail246 = S.rail246 || {}; const R = S.rail246[mi] = S.rail246[mi] || {}; R.tr = R.tr || {};",
        "if (id === 'rail_cross') T.xp = 1; else if (id === 'rail_station') T.st246 = 1;",
        "const shX254 = mi => { const sh = shedOf84(mi); return !!(sh && sh.T.dir254 === 'x'); };",
        "M.tiles[k] = { t: 'cp247', g: nb.g, n };",
        "M.ter242 = M.ter242 || { g: {} };",
        'const V = TR.sl || TR, gs = TN246.ghostSeconds ?? 40;',
        "for (const tr of Object.values(S.tr269 || {})){ if (!tr || tr.at !== mi || !tr.mv) continue; for (const k of tr.mv.cells)",
        "const [mi, k, i] = sk.split('|');",
      ],
    },
    {
      name: '匯入鐵軌規劃：品項列與小選單的代號（接上、斷開、收回、接小屋、採集點收回、不接）',
      game: [
        "el.onclick = () => { if (lk){ toast(`軌道 Lv ${lv} 解鎖`); return; } S.sel.build = 'rail'; UIbuildTray(); updateHint(); };",
        "if (tool === 'build' && S.sel.build === 'rail' && isRail89(T)){ railMenu246(M, k, x, y, false); return; }",
        "o.push({ id: (on ? 'cut:' : 'link:') + b,",
        "if (a === 'rstore'){ const keep = S.sel.tool; S.sel.tool = 'store'; try { act(x, y); } finally { S.sel.tool = keep; } return; }",
        "{ id: 'sstore', label: '收回倉庫', icon: 'ui_tool_store' }",
        "{ id: 'xstore', label: '收回倉庫', icon: 'ui_tool_store' }",
        'data-sj251="${on ? \'cut\' : \'link\'}"',
        "{ id: 'store', label: '收回倉庫', icon: 'ui_tool_store' }",
        '<button data-j246="0">',
        "if (tool === 'build' && S.sel.build === 'collect_point'){ if (isCP247(T)) cpMenu247(M, k, x, y); else placePoint247(M, x, y); return; }",
        "if (tool === 'build' && ATTD246[S.sel.build]){ placeAtt246(M, x, y, S.sel.build); return; }",
      ],
    },
    {
      name: '匯入鐵軌規劃：接法的位元、門口、價格、車停著不給收、沒接到小屋的列車自己回小屋',
      game: [
        "const cost = st ? 0 : hasStone ? (RL89.cost || 30) : (RL89.costNoStone || 40);",
        "const st = (S.buildStore[id] || 0) > 0, cost = st ? 0 : (A.D.cost || 0);",
        "const st = (S.buildStore.collect_point || 0) > 0, cost = st ? 0 : (PT247.cost || 150);",
        "if (trainOn246(S.cur, k)){ toast(TX246.carMoving || '車在上面'); return; }",
        "if (TR.cells.some(c => !net.has(c))){ toYard246(TR); endJob246(TR); }",
        "if (sh.T.dir254 === 'x'){ for (let j = 0; j < h; j++) out.push(tkey(sh.T.rx + w, sh.T.ry + j)); }",
        "else for (let i = 0; i < w; i++) out.push(tkey(sh.T.rx + i, sh.T.ry + h));",
        "if (T.xp && m !== 5 && m !== 10){ delete T.xp;",
        "const mats84 = mi => { S.mats243 = S.mats243 || {}; return (S.mats243[mi] = S.mats243[mi] || {}); };",
      ],
    },
    {
      name: '建材小屋（__farm243）：shedOf84(島) 有沒有小屋、room84(島) 剩幾份空位',
      game: [
        'window.__farm243 = { buyRobot: (k, i) => buyRobot(k, i), fleet: k => fleet(k), shedOf84, cap84, used84, room84,',
        'const room84 = mi => Math.max(0, cap84(mi) - used84(mi));',
      ],
    },
    {
      name: '拿著燈、多選魚池與溫室、搬移溫室／軌道／採集點／柵欄／垃圾車停車場：點格子先給它們（輔助看到就暫停）',
      game: [
        'if (RT.plmv56){ const g = RT.plmv56; RT.plmv56 = null;',
        'if (RT.ghmv53){ dropGhLamp53(M, k, x, y); return; }',
        'if (RT.psel62){ pselTap62(M, x, y); return; }',
        'if (RT.gsel55){ gselTap55(M, x, y); return; }',
        "if (RT.gmv){ if (tool === 'move'){ dropGlassMove(M, x, y); return; } RT.gmv = null; updMoveBar(); }",
        "if (RT.mv246 && tool === 'move'){ moveDo246(M, x, y); return; }",
        "if (RT.mv247 && tool === 'move'){",
        'if (RT.mv254){ placeMoved254(M, x, y); return; }',
        "if (tool === 'move' && RT.padMove){ placePad(x, y); return; }",
      ],
    },
    {
      name: '蝴蝶：T.bf 的 st 不是 adult 就是卵／幼蟲／蛹；寄主作物沒了或枯萎就消失；乾太久會枯萎（成熟的也會）；只有收成工具會先問',
      game: [
        "const young = (T.bf || []).filter(b => b.st !== 'adult');",
        "if (T.t === 'soil' && T.crop && !T.crop.wither) return T.crop.id; return null; }",
        "T.bf = T.bf.filter(b => b.st === 'adult' || hostOk40(T, b.sp));",
        'if (T.m <= 0 && T.dry >= R.droughtWitherSeconds) T.crop.wither = true;',
        "if (S.sel.tool === 'hand' && T && T.t === 'soil' && T.crop && !T.crop.wither",
      ],
    },
    {
      name: '長大了的肉用動物：點一下 1 份肉（有星星的偶爾 2 份）進倉庫、動物消失；長大判斷是 stage >= growStages',
      game: [
        'const isAdult = (T,A) => T.stage >= A.growStages;',
        "if (A.type === 'meat' && isAdult(T,A)){",
        'const qty = RT.meat272i === A.productItem ? 2 : 1;',
        'deliver([{ id: A.productItem, qty }], cx, cy, () => { if (M.tiles[k] === T) delete M.tiles[k];',
        'R.meatAdultLifespanSeconds',
      ],
    },
    {
      name: '點充電樁（建築）開機器人面板；面板有「耗材」卡片，重型機器人另有「要換耗材」卡片（有備品寫「換耗材」、沒備品寫「買 1 個並換上（價格）」）',
      game: [
        'else if (B.serves) openUnitPanel(B.serves);',
        "have ? '換耗材' : `買 1 個並換上（${fmtN(P.price)}）`",
        'function swapPart84(kind, u){',
        'if ((S.inv[partItem(id)] || 0) > 0) return go();',
        'if (buyParts(id, 1)) return go(); return false; }',
      ],
    },
    {
      name: '重型機器人（伐木／採礦／整地）耗材磨完要手動換：遊戲不自動換；按鈕順序＝需求清單順序',
      game: [
        'const manual84 = id => !!(PARTS[id] && PARTS[id].manualSwap);',
        'if (u && u.needPart && manual84(u.needPart) && !RT.swap84) return;',
        'const need = TK84.filter(k => RK(k).base === baseId).flatMap(k => fleet(k).filter(u => unitTier(k, u) && u.needPart)',
        'const TK84 = Object.keys(RB84.kinds || { lumber: 1, mine: 1, grade: 1 }).filter(k => RB.kinds[k]);',
      ],
    },
    {
      name: '其他機器人耗材：有備品遊戲自己換、買了立刻換上；機器人狀態在 S.fleet[種類][]（tier、on、needPart）',
      game: [
        'function stepPartsAutoFit(){ for (const kind of KINDS) for (const u of fleet(kind)) if (u.needPart) fitPart(kind, u);',
        'function buyParts(id, q){ const cost = partPrice(id, q); if (!spend(cost)) return false; invAdd(partItem(id), q);',
        'function fleet(kind){ S.fleet = S.fleet || {}; return (S.fleet[kind] = S.fleet[kind] || []); }',
        'const unitTier = (kind, u) => u && u.tier >= 0 ? RK(kind).tiers[u.tier] : null;',
        'u.needPart = id;',
      ],
    },
    {
      name: '花金幣的按鈕（買耗材等）先跳「確定要買嗎？」確認視窗；「不再詢問」是玩家設定；耗材的確認標題是「名稱 ×數量」',
      game: [
        'function buyAsk47(I, onOk){',
        "const noAsk47 = cat => !!(window.__noAsk47 || (S && S.settings && S.settings.noAsk && S.settings.noAsk[cat]));",
        "if (d.part && PARTS[d.part]){ const q = +d.q || 1; return { cat: 'shop', title: `${PARTS[d.part].name} ×${q}`, price,",
        "const t = (b.querySelector('b') || b).textContent.trim().replace(/\\s+/g, ' ').slice(0, 40);",
      ],
    },
    { name: '收成放不下時一律走 deliver（跳「農產倉庫滿了」）', game: ['function deliver(goods, x, y, finalize){', 'openFullPrompt(goods, free', "if (choice !== 'cancel'){"] },
    { name: '餵食條件 canFeed 與自動買飼料設定', game: ['function canFeed', 'autoBuyFeed'] },
    { name: '倉庫批次賣出介面（勾選框、結帳列、確認視窗預設全數賣出）', game: ['function decorate259', 'function openBatch259', 'bs259'] },
    {
      name: '批次賣出：任何有售價的物品（雜草、糞便也是）每列都有勾選框，確認視窗預設全數賣出',
      game: ['if (!id || !CFG.items[id] || CFG.items[id].sellPrice == null) return;', 'tr.dataset.bs259 = id', 'value="${R[id].max}"'],
    },
    {
      name: '批次賣出確認視窗：每種一列、每列有「−」與數量（預設全數），按「確定賣出」才照各列數量賣；數量減到 0 那列自動取消勾選（堆肥保留量靠這個）',
      game: [
        'const R = Object.fromEntries(ids.map(id => [id, { max: S.inv[id], q: S.inv[id], on: true }]));',
        'const setQ = (id, q) => { const r = R[id]; r.q = Math.max(0, Math.min(r.max, Math.floor(+q || 0))); if (r.q <= 0) r.on = false; paint(id); sum(); };',
        "const d = e.target.closest('[data-d]'); if (d){ if (!r.on){ r.on = true; } setQ(id, r.q + +d.dataset.d); return; }",
        'if (!r.on || r.q <= 0) continue; const got = invTake(id, r.q);',
      ],
    },
    {
      name: '加工廠保留量（2.72.5 起）：__farm2725.avail().raw(id)＝庫存 − 生產單要用的 − 訂單保留的（賣作物時留給加工廠靠這個；作物的庫存就是 S.inv）',
      game: [
        'avail: () => fAvail194(fac270c())',
        "raw: k => Math.max(0, (k === 'coal' ? fRawStock194('coal') : fRawStock194(k)) - (fJobRes194(F)[k] || 0) - (R.tot[k] || 0) - (used[k] || 0))",
        'return (S.inv && S.inv[id]) || 0; }',
        "const F = S.fac270; if (F && F.ord",
      ],
    },
    { name: '收成放不下時跳「農產倉庫滿了」視窗', game: ['農產倉庫滿了'] },
    { name: '倉庫視窗的標題是「倉庫」', game: ["openModal('倉庫'", "title === '倉庫'"] },
  ],
};
