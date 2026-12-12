'use strict';
// 2026-12-12 使用者回報（遊戲已更新到 2.72.1）：
//   ① 貓、狗髒了、餓了（白天醒著）沒處理 → 真引擎重現兩個原因：
//      - 遊戲 2.72 加了「小選單剛跳出來 350 毫秒內的點擊不算」（RT.pop272），腳本一跳出就按「洗澡」被擋掉
//        （同一個防誤觸也會擋機器的「收成／投放材料」、餓了的雞的「餵食」、沿邊柵欄的「這一格有：」）
//      - 遊戲 2.70 把「飼料商店」從倉庫分頁搬到「浮島雜貨店」（一間店舖），腳本找不到分頁（雜貨店的測試在 14-pet-food）
//   ② 掃地機器人基座顯示「換集塵袋」→ 倉庫沒有集塵袋（有的話遊戲自己換），腳本在基座面板的「耗材」卡片買 1 個
//   ③ 垃圾站「已 n 天未倒垃圾」→ 垃圾車 16:00 會來，但要有人倒；使用者選「車來時自動倒」
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, soil, step } = require('../helpers/boot');

const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const catTree = (uid = 'ct1') => ({ t: 'deco', id: 'cat_tree', uid });
const cat = (o = {}) => Object.assign({ id: 1, kind: 'cat', name: '小花', den: 'ct1', aff2672: { p: 0, dirty: true } }, o);
const growing = () => soil({ m: 3, crop: { id: 'wheat', prog: 1, pest: false } });
const station = (o = {}) => Object.assign({ t: 'building', id: 'trash_station' }, o);
const dock = (o = {}) => Object.assign({ t: 'building', id: 'sweeper_dock' }, o);

// ───── ① 小選單的防誤觸 ─────

test('小選單剛跳出來 350 毫秒內點不算：腳本等過才按「梳毛」，第一下就成功（沒有被擋掉的點擊）', async () => {
  const ctx = boot({ tiles: { '2,2': catTree() }, pets: [cat()], cap: 5000 });
  await run(ctx, 3);
  assert.deepEqual(ctx.world.groomed, [1]);
  assert.equal(ctx.world.guardedClicks || 0, 0, '沒有任何一下被防誤觸擋掉');
});

test('機器的「收成」小選單、餓了的雞的「餵食」也等過防誤觸才按（舊版會被擋、退避）', async () => {
  const hen = { t: 'animal', id: 'egg_hen', stage: 2, timer: 0, cycles: 10, stack: 0 };
  const ctx = boot({ tiles: { '1,1': hen, '3,3': { t: 'machine', id: 'compost_bin', state: 'idle', out: 2 } }, inv: { chicken_feed: 20 }, ckIds: ['egg_hen'], cap: 5000 });
  await run(ctx, 6);
  assert.equal(ctx.world.guardedClicks || 0, 0);
});

test('遊戲沒有防誤觸（舊版，RT.pop272 不存在）：不多等', async () => {
  const ctx = boot({ tiles: { '2,2': catTree() }, pets: [cat()], cap: 5000, noPopGuard: true });
  delete ctx.world.RT.pop272;
  await step(ctx, 100);
  assert.deepEqual(ctx.world.groomed, [1]);
});

// ───── ② 集塵袋 ─────

test('掃地機器人基座「換集塵袋」、倉庫沒有：開基座面板、在「耗材」卡片買 1 個（2 金幣），遊戲換上', async () => {
  const ctx = boot({ tiles: { '5,5': dock({ needBag: true }) }, coins: 1000, cap: 5000 });
  await run(ctx, 4);
  assert.equal(ctx.world.M.tiles['5,5'].needBag, false);
  assert.deepEqual(ctx.world.partBuys, ['dustbag']);
  assert.equal(ctx.world.S.player.coins, 998);
  assert.equal(ctx.world.modal.hidden, true, '面板關掉了');
  assert.equal(ctx.t.stats.parts, 1);
});

test('兩座基座都要換：買 2 次（各 1 個）', async () => {
  const ctx = boot({ tiles: { '5,5': dock({ needBag: true }), '7,7': dock({ needBag: true }) }, coins: 1000, cap: 5000 });
  await run(ctx, 4);
  assert.deepEqual(ctx.world.partBuys, ['dustbag', 'dustbag']);
  assert.equal(ctx.world.M.tiles['7,7'].needBag, false);
});

test('基座沒要換袋：不開面板', async () => {
  const ctx = boot({ tiles: { '5,5': dock({ bagUse: 10 }) }, coins: 1000, cap: 5000 });
  await run(ctx, 3);
  assert.equal(ctx.world.unitPanels, 0);
});

