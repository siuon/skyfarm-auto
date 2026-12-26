'use strict';
// 2026-12-27 使用者要求：賣設定的作物時，留下加工廠訂單保留的份（「要，留下來」）。
// 保留量問遊戲自己的 __farm2725.avail().raw(id)＝庫存 − 生產單要用的 − 訂單保留的；
// 全部都要留就不開倉庫，留一部分就在確認視窗用那一列的「−」調好、逐列回讀，對不上就取消。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, soil, step } = require('../helpers/boot');

const full = (inv, facUse, extra = {}, opt) => boot({ cap: 100, coins: 100, inv: { egg: 97 - Object.entries(inv).reduce((a, [k, n]) => a + (k === 'weed' ? 0 : n), 0), ...inv }, facUse, ...extra }, opt);
const sold = (ctx) => ctx.world.storageUI.sold.map(([id, n]) => id + ':' + n).sort();
const bin = { t: 'machine', id: 'compost_bin', lvl: 5, state: 'idle' };

test('訂單保留 20 份：只賣多的，保留的留在倉庫；別的東西不動', async () => {
  const ctx = full({ wheat: 50, org_wheat: 10 }, { wheat: 20 });
  await step(ctx);
  assert.deepEqual(sold(ctx), ['org_wheat:10', 'wheat:30']);
  assert.equal(ctx.world.S.inv.wheat, 20);
  assert.equal(ctx.world.S.inv.egg, 37);
  assert.equal(ctx.world.modal.hidden, true);
  assert.equal(ctx.t.stats.sellRuns, 1);
  assert.equal(ctx.t.weedSellOffUntil, 0);
});

test('有機版也有保留：各留各的；其中一種全部要留就不勾那一種', async () => {
  const a = full({ wheat: 50, org_wheat: 10 }, { wheat: 5, org_wheat: 4 });
  await step(a);
  assert.deepEqual(sold(a), ['org_wheat:6', 'wheat:45']);
  const b = full({ wheat: 50, org_wheat: 10 }, { org_wheat: 30 });
  await step(b);
  assert.deepEqual(sold(b), ['wheat:50']);
  assert.equal(b.world.S.inv.org_wheat, 10);
});

test('全部都要留：不開倉庫、寫出原因、30 秒後才再看；保留放掉之後照賣', async () => {
  const ctx = full({ wheat: 50, org_wheat: 10 }, { wheat: 50, org_wheat: 10 });
  await step(ctx);
  assert.equal(ctx.world.storageUI.opens, 0);
  assert.match(ctx.t.note, /小麥都要留給加工廠的訂單/);
  assert.equal(ctx.t.needSell, false);
  assert.ok(ctx.t.sellBlockedUntil > ctx.clock.now);
  ctx.world.facUse = {};
  await step(ctx);
  assert.equal(ctx.world.storageUI.opens, 0, '暫停中');
  await ctx.clock.advance(31000);
  await step(ctx);
  assert.deepEqual(sold(ctx), ['org_wheat:10', 'wheat:50']);
});

test('全部都要留、但雜草超過堆肥保留量：只賣多的雜草', async () => {
  const ctx = full({ wheat: 50, weed: 50 }, { wheat: 50 }, { tiles: { '1,1': bin } });
  await step(ctx);
  assert.deepEqual(sold(ctx), ['weed:30']);
  assert.equal(ctx.world.S.inv.wheat, 50);
});

test('雜草和作物同時要留：兩列都調好', async () => {
  const ctx = full({ wheat: 50, weed: 50 }, { wheat: 8 }, { tiles: { '1,1': bin } });
  await step(ctx);
  assert.deepEqual(sold(ctx), ['weed:30', 'wheat:42']);
});

test('數量調不下去、找不到數量欄：取消，什麼都不賣；沒有動到雜草就不怪雜草', async () => {
  const a = full({ wheat: 50 }, { wheat: 8 }, { minusBroken: true });
  await step(a);
  assert.deepEqual(sold(a), []);
  assert.equal(a.world.S.inv.wheat, 50);
  assert.match(a.t.note, /數量和預期不一致（wheat）/);
  assert.equal(a.t.weedSellOffUntil, 0);
  assert.equal(a.world.modal.hidden, true);
  const b = full({ wheat: 50 }, { wheat: 8 }, { noQtyRows: true });
  await step(b);
  assert.deepEqual(sold(b), []);
  assert.match(b.t.note, /找不到小麥的數量欄/);
});

test('開倉庫的這幾秒裡又接了一張單：照最新的保留量留', async () => {
  const ctx = full({ wheat: 50 }, {});
  const go = ctx.world.storageUI.goBtn.onclick;
  ctx.world.storageUI.goBtn.onclick = () => { ctx.world.facUse = { wheat: 12 }; go(); };
  await step(ctx);
  assert.deepEqual(sold(ctx), ['wheat:38']);
});

test('開關關掉、還沒有加工廠、遊戲沒有介面、介面壞掉：照舊全賣，不出錯', async () => {
  const off = full({ wheat: 50 }, { wheat: 20 }, {}, { flags: { keepForOrders: false } });
  await step(off);
  assert.deepEqual(sold(off), ['wheat:50']);
  const noFac = full({ wheat: 50 }, undefined);
  await step(noFac);
  assert.deepEqual(sold(noFac), ['wheat:50']);
  assert.equal(noFac.world.availCalls || 0, 0, '沒有加工廠就不去問（問了遊戲會幫你建一座空的加工廠資料）');
  for (const extra of [{ noFacApi: true }, { facBroken: true }]) {
    const ctx = full({ wheat: 50 }, { wheat: 20 }, extra);
    await step(ctx);
    assert.deepEqual(sold(ctx), ['wheat:50']);
    assert.equal(ctx.t.enabled, true);
  }
  const nan = full({ wheat: 50 }, { wheat: 20 });
  nan.env.win.__farm2725.avail = () => ({ raw: () => undefined });
  await step(nan);
  assert.deepEqual(sold(nan), ['wheat:50']);
});

test('沒錢買種子：要留給加工廠的不拿去賣，並寫出原因；有多的才賣', async () => {
  const mk = (n) => boot({ tiles: { '0,0': soil() }, cap: 1000, inv: { wheat: 10 }, coins: 4, facUse: { wheat: n } });
  const a = mk(10);
  await step(a);
  assert.equal(a.t.needSell, false);
  assert.match(a.t.status, /金幣不夠播種（要 5，有 4），倉庫的小麥都要留給加工廠/);
  await step(a);
  assert.equal(a.world.storageUI.opens, 0);
  const b = mk(7);
  await step(b);
  await step(b);
  assert.deepEqual(sold(b), ['wheat:3']);
});
