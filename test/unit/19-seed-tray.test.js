'use strict';
// 2026-11-18 使用者回報：「我現在是種玉米，可是有時候 tab 不會切換到播種 → 穀物 → 玉米，會在其他功能相同的玉米的位置點選。」
// 真引擎重現：種子列的所有分頁、分類的品項都一直在畫面結構裡，沒顯示的只是 hidden。腳本以前直接點「看不見的」玉米——
// S.sel.seed 變成玉米，但畫面的分頁還停在玩家上次用的那一頁（設施、蝴蝶園…），之後點地圖被遊戲當成蓋設施／種寄主植物，
// 一株玉米都種不出來（設施是要花錢的）。現在改成像真人一樣一步一步切：播種工具 → 「作物」分頁 → 作物分類（穀物）→ 點看得見的玉米，
// 而且播種／收成前，分頁不在「作物」就一律不點。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, soil, crop, step } = require('../helpers/boot');
const { makeCfg } = require('../helpers/fixture-config');

const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const empties = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + ',0', soil()]));
// 玩家停在播種工具、某個分頁（預設設施）的標準情境；打開「種子列」模型；設定作物玉米
const boot2 = (sel = {}, extra = {}, cfg = {}) => boot({
  seedTray: true, coins: 5000, cap: 5000, tiles: empties(3),
  sel: Object.assign({ tool: 'seed', seed: 'wheat', none49: false, seedTab: 'facility', seedFac: 'grow_lamp' }, sel), ...extra,
}, { crop: 'corn', ...cfg });
// 記下每次點玉米項目時，它看不看得見
const watchCorn = (ctx) => {
  const el = ctx.world.trayItem.corn, orig = el.onclick, seen = [];
  el.onclick = (e) => { seen.push(!el.hidden); orig(e); };
  return seen;
};

test('玩家停在「設施」分頁：先切回「作物」分頁，再點看得見的玉米，然後才種——不會被當成蓋設施', async () => {
  const ctx = boot2();
  const seen = watchCorn(ctx);
  await run(ctx, 8);
  const { world } = ctx;
  assert.deepEqual(world.seedTabClicks, ['crops'], '點了一次「作物」分頁');
  assert.equal(world.S.sel.seedTab, 'crops');
  assert.deepEqual(seen, [true], '玉米項目只點了一次，而且點的時候是看得見的');
  assert.equal(world.facilityActs.length, 0, '一次都沒對地圖點到「設施」分頁');
  assert.equal(Object.values(world.M.tiles).filter((T) => T.crop && T.crop.id === 'corn').length, 3, '三塊空田都種了玉米');
});

test('最危險的情況：設施分頁、而且選著的種子「剛好已經是玉米」——以前會直接開始點地圖（變成蓋設施）；現在先切回作物分頁', async () => {
  const ctx = boot2({ seed: 'corn', seedTab: 'facility', seedFac: 'greenhouse' });
  await run(ctx, 6);
  assert.equal(ctx.world.facilityActs.length, 0, '沒有對地圖點到設施（溫室每格要花錢）');
  assert.deepEqual(ctx.world.seedTabClicks, ['crops']);
  assert.equal(Object.values(ctx.world.M.tiles).filter((T) => T.crop).length, 3);
});

test('蝴蝶園分頁（點地圖會種寄主植物）也一樣：先切回作物分頁才播種', async () => {
  const ctx = boot2({ seed: 'corn', seedTab: 'bfgarden' });
  await run(ctx, 6);
  assert.equal(ctx.world.bfActs.length, 0);
  assert.deepEqual(ctx.world.seedTabClicks, ['crops']);
  assert.equal(Object.values(ctx.world.M.tiles).filter((T) => T.crop).length, 3);
});

test('木材樹分頁（2.79，點空林地會花錢種樹苗、點空田只跳提示）：先切回作物分頁才播種', async () => {
  const ctx = boot2({ seed: 'corn', seedTab: 'timber' });
  await run(ctx, 8);
  assert.equal(ctx.world.timberActs.length, 0);
  assert.deepEqual(ctx.world.seedTabClicks, ['crops']);
  assert.equal(Object.values(ctx.world.M.tiles).filter((T) => T.crop && T.crop.id === 'corn').length, 3);
});