test('不自動買耗材（buyPartsWhenShort 關掉）、或買完金幣不到底線：不買，標籤說明', async () => {
  for (const [o, flags, re] of [[{ coins: 1000 }, { buyPartsWhenShort: false }, /不自動買/], [{ coins: 101 }, {}, /金幣要 102 以上才買/]]) {
    const ctx = boot(Object.assign({ tiles: { '5,5': dock({ needBag: true }) }, cap: 5000 }, o), { flags });
    await run(ctx, 3);
    assert.deepEqual(ctx.world.partBuys, [], JSON.stringify(flags));
    assert.match(ctx.t.status, re);
  }
});

test('基座在別座島：全島輪流切過去買', async () => {
  const ctx = boot({ tiles: { '0,0': growing() }, maps: [{ tiles: { '5,5': dock({ needBag: true }) } }], coins: 1000, cap: 5000 });
  await run(ctx, 12);
  assert.deepEqual(ctx.world.partBuys, ['dustbag']);
  assert.ok(ctx.world.switches.includes(1));
});

// ───── ③ 垃圾車來時倒垃圾 ─────

test('垃圾車停在這座島、垃圾站有垃圾：用收成工具點垃圾站倒（付垃圾費、拿回收獎勵），不開面板', async () => {
  const ctx = boot({ tiles: { '3,3': station({ g: 3, r: 2 }) }, trucksHere: true, coins: 500, cap: 5000 });
  await run(ctx, 3);
  assert.deepEqual(ctx.world.dumps, [{ k: '3,3', money: -5 }]);
  assert.equal(ctx.world.S.player.coins, 495);
  assert.equal(ctx.world.trashPanels, 0);
  assert.equal(ctx.t.stats.dump, 1);
  assert.ok(ctx.world.acts.filter((a) => a.k === '3,3').every((a) => a.tool === 'hand'));
});

test('垃圾車不在：絕不點垃圾站（點了會開面板；車在時才會倒）', async () => {
  const ctx = boot({ tiles: { '3,3': station({ g: 3 }) }, coins: 500, cap: 5000 });
  await run(ctx, 4);
  assert.equal(ctx.world.acts.filter((a) => a.k === '3,3').length, 0);
  assert.equal(ctx.world.trashPanels, 0);
});

test('遊戲沒有 trucksHere65 入口（改版）：不倒', async () => {
  const ctx = boot({ tiles: { '3,3': station({ g: 3 }) }, trucksHere: true, noTruckApi: true, coins: 500, cap: 5000 });
  await run(ctx, 3);
  assert.deepEqual(ctx.world.dumps, []);
});

test('垃圾站是空的：不點', async () => {
  const ctx = boot({ tiles: { '3,3': station({ g: 0, r: 0, s: 0 }) }, trucksHere: true, coins: 500, cap: 5000 });
  await run(ctx, 3);
  assert.equal(ctx.world.acts.filter((a) => a.k === '3,3').length, 0);
});

test('垃圾費要算上地上堆的那些：倒完金幣會低於底線就不倒，標籤說明', async () => {
  const ctx = boot({ tiles: { '3,3': station({ g: 2 }) }, trash: { isl: { 0: { pile: { g: 10 } } } }, trucksHere: true, coins: 150, cap: 5000 });
  await run(ctx, 3);
  assert.deepEqual(ctx.world.dumps, [], '12 袋要 60，倒完剩 90 < 100');
  assert.match(ctx.t.status, /倒垃圾：垃圾車來了，倒垃圾要 60 金幣/);
});

test('回收比垃圾多（倒了會賺錢）：金幣再少也倒', async () => {
  const ctx = boot({ tiles: { '3,3': station({ g: 1, r: 4 }) }, trucksHere: true, coins: 10, cap: 5000 });
  await run(ctx, 3);
  assert.deepEqual(ctx.world.dumps, [{ k: '3,3', money: 15 }]);
});

test('autoDumpTrash 關掉：不倒', async () => {
  const ctx = boot({ tiles: { '3,3': station({ g: 3 }) }, trucksHere: true, coins: 500, cap: 5000 }, { flags: { autoDumpTrash: false } });
  await run(ctx, 3);
  assert.deepEqual(ctx.world.dumps, []);
});

test('點了沒倒成（遊戲沒反應）：不狂點，暫停 60 秒、標籤說明', async () => {
  const ctx = boot({ tiles: { '3,3': station({ g: 3 }) }, trucksHere: true, dumpBroken: true, coins: 500, cap: 5000 });
  await run(ctx, 8);
  assert.equal(ctx.world.acts.filter((a) => a.k === '3,3').length, 1);
  assert.match(ctx.t.status, /點了垃圾站但垃圾沒有變少/);
});

