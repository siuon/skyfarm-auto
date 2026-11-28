'use strict';
// 2026-11-29 使用者回報「動物髒了，幫我處理」：晚上貓狗在睡覺、頭上掛著「髒了」，腳本（v0.23.0、自動 ON）沒反應。
// 遊戲不讓玩家洗睡著的寵物（點牠只會開窩的選單；詳細資料也沒有洗澡鈕），使用者選「天亮牠醒了再洗」。
// 另外修掉：RT.petAg 只有「目前顯示的島」每個畫面才更新，別座島留著的是上次看到時的舊值——晚上看過那座島之後，白天也永遠當成還在睡、永遠不洗。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, soil, step } = require('../helpers/boot');

const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const catTree = (uid = 'ct1') => ({ t: 'deco', id: 'cat_tree', uid });
const cat = (o = {}) => Object.assign({ id: 1, kind: 'cat', name: '小花', den: 'ct1', aff2672: { p: 0, dirty: true } }, o);
const dogHouse = () => ({ t: 'deco', id: 'dog_house', uid: 'dh1' });
const dog = (o = {}) => Object.assign({ id: 2, kind: 'dog', name: '旺財', den: 'dh1', aff2672: { p: 0, dirty: true } }, o);
const growing = () => soil({ m: 3, crop: { id: 'wheat', prog: 1, pest: false } });

// ───── 目前這座島：睡著就等、寫出來、醒了馬上洗 ─────

test('貓晚上在睡覺：不點，狀態列寫「髒了但在睡覺，醒了再梳毛」', async () => {
  const ctx = boot({ tiles: { '2,2': catTree() }, pets: [cat()], petSleep: [1], cap: 5000 });
  await run(ctx, 4, 300);
  assert.equal(ctx.world.taps.length, 0);
  assert.equal(ctx.world.S.pets[0].aff2672.dirty, true);
  assert.match(ctx.t.status, /小花髒了但在睡覺，醒了再梳毛/);
});

test('狗睡著寫「洗澡」', async () => {
  const ctx = boot({ tiles: { '2,2': dogHouse() }, pets: [dog()], petSleep: [2], cap: 5000 });
  await run(ctx, 3, 300);
  assert.match(ctx.t.status, /旺財髒了但在睡覺，醒了再洗澡/);
});

test('醒了馬上洗（不用等 10 分鐘），提示跟著消失', async () => {
  const ctx = boot({ tiles: { '2,2': catTree() }, pets: [cat()], petSleep: [1], cap: 5000 });
  await run(ctx, 3, 300);
  ctx.world.setPetSleep(1, false); // 天亮了
  await run(ctx, 3, 300);
  assert.deepEqual(ctx.world.groomed, [1]);
  await run(ctx, 1, 300);
  assert.doesNotMatch(ctx.t.status, /在睡覺/);
});

test('沒髒的睡覺寵物：不寫提示', async () => {
  const ctx = boot({ tiles: { '2,2': catTree() }, pets: [cat({ aff2672: { p: 0, dirty: false } })], petSleep: [1], cap: 5000 });
  await run(ctx, 3, 300);
  assert.doesNotMatch(ctx.t.status, /在睡覺/);
});

test('autoGroomPets 關掉：不寫提示', async () => {
  const ctx = boot({ tiles: { '2,2': catTree() }, pets: [cat()], petSleep: [1], cap: 5000 }, { flags: { autoGroomPets: false } });
  await run(ctx, 3, 300);
  assert.doesNotMatch(ctx.t.status, /在睡覺/);
});

test('老鼠、寵物、天敵三個開關都關掉：睡覺提示不殘留', async () => {
  const ctx = boot({ tiles: { '2,2': catTree() }, pets: [cat()], petSleep: [1], cap: 5000 });
  await run(ctx, 3, 300);
  assert.match(ctx.t.status, /在睡覺/);
  Object.assign(ctx.t.CONFIG, { autoCatchRats: false, autoGroomPets: false, autoChasePredators: false });
  await run(ctx, 2, 300);
  assert.doesNotMatch(ctx.t.status, /在睡覺/);
});

// ───── 別座島 ─────

test('修正：別座島的貓留著「晚上在睡」的舊紀錄、其實白天醒著——照樣切過去梳毛（舊版永遠不洗）', async () => {
  const ctx = boot({ tiles: { '0,0': growing() }, maps: [{ tiles: { '2,2': catTree() } }], pets: [cat()], petStaleSleep: [1], cap: 5000 });
  await run(ctx, 14, 500);
  assert.deepEqual(ctx.world.groomed, [1]);
  assert.ok(ctx.world.switches.includes(1));
  assert.equal(ctx.world.S.cur, 0, '梳完回家島');
});

test('別座島的貓真的在睡：切過去看一次就好，10 分鐘內不一直切回去看', async () => {
  const ctx = boot({ tiles: { '0,0': growing() }, maps: [{ tiles: { '2,2': catTree() } }], pets: [cat()], petSleep: [1], cap: 5000 });
  await run(ctx, 960, 500); // 8 分鐘
  assert.equal(ctx.world.taps.length, 0);
  assert.equal(ctx.world.switches.filter((i) => i === 1).length, 1, '8 分鐘內只去看 1 次');
});

test('別座島的貓睡了 10 分鐘以上之後再看一次；那時醒了就梳', async () => {
  const ctx = boot({ tiles: { '0,0': growing() }, maps: [{ tiles: { '2,2': catTree() } }], pets: [cat()], petSleep: [1], cap: 5000 });
  await run(ctx, 20, 500);
  assert.equal(ctx.world.switches.filter((i) => i === 1).length, 1);
  ctx.world.setPetSleep(1, false);
  await ctx.clock.advance(11 * 60000);
  await run(ctx, 14, 500);
  assert.deepEqual(ctx.world.groomed, [1]);
});

test('分頁在背景時看到的睡眠狀態是舊的：不記「10 分鐘內不切回來」', async () => {
  const ctx = boot({ tiles: { '0,0': growing() }, maps: [{ tiles: { '2,2': catTree() } }], pets: [cat()], petSleep: [1], cap: 5000 });
  ctx.world.switches.length = 0;
  await ctx.clock.advance(10);
  // 玩家切到第 2 座（貓在睡），分頁同時在背景
  ctx.doc.hidden = true;
  ctx.doc._q1.get('#maps button[data-map="1"]').click();
  await run(ctx, 4, 300);
  ctx.doc.hidden = false;
  ctx.doc._q1.get('#maps button[data-map="0"]').click();
  ctx.world.setPetSleep(1, false);
  await step(ctx, 100); // 腳本這個週期才看到玩家切回來，開始算保留時間
  await ctx.clock.advance(31000); // 過了「玩家剛手動切島」的保留時間
  await run(ctx, 14, 500);
  assert.deepEqual(ctx.world.groomed, [1], '沒有被「舊的睡眠狀態」擋住 10 分鐘');
});

test('目前這座島睡著的貓不影響同座島其他工作（老鼠照抓）', async () => {
  const barn = { t: 'building', id: 'barn', rx: 6, ry: 3 };
  const ctx = boot({ tiles: { '2,2': catTree(), '6,3': barn }, pets: [cat()], petSleep: [1], rats: { barn: 1 }, cap: 5000 });
  await run(ctx, 6);
  assert.equal(ctx.world.ratsCaught, 1);
});
