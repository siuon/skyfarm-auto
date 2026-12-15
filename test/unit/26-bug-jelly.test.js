'use strict';
// 昆蟲飼育箱的昆蟲果凍自動補貨（使用者 2026-12-15 要求）。
// 遊戲規則（讀原始碼）：每箱每天自己從倉庫扣 1 個昆蟲果凍（不管幾隻），倉庫沒有就停止成長；
// 糞金龜吃糞便；果凍只能在浮島雜貨店買。所以做法和貓狗飼料一樣是保持庫存，共用同一套買法與金幣底線。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, step } = require('../helpers/boot');

const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const box = (sps, extra = {}) => ({ t: 'device', id: 'bug_box', bx: Object.assign({ list: sps.map((sp, i) => ({ id: 'b' + i, sp, st: 'larva', p: 0 })), dead: [], hungry: sps.length > 0 }, extra) });
const farm = (tiles, o = {}, cfg = {}) => boot(Object.assign({ cap: 1000, coins: 1000, tiles }, o), cfg);
const BUG = 'tw_rhino';

test('飼育箱沒果凍：進雜貨店買 10 個（20 金幣）→ 關店；遊戲自己扣 1 個，箱子不缺了', async () => {
  const ctx = farm({ '5,5': box([BUG, BUG]) });
  await run(ctx, 4);
  const { world, t } = ctx;
  assert.deepEqual(world.shopBuys, [['bug_jelly', 10]], '一箱不管幾隻每天只吃 1 個：補到 10 個就好');
  assert.deepEqual(world.askLog, [['昆蟲果凍 ×10', 20]], '核對過標題與價格才按');
  assert.equal(world.S.player.coins, 980);
  assert.equal(world.S.inv.bug_jelly, 9);
  assert.equal(world.S.maps[0].tiles['5,5'].bx.hungry, false);
  assert.equal(world.modal.hidden, true);
  assert.equal(world.askNoAskBox.clicks, 0, '絕不碰「以後不再詢問」');
  assert.equal(t.stats.petFood, 1);
  await run(ctx, 6);
  assert.equal(world.shopBuys.length, 1, '庫存夠就不再買');
});

test('低水位、目標照箱數算，所有島的箱子都算：3 箱、庫存 12 不買，11 就買到 30', async () => {
  const mk = (n) => farm({ '5,5': box([BUG], { hungry: false }), '6,5': box([BUG], { hungry: false }) },
    { inv: { bug_jelly: n }, maps: [{ tiles: { '1,1': box([BUG], { hungry: false }) } }] });
  let ctx = mk(12);
  assert.equal(ctx.world.S.maps.length, 2, '前提：真的有第二座島');
  await run(ctx, 4);
  assert.deepEqual(ctx.world.shopBuys, []);
  ctx = mk(11);
  await run(ctx, 4);
  assert.deepEqual(ctx.world.shopBuys, [['bug_jelly', 10], ['bug_jelly', 10]]);
});

test('空箱、只養糞金龜的箱子（吃糞便）、舊資料只寫在整箱種類的糞金龜：都不買果凍', async () => {
  const old = box(['dung_a'], { sp: 'dung_a' });
  delete old.bx.list[0].sp;
  for (const T of [box([]), box(['dung_a']), old]) {
    const ctx = farm({ '5,5': T }, { inv: { poop: 5 } });
    if (T === old) ctx.world.S.maps[0].tiles['5,5'].bx.hungry = false;
    await run(ctx, 4);
    assert.deepEqual(ctx.world.shopBuys, []);
    assert.equal(ctx.world.shopOpens, 0);
  }
});

test('糞金龜和獨角仙混養：要買果凍', async () => {
  const ctx = farm({ '5,5': box(['dung_a', BUG]) }, { inv: { poop: 5 } });
  await run(ctx, 4);
  assert.deepEqual(ctx.world.shopBuys, [['bug_jelly', 10]]);
});

test('兩個開關各管各的：關 autoBuyBugJelly 只買狗飼料；關 autoBuyPetFood 只買果凍', async () => {
  const pets = [{ kind: 'dog', breed: 'shiba', hungry: true, food: 0 }];
  let ctx = farm({ '5,5': box([BUG]) }, { pets }, { flags: { autoBuyBugJelly: false } });
  await run(ctx, 4);
  assert.deepEqual(ctx.world.shopBuys, [['dog_food', 10]]);
  ctx = farm({ '5,5': box([BUG]) }, { pets }, { flags: { autoBuyPetFood: false, autoBuyBirdFood: false } }); // 只開果凍
  await run(ctx, 4);
  assert.deepEqual(ctx.world.shopBuys, [['bug_jelly', 10]]);
});

test('金幣底線：買完要剩 100，金幣 119 不買並在標籤說明，120 剛好可以買', async () => {
  let ctx = farm({ '5,5': box([BUG]) }, { coins: 119 });
  await run(ctx, 4);
  assert.deepEqual(ctx.world.shopBuys, []);
  assert.match(ctx.t.status, /缺昆蟲果凍（庫存 0），金幣要 120 以上才買/);
  ctx = farm({ '5,5': box([BUG]) }, { coins: 120 });
  await run(ctx, 4);
  assert.deepEqual(ctx.world.shopBuys, [['bug_jelly', 10]]);
});

test('診斷：有飼育箱時多一行（箱數、缺飼料幾箱、果凍庫存）', async () => {
  const ctx = farm({ '5,5': box([BUG]), '6,5': box([BUG], { hungry: false }), '7,5': box([]) }, { inv: { bug_jelly: 3 } }, { enable: false });
  ctx.env.key('KeyD');
  await ctx.clock.advance(0);
  assert.match(ctx.t.note, /飼育箱：2 箱｜缺飼料 1｜昆蟲果凍 3/);
});

test('預設開啟', () => {
  assert.equal(boot({}, { enable: false }).t.CONFIG.autoBuyBugJelly, true);
});