test('點下去遊戲開了垃圾站面板（點的那一刻車不算在）：收掉面板、算失敗、暫停', async () => {
  const ctx = boot({ tiles: { '3,3': station({ g: 3 }) }, trucksHere: true, dumpOpensPanel: true, coins: 500, cap: 5000 });
  await run(ctx, 6);
  assert.equal(ctx.world.trashPanels, 1, '只點了一次');
  assert.equal(ctx.world.modal.hidden, true, '面板收掉了');
  assert.deepEqual(ctx.world.dumps, []);
  assert.match(ctx.t.status, /點了垃圾站但沒有倒成/);
});

test('多座島：垃圾車停在第 2 座、那座的垃圾站有垃圾 → 切過去倒，倒完回家島', async () => {
  const ctx = boot({ tiles: { '0,0': growing() }, maps: [{ tiles: { '3,3': station({ g: 2 }) } }], trucksHere: [1], coins: 500, cap: 5000 });
  await run(ctx, 12);
  assert.deepEqual(ctx.world.dumps, [{ k: '3,3', money: -10 }]);
  assert.ok(ctx.world.switches.includes(1));
  assert.equal(ctx.world.S.cur, 0);
});

test('多座島：車停在第 2 座、垃圾在第 3 座：不去第 3 座點（車不在那裡）', async () => {
  const ctx = boot({ tiles: { '0,0': growing() }, maps: [{ tiles: {} }, { tiles: { '3,3': station({ g: 2 }) } }], trucksHere: [1], coins: 500, cap: 5000 });
  await run(ctx, 10);
  assert.deepEqual(ctx.world.dumps, []);
  assert.equal(ctx.world.switches.includes(2), false);
});

test('玩家拿著建造工具：先切收成工具再點垃圾站', async () => {
  const ctx = boot({ tiles: { '3,3': station({ g: 3 }) }, trucksHere: true, coins: 500, cap: 5000, sel: { tool: 'build' } });
  await run(ctx, 4);
  assert.equal(ctx.world.dumps.length, 1);
  assert.ok(ctx.world.acts.filter((a) => a.k === '3,3').every((a) => a.tool === 'hand'));
});

test('預設：車來時自動倒垃圾（開）、倒完至少留 100 金幣', () => {
  const C = boot({}, { enable: false }).t.CONFIG;
  assert.equal(C.autoDumpTrash, true);
  assert.equal(C.minCoinsAfterDumpTrash, 100);
});

// ───── 直接測流程本身的防線（平常由週期擋在前面，這裡確認流程自己也不亂來）─────

test('openShop：店放在別座島時，不開倉庫、不點任何東西，直接說明', async () => {
  const ctx = boot({ maps: [{ tiles: { '4,4': { t: 'building', id: 'shop' } } }], cap: 5000 }, { enable: false });
  const g = ctx.t.game();
  const r = await ctx.t.openShop(g);
  assert.equal(r.ok, false);
  assert.equal(r.opened, false);
  assert.match(r.why, /浮島雜貨店在第 2 座島/);
  assert.equal(ctx.world.storageUI.opens, 0);
  assert.equal(ctx.world.acts.length, 0);
});

test('openShop：按了「進去逛逛」但店沒開（遊戲沒反應）→ 回報失敗，不當成開了', async () => {
  const ctx = boot({ cap: 5000, shopBroken: true }, { enable: false });
  const g = ctx.t.game();
  const p = ctx.t.openShop(g);
  for (let i = 0; i < 40; i++) await ctx.clock.advance(100);
  const r = await p;
  assert.equal(r.ok, false);
  assert.match(r.why, /按了「進去逛逛」但浮島雜貨店沒有打開/);
});

test('dumpFlow：週期看狀態時車在、點之前車走了 → 不點垃圾站（點了會開面板）', async () => {
  const ctx = boot({ tiles: { '3,3': station({ g: 3 }) }, trucksHere: true, coins: 500, cap: 5000 }, { enable: false });
  const g = ctx.t.game();
  const job = ctx.t.dumpJobs(g, 0)[0];
  assert.ok(job, '車在時有工作');
  ctx.world.setTrucksHere(false); // 車剛好走了
  const p = ctx.t.dumpFlow(g, job);
  for (let i = 0; i < 5; i++) await ctx.clock.advance(100);
  await p;
  assert.equal(ctx.world.acts.length, 0);
  assert.equal(ctx.world.trashPanels, 0);
});
