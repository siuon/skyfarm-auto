'use strict';
// 隕石碎塊（遊戲 2.72 起）：使用者 2026-12-26「要，自動撿隕石碎塊」。
// 碎塊在 S.met272.gnd，只在主島；用任何工具點那一格都先撿它，但一定要「已經落地」，否則點下去會變成那一格的別的動作。
// 另外：人在加工廠、練習場時輔助要整個暫停（遊戲會把點格子改送給加工廠）。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, step } = require('../helpers/boot');

const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const taps = (ctx) => ctx.world.acts.map((a) => a.k);
const left = (ctx) => ctx.world.S.met272.gnd.map((d) => d.k);
const rail = () => ({ t: 'deco', id: 'rail' });

test('空地、小島的鐵軌與隕石坑、負座標的碎塊都撿，一塊點一下；倉庫滿了也撿；標籤有數字', async () => {
  const ctx = boot({ cap: 5, inv: { filler: 5 }, tiles: { '3,-8': rail(), '4,-9': { t: 'terrain', kind: 'mine', g: 'm272c1' } },
    shards: [{ k: '0,0' }, { k: '3,-8' }, { k: '4,-9' }, { k: '-7,2' }] }, { flags: { autoSell: false } });
  await run(ctx, 6);
  assert.deepEqual(left(ctx), []);
  assert.equal(ctx.world.S.met272.sh.m, 4);
  assert.equal(ctx.t.stats.shard, 4);
  assert.deepEqual(taps(ctx).sort(), ['-7,2', '0,0', '3,-8', '4,-9']);
  assert.ok(ctx.world.acts.every((a) => a.tool === 'hand'));
  assert.equal(ctx.world.S.maps[0].tiles['3,-8'].id, 'rail');
  ctx.t.collapsed = false;
  ctx.t.renderBadge();
  assert.match(ctx.doc.getElementById('skyfarm-auto-badge').textContent, /松露 0｜隕石碎塊 4/);
});

test('還在飛、動畫還沒播的碎塊不點、也不算有事做；落地之後才撿', async () => {
  const ctx = boot({ tiles: {}, shards: [{ k: '0,0', st: 'fly' }, { k: '1,0', st: 'hide' }] });
  await run(ctx, 4);
  assert.deepEqual(taps(ctx), []);
  assert.match(ctx.t.status, /暫時沒有事做/);
  ctx.world.shardSt['0,0'] = 'land';
  await run(ctx, 4);
  assert.deepEqual(taps(ctx), ['0,0']);
  assert.deepEqual(left(ctx), ['1,0']);
});

test('遊戲沒有「落地了沒」的介面：不點（寧可不撿）', async () => {
  const ctx = boot({ tiles: {}, shards: [{ k: '0,0' }], noShardApi: true });
  await run(ctx, 4);
  assert.deepEqual(taps(ctx), []);
});

test('同一格有碎塊、昆蟲遺體、雜草：依序撿完，不會因為第一下沒撿到遺體就退避', async () => {
  const ctx = boot({ tiles: { '0,0': { t: 'weed' } }, shards: [{ k: '0,0' }], deadBugs: [{ sp: 'x', x: 0, y: 0 }] });
  await run(ctx, 6);
  assert.deepEqual([ctx.t.stats.shard, ctx.t.stats.specimen, ctx.t.stats.clean], [1, 1, 1]);
  assert.equal(taps(ctx).length, 3);
});

test('建物、機器、柵欄門、有松露的橡樹上的碎塊不點', async () => {
  const ctx = boot({
    tiles: { '0,0': { t: 'building', id: 'robot_charger' }, '1,0': { t: 'machine', id: 'mill' }, '2,0': { t: 'deco', id: 'gate_x' }, '3,0': { t: 'deco', id: 'oak', tf271: { t: 1 } } },
    shards: [{ k: '0,0' }, { k: '1,0' }, { k: '2,0' }, { k: '3,0' }],
  }, { flags: { autoPickTruffles: false } });
  ctx.world.CFG.decos = Object.assign({}, ctx.world.CFG.decos, { gate_x: { name: '門', fenceGate: true } });
  ctx.world.S.sel.tool = 'water';
  await run(ctx, 4);
  assert.deepEqual(taps(ctx), []);
  assert.equal(ctx.world.S.sel.tool, 'water', '撿不了就不算有事做，不白換工具（也不會為它切島）');
  assert.equal(left(ctx).length, 4);
});

