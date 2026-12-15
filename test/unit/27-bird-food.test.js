'use strict';
// 寵物鳥的鳥飼料自動補貨（使用者 2026-12-15 要求「一起補」）。
// 遊戲規則（讀原始碼）：住在鳥屋的鳥每 8 小時自己從倉庫扣 1 份鳥飼料，沒有就餓著、不出門抓蟲。買法與貓狗飼料共用。
// 貓頭鷹不用餵；冷凍小鼠是玩家放在地上的引誘道具，腳本絕不自動買。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, step } = require('../helpers/boot');

const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const bird = (id, extra = {}) => Object.assign({ id, sp: 'budgie', name: '小鳥', house: 'h1', hungry: true }, extra);
const HOUSE = { '5,5': { t: 'deco', id: 'bird_house', uid: 'h1', n: 3 } };
const farm = (birds, o = {}, cfg = {}) => boot(Object.assign({ cap: 1000, coins: 1000, tiles: HOUSE, birds, birdsIn: true }, o), cfg);

test('兩隻鳥餓著、沒有鳥飼料：進雜貨店買 20 份（每次 10 份、20 金幣）→ 關店；鳥不餓了，之後不再買', async () => {
  const ctx = farm([bird(1), bird(2)]);
  await run(ctx, 4);
  const { world, t } = ctx;
  assert.deepEqual(world.shopBuys, [['bird_food', 10], ['bird_food', 10]]);
  assert.deepEqual(world.askLog, [['鳥飼料 ×10', 20], ['鳥飼料 ×10', 20]]);
  assert.equal(world.S.player.coins, 960);
  assert.equal(world.S.inv.bird_food, 18);
  assert.ok(world.S.birds40.every((B) => !B.hungry));
  assert.equal(world.modal.hidden, true);
  assert.equal(world.askNoAskBox.clicks, 0);
  assert.equal(t.stats.petFood, 2);
  await run(ctx, 6);
  assert.equal(world.shopBuys.length, 2);
});

test('低水位照隻數算：兩隻鳥庫存 8 不買，7 就補', async () => {
  const L = [bird(1, { hungry: false }), bird(2, { hungry: false })];
  let ctx = farm(L, { inv: { bird_food: 8 } });
  await run(ctx, 4);
  assert.deepEqual(ctx.world.shopBuys, []);
  ctx = farm(L, { inv: { bird_food: 7 } });
  await run(ctx, 4);
  assert.deepEqual(ctx.world.shopBuys, [['bird_food', 10], ['bird_food', 10]]);
});

test('沒有鳥、或鳥沒有鳥屋（遊戲不會讓牠吃）：不買', async () => {
  for (const L of [[], [bird(1, { house: null })]]) {
    const ctx = farm(L);
    await run(ctx, 4);
    assert.deepEqual(ctx.world.shopBuys, []);
  }
});

test('三個開關各管各的：只關 autoBuyBirdFood 就不買鳥飼料；只開 autoBuyBirdFood 照樣買得到', async () => {
  const pets = [{ kind: 'cat', breed: 'orange', hungry: true, food: 0 }];
  let ctx = farm([bird(1)], { pets }, { flags: { autoBuyBirdFood: false } });
  await run(ctx, 4);
  assert.deepEqual(ctx.world.shopBuys, [['cat_food', 10]]);
  ctx = farm([bird(1)], { pets }, { flags: { autoBuyPetFood: false, autoBuyBugJelly: false } });
  await run(ctx, 4);
  assert.deepEqual(ctx.world.shopBuys, [['bird_food', 10]]);
});

test('髒了又餓著的鳥：先補飼料餵飽，飛出來之後接著洗羽毛（兩件事接得起來）', async () => {
  const ctx = farm([bird(1, { aff2672: { p: 0, dirty: true } })], { birdsIn: false });
  await run(ctx, 10);
  assert.deepEqual(ctx.world.shopBuys, [['bird_food', 10]]);
  assert.equal(ctx.world.S.birds40[0].hungry, false);
  assert.equal(ctx.world.S.birds40[0].aff2672.dirty, false);
});

test('有貓頭鷹巢箱、沒有冷凍小鼠：不買（貓頭鷹不用餵）', async () => {
  const ctx = farm([], { tiles: { '5,5': { t: 'device', id: 'owl_box', owl: { sp: 'pygmy' } } } });
  await run(ctx, 6);
  assert.deepEqual(ctx.world.shopBuys, []);
  assert.equal(ctx.world.shopOpens, 0);
});

test('診斷：有養鳥時多一行；預設開啟', async () => {
  const ctx = farm([bird(1), bird(2, { hungry: false })], { inv: { bird_food: 5 } }, { enable: false });
  assert.equal(ctx.t.CONFIG.autoBuyBirdFood, true);
  ctx.env.key('KeyD');
  await ctx.clock.advance(0);
  assert.match(ctx.t.note, /寵物鳥：2 隻｜餓著 1｜鳥飼料 5/);
});
