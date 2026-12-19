'use strict';
// 抓到野外昆蟲 → 放進飼育箱（使用者 2026-12-19 要求）。
// 隔離副本用真的 2.72.10 重現過 v0.28.1 的問題：收成工具連點兩格各有一隻蟲，視窗只剩一個，第一隻憑空消失，輔助就一直暫停。
// 「抓到昆蟲」視窗按「關閉」＝放生，所以沒放進箱子時絕不能去按關閉。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, step } = require('../helpers/boot');

const BUG = 'tw_rhino';
const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const box = (n = 0, extra = {}) => Object.assign({ t: 'device', id: 'bug_box', bx: { list: Array.from({ length: n }, (_, i) => ({ id: 'b' + i, sp: BUG, st: 'adult', p: 0, life: 0 })), dead: [] } }, extra);
const weed = () => ({ t: 'weed', v: 0 });
const farm = (o, cfg) => boot(Object.assign({ cap: 1000, coins: 1000, inv: { bug_jelly: 50 } }, o), cfg);
const list = (ctx, k = '5,5', mi = 0) => ctx.world.S.maps[mi].tiles[k].bx.list.map((m) => m.sp);
const nothingLost = (ctx) => { assert.deepEqual(ctx.world.bugs.released, []); assert.equal(ctx.world.bugs.closedByX, 0); };

test('兩格雜草各停一隻：兩隻都進飼育箱、兩格雜草照樣拔掉，沒有蟲不見', async () => {
  const ctx = farm({ tiles: { '5,5': box(), '1,1': weed(), '1,2': weed() }, wildBugs: [{ k: '1,1', sp: BUG }, { k: '1,2', sp: BUG }] });
  await run(ctx, 4);
  assert.deepEqual(list(ctx), [BUG, BUG]);
  assert.equal(ctx.world.S.maps[0].tiles['1,1'], undefined);
  assert.equal(ctx.world.S.maps[0].tiles['1,2'], undefined);
  assert.equal(ctx.world.modal.hidden, true);
  assert.equal(ctx.t.stats.bug, 2);
  assert.equal(ctx.t.stats.clean, 2);
  nothingLost(ctx);
});

test('同一格停兩隻：都放進去，再做那一格原本的事', async () => {
  const ctx = farm({ tiles: { '5,5': box(), '1,1': weed() }, wildBugs: [{ k: '1,1', sp: BUG }, { k: '1,1', sp: BUG }] });
  await run(ctx, 3);
  assert.equal(list(ctx).length, 2);
  assert.equal(ctx.t.stats.clean, 1);
  nothingLost(ctx);
});

test('玩家自己點到的也放；箱子在別座島也行', async () => {
  const ctx = farm({ tiles: {}, maps: [{ tiles: { '4,4': box(1) } }], wildBugs: [{ k: '1,1', sp: BUG }] }, { flags: { islandMode: 'current' } });
  ctx.world.S.sel.tool = 'hand';
  ctx.world.act(1, 1);
  assert.equal(ctx.world.modal.hidden, false, '前提：視窗開著');
  await step(ctx);
  assert.equal(list(ctx, '4,4', 1).length, 2);
  assert.equal(ctx.world.modal.hidden, true);
  assert.match(ctx.t.status, /放進飼育箱了/);
  nothingLost(ctx);
});

for (const [name, tiles, sp, why] of [
  ['沒有飼育箱', {}, BUG, /放不進飼育箱：還沒有飼育箱/],
  ['箱子滿 6 隻', { '5,5': box(6) }, BUG, /放不進飼育箱：這箱滿了（最多 6 隻）。/],
  ['螢火蟲的箱子不在河邊', { '5,5': box() }, 'snow_firefly', /河邊 3 格內/],
  ['蜻蜓', { '5,5': box() }, 'df_a', /抓到蜻蜓.*養水蠆/],
]) {
  test(name + '：視窗留給玩家、寫出原因；不放生、不再點別格（不然下一隻會蓋掉這一隻）', async () => {
    const ctx = farm({ tiles: Object.assign({ '1,1': weed(), '1,2': weed() }, tiles), wildBugs: [{ k: '1,1', sp }, { k: '1,2', sp }] });
    await run(ctx, 6);
    assert.equal(ctx.world.modal.hidden, false);
    assert.equal(ctx.world.bugs.wild.length, 1, '第二隻沒有被點到');
    assert.equal(ctx.world.acts.length, 1);
    assert.match(ctx.t.status, why);
    assert.equal(ctx.t.stats.bug, 0);
    nothingLost(ctx);
    // 玩家選了放生 → 接著做事
    ctx.doc.querySelector('#modalBody #cRel61').click();
    ctx.world.bugs.wild = [];
    await run(ctx, 3);
    assert.equal(ctx.t.stats.clean, 2);
  });
}