test('林地（2.79）：本來就空著的、還沒長好的都不點，旁邊的雜草照清', async () => {
  const ctx = boot({ sel: { tool: 'hand' }, tiles: { '0,0': { t: 'grove', w: null }, '1,0': { t: 'grove', w: { id: 'timber_birch', up: Number.MAX_SAFE_INTEGER } }, '2,0': { t: 'weed' } } });
  await run(ctx, 6);
  assert.deepEqual(ctx.world.acts.map((a) => a.k || a.x + ',' + a.y), ['2,0']);
  assert.equal(ctx.t.stats.clean, 1);
});

test('花苗分頁（品項列只有花苗、沒有玉米項目）與果樹分頁：切回作物分頁就找得到玉米', async () => {
  for (const tab of ['flowers', 'trees']) {
    const ctx = boot2({ seedTab: tab, seedFac: undefined, seed: 'wheat' });
    await run(ctx, 8);
    assert.equal(ctx.world.S.sel.seedTab, 'crops', tab);
    assert.equal(Object.values(ctx.world.M.tiles).filter((T) => T.crop && T.crop.id === 'corn').length, 3, tab + '：種了玉米');
  }
});

test('玉米在同一個分頁的別的分類（目前顯示「牧草」）：先切到「穀物」分類，再點玉米；不去點看不見的項目', async () => {
  const ctx = boot2({ seedTab: 'crops', seedFac: undefined, seed: 'pasture' });
  const seen = watchCorn(ctx);
  await run(ctx, 8);
  assert.deepEqual(ctx.world.seedTabClicks, [], '已在作物分頁，不用再點分頁');
  assert.deepEqual(ctx.world.groupClicks, ['grain'], '點了「穀物」分類');
  assert.deepEqual(seen, [true], '玉米項目只點了一次、而且看得見');
  assert.equal(Object.values(ctx.world.M.tiles).filter((T) => T.crop && T.crop.id === 'corn').length, 3);
});

test('設施分頁＋別的分類：分頁、分類、項目依序各一步（每個週期做一步）', async () => {
  const ctx = boot2({ seed: 'tomato' });
  const order = [];
  const { world } = ctx;
  const note = (name, el) => { const o = el.onclick; el.onclick = (e) => { order.push(name); o(e); }; };
  // 登記的分頁／分類按鈕在 doc._q1 裡；包起來記順序
  note('作物分頁', ctx.doc._q1.get('#trayTabs button[data-tab="crops"]'));
  note('穀物分類', world.grpBtn.grain);
  note('玉米', world.trayItem.corn);
  await run(ctx, 8);
  assert.deepEqual(order, ['作物分頁', '穀物分類', '玉米']);
});

test('已經是「作物分頁＋穀物＋選好玉米」：不多點任何分頁、分類按鈕，直接種', async () => {
  const ctx = boot2({ seedTab: 'crops', seedFac: undefined, seed: 'corn' });
  await run(ctx, 4);
  assert.deepEqual(ctx.world.seedTabClicks, []);
  assert.deepEqual(ctx.world.groupClicks, []);
  assert.equal(ctx.world.trayItem.corn.clicks, 0, '連玉米項目都不用再點');
  assert.equal(Object.values(ctx.world.M.tiles).filter((T) => T.crop).length, 3);
});

test('seedTab 還沒設過（新存檔）視為「作物」分頁，不亂點分頁', async () => {
  const ctx = boot2({ seedTab: undefined, seedFac: undefined, seed: 'corn' });
  await run(ctx, 4);
  assert.deepEqual(ctx.world.seedTabClicks, []);
  assert.equal(Object.values(ctx.world.M.tiles).filter((T) => T.crop).length, 3);
});

test('分頁按鈕點了沒反應：一直停在設施分頁，腳本不播種、不點地圖（寧可不做），標籤說明', async () => {
  const ctx = boot2({ seed: 'corn' }, { tabBroken: true });
  await run(ctx, 6);
  assert.equal(ctx.world.facilityActs.length, 0);
  assert.equal(ctx.world.acts.length, 0, '一次地圖都沒點');
  assert.match(ctx.t.status, /作物分頁/);
});

test('找不到分頁列（遊戲改版了）：不播種、不點地圖，標籤說明', async () => {
  const ctx = boot2({ seed: 'corn' }, { noTabBar: true });
  await run(ctx, 4);
  assert.equal(ctx.world.acts.length, 0);
  assert.match(ctx.t.status, /無法切到「作物」分頁/);
});

