'use strict';
// 島間運輸（遊戲 2.69 起）：主島以外的島，收成先放那座島的轉運貨架；沒設好、放不下時遊戲不讓收。
// 2026-12-17 在隔離副本實測 2.72.8 抓到：腳本拿農產倉庫的空位判斷，會一直切過去點、被擋、再切走。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, soil, ripe, step } = require('../helpers/boot');
const { makeCfg } = require('../helpers/fixture-config');

const cfg = makeCfg();
const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const growing = () => soil({ m: 3, crop: { id: 'wheat', prog: 1, pest: false } });
const ripeCrop = (id = 'wheat') => soil({ m: 3, crop: ripe(id, cfg) });
const hen = () => ({ t: 'animal', id: 'egg_hen', timer: 999, stack: 2, first: true });

test('貨架、傳送門沒設好的島：不為了收成切過去、一下都不點，狀態列說明原因', async () => {
  const ctx = boot({ tiles: { '0,0': growing() }, maps: [{ tiles: { '1,0': ripeCrop(), '1,1': hen() }, shelf: { ready: false } }] });
  await run(ctx, 20);
  assert.deepEqual(ctx.world.switches, []);
  assert.deepEqual(ctx.world.shelfRefused, []);
  assert.match(ctx.t.status, /第 2 座島還沒放好轉運貨架、傳送門/);
});

test('貨架滿了：不切過去空點、也不去賣主島的作物（賣了騰不出貨架）；列車運走後自己去收', async () => {
  const ctx = boot({ tiles: { '0,0': growing() }, inv: { wheat: 5 }, maps: [{ tiles: { '1,0': ripeCrop() }, shelf: { cap: 40, used: 40 } }] });
  await run(ctx, 20);
  assert.deepEqual(ctx.world.switches, []);
  assert.deepEqual(ctx.world.shelfRefused, []);
  assert.equal(ctx.world.S.inv.wheat, 5, '主島的作物沒有被賣掉');
  assert.match(ctx.t.status, /第 2 座島的轉運貨架放不下了/);
  ctx.world.shelves[0].used = 0; // 列車運走了
  await run(ctx, 12);
  assert.deepEqual(ctx.world.switches, [1, 0]);
  assert.equal(ctx.world.shelves[0].it.wheat, 1);
  assert.doesNotMatch(ctx.t.status, /轉運貨架/, '收得了就不再顯示');
});

test('貨架只剩幾份：只收放得下的，不多點、也不去賣主島的作物', async () => {
  const ctx = boot({ tiles: { '0,0': growing() }, inv: { wheat: 5 }, maps: [{ tiles: { '1,0': ripeCrop(), '1,1': ripeCrop(), '1,2': ripeCrop() }, shelf: { cap: 40, used: 38 } }] });
  await run(ctx, 20);
  assert.equal(ctx.world.shelves[0].used, 40);
  assert.equal(ctx.world.S.inv.wheat, 5, '主島的作物沒有被賣掉');
  assert.deepEqual(ctx.world.shelfRefused, []);
});

test('自己看著貨架滿的島：不點、不賣，狀態列說明', async () => {
  const ctx = boot({ cur: 1, tiles: { '0,0': growing() }, inv: { wheat: 5 }, maps: [{ tiles: { '1,0': ripeCrop(), '1,1': hen() }, shelf: { cap: 40, used: 40 } }] });
  await run(ctx, 8);
  assert.deepEqual(ctx.world.acts, []);
  assert.equal(ctx.world.S.inv.wheat, 5);
  assert.match(ctx.t.status, /第 2 座島的轉運貨架放不下了/);
});

test('農產倉庫滿了，別座島貨架有空位：照樣收（遊戲的收成不進農產倉庫）', async () => {
  const ctx = boot({ cur: 1, cap: 10, inv: { stone: 10 }, tiles: {}, maps: [{ tiles: { '1,0': ripeCrop() } }] }, { flags: { autoSell: false } });
  await run(ctx, 6);
  assert.equal(ctx.world.shelves[0].it.wheat, 1);
});

test('糞便、雜草進農產倉庫，不受貨架影響：貨架滿了照撿照拔；農產倉庫滿了就不撿', async () => {
  const tiles = () => ({ '1,0': { t: 'poop' }, '1,1': { t: 'weed', v: 0 } });
  const a = boot({ tiles: { '0,0': growing() }, maps: [{ tiles: tiles(), shelf: { cap: 40, used: 40 } }] });
  await run(a, 16);
  assert.deepEqual(Object.keys(a.world.S.maps[1].tiles), []);
  const b = boot({ cur: 1, cap: 10, inv: { stone: 10 }, tiles: {}, maps: [{ tiles: tiles() }] }, { flags: { autoSell: false } });
  await run(b, 8);
  assert.deepEqual(b.world.acts, []);
});

test('主島不受貨架規則影響；舊版遊戲沒有這個介面就照舊看農產倉庫', async () => {
  const a = boot({ tiles: { '0,0': ripeCrop() }, maps: [{ tiles: {}, shelf: { ready: false } }] });
  await run(a, 4);
  assert.equal(a.world.S.inv.wheat, 1);
  const b = boot({ noShelfApi: true, tiles: { '0,0': growing() }, maps: [{ tiles: { '1,0': ripeCrop() }, shelf: { ready: false } }] });
  await run(b, 10);
  assert.equal(b.world.S.inv.wheat, 1);
});