test('排好之後碎塊不見了、變成還沒落地、或那一格蓋了建物：那一格不點', async () => {
  const cases = {
    '你自己撿走了': (w) => { w.S.met272.gnd = []; },
    '又變成還沒落地': (w) => { w.shardSt['1,0'] = 'hide'; },
    '蓋了建物': (w) => { w.S.maps[0].tiles['1,0'] = { t: 'building', id: 'robot_charger' }; },
    '你換了工具': (w) => { w.S.sel.tool = 'remove'; },
  };
  for (const [name, change] of Object.entries(cases)) {
    const ctx = boot({ sel: { tool: 'hand' }, tiles: {}, shards: [{ k: '0,0' }, { k: '1,0' }] });
    ctx.world.afterAct = () => change(ctx.world);
    await run(ctx, 1);
    assert.deepEqual(taps(ctx), ['0,0'], name);
  }
});

test('撿不起來（遊戲沒反應）：退避，不會每個週期狂點，也不算數', async () => {
  const ctx = boot({ tiles: {}, shards: [{ k: '0,0' }], shardBroken: true });
  await run(ctx, 20);
  assert.ok(taps(ctx).length >= 2 && taps(ctx).length <= 4, '點了 ' + taps(ctx).length + ' 下');
  assert.equal(ctx.t.stats.shard, 0);
});

test('開關關掉、沒有隕石小島、存檔資料怪怪的：不點也不出錯', async () => {
  const off = boot({ tiles: {}, shards: [{ k: '0,0' }] }, { flags: { autoPickShards: false } });
  await run(off, 4);
  assert.deepEqual(taps(off), []);
  for (const met of [{}, { gnd: [{ k: '0,0' }] }, { isl: { mi: 0 } }, { isl: { mi: 0 }, gnd: [null, {}, { k: 5 }, { k: 'x' }] }]) {
    const ctx = boot({ tiles: {}, shards: [] });
    ctx.world.S.met272 = Object.assign({ sh: { m: 0, s: 0 } }, met);
    ctx.env.win.__farm272c.state = () => 'land';
    await run(ctx, 3);
    assert.deepEqual(taps(ctx), []);
    assert.equal(ctx.t.enabled, true);
  }
});

test('人在別座島：全島輪流會回主島撿，不會在別座島點同一格；只做這座時不動', async () => {
  const mk = (islandMode) => {
    const ctx = boot({ tiles: {}, maps: [{ tiles: {} }], shards: [{ k: '1,1' }] }, { flags: { islandMode } });
    ctx.world.S.cur = 1;
    return ctx;
  };
  const all = mk('all');
  await run(all, 20);
  assert.equal(all.t.stats.shard, 1);
  assert.deepEqual(all.world.acts.map((a) => a.cur), [0]);
  const cur = mk('current');
  await run(cur, 20);
  assert.deepEqual(taps(cur), []);
});

test('人在加工廠、練習場：整個暫停，一下都不點；回到農場就繼續', async () => {
  for (const [key, re] of [['fac270', /加工廠裡，暫停中/], ['prac270', /練習場裡，暫停中/]]) {
    const ctx = boot({ tiles: { '2,2': { t: 'weed' } }, shards: [{ k: '0,0' }] });
    ctx.world.RT[key] = {};
    await run(ctx, 4);
    assert.deepEqual(taps(ctx), []);
    assert.equal(ctx.world.facTaps || 0, 0);
    assert.match(ctx.t.status, re);
    ctx.world.RT[key] = null;
    await run(ctx, 5);
    assert.deepEqual([ctx.t.stats.shard, ctx.t.stats.clean], [1, 1]);
  }
});

test('做到一半走進加工廠：剩下的不做，一下都不會送進加工廠', async () => {
  const ctx = boot({ sel: { tool: 'hand' }, tiles: { '2,2': { t: 'weed' } }, shards: [{ k: '0,0' }, { k: '1,0' }] });
  ctx.world.afterAct = () => { ctx.world.RT.fac270 = {}; };
  await run(ctx, 3);
  assert.deepEqual(taps(ctx), ['0,0']);
  assert.equal(ctx.world.facTaps || 0, 0);
});