test('找不到分類按鈕、玉米又被藏起來：不去點看不見的玉米，標籤說明是哪個分類', async () => {
  const ctx = boot2({ seedTab: 'crops', seedFac: undefined, seed: 'pasture' }, { noGroupBar: true });
  await run(ctx, 4);
  assert.equal(ctx.world.trayItem.corn.clicks, 0, '沒有去點看不見的玉米');
  assert.equal(ctx.world.acts.length, 0);
  assert.match(ctx.t.status, /找不到「穀物」分類按鈕/);
});

test('分類按鈕點了沒反應：玉米一直藏著，不去點它，也不播種', async () => {
  const ctx = boot2({ seedTab: 'crops', seedFac: undefined, seed: 'pasture' }, { groupBroken: true });
  await run(ctx, 6);
  assert.equal(ctx.world.trayItem.corn.clicks, 0);
  assert.equal(ctx.world.acts.length, 0);
});

test('安全閘：播種的當中分頁被改成設施——同一輪剩下的格子不點（不會變成蓋設施）', async () => {
  const ctx = boot2({ seedTab: 'crops', seedFac: 'greenhouse', seed: 'corn' }, { tiles: empties(5) });
  const { world } = ctx;
  world.afterAct = () => { world.S.sel.seedTab = 'facility'; };
  await run(ctx, 1);
  const before = world.acts.length;
  await run(ctx, 1);
  assert.equal(world.facilityActs.length, 0, '分頁變成設施之後，沒有再對地圖點下去');
  assert.ok(world.acts.length >= 1 && before <= 3);
  assert.equal(Object.values(world.M.tiles).filter((T) => T.crop).length, 1, '只種了第一格');
});

test('安全閘：播種的當中選著的種子被改掉——不用別的種子播種', async () => {
  const ctx = boot2({ seedTab: 'crops', seedFac: undefined, seed: 'corn' }, { tiles: empties(5) });
  const { world } = ctx;
  world.afterAct = () => { world.S.sel.seed = 'tomato'; };
  await run(ctx, 1);
  const planted = Object.values(world.M.tiles).filter((T) => T.crop);
  assert.equal(planted.length, 1, '第一格種下去之後，種子被改了，後面的格子不點');
  assert.equal(planted[0].crop.id, 'corn');
});

test('收成也一樣：設施分頁時，成熟的作物不用播種工具去點（會被當成蓋設施）', async () => {
  const ctx = boot2({ seed: 'corn', seedTab: 'facility', seedFac: 'greenhouse' }, { tiles: { '0,0': soil({ crop: crop('corn', 1800) }) } });
  await run(ctx, 6);
  assert.equal(ctx.world.facilityActs.length, 0);
  assert.equal(ctx.world.S.inv.corn, 1, '切回作物分頁後照常收成');
});

// ───── 爬藤分頁（官方 2.71：百香果、奇異果、火龍果放在播種的「爬藤」分頁，作物分頁裡沒有）─────
const planted = (ctx, id) => Object.values(ctx.world.M.tiles).filter((T) => T.crop && T.crop.id === id).length;
const watchItem = (ctx, id) => {
  const el = ctx.world.trayItem[id], orig = el.onclick, seen = [];
  el.onclick = (e) => { seen.push(!el.hidden); orig(e); };
  return seen;
};

test('設定的作物是爬藤：切到「爬藤」分頁、點看得見的那一種，然後才種', async () => {
  for (const tab of ['crops', 'facility', 'trees', 'flowers', 'bfgarden', undefined]) {
    const ctx = boot2({ seedTab: tab, seed: 'wheat' }, {}, { crop: 'kiwi' });
    const seen = watchItem(ctx, 'kiwi');
    await run(ctx, 8);
    assert.deepEqual(ctx.world.seedTabClicks, ['vines'], '只點一次「爬藤」分頁（原本在 ' + tab + '）');
    assert.deepEqual(seen, [true], '奇異果只點一次，而且看得見');
    assert.deepEqual(ctx.world.groupClicks, [], '爬藤沒有作物分類，不去點');
    assert.equal(planted(ctx, 'kiwi'), 3, '三塊空田都種了奇異果（原本在 ' + tab + '）');
    assert.equal(planted(ctx, 'passion_fruit'), 0, '沒有種到遊戲預選的第一種爬藤');
    assert.equal(ctx.world.facilityActs.length + ctx.world.bfActs.length, 0);
  }
});

