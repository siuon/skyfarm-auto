'use strict';
// 倉庫「已用／上限」的讀法。遊戲 2.72.10 把畫面文字改成只有百分比，腳本因此讀不到上限、快滿時不先賣（2026-12-19 隔離副本實測重現）。
// 假遊戲預設就是新格式，其他測試全部都在新格式下跑。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, soil, ripe, step } = require('../helpers/boot');
const { makeCfg } = require('../helpers/fixture-config');

const cfg = makeCfg();
const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const ripeCrop = () => soil({ m: 3, crop: ripe('wheat', cfg) });
const nearly = () => ({ cap: 3450, inv: { wheat: 3450 }, tiles: { '0,0': ripeCrop(), '0,1': ripeCrop() } });

for (const [name, storageFormat] of [['2.72.10 起（畫面只有百分比，完整數字在提示）', 'new'], ['2.72.9 以前（畫面就有完整數字）', 'old']]) {
  test(name + '：快滿就先賣再收，不會跳「農產倉庫滿了」', async () => {
    const ctx = boot(Object.assign(nearly(), { storageFormat, inv: { wheat: 3449 } }));
    await run(ctx, 10);
    assert.equal(ctx.world.fullPrompts, 0);
    assert.equal(ctx.world.S.inv.wheat, 2, '先賣光、再收 2 格');
    assert.doesNotMatch(ctx.t.status, /讀不到倉庫上限/);
  });
}

test('兩種都讀不到：照常做事，但狀態列要講出來，不能默默失效', async () => {
  const ctx = boot({ storageFormat: 'none', tiles: { '0,0': ripeCrop() } });
  await run(ctx, 6);
  assert.equal(ctx.world.S.inv.wheat, 1);
  assert.match(ctx.t.status, /讀不到倉庫上限/);
});
