'use strict';
// 成熟的作物上有蝴蝶的卵、幼蟲、蛹：先不收（使用者 2026-12-23「要，先略過」）。
// 收了寄主就沒了，牠們會一起消失；用播種工具收時遊戲不會先問。作物枯萎牠們也會消失，所以等的時候要繼續澆水。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, soil, ripe, crop, step } = require('../helpers/boot');
const cfg = require('../helpers/fixture-config').makeCfg();

const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const bf = (...st) => st.map((s) => ({ st: s, t0: 1, sp: 'ypthima_multistriata' }));
const field = (id, st, extra = {}) => soil(Object.assign({ crop: ripe(id, cfg), bf: bf(...st) }, extra));
const taps = (ctx, k, tool) => ctx.world.acts.filter((a) => a.k === k && (!tool || a.tool === tool)).length;

for (const st of ['egg', 'larva', 'pupa']) {
  test('有' + st + '：先不收，旁邊沒有的照常收；狀態寫出原因', async () => {
    const ctx = boot({ tiles: { '0,0': field('wheat', [st, 'adult'], { m: 4 }), '1,0': soil({ crop: ripe('wheat', cfg) }) } });
    await run(ctx, 5);
    assert.equal(taps(ctx, '0,0'), 0);
    assert.equal(ctx.world.M.tiles['0,0'].bf.length, 2);
    assert.ok(ctx.world.S.inv.wheat > 0, '旁邊那格收了');
    assert.match(ctx.t.status, /1 格成熟作物上有還沒長大的蝴蝶，先不收/);
  });
}

test('只剩成蝶、空清單、沒有資料：照常收，成蝶還在；狀態不提蝴蝶', async () => {
  const ctx = boot({ tiles: { '0,0': field('wheat', ['adult']), '1,0': field('wheat', []), '2,0': soil({ crop: ripe('wheat', cfg) }) } }, { flags: { autoPlant: false } });
  await run(ctx, 5);
  for (const k of ['0,0', '1,0', '2,0']) assert.equal(ctx.world.M.tiles[k].crop, null, k);
  assert.equal(ctx.world.M.tiles['0,0'].bf.length, 1);
  assert.doesNotMatch(ctx.t.status, /蝴蝶/);
});

test('變成蝴蝶之後就收', async () => {
  const ctx = boot({ tiles: { '0,0': field('wheat', ['pupa'], { m: 4 }) } });
  await run(ctx, 3);
  assert.equal(ctx.world.S.inv.wheat || 0, 0);
  ctx.world.M.tiles['0,0'].bf[0].st = 'adult';
  await run(ctx, 3);
  assert.ok(ctx.world.S.inv.wheat > 0);
  assert.equal(ctx.world.bfLost || 0, 0);
});

test('開關關掉：照常收（牠們會一起消失）', async () => {
  const ctx = boot({ tiles: { '0,0': field('wheat', ['egg']) } }, { flags: { keepButterflies: false } });
  await run(ctx, 4);
  assert.ok(ctx.world.S.inv.wheat > 0);
  assert.equal(ctx.world.bfLost, 1);
});

test('等的時候照樣澆水，澆到滿；平常不澆的其他作物也澆', async () => {
  const ctx = boot({ water: 100, tiles: { '0,0': field('wheat', ['larva'], { m: 0 }), '1,0': field('tomato', ['egg'], { m: 0.5 }), '2,0': soil({ crop: crop('tomato', 10), m: 0 }) } });
  await run(ctx, 12);
  assert.ok(ctx.world.M.tiles['0,0'].m >= 4);
  assert.ok(ctx.world.M.tiles['1,0'].m >= 4);
  assert.equal(ctx.world.M.tiles['2,0'].m, 0, '沒有蝴蝶的其他作物照舊不澆');
  assert.equal(ctx.world.S.inv.wheat || 0, 0);
  assert.equal(ctx.world.S.inv.tomato || 0, 0);
  assert.match(ctx.t.status, /2 格成熟作物上有還沒長大的蝴蝶/);
});