test('設定的作物是爬藤、已經在「爬藤」分頁選好：不再亂點分頁，直接種；成熟的也照收', async () => {
  const ctx = boot2({ seedTab: 'vines', seedFac: undefined, seed: 'kiwi' }, { tiles: { ...empties(2), '5,0': soil({ crop: crop('kiwi', 18000) }) } }, { crop: 'kiwi' });
  await run(ctx, 8);
  assert.deepEqual(ctx.world.seedTabClicks, []);
  assert.equal((ctx.world.S.inv.kiwi || 0) + (ctx.world.S.inv.org_kiwi || 0), 1, '收了一顆成熟的奇異果');
  assert.equal(planted(ctx, 'kiwi'), 3, '空田和剛收完的那格都種回奇異果');
});

test('玩家停在「爬藤」分頁、設定的作物是玉米：切回「作物」分頁種玉米，不會種到爬藤，也不會來回切', async () => {
  const ctx = boot2({ seedTab: 'vines', seedFac: undefined, seed: 'kiwi' });
  const seen = watchCorn(ctx);
  await run(ctx, 10);
  assert.deepEqual(ctx.world.seedTabClicks, ['crops']);
  assert.deepEqual(seen, [true]);
  assert.equal(planted(ctx, 'corn'), 3);
  assert.equal(planted(ctx, 'kiwi') + planted(ctx, 'passion_fruit'), 0);
});

test('遊戲設定沒有列爬藤分頁的品項時，改看作物自己的 vine 記號（和遊戲的判斷一樣）', async () => {
  const cfg = makeCfg();
  delete cfg.ui.trayTabs.seed.find((t) => t.id === 'vines').ids;
  const ctx = boot2({ seedTab: 'crops', seedFac: undefined, seed: 'wheat' }, { cfg }, { crop: 'kiwi' });
  await run(ctx, 8);
  assert.deepEqual(ctx.world.seedTabClicks, ['vines']);
  assert.equal(planted(ctx, 'kiwi'), 3);
});

test('找不到「爬藤」分頁按鈕：不點地圖，狀態寫清楚', async () => {
  const ctx = boot2({ seedTab: 'crops', seedFac: undefined, seed: 'wheat' }, { noVineTab: true }, { crop: 'kiwi' });
  await run(ctx, 4);
  assert.equal(planted(ctx, 'kiwi') + planted(ctx, 'wheat'), 0);
  assert.match(ctx.t.status, /無法切到「爬藤」分頁/);
});

test('種爬藤種到一半，分頁被切到「作物」：剩下的先停，不在錯的分頁點地圖', async () => {
  const ctx = boot2({ seedTab: 'vines', seedFac: undefined, seed: 'kiwi' }, { tiles: empties(5) }, { crop: 'kiwi' });
  const at = [];
  const { world } = ctx;
  let once = false;
  world.afterAct = () => { at.push(world.S.sel.seedTab); if (!once) { once = true; world.S.sel.seedTab = 'crops'; } };
  await run(ctx, 12);
  assert.ok(at.length > 1);
  assert.ok(at.every((x) => x === 'vines'), '每次點地圖時都在「爬藤」分頁：' + at.join(','));
  assert.equal(planted(ctx, 'kiwi'), 5, '切回來之後種完');
});

// ───── 「蔬果」分頁（官方 2.72.24：葉菜、根莖、果菜、瓜果、莓果從「作物」搬到「蔬果」，香草搬到「花苗」）─────
// 真引擎重現（v0.36.0）：設定番茄時一直停在「找不到『果菜』分類按鈕」，連成熟的都不收。
const start = (seedTab, seed) => ({ seedTab, seed, seedFac: seedTab === 'facility' ? 'greenhouse' : undefined });

