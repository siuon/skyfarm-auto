'use strict';
/*
 * 假遊戲：只模擬「腳本會碰到的那部分遊戲行為」，行為依據我在官方遊戲（隔離副本）上實測與讀原始碼得到的結果：
 *   - act(x, y) 依目前工具做事（收成／播種／澆水／捉蟲／撿東西／餵動物／採果樹／收魚／機器小選單…）
 *   - 播種與照顧工具切換後要先點下方列的項目（none49）；「全部隱藏」時所有點擊都無效
 *   - 動物離家超過 0.55 格時，點牠的家要有 RT.lastAnimalTap 記號才算點到
 *   - 沿邊柵欄：用收成工具點有東西的格子，先跳「這一格有：」選單
 *   - 倉庫放不下時跳「農產倉庫滿了」視窗（測試會斷言這種視窗不該出現）
 * 它記錄「危險動作」計數（升級機器、用了農藥、點到沒蜂蜜的蜂箱而開出面板…）與「出貨了哪些肉用動物」，讓測試可以直接斷言。
 */
const { FakeEl } = require('./fake-dom');
const { makeCfg } = require('./fixture-config');

const ITEM_TOOLS = ['seed', 'care'];
const CLEAN = new Set(['weed', 'debris', 'weedball', 'poop']);

