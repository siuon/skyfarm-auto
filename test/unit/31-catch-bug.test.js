'use strict';
// 抓到野外昆蟲 → 放進飼育箱（使用者 2026-12-19 要求）。
// 隔離副本用真的 2.72.10 重現過 v0.28.1 的問題：收成工具連點兩格各有一隻蟲，視窗只剩一個，第一隻憑空消失，輔助就一直暫停。
// 「抓到昆蟲」視窗按「關閉」＝放生，所以沒放進箱子時絕不能去按關閉。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, step } = require('../helpers/boot');

const BUG = 'hercules'; // 珍稀：放飼育箱
const LOW = 'tw_rhino'; // 普通：放生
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
  ['珍稀的蜻蜓', { '5,5': box() }, 'df_e', /抓到蜻蜓.*養水蠆/],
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

test('預設開啟', () => {
  const C = boot({}, { enable: false }).t.CONFIG;
  assert.equal(C.autoBoxBugs, true);
  assert.equal(C.releaseLowBugs, true);
});

// ───── 最高稀有度以下的放生（使用者 2026-12-19：「最高等級以下的都放生，最高等級放到飼育箱」）─────

test('普通、稀有的放生（箱子有空位也一樣，蜻蜓也一樣），珍稀的放飼育箱；那幾格的事照做', async () => {
  const ctx = farm({
    tiles: { '5,5': box(), '1,1': weed(), '1,2': weed(), '1,3': weed(), '1,4': weed() },
    wildBugs: [{ k: '1,1', sp: LOW }, { k: '1,2', sp: 'thai_rhino' }, { k: '1,3', sp: BUG }, { k: '1,4', sp: 'df_a' }],
  });
  await run(ctx, 6);
  assert.deepEqual(list(ctx), [BUG]);
  assert.deepEqual(ctx.world.bugs.released.sort(), ['df_a', 'thai_rhino', LOW].sort());
  assert.equal(ctx.world.bugs.closedByX, 0, '按的是「放生」，不是「關閉」');
  assert.equal(ctx.t.stats.bug, 1);
  assert.equal(ctx.t.stats.bugFree, 3);
  assert.equal(ctx.t.stats.clean, 4);
  assert.equal(ctx.world.modal.hidden, true);
});

test('沒有飼育箱也照樣放生、不會停下來；你自己點到的也放生', async () => {
  const ctx = farm({ tiles: {}, wildBugs: [{ k: '1,1', sp: LOW }] });
  ctx.world.S.sel.tool = 'hand';
  ctx.world.act(1, 1);
  await step(ctx);
  assert.deepEqual(ctx.world.bugs.released, [LOW]);
  assert.match(ctx.t.status, /放生了/);
});

test('releaseLowBugs 關掉：不分稀有度都放飼育箱', async () => {
  const ctx = farm({ tiles: { '5,5': box(), '1,1': weed() }, wildBugs: [{ k: '1,1', sp: LOW }] }, { flags: { releaseLowBugs: false } });
  await run(ctx, 3);
  assert.deepEqual(list(ctx), [LOW]);
  nothingLost(ctx);
});

test('讀不出稀有度：當成要留的，放飼育箱，不放生', async () => {
  const ctx = farm({ tiles: { '5,5': box(), '1,1': weed() }, wildBugs: [{ k: '1,1', sp: 'odd' }] });
  await run(ctx, 3);
  assert.deepEqual(list(ctx), ['odd']);
  nothingLost(ctx);
});

test('按了放生但遊戲沒有記錄到：不算放生', async () => {
  const ctx = farm({ tiles: {}, wildBugs: [{ k: '1,1', sp: LOW }], releaseBroken: true });
  ctx.world.S.sel.tool = 'hand';
  ctx.world.act(1, 1);
  assert.equal(ctx.t.settleCatch(ctx.t.game()), 'stuck');
  assert.equal(ctx.t.stats.bugFree, 0);
});

const rats = (relBugs) => farm({ tiles: { '2,2': { t: 'building', id: 'trash_station', rats: 1, g: 0, r: 0, s: 0 } }, relBugs });
const fox = (relBugs) => farm({
  tiles: { '2,2': { t: 'animal', id: 'egg_hen', stage: 9, stack: 0, timer: 99999, cycles: 5 } }, relBugs,
  preds: [{ id: 'p1', kind: 'fox', mi: 0, k: '2,2', until: 1e15, taps: 0 }],
});
test('同一處有兩隻老鼠、第一隻整隻被蓋住：改點另一隻', async () => {
  const ctx = farm({ tiles: { '2,2': { t: 'building', id: 'trash_station', rats: 2, g: 0, r: 0, s: 0 } }, relBugs: [{ near: 'rat', dx: 0, dy: 0 }] });
  await step(ctx);
  assert.equal(ctx.world.ratsCaught, 1);
  assert.equal(ctx.world.relPanels || 0, 0);
});

test('老鼠被蓋住，1 秒後昆蟲爬走：等一下就點到，不用退避重來', async () => {
  const ctx = rats([{ near: 'rat', dx: 0, dy: 0 }]);
  const p = ctx.t.tick();
  await ctx.clock.advance(1000);
  assert.equal(ctx.world.taps.length, 0);
  ctx.world.relBugs = [];
  await ctx.clock.advance(1000);
  await p;
  assert.equal(ctx.world.ratsCaught, 1);
});

// ───── 放生的昆蟲在島上爬：點老鼠、天敵時要避開（遊戲先把點擊給昆蟲，會開資訊面板卡住）─────

for (const [name, mk, did] of [
  ['老鼠', rats, (c) => c.world.ratsCaught === 1],
  ['天敵', fox, (c) => c.world.S.preds[0].by === 'player'],
]) {
  const near = name === '老鼠' ? 'rat' : 'pred';
  for (const [dx, dy] of [[7, 0], [-7, 0], [0, 7], [5, -5]]) {
    test('昆蟲壓在' + name + '旁邊（' + dx + ',' + dy + '）：改點沒被蓋到的地方，照樣成功、不開昆蟲面板', async () => {
      const ctx = mk([{ near, dx, dy }]);
      await run(ctx, 4);
      assert.equal(did(ctx), true);
      assert.equal(ctx.world.relPanels || 0, 0);
    });
  }
  test('昆蟲把' + name + '整隻蓋住：先不點，寫出原因，不開昆蟲面板', async () => {
    const ctx = mk([{ near, dx: 0, dy: 0 }, { near, dx: 9, dy: 0 }, { near, dx: -9, dy: 0 }, { near, dx: 0, dy: 9 }, { near, dx: 0, dy: -9 }]);
    const seen = [];
    for (let i = 0; i < 4; i++) { await step(ctx); seen.push(ctx.t.status); }
    assert.equal(did(ctx), false);
    assert.equal(ctx.world.relPanels || 0, 0);
    assert.equal(ctx.world.taps.length, 0);
    assert.match(seen.join('\n'), /被島上的昆蟲擋住/);
  });
}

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