test('設定番茄、畫面在「作物 → 穀物」：依序點「蔬果」分頁、「果菜」分類、番茄，然後才種', async () => {
  const ctx = boot2(start('crops', 'wheat'), {}, { crop: 'tomato' });
  const { world } = ctx, order = [];
  const note = (name, el) => { const o = el.onclick; el.onclick = (e) => { order.push(name); o(e); }; };
  note('蔬果分頁', ctx.doc._q1.get('#trayTabs button[data-tab="veg"]'));
  note('果菜分類', world.grpBtn.fruitveg);
  note('番茄', world.trayItem.tomato);
  const seen = watchItem(ctx, 'tomato');
  await run(ctx, 8);
  assert.deepEqual(order, ['蔬果分頁', '果菜分類', '番茄']);
  assert.deepEqual(seen, [true], '番茄只點一次，而且看得見');
  assert.equal(planted(ctx, 'tomato'), 3);
  assert.equal(planted(ctx, 'potato'), 0, '沒有種到遊戲切分頁時預選的作物');
});

test('設定番茄：成熟的番茄照收（以前選不到種子就整個停住）', async () => {
  const ctx = boot2(start('crops', 'wheat'), { tiles: { '5,0': soil({ crop: crop('tomato', 300) }) } }, { crop: 'tomato' });
  await run(ctx, 8);
  assert.ok((ctx.world.S.inv.tomato || 0) + (ctx.world.S.inv.org_tomato || 0) > 0, '收了番茄');
  assert.equal(planted(ctx, 'tomato'), 1, '收完重種');
});

test('設定玉米、畫面停在「蔬果」分頁：切回「作物」分頁的「穀物」', async () => {
  const ctx = boot2(start('crops', 'tomato'));
  const seen = watchCorn(ctx);
  await run(ctx, 8);
  assert.deepEqual(ctx.world.seedTabClicks, ['crops']);
  assert.deepEqual(ctx.world.groupClicks, ['grain']);
  assert.deepEqual(seen, [true]);
  assert.equal(planted(ctx, 'corn'), 3);
});

test('設定薄荷（香草在「花苗」分頁底下）：花苗分頁亮著時直接點「香草」分類，不會一直重點分頁', async () => {
  const ctx = boot2(start('flowers', 'tulip'), {}, { crop: 'mint' });
  await run(ctx, 8);
  assert.deepEqual(ctx.world.seedTabClicks, []);
  assert.deepEqual(ctx.world.groupClicks, ['herb']);
  assert.equal(planted(ctx, 'mint'), 3);
});

test('種類記成花苗、但「香草」分類已經亮著（點它沒反應）：改點分頁重來，不會卡住', async () => {
  const ctx = boot2(start('flowers', 'mint'), {}, { crop: 'mint' });
  await run(ctx, 10);
  assert.equal(planted(ctx, 'mint'), 3);
});

test('每個分頁出發、每一類作物都種得到，而且沒有在錯的分頁點地圖', async () => {
  const from = [['facility', 'wheat'], ['crops', 'wheat'], ['crops', 'tomato'], ['crops', 'mint'], ['trees', 'wheat'], ['vines', 'kiwi'], ['flowers', 'tulip'], ['bfgarden', 'corn']];
  for (const want of ['pasture', 'corn', 'potato', 'tomato', 'mint', 'kiwi']) {
    for (const [tab, seed] of from) {
      const ctx = boot2(start(tab, seed), {}, { crop: want });
      await run(ctx, 10);
      const name = want + '（原本在 ' + tab + '／' + seed + '）';
      assert.equal(planted(ctx, want), 3, name);
      assert.equal(ctx.world.facilityActs.length + ctx.world.bfActs.length, 0, name);
      assert.ok(ctx.world.seedTabClicks.length <= 1 && ctx.world.groupClicks.length <= 1, name + '：不來回切');
    }
  }
});

test('遊戲又改分類、哪個分頁都沒列到「果菜」：停在「作物」分頁說明找不到，不亂點、不種', async () => {
  const cfg = makeCfg();
  const veg = cfg.ui.trayTabs.seed.find((t) => t.id === 'veg');
  veg.groups = veg.groups.filter((g) => g !== 'fruitveg');
  const ctx = boot2(start('crops', 'wheat'), { cfg }, { crop: 'tomato' });
  await run(ctx, 6);
  assert.equal(ctx.world.acts.length, 0);
  assert.deepEqual(ctx.world.seedTabClicks, []);
  assert.match(ctx.t.status, /找不到「果菜」分類按鈕/);
});