test('河邊的箱子放得下螢火蟲', async () => {
  const ctx = farm({ tiles: { '5,5': box(0, { nearRiver: true }), '1,1': weed() }, wildBugs: [{ k: '1,1', sp: 'snow_firefly' }] });
  await run(ctx, 3);
  assert.deepEqual(list(ctx), ['snow_firefly']);
});

test('按了「放進飼育箱」但沒反應：不算放進去，也不按關閉', async () => {
  const ctx = farm({ tiles: { '5,5': box(), '1,1': weed() }, wildBugs: [{ k: '1,1', sp: BUG }], boxBroken: true });
  await run(ctx, 3);
  assert.equal(ctx.t.stats.bug, 0);
  assert.equal(ctx.world.modal.hidden, false);
  nothingLost(ctx);
});

test('視窗關了但箱子沒有多一隻：不算放進去', async () => {
  const ctx = farm({ tiles: { '5,5': box() }, wildBugs: [{ k: '1,1', sp: BUG }] });
  ctx.world.S.sel.tool = 'hand';
  ctx.world.act(1, 1);
  ctx.doc.querySelector('#modalBody #cBox61').onclick = () => { ctx.world.modal.hidden = true; };
  assert.equal(ctx.t.settleCatch(ctx.t.game()), 'stuck');
  assert.equal(ctx.t.stats.bug, 0);
});

test('autoBoxBugs 關掉：照舊暫停，什麼都不按', async () => {
  const ctx = farm({ tiles: { '5,5': box(), '1,1': weed() }, wildBugs: [{ k: '1,1', sp: BUG }] }, { flags: { autoBoxBugs: false } });
  await run(ctx, 3);
  assert.deepEqual(list(ctx), []);
  assert.match(ctx.t.status, /有視窗開啟（抓到昆蟲），暫停中/);
  nothingLost(ctx);
});

test('預設開啟', () => { assert.equal(boot({}, { enable: false }).t.CONFIG.autoBoxBugs, true); });

// 其他會點地圖、而且結束時會收掉視窗的流程：點到昆蟲時也不能把牠放生
const FLOWS = [
  ['倒垃圾', { '3,3': { t: 'building', id: 'trash_station', g: 3, r: 0, s: 0 } }, { trucksHere: true, cap: 5000 }, (c) => c.world.dumps.length === 1],
  ['換耗材', { '3,3': { t: 'building', id: 'heavy_charger' } }, { fleet: { lumber: [{ id: 'u', tier: 0, on: true, state: 'idle', needPart: 'saw_chain', wear: {} }] } }, (c) => !c.world.S.fleet.lumber[0].needPart],
  ['進雜貨店買飼料', { '3,3': { t: 'building', id: 'shop' } }, { pets: [{ id: 'd1', kind: 'dog', name: '小黑', hungry: true }] }, (c) => c.world.shopBuys.length > 0],
];
for (const [name, tiles0, o0, did] of FLOWS) {
  const fresh = () => JSON.parse(JSON.stringify([tiles0, o0])); // 每個測試用自己的一份（世界會改到傳進去的物件）
  test(name + '時點到昆蟲：放進飼育箱後照樣完成', async () => {
    const [tiles, o] = fresh();
    const ctx = farm(Object.assign({ tiles: Object.assign({ '5,5': box() }, tiles), wildBugs: [{ k: '3,3', sp: BUG }], sel: { tool: 'hand' } }, o));
    await run(ctx, 5);
    assert.deepEqual(list(ctx), [BUG]);
    assert.equal(did(ctx), true);
    nothingLost(ctx);
  });
  test(name + '時點到昆蟲、沒有飼育箱：停下來等玩家，不按關閉（那是放生）', async () => {
    const [tiles, o] = fresh();
    const ctx = farm(Object.assign({ tiles, wildBugs: [{ k: '3,3', sp: BUG }], sel: { tool: 'hand' } }, o));
    await run(ctx, 5);
    assert.equal(ctx.world.bugs.wild.length, 0, '前提：真的點到了');
    assert.equal(ctx.world.modalTitle.textContent, '抓到昆蟲');
    assert.equal(did(ctx), false);
    nothingLost(ctx);
  });
}