function attachWorld(env, o = {}) {
  const { win, doc } = env;
  const CFG = o.cfg || makeCfg();
  const S = {
    cur: o.cur || 0,
    maps: [{ tiles: Object.assign({}, o.tiles || {}), pools: o.pools || {} }].concat(
      (o.maps || []).map((m) => ({ tiles: Object.assign({}, m.tiles || {}), pools: m.pools || {} }))
    ),
    player: { level: o.level ?? 5, coins: o.coins ?? 1000, water: o.water ?? 100 },
    sel: Object.assign({ tool: 'hand', seed: 'wheat', care: 'catch', none49: false }, o.sel || {}),
    inv: Object.assign({}, o.inv || {}),
    settings: { autoBuyFeed: o.autoBuyFeed ?? true },
    fleet: JSON.parse(JSON.stringify(o.fleet || {})), // 機器人：{ 種類: [{ id, tier, on, needPart, wear… }] }
    pets: JSON.parse(JSON.stringify(o.pets || [])), // 寵物：[{ kind: 'dog'|'cat', hungry… }]
  };
  if (o.birds) S.birds40 = JSON.parse(JSON.stringify(o.birds)); // 寵物鳥；沒有 kind 欄位（遊戲的 kindOf2672：不是狗、不是貓就是鳥）
  if (o.rats) S.rats = Object.assign({ barn: 0 }, o.rats); // 倉庫的老鼠：S.rats.barn 隻（官方 S.rats = { barn }）
  // 天敵（官方 S.preds）：{ id, kind, mi, k（牠要打的動物的格子）, t0, until（動手的時間，毫秒）, taps, fleeAt, by, done }。
  // 測試用 untilIn（從現在起還有幾毫秒動手；官方是 60 秒，有警報狗 180 秒）；by／fleeAt（相對現在的毫秒 fleeAtIn）＝狗已經在趕
  if (o.preds) {
    S.preds = o.preds.map((p, i) => {
      const now = env.clock.now;
      const Pd = { id: p.id ?? 'pd' + (i + 1), kind: p.kind || 'fox', mi: p.mi ?? 0, k: p.k || '2,2', t0: now, until: now + (p.untilIn ?? 60000), taps: p.taps || 0, fx: 0, fy: 0 };
      if (p.by) Pd.by = p.by;
      if (p.done) Pd.done = now; // 已經結束的天敵（得手或被趕走了）：官方 S.preds 還會留 6 秒才清掉
      if (p.fleeAtIn != null) Pd.fleeAt = now + p.fleeAtIn;
      return Pd;
    });
  }
  const RT = { mv: null, agents: Object.assign({}, o.agents || {}), pick53: null, lastAnimalTap: null, lastAnimalTapAt: 0 };
  let M = S.maps[S.cur]; // 目前顯示的那座島（切島時換掉）
  if (o.trash) S.trash = JSON.parse(JSON.stringify(o.trash)); // 官方 S.trash（isl[島].pile＝地上堆的垃圾）
  const trucksHereFake = (mi) => o.trucksHere === true || (Array.isArray(o.trucksHere) && o.trucksHere.includes(mi));
  const edgeFence = new Set(o.edgeFence || []);
  const ckIds = new Set(o.ckIds || ['egg_hen']);
  const cap = o.cap ?? 100;

  const world = {
    S, RT, CFG, cap, edgeFence,
    switches: [], // 「農場 N」按鈕被按了幾次、依序切到哪座
    acts: [], // 每次 act 的紀錄
    fullPrompts: 0, // 跳出「農產倉庫滿了」的次數
    // 「絕不做」計數
    shipped: [], hivePanels: 0, upgrades: 0, chemUsed: 0, fertApplied: [], deletedWild: 0, boughtFeed: 0, coinsSpentOnFeed: 0,
    toasts: [],
    // 機器人面板
    unitPanels: 0, swaps: 0, partBuys: [], partCoinsSpent: 0,
    shopBuys: [], // 飼料商店買了什麼 [品項, 數量]
    askShown: 0, askCancelled: 0, askLog: [], // 購買確認視窗：跳出幾次、按了取消幾次、每次的標題與價格
    ratsCaught: 0, ratTaps: [], petTaps: [], groomed: [], petStrokes: 0, taps: [], frame: 0, // 點動物：抓到幾隻老鼠、每次點到的老鼠地點／寵物、梳過的寵物、所有 meteorTap 的螢幕座標
    dumps: [], trashPanels: 0, // 倒垃圾：每次倒了哪座站、金幣增減；車不在時點垃圾站開出的面板數
    rescued: [], rescueTools: [], careOnAnimal: 0, // 救護：被救護好的格子、當時用的工具；照顧工具點到沒受傷動物的次數（官方只跳一句提示）
    predTaps: [], predHits: [], rainbowCoins: 0, // 點天敵：每一下點到哪隻（id）、得手的天敵（時間到沒被趕走）、被彩虹吃掉的點擊領到的金幣
  };

  // ───── 倉庫 ─────
  const used = () => Object.values(S.inv).reduce((a, b) => a + b, 0);
  const free = () => Math.max(0, cap - used());
  world.used = used;
  world.free = free;
  const add = (id, n) => { if (n > 0) S.inv[id] = (S.inv[id] || 0) + n; };
  const take = (id, n) => {
    const h = S.inv[id] || 0, k = Math.min(h, n);
    if (k > 0) { S.inv[id] = h - k; if (!S.inv[id]) delete S.inv[id]; }
    return k;
  };

  // ───── 登記遊戲畫面元素 ─────
  const storageText = doc.register('storageText', new FakeEl(doc, 'span'));
  const storageBtn = doc.register('storageBtn', new FakeEl(doc, 'button'));
  // 2.72.10 起：畫面只寫「98%」，完整數字在倉庫方塊的 data-tip210。storageFormat：'old'＝2.72.9 以前「倉庫 54/1,000」；'none'＝兩邊都讀不到
  const fmtN = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const fmtMode = o.storageFormat || 'new';
  Object.defineProperty(storageText, 'textContent', {
    get: () => (fmtMode === 'old' ? '倉庫 ' + fmtN(used()) + '/' + fmtN(cap) : Math.floor(Math.min(100, (used() / cap) * 100)) + '%'), set() {}, configurable: true,
  });
  if (fmtMode === 'new') Object.defineProperty(storageBtn.dataset, 'tip210', { get: () => '倉庫 ' + fmtN(used()) + ' / ' + fmtN(cap), set() {}, enumerable: true, configurable: true });
  const modal = doc.register('modal', new FakeEl(doc, 'div'));
  modal.hidden = true;
  const modalTitle = doc.register('modalTitle', new FakeEl(doc, 'h2'));
  const modalClose = doc.register('modalClose', new FakeEl(doc, 'button'));
  const pop = doc.register('pick53', new FakeEl(doc, 'div'));
  pop.hidden = true;
  world.modal = modal; world.modalTitle = modalTitle; world.pop = pop; world.storageBtn = storageBtn;

  Object.defineProperty(world, 'M', { get: () => M, enumerable: true });
  // 右側的「農場 N」按鈕（#maps）：只有 2 座島以上才有；點了只換顯示的島，並結束擴地模式
  S.maps.forEach((_, i) => {
    const b = new FakeEl(doc, 'button');
    b.dataset.map = String(i);
    b.onclick = () => {
      world.switches.push(i);
      if (o.noSwitch) return; // 模擬「點了沒切成」
      S.cur = i;
      M = S.maps[i];
      world.setExpand(false);
    };
    doc.q1('#maps button[data-map="' + i + '"]', b);
  });
  // 左上的狀態列（#status）：擴地模式開著時，遊戲會在這裡放一個「擴地模式：點虛線區塊購買」的標籤
  const statusBar = doc.register('status', new FakeEl(doc, 'div'));
  world.statusBar = statusBar;
  world.expand = false; // 遊戲的「擴地模式」（UI.expand）
  world.expandTaps = 0; // 擴地模式下被遊戲吞掉（當成擴地點擊）的點擊次數
  world.setExpand = (on) => {
    world.expand = !!on;
    statusBar.textContent = on ? '擴地模式：點虛線區塊購買' : '';
  };
  if (o.expand) world.setExpand(true);

  // 工具列與下方的選項列
  const toolBtn = {};
  for (const id of ['hand', 'seed', 'water', 'care']) {
    const b = new FakeEl(doc, 'button');
    b.dataset.tool = id;
    b.onclick = () => {
      if (ITEM_TOOLS.includes(id) && id !== S.sel.tool) S.sel.none49 = true;
      S.sel.tool = id;
      world.setExpand(false); // 遊戲：切換工具就會結束擴地模式
    };
    doc.q1('#dock .tool[data-tool="' + id + '"]', b);
    toolBtn[id] = b;
  }
  const trayItem = {};
  const addTray = (id, on) => {
    const b = new FakeEl(doc, 'div');
    b.dataset.id = id;
    b.onclick = () => { on(); S.sel.none49 = false; };
    doc.q1('#tray .item[data-id="' + id + '"]', b);
    trayItem[id] = b;
  };
  for (const id of Object.keys(CFG.crops)) addTray(id, () => { S.sel.seed = id; });

  // ───── 種子列的分頁與作物分類（官方 2.72.24：第一排 #trayTabs 設施／作物／蔬果／果樹／爬藤／花苗／蝴蝶園；
  // 作物、蔬果、花苗有第二排 #cgrp62，只放亮著的那個分頁的分類）。S.sel.seedTab 記種類：蔬果、香草也記 crops。─────
  // 所有作物項目一直在畫面結構裡，沒顯示的只是 hidden（和遊戲一樣：點看不見的項目照樣選得到，但分頁、分類不會跟著切）。
  // 花苗分頁整個換掉品項列（沒有作物項目）。測試用 o.seedTray 開啟；沒開時維持舊行為（所有作物項目都看得見、沒有分頁）。
  const GROUPS = (CFG.ui && CFG.ui.cropGroups && CFG.ui.cropGroups.groups) || [];
  const groupOf = (id) => (GROUPS.find((g) => g.ids.includes(id)) || { id: 'other' }).id;
  // 爬藤（官方 2.71）：只出現在「爬藤」分頁，作物分頁與作物小分類都沒有；也沒有「爬藤」分類按鈕
  const VINES = (((CFG.ui && CFG.ui.trayTabs && CFG.ui.trayTabs.seed) || []).find((t) => t.id === 'vines') || {}).ids || Object.keys(CFG.crops).filter((id) => CFG.crops[id].vine);
  const isVine = (id) => VINES.includes(id);
  const curGroup = () => (!S.sel.none49 && CFG.crops[S.sel.seed] && !isVine(S.sel.seed) ? groupOf(S.sel.seed) : (S.sel.cropGrp62 || (GROUPS[0] || {}).id));
  const SEED_TABS = (CFG.ui && CFG.ui.trayTabs && CFG.ui.trayTabs.seed) || [];
  const parentOf = (g) => (SEED_TABS.find((t) => (t.groups || []).includes(g)) || { id: 'crops' }).id;
  const FLOWER = 'tulip'; // 選著花苗時 S.sel.seed 不是作物
  const litTab = () => { const t = S.sel.seedTab || 'crops'; return t === 'crops' ? parentOf(curGroup()) : t; };
  const subNow = () => (S.sel.seed === FLOWER ? 'flower' : curGroup());
  const seedKeep = () => { if (CFG.crops[S.sel.seed] && !isVine(S.sel.seed)) S.lastCrop = S.sel.seed; };
  function seedGroupPick(gid) {
    seedKeep();
    (S.sel.seedGrp = S.sel.seedGrp || {})[parentOf(gid)] = gid;
    if (gid === 'flower') { S.sel.seedTab = 'flowers'; S.sel.seed = FLOWER; return; }
    S.sel.seedTab = 'crops'; S.sel.cropGrp62 = gid;
    const ids = GROUPS.find((g) => g.id === gid).ids;
    if (!ids.includes(S.sel.seed)) S.sel.seed = ids.includes(S.lastCrop) ? S.lastCrop : ids[0];
  }
  const tabBtn = {};
  const grpBtn = {};
  world.seedTabClicks = []; world.groupClicks = []; world.facilityActs = []; world.bfActs = []; world.timberActs = []; world.timberPicks = []; world.onTimberTab = []; world.groveAsks = []; world.wood = [];
  function rebuildSeedTray() {
    if (!o.seedTray) return;
    const tab = S.sel.seedTab || 'crops', g = curGroup();
    world.onTimberTab.forEach((f) => f(tab === 'timber'));
    for (const id of Object.keys(CFG.crops)) {
      const el = trayItem[id];
      el.hidden = isVine(id) ? tab !== 'vines' : !(tab === 'crops' && groupOf(id) === g);
      // 花苗、木材樹分頁：品項列整個換掉，作物項目不在畫面結構裡
      if (tab === 'flowers' || tab === 'timber') doc._q1.delete('#tray .item[data-id="' + id + '"]');
      else doc.q1('#tray .item[data-id="' + id + '"]', el);
    }
    const lit = litTab(), shown = (SEED_TABS.find((t) => t.id === lit) || {}).groups || [];
    for (const [k, b] of Object.entries(tabBtn)) b.classList[k === lit ? 'add' : 'remove']('on');
    for (const [k, b] of Object.entries(grpBtn)) {
      b.classList[k === subNow() ? 'add' : 'remove']('on');
      if (shown.includes(k)) doc.q1('#cgrp62 button[data-cg62="' + k + '"]', b);
      else doc._q1.delete('#cgrp62 button[data-cg62="' + k + '"]');
    }
  }
  if (o.seedTray) {
    for (const id of o.noTabBar ? [] : ['facility', 'crops', 'veg', 'trees', 'timber', 'vines', 'flowers', 'bfgarden']) {
      if (id === 'vines' && o.noVineTab) continue;
      const b = new FakeEl(doc, 'button');
      b.dataset.tab = id;
      b.onclick = () => {
        world.seedTabClicks.push(id);
        if (o.tabBroken) return; // 模擬「點了沒反應」
        const t = SEED_TABS.find((x) => x.id === id) || {};
        if (t.groups) { // 有分類的分頁：回到這個分頁上次用的分類，沒用過就第一類，並選那一類的作物
          const m = (S.sel.seedGrp || {})[id];
          seedGroupPick(t.groups.includes(m) ? m : t.groups[0]);
        } else {
          seedKeep();
          S.sel.seedTab = id;
          if (id === 'vines' && !isVine(S.sel.seed)) S.sel.seed = VINES[0]; // 進「爬藤」分頁會先選第一種爬藤
          else if (id !== 'vines' && isVine(S.sel.seed)) S.sel.seed = S.lastCrop || 'wheat';
        }
        rebuildSeedTray();
      };
      doc.q1('#trayTabs button[data-tab="' + id + '"]', b);
      tabBtn[id] = b;
    }
    for (const g of o.noGroupBar ? [] : [{ id: 'flower' }, ...GROUPS]) {
      const b = new FakeEl(doc, 'button');
      b.dataset.cg62 = g.id;
      b.onclick = () => {
        world.groupClicks.push(g.id);
        if (o.groupBroken) return;
        if (g.id === subNow()) return; // 遊戲：已經在那一類就什麼都不做
        seedGroupPick(g.id);
        S.sel.none49 = true;
        rebuildSeedTray();
      };
      grpBtn[g.id] = b;
    }
    // 點項目之後分類會跟著選到的作物（遊戲的 curGroup62 看 S.sel.seed）；分頁不會自己切
    for (const id of Object.keys(CFG.crops)) {
      const prev = trayItem[id].onclick;
      trayItem[id].onclick = (e) => { prev(e); rebuildSeedTray(); };
    }
    rebuildSeedTray();
  }
  world.rebuildSeedTray = rebuildSeedTray;
  world.grpBtn = grpBtn;
  world.setTrucksHere = (v) => { o.trucksHere = v; }; // 測試用：垃圾車停到哪座島（true＝每座）
  world.setBirdsIn = (v) => { o.birdsIn = v; }; // 測試用：鳥回鳥屋（晚上、下雨下雪）／飛出來
  addTray('catch', () => { S.sel.care = 'catch'; });
  addTray('org', () => { S.sel.care = 'org'; });
  addTray('chem', () => { S.sel.care = 'chem'; }); // 腳本絕不該選這兩個：點下去會記成 chemUsed
  addTray('pesticide', () => { S.sel.care = 'pesticide'; });
  // 木材樹的樹苗（官方 timberTray279）：只有停在「木材樹」分頁時才在畫面結構裡
  for (const id of Object.keys(CFG.forest279.trees)) {
    addTray(id, () => { S.sel.seedTimber = id; world.timberPicks.push(id); });
    const el = trayItem[id], sel = '#tray .item[data-id="' + id + '"]';
    doc._q1.delete(sel);
    world.onTimberTab.push((on) => { if (on) doc.q1(sel, el); else doc._q1.delete(sel); });
  }
  world.onTimberTab.forEach((f) => f(S.sel.seedTab === 'timber'));
  world.toolBtn = toolBtn; world.trayItem = trayItem;
  if (o.lockedTray) for (const id of o.lockedTray) trayItem[id].classList.add('locked');

  // ───── 小選單（#pick53）─────
  function showPopup(buttons, k) {
    pop.hidden = false;
    RT.pop272 = win.performance.now();
    pop.children = [];
    pop._q1.clear();
    for (const [sel, el] of buttons) { pop.q1(sel, el); pop.appendChild(el); }
    RT.pick53 = k === undefined ? null : { k };
    world.popupOpenedFor = k;
  }
  function closePopup() {
    pop.hidden = true;
    pop.children = [];
    pop._q1.clear();
    RT.pick53 = null;
  }
  const mkBtn = (attr, val, fn, off = false) => {
    const b = new FakeEl(doc, 'button');
    b.dataset[attr] = val;
    if (off) b.classList.add('off61');
    // 官方 2.72（g272）：小選單剛跳出來 350 毫秒內的點擊不算（RT.pop272＝跳出的時間）；o.noPopGuard 可以關掉
    b.onclick = () => { if (!o.noPopGuard && win.performance.now() - (RT.pop272 || -1e9) < 350) { world.guardedClicks = (world.guardedClicks || 0) + 1; return; } closePopup(); fn(); };
    return b;
  };

  // ───── 收進倉庫（放不下就跳「農產倉庫滿了」）─────
  // 主島以外的島（2.69 起）：先放那座島的轉運貨架；沒設好或放不下＝不讓收、只跳提示（官方 g130 的 deliver 包裝）。
  // 測試用 maps[i].shelf = { cap, used, ready }；沒寫＝設好了、空位很多。noShelfApi＝舊版遊戲（沒有這個規則）
  const shelves = (o.maps || []).map((m) => Object.assign({ cap: 1000, used: 0, ready: true, it: {} }, m.shelf || {}));
  world.shelves = shelves; // shelves[0] 是第 2 座島
  world.shelfRefused = []; // 被貨架擋下來的點擊：[島, 份數]
  const shelfWhy = (mi, need) => {
    const sh = shelves[mi - 1];
    if (mi === 0 || !sh) return null;
    if (!sh.ready) return '要放轉運貨架、蓋傳送門，才能收成';
    return need > sh.cap - sh.used ? '轉運貨架滿了（還剩 ' + (sh.cap - sh.used) + ' 份）' : null;
  };
  function deliver(goods, finalize, toMain = false) { // toMain：糞便一律進農產倉庫，不經過轉運貨架
    goods = goods.filter((g) => g.qty > 0);
    const total = goods.reduce((a, g) => a + g.qty, 0);
    if (S.cur !== 0 && !toMain && !o.noShelfApi) {
      const why = shelfWhy(S.cur, total), sh = shelves[S.cur - 1];
      if (why) { world.shelfRefused.push([S.cur, total]); world.toasts.push(why); return false; }
      for (const g of goods) { sh.it[g.id] = (sh.it[g.id] || 0) + g.qty; sh.used += g.qty; }
      finalize();
      return true;
    }
    if (total <= free()) {
      for (const g of goods) add(g.id, g.qty);
      finalize();
      return true;
    }
    world.fullPrompts += 1;
    modal.hidden = false;
    modalTitle.textContent = '農產倉庫滿了';
    const cancel = doc.register('fullCancel', new FakeEl(doc, 'button'));
    cancel.onclick = () => { modal.hidden = true; modalTitle.textContent = ''; doc.byId.delete('fullCancel'); };
    return false;
  }

  // ───── 飼料 ─────
  function payFeed(item, qty) {
    const have = S.inv[item] || 0, use = Math.min(have, qty), miss = qty - use, cost = miss * (CFG.feedShop[item] || 0);
    if (miss > 0 && (!S.settings.autoBuyFeed || S.player.coins < cost)) return { ok: false };
    take(item, use);
    if (miss > 0) { world.boughtFeed += miss; world.coinsSpentOnFeed += cost; S.player.coins -= cost; }
    return { ok: true };
  }
  const isAdult = (T, A) => T.stage >= A.growStages;
  const canFeed = (T, A) => {
    if (T.timer > 0) return false;
    if (!isAdult(T, A)) return true;
    if (A.type === 'meat') return false;
    return T.cycles > 0;
  };
  const feedNeed = (T, A) => (isAdult(T, A) ? A.cycleFeedQty : A.stageFeedQty);
  function feedAnimal(T, A) {
    const r = payFeed(A.feedItem, feedNeed(T, A));
    if (!r.ok) return r;
    if (!isAdult(T, A)) T.timer = A.stageSeconds;
    else { T.timer = A.cycleSeconds; T.cycles -= 1; }
    return r;
  }

  // ───── 各種點擊 ─────
  function tapAnimal(k, T) {
    const A = CFG.animals[T.id];
    if (A.type === 'meat' && isAdult(T, A)) {
      world.shipped.push(k); // 長大了的肉用動物：點下去 1 份肉進倉庫、動物消失（官方 tapAnimal）
      deliver([{ id: A.productItem, qty: 1 }], () => { delete M.tiles[k]; });
      return;
    }
    if (T.stack > 0) {
      deliver([{ id: A.productItem, qty: T.stack }], () => {
        T.stack = 0;
        if (canFeed(T, A)) feedAnimal(T, A);
      });
      return;
    }
    if (canFeed(T, A)) {
      if (ckIds.has(T.id)) {
        // 餓了的雞、鴨：先跳小選單，按「餵食」才餵
        showPopup([['button[data-ck248="feed"]', mkBtn('ck248', 'feed', () => { feedAnimal(T, A); })]], k);
        return;
      }
      feedAnimal(T, A);
    }
  }

  // 蜂箱（官方：收成工具點蜂箱，有蜂蜜就整箱收進倉庫；沒有就開蜂箱面板）
  const honeyStored = (T) => Object.values(T.honey || {}).reduce((a, b) => a + b, 0);
  function tapHive(T) {
    if (!honeyStored(T)) { world.hivePanels += 1; modal.hidden = false; modalTitle.textContent = '蜂箱'; return; }
    const goods = Object.entries(T.honey).filter(([, n]) => n > 0).map(([id, qty]) => ({ id, qty }));
    deliver(goods, () => { T.honey = {}; });
  }

  function poolCells(P) { return P.tiles.map((t) => M.tiles[t]).filter((T) => T && T.t === 'pool' && T.fish); }
  function tapPool(P) {
    const cells = poolCells(P);
    const ready = cells.filter((T) => T.stage >= CFG.fish[T.fish].stages);
    if (ready.length) {
      let bonus = 0;
      for (const s of CFG.fishPool.sizeBonus) if (P.n >= s.minTiles) bonus = s.bonus;
      const by = {};
      for (const T of ready) by[T.fish] = (by[T.fish] || 0) + 1;
      const goods = Object.entries(by).map(([id, n]) => ({ id, qty: Math.round(n * (1 + bonus)) }));
      deliver(goods, () => { for (const T of ready) { T.fish = null; T.stage = 0; T.timer = 0; } });
      return;
    }
    const hungry = cells.filter((T) => !(T.timer > 0) && T.stage < CFG.fish[T.fish].stages);
    if (!hungry.length) return;
    const need = {};
    for (const T of hungry) { const F = CFG.fish[T.fish]; need[F.feedItem] = (need[F.feedItem] || 0) + F.stageFeedQtyPerTile; }
    const canPay = (item, q) => {
      const miss = Math.max(0, q - (S.inv[item] || 0));
      return miss === 0 || (S.settings.autoBuyFeed && S.player.coins >= miss * (CFG.feedShop[item] || 0));
    };
    if (!Object.entries(need).every(([item, q]) => canPay(item, q))) return;
    for (const [item, q] of Object.entries(need)) payFeed(item, q);
    for (const T of hungry) T.timer = CFG.fish[T.fish].stageSeconds;
  }

  function machineOut(T) { return T.out > 0 ? T.out : T.state === 'done' ? 1 : 0; }
  function machineMenu(k, T) {
    const D = CFG.machines[T.id];
    const out = machineOut(T);
    const MU = CFG.machineUpgrade;
    const lvl = Math.max(1, Math.min(MU.maxLevel, T.lvl || 1));
    const capN = 1 + (lvl - 1) * MU.batchesPerLevel;
    const usedN = (T.run ? 1 : 0) + (T.q || 0) + (T.out || 0);
    let canN = capN - usedN;
    for (const [id, q] of Object.entries(D.input)) canN = Math.min(canN, Math.floor((S.inv[id] || 0) / q));
    const buttons = [
      ['button[data-m61="load"]', mkBtn('m61', 'load', () => {
        for (const [id, q] of Object.entries(D.input)) take(id, q * canN);
        // 和官方 loadMachine61 一樣：沒在做就先開第一批，其餘的排隊（T.q）；一次投到放滿或材料用完
        let left = canN;
        if (!T.run) { T.run = true; left -= 1; }
        T.q = (T.q || 0) + left;
        T.state = 'working';
        T.loaded = (T.loaded || 0) + canN;
      }, canN <= 0)],
      ['button[data-m61="collect"]', mkBtn('m61', 'collect', () => {
        const goods = Object.entries(D.output).map(([id, q]) => ({ id, qty: q * out }));
        deliver(goods, () => { T.out = 0; T.state = T.run ? 'working' : 'idle'; });
      }, out <= 0)],
      ['button[data-m61="stats"]', mkBtn('m61', 'stats', () => {})],
      ['button[data-m61="upgrade"]', mkBtn('m61', 'upgrade', () => { world.upgrades += 1; })],
    ];
    showPopup(buttons, k);
  }

  // ───── 林地與木材樹（官方 g225）─────
  // o.wood = { ore, shed }：每座島剩的空位（陣列＝一座島一組；shed 是 null＝沒有建材小屋）；o.stump＝每次砍完會不會留下樹樁
  const woodRooms = Array.isArray(o.wood) ? o.wood : S.maps.map(() => Object.assign({ ore: 0, shed: 500 }, o.wood));
  world.woodRooms = woodRooms;
  const groveAsk = (why) => { world.groveAsks.push(why); modalTitle.textContent = why; modal.hidden = false; }; // 遊戲跳出確認視窗
  function chop(T) {
    const D = CFG.forest279.trees[T.w.id], R = woodRooms[S.cur];
    if (R.ore + (R.shed || 0) < D.wood) { groveAsk('這棵砍不了'); return; }
    if (o.chopBroken) return;
    const a = Math.min(D.wood, R.ore); R.ore -= a; if (D.wood > a) R.shed -= D.wood - a;
    world.wood.push([S.cur, D.wood]);
    T.w = (typeof o.stump === 'function' ? o.stump() : o.stump) ? { id: T.w.id, up: env.clock.now + D.seconds * 1000, s: 1 } : null;
  }
  function tapGrove(T) { // 官方 groveTap279：收成、播種（不在木材樹分頁）工具
    if (!T.w) { world.toasts.push('空的林地'); return; }
    if (T.w.up <= env.clock.now) { chop(T); return; }
    if (T.w.s) groveAsk('樹樁'); else world.toasts.push('還沒長好');
  }

  function actCore(x, y) {
    const k = x + ',' + y, T = M.tiles[k], tool = S.sel.tool;
    if (tool === 'seed' && S.sel.seedTab === 'timber') { // 官方 timberAct279：只有空林地種得下去，其他格照「收成」處理
      world.timberActs.push(k);
      if (!T || (T.t === 'soil' && !T.crop && !T.flower)) { world.toasts.push('木材樹要種在林地上'); return; }
      if (T.t === 'grove' && !T.w) {
        if (S.sel.none49) { world.toasts.push('先從下面選一種樹苗'); return; }
        const id = S.sel.seedTimber || Object.keys(CFG.forest279.trees)[0], D = CFG.forest279.trees[id];
        if (S.player.coins >= D.cost && !o.plantBroken) { S.player.coins -= D.cost; T.w = { id, up: env.clock.now + D.seconds * 1000 }; }
        return;
      }
      S.sel.tool = 'hand';
      try { actCore(x, y); } finally { S.sel.tool = 'seed'; }
      return;
    }
    // 播種／照顧等「要先選一個」的工具：沒選時，只有「既有的東西」點得動，空地與雜草都擋下
    // 官方 noSelBlocks49：沒有東西、或是雜草 → 擋；播種工具 → 只有「空田」擋（播種要有選種子）；照顧工具 → 一律擋
    if (S.sel.none49 && ITEM_TOOLS.includes(tool)) {
      const blocked = !T || T.t === 'weed' || (tool === 'seed' && T.t === 'soil' && !T.crop && !T.flower) || tool === 'care';
      if (blocked) { world.toasts.push('先從下面選一個，再點地圖'); return; }
    }
    if (T && T.t === 'animal' && T.hurt > env.clock.now && ['hand', 'care'].includes(tool) && !o.rescueBroken) {
      T.hurt = 0; world.rescued.push(k); world.rescueTools.push(tool);
      return;
    }
    if (T && T.t === 'animal' && tool === 'care') { world.careOnAnimal += 1; world.toasts.push('照顧要點有作物的田或果樹'); return; }
    // 沿邊柵欄：用收成工具點有東西的格子，先問要動哪一個
    if (tool === 'hand' && T && !CLEAN.has(T.t) && !(T.t === 'deco' && T.id === 'fence') && edgeFence.has(k) && !world.efSkip) {
      showPopup([['button[data-oe2543="tile"]', mkBtn('oe2543', 'tile', () => { world.efSkip = true; try { actCore(x, y); } finally { world.efSkip = false; } })]], k);
      return;
    }
    if (T && T.t === 'grove' && (tool === 'hand' || tool === 'seed')) { tapGrove(T); return; }
    // 溫泉（官方 onTap277／onMenu277）：收成工具點溫泉格跳小選單；「收硫磺」照建材小屋的空位收，收不下的留著
    if (T && T.t === 'deco' && T.id === 'onsen' && tool === 'hand') {
      const q = Math.floor(S.on277.q), H = o.onsen;
      showPopup([
        ['button[data-on277="take"]', mkBtn('on277', 'take', () => {
          const n = o.sulfurBroken ? 0 : Math.min(q, H.room);
          if (n > 0) { S.on277.q -= n; H.room -= n; world.sulfur += n; }
        }, q < 1 || !!o.sulfurOff)],
        ['button[data-on277="multi"]', mkBtn('on277', 'multi', () => { RT.osel277 = { mi: S.cur, first: k, cells: new Set([k]) }; })],
      ], k);
      return;
    }
    if (T && T.t === 'building' && T.id === 'trash_station' && (tool === 'hand' || tool === 'seed')) {
      if (trucksHereFake(S.cur) && !o.dumpOpensPanel) { // o.dumpOpensPanel：點的那一刻遊戲認為車不在（開面板）
        if (o.dumpBroken) return;
        const isl = S.trash && S.trash.isl && S.trash.isl[S.cur];
        const P = (isl && isl.pile) || {};
        const gb = (T.g || 0) + (P.g || 0), rb = (T.r || 0) + (P.r || 0), sd = (T.s || 0) + (P.s || 0);
        const money = Math.round(rb * 5 - gb * 5 - sd / 100);
        S.player.coins += money; T.g = 0; T.r = 0; T.s = 0; if (isl) isl.pile = { g: 0, r: 0, s: 0 };
        world.dumps.push({ k, money });
      } else { world.trashPanels += 1; modal.hidden = false; modalTitle.textContent = '垃圾站'; }
      return;
    }
    if (T && T.t === 'building' && T.id === 'shop') { if (!['store', 'remove', 'move'].includes(tool)) openShopModal(); return; }
    if (T && T.t === 'building' && !['store', 'remove'].includes(tool)) { openUnitPanel(T.id); return; }
    if (tool === 'care') { // 照顧工具
      if (T && T.t === 'soil' && T.crop) {
        if (S.sel.care === 'catch') {
          if (T.crop.pest) { T.crop.pestTaps = (T.crop.pestTaps || 0) + 1; if (T.crop.pestTaps >= 3) { T.crop.pest = false; T.crop.pestTaps = 0; } }
        } else if (S.sel.care === 'org') { // 有機肥（遊戲 careAt：這一季只能施一次；已成熟、枯萎不能施；倉庫要有有機肥）
          const H = T.crop, C = CFG.crops[H.id];
          if (H.fert) world.toasts.push('這一季已經施過有機肥了');
          else if (H.wither) world.toasts.push('作物枯萎了，先澆水救回來');
          else if (H.prog >= C.growSeconds) world.toasts.push('已經成熟了，收成後下一季再施肥');
          else if (!((S.inv.organic_fert || 0) > 0)) world.toasts.push('倉庫裡沒有有機肥');
          else if (world.fertBlocked) world.toasts.push('（測試：點了沒效果）');
          else { take('organic_fert', 1); H.fert = 'org'; world.fertApplied.push(k); }
        } else { world.chemUsed += 1; }
      } else if (T && T.t === 'tree') {
        if (S.sel.care === 'catch') {
          if (T.pest) { T.pestTaps = (T.pestTaps || 0) + 1; if (T.pestTaps >= 3) { T.pest = false; T.pestTaps = 0; } }
        } else { world.chemUsed += 1; }
      }
      return;
    }
    // 糞便、碎石、草球：除了鏟子，任何工具點下去都撿掉
    if (T && T.t === 'poop') { deliver([{ id: 'poop', qty: 1 }], () => { delete M.tiles[k]; }, true); return; }
    if (T && T.t === 'debris') { delete M.tiles[k]; return; }
    if (T && T.t === 'weedball') {
      const n = T.n, room = Math.min(n, free());
      add('weed', room); S.player.coins += n - room; delete M.tiles[k]; return;
    }
    if (T && T.t === 'weed') {
      if (['hand', 'seed'].includes(tool)) { if (free() >= 1) add('weed', 1); else S.player.coins += 1; delete M.tiles[k]; }
      return;
    }
    // 被吹歪的裝飾、倒下的柵欄：除了「移除／收回」，任何工具點下去都扶正；但收成工具會先碰到野生植物（拔掉）
    if (T && T.t === 'deco') {
      if (tool === 'hand' && T.wild40) { world.deletedWild += 1; delete M.tiles[k]; return; }
      if (T.id === 'fence' && T.fallen && !['remove', 'store'].includes(tool)) { T.fallen = false; return; }
      if (T.tilt && !['remove', 'store'].includes(tool)) { T.tilt = 0; return; }
      return;
    }
    if (tool === 'water') {
      if (T && (T.t === 'soil' || T.t === 'tree') && S.player.water >= CFG.rules.waterPerTap && T.m < CFG.rules.moistMaxLevel) {
        S.player.water -= CFG.rules.waterPerTap;
        T.m = Math.min(CFG.rules.moistMaxLevel, (T.m || 0) + 1);
        if (T.crop && T.crop.wither) T.crop.wither = false;
      }
      return;
    }
    if (tool === 'hand' && T && T.t === 'device' && CFG.devices[T.id] && CFG.devices[T.id].kind === 'hive') { tapHive(T); return; }
    if (tool === 'seed' && S.sel.seedTab === 'facility' && S.sel.seedFac) { world.facilityActs.push(k); return; }
    if (tool === 'seed' && S.sel.seedTab === 'bfgarden') { world.bfActs.push(k); return; }
    if (tool !== 'hand' && tool !== 'seed') return;
    if (T && T.t === 'soil') {
      if (T.crop) {
        const C = CFG.crops[T.crop.id];
        if (!T.crop.wither && T.crop.prog >= C.growSeconds) deliver([{ id: T.crop.org ? 'org_' + T.crop.id : T.crop.id, qty: C.yield }], () => {
          T.crop = null;
          if (T.bf) { const left = T.bf.filter((b) => b.st === 'adult'); world.bfLost = (world.bfLost || 0) + T.bf.length - left.length; T.bf = left; } // 作物沒了，卵、幼蟲、蛹跟著消失
        });
        return;
      }
      if (tool === 'seed' && !T.flower) {
        const C = CFG.crops[S.sel.seed];
        if (S.player.coins >= C.seedCost) { S.player.coins -= C.seedCost; T.crop = { id: S.sel.seed, prog: 0, pest: false }; }
      }
      return;
    }
    if (T && T.t === 'tree') {
      const D = CFG.trees[T.id];
      if (T.prog >= (T.first ? D.firstFruitSeconds : D.fruitIntervalSeconds)) deliver([{ id: T.id, qty: 1 }], () => { T.prog = 0; T.first = false; });
      return;
    }
    if (T && T.t === 'animal') { tapAnimal(k, T); return; }
    if (T && T.t === 'pool') {
      const pk = Object.keys(M.pools).find((p) => M.pools[p].tiles.includes(k));
      if (tool === 'hand') { showPopup([['button[data-p56="pool"]', mkBtn('p56', 'pool', () => tapPool(M.pools[pk]))]], k); return; } // 收成工具：跳小選單
      if (pk) tapPool(M.pools[pk]);
      return;
    }
    if (T && T.t === 'machine') { machineMenu(k, T); }
  }

  // 最外層：「全部隱藏」時所有點擊無效；動物離家要有點擊記號
  // 野外昆蟲（官方 g116 act → catchWild61 → catchAsk61）：收成／昆蟲工具點到停著昆蟲的格子，只抓蟲、不做那一格的事，並跳出「抓到昆蟲」視窗。
  // 和官方一樣：按「關閉」＝放生；視窗還開著又抓到下一隻時，前一隻就不見了（pendingPrompt 被蓋掉）。
  S.bug261 = { rel: [], book: {}, spec: {}, dead: (o.deadBugs || []).map((d) => Object.assign({ mi: 0, t: 0 }, d)) };
  const bugs = world.bugs = { wild: (o.wildBugs || []).map((w) => Object.assign({ mi: 0 }, w)), get released() { return S.bug261.rel.map((r) => r.sp); }, closedByX: 0 };
  // 隕石碎塊（官方 S.met272.gnd）：o.shards = [{ k, st }]，st 省略＝已落地；fly／hide＝還在飛／動畫還沒播（點了撿不到）
  if (o.shards) S.met272 = { isl: { mi: 0, size: 6 }, sh: { m: 0, s: 0 }, gnd: o.shards.map((d, i) => ({ k: d.k, n: 1, f: i })) };
  const shardSt = Object.fromEntries((o.shards || []).map((d) => [d.k, d.st || 'land']));
  world.shardSt = shardSt;
  const shardState = (k) => (S.met272 && S.met272.gnd.some((d) => d.k === k) ? shardSt[k] : null);
  function catchWild(W) {
    bugs.wild = bugs.wild.filter((w) => w !== W);
    const g = (CFG.bugs261.species[W.sp] || {}).group;
    let bx = null, why = '還沒有飼育箱（昆蟲 · 設施，Lv 12）。';
    for (const Mi of S.maps) for (const T of Object.values(Mi.tiles)) {
      if (!T || T.t !== 'device' || T.id !== 'bug_box' || bx) continue;
      if (T.bx.list.length >= 6) why = '這箱滿了（最多 6 隻）';
      else if (g === 'firefly' && !T.nearRiver) why = '螢火蟲的飼育箱要放在河邊 3 格內';
      else bx = T.bx;
    }
    for (const id of ['#cBox61', '#cNym267', '#cRel61']) doc._q1.delete('#modalBody ' + id);
    for (const r of ['common', 'rare', 'epic']) doc._q1.delete('#modalBody .r61-' + r);
    const rar = (CFG.bugs261.species[W.sp] || {}).rarity;
    if (rar) doc.q1('#modalBody .r61-' + rar, new FakeEl(doc, 'span'));
    S.bug261.book[W.sp] = { got: 1 }; // 抓到的當下就登記
    const release = () => { if (!o.releaseBroken) S.bug261.rel.push({ sp: W.sp }); };
    world.pendingPrompt = release;
    modal.hidden = false;
    modalTitle.textContent = '抓到昆蟲';
    const btn = new FakeEl(doc, 'button');
    const shut = () => { world.pendingPrompt = null; modal.hidden = true; modalTitle.textContent = ''; };
    if (g === 'dragonfly') doc.q1('#modalBody #cNym267', btn);
    else {
      doc.q1('#modalBody #cBox61', btn);
      btn.disabled = !bx;
      btn.parentElement = { nextElementSibling: { textContent: bx ? '會放進這座島的飼育箱（空箱）。' : why } };
      btn.onclick = () => { if (btn.disabled || o.boxBroken) return; shut(); bx.list.push({ id: 'w' + bugs.wild.length, sp: W.sp, st: 'adult', p: 0, life: 0 }); };
    }
    const rel = doc.q1('#modalBody #cRel61', new FakeEl(doc, 'button'));
    if (rel) rel.onclick = () => { shut(); release(); };
  }
  // 飼育箱面板（官方 openBox61 → renderBox61 → obLoop61）：玻璃箱是一張畫布，點擊算給最近的那隻；
  // 位置是上一幀畫面記下來的（畫面還沒重畫之前點，什麼都不會發生）；點到遺體就做成標本，點到活的只是選牠。
  function openBox(Mx, k, T) {
    world.boxOpens = (world.boxOpens || 0) + 1;
    RT.box61 = { M: Mx, k, pick: null };
    modal.hidden = false;
    modalTitle.textContent = '飼育箱';
    const X = T.bx;
    const render = () => {
      const cv = new FakeEl(doc, 'canvas');
      const at = win.performance.now();
      cv.clientWidth = 600; cv.clientHeight = 300;
      doc._q1.set('#modalBody #ob61', cv);
      cv.onclick = (e) => {
        if (modal.hidden || o.boxFrozen || win.performance.now() - at < 16) return;
        const W = 600, H = 300, px = e.clientX - 1, py = e.clientY - 2;
        const slots = X.list.map((m, i) => ({ m, x: W * (0.27 + 0.49 * (i + 0.5) / Math.max(2, X.list.length)), y: H * 0.56 }))
          .concat(X.dead.map((d, i) => ({ d, x: W * (0.5 + i * 0.08), y: H * 0.62 })));
        const best = slots.map((s) => [Math.hypot(s.x - px, s.y - py), s]).sort((a, b) => a[0] - b[0])[0];
        if (!best || best[0] > 109) return;
        if (best[1].d) {
          X.dead.splice(X.dead.indexOf(best[1].d), 1);
          S.bug261.spec[best[1].d.sp] = (S.bug261.spec[best[1].d.sp] || 0) + 1;
        } else { X.pick = best[1].m.id; world.boxPicks = (world.boxPicks || 0) + 1; }
        render();
        if (world.afterBoxClick) world.afterBoxClick();
      };
    };
    render();
  }
  function act(x, y) {
    const k = x + ',' + y, T = M.tiles[k];
    world.acts.push({ k, cur: S.cur, tool: S.sel.tool, care: S.sel.care, none49: S.sel.none49, type: T && T.t, id: T && T.id });
    if (RT.fac270) { world.facTaps = (world.facTaps || 0) + 1; return; } // 加工廠畫面（官方 g151）：點格子一律改送給加工廠
    if (doc.body.classList.contains('ui-hide')) return;
    if (world.expand) { world.expandTaps += 1; return; } // 擴地模式：點地圖一律當成「點虛線區塊擴地」，已有的格子什麼都不會發生
    // 多選溫泉（官方 onTap277）：點什麼都只是加選，切換工具也不會結束
    if (RT.osel277) { world.heldTaps = (world.heldTaps || 0) + 1; return; }
    // 拿著魚池水底燈（官方 act56）：點到魚池就裝上去，點別的只跳提示、燈還在手上
    if (RT.plmv56) { world.heldTaps = (world.heldTaps || 0) + 1; if (T && T.t === 'pool') { world.lampAt = k; RT.plmv56 = null; } return; }
    // 橡樹下的松露（官方 act271c，包在最外層）：除了移除、收回、搬移、建設，任何工具點下去都先撿松露，不做別的
    if (T && T.t === 'deco' && T.id === 'oak' && T.tf271 && !['remove', 'store', 'move', 'build'].includes(S.sel.tool)) {
      if (!o.truffleBroken) deliver([{ id: 'truffle', qty: 1 }], () => { delete T.tf271; });
      if (world.afterAct) world.afterAct(k);
      return;
    }
    // 菇菇室（官方 act271b）：有可以收的就整間一次收，沒有就開面板（面板上有會花錢的「放菇菇包」「擴充」）
    if (T && T.t === 'building' && T.id === 'mushroom_room' && !['remove', 'store', 'move'].includes(S.sel.tool)) {
      const defs = CFG.mushrooms271.bags, R = T.mr271 || (T.mr271 = { cap: 0, bags: [] }), rd = R.bags.filter((b) => b.ready && defs[b.id]);
      if (!rd.length) { world.mushroomPanels = (world.mushroomPanels || 0) + 1; modal.hidden = false; modalTitle.textContent = '菇菇室'; }
      else if (!o.mushroomBroken) {
        const goods = {};
        for (const b of rd) goods[defs[b.id].item] = (goods[defs[b.id].item] || 0) + defs[b.id].perFlush;
        deliver(Object.entries(goods).map(([id, qty]) => ({ id, qty })), () => {
          for (const b of rd) { b.n += 1; b.ready = false; b.prog = 0; }
          R.bags = R.bags.filter((b) => b.n < defs[b.id].flushes);
        });
      }
      if (world.afterAct) world.afterAct(k);
      return;
    }
    if (T && T.t === 'animal') {
      const ag = RT.agents[S.cur + ':' + k];
      const near = !ag || Math.hypot(ag.x - x, ag.y - y) <= 0.55;
      const marked = RT.lastAnimalTap === k && win.performance.now() - (RT.lastAnimalTapAt || 0) < 400;
      if (!near && !marked && ['hand', 'animal', 'remove', 'store', 'move', 'care'].includes(S.sel.tool)) { RT.lastAnimalTap = null; return; }
    }
    RT.lastAnimalTap = null;
    // 隕石碎塊（官方 pickAt272，包在抓昆蟲、撿遺體外面）：任何工具都先撿，但要已經落地；柵欄門（更外層）先跳小選單
    const gateFirst = S.sel.tool === 'hand' && T && T.t === 'deco' && ((CFG.decos || {})[T.id] || {}).fenceGate;
    if (S.met272 && S.cur === 0 && !gateFirst && !o.shardBroken) {
      const i = S.met272.gnd.findIndex((d) => d.k === k);
      if (i >= 0 && shardState(k) === 'land') {
        S.met272.gnd.splice(i, 1);
        S.met272.sh.m += 1;
        if (world.afterAct) world.afterAct(k);
        return;
      }
    }
    const W = ['hand', 'insect'].includes(S.sel.tool) && bugs.wild.find((w) => w.mi === S.cur && w.k === k);
    if (W) { catchWild(W); return; }
    // 柵欄門：收成工具點下去先跳小選單（官方 gateMenu2726 在撿遺體之前）
    if (S.sel.tool === 'hand' && T && T.t === 'deco' && ((CFG.decos || {})[T.id] || {}).fenceGate) { world.gateMenus = (world.gateMenus || 0) + 1; return; }
    // 地上的昆蟲遺體（官方 collectDead61）：收成工具點到就撿，同一格的全部做成標本，那一格原本的東西不動
    const dead = S.bug261.dead.filter((d) => d.mi === S.cur && d.x === x && d.y === y);
    if (S.sel.tool === 'hand' && dead.length && !o.deadBroken) {
      S.bug261.dead = S.bug261.dead.filter((d) => !dead.includes(d));
      for (const d of dead) S.bug261.spec[d.sp] = (S.bug261.spec[d.sp] || 0) + 1;
      if (world.afterAct) world.afterAct(k);
      return;
    }
    if (T && T.t === 'device' && T.id === 'bug_box' && T.bx && !['remove', 'store', 'move'].includes(S.sel.tool)) { if (!o.boxWontOpen) openBox(M, k, T); return; }
    actCore(x, y);
    if (world.afterAct) world.afterAct(k); // 測試用：每次點完呼叫（模擬「點的當中，遊戲狀態被別的東西改了」）
  }
  world.act = act;

  // ───── 機器人充電樁面板（官方 openUnitPanel：重型機器人的「要換耗材」卡片＋「耗材」卡片）─────
  const PARTS = () => (CFG.consumables && CFG.consumables.parts) || {};
  const heavyKinds = () => Object.keys((CFG.terrain243 && CFG.terrain243.robots && CFG.terrain243.robots.kinds) || {});
  const needOf = (base) => heavyKinds()
    .filter((k) => CFG.robots.kinds[k] && CFG.robots.kinds[k].base === base)
    .flatMap((k) => (S.fleet[k] || []).filter((u) => u.tier >= 0 && u.needPart).map((u) => ({ k, u })));
  // 官方 buyAsk47：任何會花金幣的按鈕按下去，先跳「確定要買嗎？」（#ask47），按「確定購買」才真的買。
  // 玩家勾過「以後不再詢問」（o.noAsk）就不會跳。o.askTitle／o.askPrice 讓測試模擬「視窗內容和預期不同」。
  const ASK_SELS = ['#ask47 h3', '#ask47 .tot47', '#ask47 #ask47y', '#ask47 #ask47c', '#ask47 #ask47no', '#ask47 .bs259'];
  function closeAsk47() { doc.byId.delete('ask47'); for (const sel of ASK_SELS) doc.q1(sel, null); }
  function askBuy(title, price, onOk) {
    if (o.noAsk) { onOk(); return; }
    world.askShown += 1;
    world.askLog.push([title, price]);
    doc.register('ask47', new FakeEl(doc, 'div'));
    const h3 = new FakeEl(doc, 'h3'); h3.textContent = o.askTitle ?? title;
    const tot = new FakeEl(doc, 'div'); tot.textContent = '價格' + (o.askPrice ?? price).toLocaleString('en-US');
    const yes = new FakeEl(doc, 'button'); yes.textContent = '確定購買'; yes.disabled = S.player.coins < price;
    const no = new FakeEl(doc, 'button'); no.textContent = '取消';
    const chk = new FakeEl(doc, 'input'); chk.checked = !!o.askNoAskChecked;
    yes.onclick = () => { closeAsk47(); onOk(); };
    no.onclick = () => { closeAsk47(); world.askCancelled += 1; };
    doc.q1('#ask47 h3', h3); doc.q1('#ask47 .tot47', tot); doc.q1('#ask47 #ask47y', yes); doc.q1('#ask47 #ask47c', no); doc.q1('#ask47 #ask47no', chk);
    if (o.askBs259) doc.q1('#ask47 .bs259', new FakeEl(doc, 'div')); // 模擬：跳出的其實是賣出確認視窗
    world.askYes = yes; world.askNo = no; world.askNoAskBox = chk;
  }
  world.askBuy = askBuy;
  // 官方 stepPartsAutoFit：倉庫有備品就替「不是手動換」的機器人自動換上（重型機器人不會）
  function fitPartsNow() {
    for (const kind of Object.keys(S.fleet)) {
      for (const u of S.fleet[kind]) {
        if (!u.needPart || (PARTS()[u.needPart] || {}).manualSwap) continue;
        if (take('part_' + u.needPart, 1)) { u.needPart = null; u.wear = {}; }
      }
    }
    for (const Mx of S.maps) for (const k in Mx.tiles) {
      const T = Mx.tiles[k];
      if (T && T.t === 'building' && T.id === 'sweeper_dock' && T.needBag && take('part_dustbag', 1)) { T.needBag = false; T.bagUse = 0; world.bagSwaps = (world.bagSwaps || 0) + 1; }
    }
  }
  world.fitPartsNow = fitPartsNow;
  function clearUnitPanel() {
    for (const m of [doc._q1, doc._qa]) for (const key of Array.from(m.keys())) if (key.startsWith('#modalBody .sw84') || key.startsWith('#modalBody .partcard')) m.delete(key);
  }
  function openUnitPanel(base) {
    world.unitPanels += 1;
    if (o.noUnitPanel) return;
    modal.hidden = false;
    modalTitle.textContent = (CFG.buildings[base] || {}).name || base;
    renderUnitPanel(base);
  }
  function renderUnitPanel(base) {
    clearUnitPanel();
    const need = needOf(base);
    if (need.length) {
      const box = new FakeEl(doc, 'div');
      box.classList.add('sw84');
      const btns = need.map(({ u }, i) => {
        const P = PARTS()[u.needPart];
        const b = new FakeEl(doc, 'button');
        b.dataset.sw84 = String(i);
        b.textContent = (S.inv['part_' + u.needPart] || 0) > 0 ? '換耗材' : '買 1 個並換上（' + P.price.toLocaleString('en-US') + '）';
        const fix = () => { u.needPart = null; u.wear = {}; world.swaps += 1; renderUnitPanel(base); };
        b.onclick = () => { // 官方 swapPart84：有備品就用備品（免費、不問），沒有就買 1 個（先跳確認視窗）再換上
          if ((S.inv['part_' + u.needPart] || 0) > 0) { take('part_' + u.needPart, 1); fix(); return; }
          if (S.player.coins < P.price) { world.toasts.push('金幣不夠'); return; }
          askBuy(b.textContent, P.price, () => {
            S.player.coins -= P.price; world.partCoinsSpent += P.price; world.partBuys.push(u.needPart);
            fix();
          });
        };
        return b;
      });
      doc.q1('#modalBody .sw84', box);
      doc.q('#modalBody .sw84 button[data-sw84]', btns);
    }
    // 「耗材」卡片：這種充電樁的機器人用到的耗材，各有「買 1／5／10」
    const kinds = Object.keys(CFG.robots.kinds).filter((k) => CFG.robots.kinds[k].base === base);
    const ids = Object.keys(PARTS()).filter((id) => PARTS()[id].for.some((k) => kinds.includes(k)));
    if (base === 'sweeper_dock' && PARTS().dustbag && !ids.includes('dustbag')) ids.push('dustbag');
    if (ids.length) {
      doc.q1('#modalBody .partcard', new FakeEl(doc, 'div'));
      for (const id of ids) {
        for (const q of [1, 5, 10]) {
          const b = new FakeEl(doc, 'button');
          b.dataset.part = id; b.dataset.q = String(q);
          b.onclick = () => { // 官方 buyParts：花金幣（5 個 9 折、10 個 8 折）、進倉庫，並立刻替等耗材的機器人換上
            const d = q >= 10 ? 0.8 : q >= 5 ? 0.9 : 1, cost = Math.round(PARTS()[id].price * q * d);
            if (S.player.coins < cost) { world.toasts.push('金幣不夠'); return; }
            askBuy(PARTS()[id].name + ' ×' + q, cost, () => {
              S.player.coins -= cost; world.partCoinsSpent += cost; world.partBuys.push(id + (q > 1 ? '×' + q : ''));
              add('part_' + id, q); fitPartsNow(); renderUnitPanel(base);
            });
          };
          doc.q1('#modalBody .partcard button[data-part="' + id + '"][data-q="' + q + '"]', b);
        }
      }
    }
  }

  // ───── 倉庫的「飼料商店」分頁（官方 openStorage('shop')）：每種飼料有「買 10 個」「買 50 個」─────
  // 寵物（貓、狗）的飼料由遊戲自己從倉庫扣：官方 stepPets 時間到了 petEat，倉庫有就餵、沒有就餓著
  function feedPetsNow() {
    for (const P of S.pets) {
      if (!P.hungry) continue;
      const item = P.kind === 'dog' ? 'dog_food' : 'cat_food';
      if (take(item, 1)) P.hungry = false;
    }
    for (const B of S.birds40 || []) if (B.hungry && B.house != null && take('bird_food', 1)) B.hungry = false; // 官方 stepBirds40／birdEat40
    // 官方 stepBox61：每箱每天各吃各的——有吃果凍的扣 1 個昆蟲果凍、有糞金龜的扣 1 坨糞便；缺任何一種 X.hungry = true
    for (const Mx of S.maps) for (const T of Object.values(Mx.tiles)) {
      if (!T || T.t !== 'device' || T.id !== 'bug_box' || !T.bx || !T.bx.list.length || !T.bx.hungry) continue;
      const X = T.bx;
      X.ok = X.ok || {};
      const foods = [...new Set(X.list.map((m) => (CFG.bugs261.species[m.sp].group === 'dung' ? 'poop' : 'bug_jelly')))];
      for (const f of foods) if (!X.ok[f] && take(f, 1)) X.ok[f] = 1;
      X.hungry = foods.some((f) => !X.ok[f]);
    }
  }
  world.feedPetsNow = feedPetsNow;
  function clearShop() {
    for (const m of [doc._q1, doc._qa]) for (const key of Array.from(m.keys())) if (key.startsWith('#modalBody button[data-buy')) m.delete(key);
  }
  function renderShop() {
    clearShop();
    for (const [id, price] of Object.entries(CFG.feedShop || {})) {
      for (const q of [10, 50]) {
        const b = new FakeEl(doc, 'button');
        b.dataset.buy = id; b.dataset.q = String(q);
        b.onclick = () => { // 官方：放不下提示、花金幣（先跳確認視窗）、進倉庫
          const cost = q * price;
          if (q > free()) { world.toasts.push('倉庫只剩 ' + free() + ' 格'); return; }
          if (S.player.coins < cost) { world.toasts.push('金幣不夠'); return; }
          askBuy(CFG.items[id].name + ' ×' + q, cost, () => {
            S.player.coins -= cost; add(id, q); world.shopBuys.push([id, q]);
            feedPetsNow(); renderShop();
          });
        };
        doc.q1('#modalBody button[data-buy="' + id + '"][data-q="' + q + '"]', b);
        if (!doc._q1.has('#modalBody button[data-buy]')) doc.q1('#modalBody button[data-buy]', b); // 店裡有任何「買」按鈕（腳本用來確認店真的開了）
      }
    }
  }
  const tabShop = new FakeEl(doc, 'button');
  tabShop.dataset.k = 'shop';
  tabShop.onclick = () => { tabShop.classList.add('on'); renderShop(); };
  if (o.shopTab) doc.q1('#modalTabs button[data-k="shop"]', tabShop); // 舊版遊戲（2.70 以前）：倉庫裡的「飼料商店」分頁
  // 2.70 起：「浮島雜貨店」——點店舖、或倉庫 → 裝飾倉庫 →「進去逛逛」，打開的畫面和飼料商店一樣（標題「浮島雜貨店」、分頁藏起來）
  S.buildStore = Object.assign({}, o.buildStore || {});
  const shopPlaced = S.maps.some((Mx) => Object.values(Mx.tiles).some((T) => T && T.t === 'building' && T.id === 'shop'));
  if (S.buildStore.shop === undefined && !o.shopTab && !shopPlaced) S.buildStore.shop = 1; // 舊存檔送的那間一開始在倉庫
  const modalTabs = doc.register('modalTabs', new FakeEl(doc, 'div'));
  world.shopOpens = 0;
  const openShopModal = () => {
    if (o.shopBroken) return; // 測試用：店開不起來
    world.shopOpens += 1;
    modal.hidden = false;
    modalTitle.textContent = '浮島雜貨店';
    modalTitle.dataset.real = '倉庫';
    modalTabs.hidden = true;
    renderShop();
  };
  world.openShopModal = openShopModal;
  const tabDeco = new FakeEl(doc, 'button');
  tabDeco.dataset.k = 'deco';
  const visit = new FakeEl(doc, 'button');
  visit.dataset.vs270 = '';
  visit.onclick = () => openShopModal();
  tabDeco.onclick = () => {
    tabDeco.classList.add('on');
    if (S.buildStore.shop > 0 && !o.noVisitCard) doc.q1('#modalBody [data-vs270]', visit);
  };
  if (!o.shopTab) doc.q1('#modalTabs button[data-k="deco"]', tabDeco);
  const clearDeco = () => { tabDeco.classList.remove('on'); doc._q1.delete('#modalBody [data-vs270]'); modalTabs.hidden = false; delete modalTitle.dataset.real; };

  // ───── 倉庫視窗與批次賣出（腳本用 DOM 操作這一段）─────
  const ui = {
    selected: new Set(), confirmMissing: !!o.confirmMissing, noRows: !!o.noRows, opens: 0, sold: [],
    preselect: o.preselect || [], // 玩家之前留下的勾選
    noGoButton: !!o.noGoButton, noOpen: !!o.noOpen, purchaseYes: null,
    // 賣出確認視窗的故障情境（測試「賣出前逐列回讀驗證、對不上就取消」用）
    noQtyRows: !!o.noQtyRows, // 視窗沒有逐列數量（找不到 .r259）
    minusBroken: !!o.minusBroken, // 按「−」沒反應（數量調不下去）
    extraRows: o.extraRows || [], // 視窗多出我們沒勾的物品列
  };
  world.storageUI = ui;
  const tabProduce = new FakeEl(doc, 'button');
  tabProduce.dataset.k = 'produce';
  doc.q1('#modalTabs button[data-k="produce"]', tabProduce);
  const clrBtn = new FakeEl(doc, 'button');
  const goBtn = new FakeEl(doc, 'button');
  ui.clrBtn = clrBtn; ui.goBtn = goBtn;
  const refreshBar = () => {
    doc.q1('#bsbar259 [data-bsclr259]', ui.selected.size ? clrBtn : null);
    doc.q1('#bsbar259 [data-bsgo259]', ui.selected.size && !ui.noGoButton ? goBtn : null);
  };
  clrBtn.onclick = () => { ui.selected.clear(); for (const r of ui.rows || []) r.cb.checked = false; refreshBar(); };
  goBtn.onclick = () => {
    const ask = doc.register('ask47', new FakeEl(doc, 'div'));
    const yes = new FakeEl(doc, 'button');
    const no = new FakeEl(doc, 'button');
    // 官方 openBatch259 的逐列數量：每種一列，預設全數；「−」減一、減到 0 那列自動取消勾選；按「確定賣出」才照各列數量賣
    const dRows = [];
    const addRow = (id) => {
      const R = { id, q: S.inv[id] || 0, on: true };
      const row = new FakeEl(doc, 'div');
      row.dataset.id = id;
      const minus = new FakeEl(doc, 'button');
      minus.dataset.d = '-1';
      const qty = new FakeEl(doc, 'input');
      qty.value = String(R.q);
      const box = new FakeEl(doc, 'input');
      box.checked = true;
      minus.onclick = () => {
        if (ui.minusBroken) return;
        R.q = Math.max(0, R.q - 1);
        if (R.q <= 0) { R.on = false; box.checked = false; }
        qty.value = String(R.q);
      };
      row.q1('button[data-d="-1"]', minus);
      row.q1('input[type=number]', qty);
      row.q1('input.rc259', box);
      R.row = row;
      dRows.push(R);
    };
    if (!ui.noQtyRows) {
      for (const id of ui.selected) addRow(id);
      for (const id of ui.extraRows) addRow(id);
      doc.q('#ask47 .bs259 .r259', dRows.map((r) => r.row));
    }
    yes.onclick = () => {
      if (dRows.length) {
        for (const R of dRows) {
          if (!R.on || R.q <= 0) continue;
          const n = Math.min(R.q, S.inv[R.id] || 0);
          ui.sold.push([R.id, n]);
          S.player.coins += n * (CFG.items[R.id].sellPrice || 0);
          S.inv[R.id] = (S.inv[R.id] || 0) - n;
          if (S.inv[R.id] <= 0) delete S.inv[R.id];
        }
      } else {
        for (const id of ui.selected) {
          const n = S.inv[id] || 0;
          ui.sold.push([id, n]);
          S.player.coins += n * (CFG.items[id].sellPrice || 0);
          delete S.inv[id];
        }
      }
      ui.selected.clear();
      refreshBar();
      doc.byId.delete('ask47');
      closeAsk();
    };
    no.onclick = () => closeAsk();
    const closeAsk = () => {
      doc.byId.delete('ask47');
      for (const sel of ['#ask47 .bs259 #ask47y', '#ask47 .bs259 #ask47c', '#ask47y']) doc.q1(sel, null);
      doc.q('#ask47 .bs259 .r259', []);
    };
    doc.q1('#ask47y', yes); // 購買確認視窗也有同樣的 #ask47y
    if (!ui.confirmMissing) {
      doc.q1('#ask47 .bs259 #ask47y', yes);
      doc.q1('#ask47 .bs259 #ask47c', no);
    }
    ask.q1('#ask47y', yes);
    // 購買確認視窗也用同樣的 #ask47y（沒有 .bs259）：腳本絕不能按它
    ui.purchaseYes = yes;
  };
  storageBtn.onclick = () => {
    ui.opens += 1;
    if (ui.noOpen) return; // 開不起來（測試用）
    modal.hidden = false;
    modalTitle.textContent = '倉庫';
    ui.selected.clear();
    ui.rows = [];
    if (!ui.noRows) {
      for (const id of Object.keys(S.inv)) {
        const it = CFG.items[id];
        if (!it || it.sellPrice == null || !(S.inv[id] > 0)) continue;
        const tr = new FakeEl(doc, 'tr');
        tr.dataset.bs259 = id;
        const cb = new FakeEl(doc, 'input');
        cb.classList.add('cb259');
        cb.onclick = () => {
          cb.checked = !cb.checked;
          if (cb.checked) ui.selected.add(id); else ui.selected.delete(id);
          refreshBar();
        };
        tr.q1('input.cb259', cb);
        ui.rows.push({ id, tr, cb });
      }
    }
    for (const r of ui.rows) if (ui.preselect.includes(r.id)) { ui.selected.add(r.id); r.cb.checked = true; }
    doc.q('#modalBody tr[data-bs259]', ui.rows.map((r) => r.tr));
    doc.q1('#modalBody tr[data-bs259] input.cb259', ui.rows.length ? ui.rows[0].cb : null);
    refreshBar();
  };
  modalClose.onclick = () => { if (world.pendingPrompt) { const cb = world.pendingPrompt; world.pendingPrompt = null; bugs.closedByX += 1; cb(); } modal.hidden = true; modalTitle.textContent = ''; clearUnitPanel(); clearShop(); tabShop.classList.remove('on'); clearDeco(); };

  // ───── 畫面上的老鼠與寵物（官方 2.68.1：每個畫面重建 RT.critHit；worldToScreen、meteorTap 是遊戲的除錯入口）─────
  // 世界座標 → 螢幕座標故意平移一個固定量，確認腳本真的有換算（不是直接拿世界座標去點）。
  const SCR = { dx: 13, dy: 29 };
  const ratSpotsFake = () => { // 目前這座島上有老鼠的地方（同官方 ratSpots：倉庫、垃圾站）
    const out = [];
    let barn = false;
    for (const k in M.tiles) {
      const T = M.tiles[k];
      if (!T || T.t !== 'building') continue;
      if (T.id === 'barn') barn = true;
      else if (T.id === 'trash_station' && T.rats > 0) out.push({ key: S.cur + ':' + k, get n() { return T.rats; }, set n(v) { T.rats = v; } });
    }
    if (barn && S.rats && S.rats.barn > 0) out.unshift({ key: 'barn', get n() { return S.rats.barn; }, set n(v) { S.rats.barn = v; } });
    return out;
  };
  const denHere = (P) => P.den != null && Object.values(M.tiles).some((T) => T && T.uid === P.den);
  RT.petAg = RT.petAg || {};
  const asleep = new Set(o.petSleep || []); // 真的在睡的寵物
  for (const id of asleep) RT.petAg[id] = { sleep: true };
  for (const id of o.petStaleSleep || []) RT.petAg[id] = { sleep: true }; // 舊值：上次看到那座島時在睡，現在其實醒著
  world.setPetSleep = (id, v) => { if (v) asleep.add(id); else asleep.delete(id); };
  // 官方 stepPreds：時間到還沒被趕走＝得手（記下來，讓測試斷言「有沒有被偷」）；牠要打的動物不見了＝結束
  const settlePreds = () => {
    if (o.noSettle) return; // 測試用：不讓假遊戲自己結算天敵（官方 stepPreds 是遊戲迴圈在跑，腳本讀狀態時可能還沒結算）
    const now = env.clock.now;
    for (const Pd of S.preds || []) {
      if (Pd.done) continue;
      const T = S.maps[Pd.mi] && S.maps[Pd.mi].tiles[Pd.k];
      if (!T || T.t !== 'animal') { Pd.done = now; continue; }
      if (Pd.fleeAt && now >= Pd.fleeAt) { Pd.done = now; Pd.ok = false; world.predsFled = (world.predsFled || []).concat(Pd.id); continue; }
      if (!Pd.fleeAt && now >= Pd.until) { Pd.done = now; Pd.ok = true; world.predHits.push(Pd.id); }
    }
  };
  Object.defineProperty(RT, 'critHit', {
    configurable: true, enumerable: true,
    get() {
      const hits = [];
      let j = 0;
      settlePreds();
      for (const Pd of S.preds || []) { // 官方：這座島上、還沒結束、不在逃跑中的天敵才可以點（kind 'pred'，半徑 16）
        if (Pd.mi !== S.cur || (Pd.done && !Pd.fleeAt) || (Pd.fleeAt && env.clock.now >= Pd.fleeAt)) continue;
        hits.push({ x: 200 + 40 * (j++) + (world.frame % 5), y: 150, r: 16, kind: 'pred', Pd });
      }
      for (const sp of ratSpotsFake()) for (let i = 0; i < sp.n; i++) hits.push({ x: 100 + 40 * (j++) + (world.frame % 7), y: 60 + 9 * i, r: 10, kind: 'rat', key: sp.key, i }); // 老鼠一直在跑：位置每次都不一樣
      if (!o.birdsIn) for (const B of S.birds40 || []) { // o.birdsIn＝晚上／下雨下雪：鳥都待在鳥屋裡，畫面上沒有鳥
        if (B.hungry || !Object.values(M.tiles).some((T) => T && T.t === 'deco' && T.id === 'bird_house' && T.uid === B.house)) continue;
        hits.push({ x: 500 + 25 * (hits.length % 4), y: 140, r: 13, kind: 'bird2543', B });
      }
      // 放生的昆蟲（官方 kind 'rel66'、半徑 14）：o.relBugs＝[{ near: 'rat'|'pred', dx, dy }]，擋在那隻旁邊
      for (const b of world.relBugs || o.relBugs || []) { const q = hits.find((h) => h.kind === b.near); if (q) hits.push({ x: q.x + b.dx, y: q.y + b.dy, r: 14, kind: 'rel66' }); }
      for (const P of S.pets) if (denHere(P)) RT.petAg[P.id] = { sleep: asleep.has(P.id) }; // 目前這座島：睡眠狀態是新的
      for (const P of S.pets) if (denHere(P)) hits.push({ x: 300 + 25 * ((Number(P.id) || 0) % 5), y: 90, r: 14, kind: 'pet', P });
      return hits;
    },
  });
  const meteorTap = (sx, sy) => {
    world.taps.push([sx, sy]);
    if (o.noMeteor) return false;
    const tool = S.sel.tool;
    if (['remove', 'store', 'move'].includes(tool)) return false; // 官方：這些工具不把點擊當成點動物
    const wx = sx - SCR.dx, wy = sy - SCR.dy;
    let best = null, bd = 1e9;
    // 官方：放生的昆蟲先搶走點擊（開資訊面板），不管老鼠、天敵是不是更近
    if (RT.critHit.some((h) => h.kind === 'rel66' && Math.hypot(wx - h.x, wy - h.y) < h.r)) { world.relPanels = (world.relPanels || 0) + 1; modal.hidden = false; modalTitle.textContent = '瓢蟲'; return true; }
    for (const h of RT.critHit) { const d = Math.hypot(wx - h.x, wy - h.y); if (d < h.r && d < bd) { bd = d; best = h; } }
    world.frame += 1;
    if (!best) return false; // 點空了：官方這時真的滑鼠點擊會接著 act(格子)；meteorTap 本身什麼都不做
    if (best.kind === 'pred') {
      const Pd = best.Pd;
      world.predTaps.push(Pd.id);
      if (o.rainbowFirst && !world.rainbowCoins) { world.rainbowCoins = 10; S.player.coins += 10; return true; } // 官方 tapRainbow86：天敵剛好蓋在彩虹上時，第一下只領金幣、不算趕天敵（回 true）
      if (o.predBroken) return true; // 點到了但遊戲沒記（壞掉）：meteorTap 仍回 true
      Pd.taps = (Pd.taps || 0) + 1;
      if (o.predOpensPopup) showPopup([['button[data-af2672="pet"]', mkBtn('af2672', 'pet', () => { world.petStrokes += 1; })]], undefined); // 旁邊的寵物被點到時遊戲會跳寵物小選單（腳本要收乾淨）
      if (Pd.taps >= (o.chaseTaps || (CFG.predators && CFG.predators.chaseTaps) || 3)) { Pd.fleeAt = env.clock.now; Pd.by = 'player'; }
      return true;
    }
    if (best.kind === 'rat') {
      const key = 'rat:' + best.key, now = win.performance.now();
      RT.ratTap = RT.ratTap && RT.ratTap.key === key && now - RT.ratTap.at < 3000 ? RT.ratTap : { key, n: 0 }; // 3 秒內同一處才算連續
      RT.ratTap.n += 1; RT.ratTap.at = now; world.ratTaps.push(best.key);
      if (RT.ratTap.n >= 3) {
        RT.ratTap = null;
        const sp = ratSpotsFake().find((q) => q.key === best.key);
        if (sp && sp.n > 0 && !o.ratBroken) { sp.n -= 1; world.ratsCaught += 1; }
      }
      return true;
    }
    if (best.kind === 'pet' || best.kind === 'bird2543') {
      const P = best.P || best.B, ag = best.kind === 'pet' ? RT.petAg[P.id] : null;
      if (S.sel.tool === 'animal') return false;
      if (ag && ag.sleep) return false; // 睡著的寵物點了沒反應（官方會接著當成點地圖）
      world.petTaps.push(P.id);
      const A = P.aff2672 = P.aff2672 || { p: 0 };
      const btns = [];
      if (A.dirty && !o.noBathButton) btns.push(['button[data-af2672="bath"]', mkBtn('af2672', 'bath', () => { if (o.bathBroken) return; A.dirty = false; world.groomed.push(P.id); })]);
      btns.push(['button[data-af2672="pet"]', mkBtn('af2672', 'pet', () => { world.petStrokes += 1; })]);
      showPopup(btns, undefined);
      return true;
    }
    return false;
  };

  // ───── 掛到 window（和官方遊戲公開的除錯介面同名）─────
  win.__farm18 = { get S() { return S; }, RT, act: (x, y) => act(x, y) };
  if (!o.noCritterApi) {
    win.__farm = { worldToScreen: (x, y) => ({ x: x + SCR.dx, y: y + SCR.dy }) };
    win.__farm222 = { meteorTap: (x, y) => meteorTap(x, y) };
  }
  win.__farm218 = { CFG, inMap: () => true };
  if (!o.noShelfApi) win.__farm269 = { MAIN269: 0, shWhy269: shelfWhy, missing269: (mi) => (mi === 0 || shelves[mi - 1].ready ? [] : ['放轉運貨架']) };
  // 加工廠的保留量（官方 fAvail194：raw(id)＝庫存 − 生產單要用的 − 訂單保留的，不會是負的）。world.facUse＝{ 物品: 要留幾個 }
  world.facUse = o.facUse || {};
  if (o.facUse) S.fac270 = { ord: { list: [], wait: [] }, o: {} };
  if (!o.noFacApi) win.__farm2725 = { avail: () => { world.availCalls = (world.availCalls || 0) + 1; if (o.facBroken) throw new Error('壞掉'); return { raw: (id) => Math.max(0, (S.inv[id] || 0) - (world.facUse[id] || 0)) }; } };
  if (!o.noGroveApi) win.__farm279 = { room: (mi) => ({ ore: woodRooms[mi].ore, shed: woodRooms[mi].shed ?? 0 }) };
  if (!o.noShedApi) win.__farm243 = { shedOf84: (mi) => (woodRooms[mi].shed === null ? null : { k: '9,9' }), room84: () => 0 };
  // 溫泉與建材小屋（官方 __farm277o.info、__farm243）：o.onsen = { mi, cells, q, shed: 有沒有小屋, room: 小屋剩幾份空位 }
  world.sulfur = 0; // 收進小屋的硫磺
  if (o.onsen) {
    o.onsen = Object.assign({ mi: 0, cells: ['4,4', '4,5'], q: 0, shed: true, room: 500 }, o.onsen);
    world.onsen = o.onsen;
    S.on277 = { q: o.onsen.q, at: 0, cap: 0, kinds: {} };
    for (const k of o.onsen.cells) S.maps[o.onsen.mi].tiles[k] = { t: 'deco', id: 'onsen' };
    if (!o.noOnsenApi) win.__farm277o = { info: () => ({ mi: o.onsen.mi, cells: o.onsen.cells, n: o.onsen.cells.length }) };
    if (!o.noShedApi) win.__farm243 = { shedOf84: (mi) => (o.onsen.shed && mi === o.onsen.mi ? { k: '9,9' } : null), room84: () => o.onsen.room };
  }
  if (!o.noShardApi) win.__farm272c = { state: (k) => shardState(k) };
  if (!o.noTruckApi) win.__farm2688 = { trucksHere65: (mi) => trucksHereFake(mi) };
  return world;
}

module.exports = { attachWorld, makeCfg };