test('快枯萎又沒有雨水：不等了照常收；還沒那麼乾、或土還是濕的就再等', async () => {
  const ctx = boot({ water: 0, tiles: {
    '0,0': field('wheat', ['egg'], { m: 0, dry: 10800 }), '1,0': field('wheat', ['egg'], { m: 0, dry: 10700 }), '2,0': field('wheat', ['egg'], { m: 1, dry: 99999 }),
  } }, { flags: { autoPlant: false } });
  await run(ctx, 4);
  assert.equal(ctx.world.M.tiles['0,0'].crop, null);
  assert.ok(ctx.world.M.tiles['1,0'].crop);
  assert.ok(ctx.world.M.tiles['2,0'].crop);
});

test('快枯萎但有雨水：澆水、不收；自動澆水關掉就當作沒有水', async () => {
  const mk = () => ({ '0,0': field('wheat', ['egg'], { m: 0, dry: 14000 }) });
  const a = boot({ water: 100, tiles: mk() });
  await run(a, 4);
  assert.equal(a.world.S.inv.wheat || 0, 0);
  assert.ok(a.world.M.tiles['0,0'].m > 0);
  const b = boot({ water: 100, tiles: mk() }, { flags: { autoWater: false } });
  await run(b, 4);
  assert.ok(b.world.S.inv.wheat > 0);
});

test('其他作物設成不收：不算在「先不收」裡，也不替它澆水', async () => {
  const ctx = boot({ water: 100, tiles: { '0,0': field('tomato', ['egg'], { m: 0 }) } }, { flags: { harvestOtherCrops: false } });
  await run(ctx, 4);
  assert.equal(ctx.world.acts.length, 0);
  assert.match(ctx.t.status, /略過其他作物 1 格/);
});

test('自動收成關掉：不提蝴蝶、不特別處理', async () => {
  const ctx = boot({ tiles: { '0,0': field('wheat', ['egg'], { m: 0 }) } }, { flags: { autoHarvest: false } });
  await run(ctx, 4);
  assert.equal(taps(ctx, '0,0'), 0);
  assert.doesNotMatch(ctx.t.status, /蝴蝶/);
});

test('排好收成之後才出現卵：點之前再確認，不收', async () => {
  const ctx = boot({ tiles: { '0,0': soil({ crop: ripe('wheat', cfg), m: 4 }), '1,0': soil({ crop: ripe('wheat', cfg), m: 4 }) } }, { flags: { autoPlant: false } });
  const T1 = ctx.world.M.tiles['1,0'];
  // 收第一格的瞬間，第二格被產了卵
  let v = ctx.world.M.tiles['0,0'].crop;
  Object.defineProperty(ctx.world.M.tiles['0,0'], 'crop', { configurable: true, enumerable: true, get: () => v, set: (n) => { v = n; T1.bf = bf('egg'); } });
  await run(ctx, 4);
  assert.equal(v, null, '第一格收了');
  assert.ok(T1.crop, '第二格沒收');
  assert.equal(ctx.world.bfLost || 0, 0);
});

test('澆不上去時照樣退避，不會每個週期狂點', async () => {
  const ctx = boot({ water: 100, tiles: { '0,0': field('wheat', ['egg'], { m: 0 }) } });
  Object.defineProperty(ctx.world.M.tiles['0,0'], 'm', { configurable: true, enumerable: true, get: () => 0, set: () => {} });
  await run(ctx, 10, 100);
  const n = taps(ctx, '0,0', 'water');
  assert.ok(n >= 1 && n < 6, '點了 ' + n + ' 次');
});

test('沒有雨水、也還沒快枯萎：什麼都不做，不會白白切到澆水工具', async () => {
  const ctx = boot({ water: 0, tiles: { '0,0': field('wheat', ['egg'], { m: 0 }) } });
  const tool = ctx.world.S.sel.tool = 'hand';
  await run(ctx, 4);
  assert.equal(ctx.world.acts.length, 0);
  assert.equal(ctx.world.S.sel.tool, tool);
  assert.match(ctx.t.status, /暫時沒有事做/);
});
