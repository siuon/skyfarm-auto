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
  assert.equal(C.boxCropPests, true);
  assert.equal(C.autoPickSpecimens, true);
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

// ───── 二十八星瓢蟲：放生會啃作物，改放飼育箱（使用者 2026-12-20）─────

const PEST = 'twentyeight';
const catchOne = async (tiles, flags, sp = PEST, maps) => {
  const ctx = farm({ tiles: Object.assign({ '1,1': weed() }, tiles), wildBugs: [{ k: '1,1', sp }], maps }, { flags: Object.assign({ islandMode: 'current' }, flags) });
  await run(ctx, 3);
  assert.equal(ctx.world.modal.hidden, true);
  assert.equal(ctx.t.stats.clean, 1);
  return ctx;
};

test('二十八星瓢蟲：箱子還有 2 個空位就放箱子，不放生', async () => {
  const ctx = await catchOne({ '5,5': box(4) });
  assert.equal(list(ctx).length, 5);
  assert.equal(list(ctx)[4], PEST);
  nothingLost(ctx);
});

test('二十八星瓢蟲：只剩最後 1 個空位留給珍稀的，放生；所有島的箱子一起算', async () => {
  const one = await catchOne({ '5,5': box(5) });
  assert.deepEqual(one.world.bugs.released, [PEST]);
  assert.equal(list(one).length, 5);
  const two = await catchOne({ '5,5': box(5) }, {}, PEST, [{ tiles: { '4,4': box(5) } }]);
  assert.deepEqual(two.world.bugs.released, []);
});

test('二十八星瓢蟲：沒有箱子、關掉開關、關掉放飼育箱：照樣放生，不停下來', async () => {
  for (const [tiles, flags] of [[{}, {}], [{ '5,5': box() }, { boxCropPests: false }], [{ '5,5': box() }, { autoBoxBugs: false }]]) {
    const ctx = await catchOne(tiles, flags);
    assert.deepEqual(ctx.world.bugs.released, [PEST]);
  }
});

test('二十八星瓢蟲：有空位、但「放進飼育箱」是灰的：放生，不停下來', async () => {
  const ctx = farm({ tiles: { '5,5': box() }, wildBugs: [{ k: '1,1', sp: PEST }] });
  ctx.world.S.sel.tool = 'hand';
  ctx.world.act(1, 1);
  ctx.doc.querySelector('#modalBody #cBox61').disabled = true;
  assert.equal(ctx.t.settleCatch(ctx.t.game()), 'released');
});

test('同樣是瓢蟲，不會啃作物的照樣放生', async () => {
  const ctx = await catchOne({ '5,5': box() }, {}, 'sevenspot');
  assert.deepEqual(ctx.world.bugs.released, ['sevenspot']);
});

// ───── 地上的遺體撿起來做成標本（使用者 2026-12-20）─────

const dead = (x, y, sp = LOW, extra = {}) => Object.assign({ x, y, sp }, extra);
const handTaps = (ctx) => ctx.world.acts.filter((a) => a.tool === 'hand').map((a) => a.k);

test('空地、雜草、裝飾上的遺體都撿，同一格兩隻一次撿完；雜草照樣拔掉，裝飾還在', async () => {
  const ctx = farm({ tiles: { '1,1': weed(), '2,2': { t: 'deco', id: 'path' } }, deadBugs: [dead(0, 0), dead(1, 1), dead(2, 2, BUG), dead(2, 2)] });
  await run(ctx, 4);
  assert.deepEqual({ ...ctx.world.S.bug261.spec }, { [LOW]: 3, [BUG]: 1 });
  assert.equal(ctx.world.S.bug261.dead.length, 0);
  assert.equal(ctx.t.stats.specimen, 4);
  assert.equal(ctx.t.stats.clean, 1);
  assert.equal(ctx.world.S.maps[0].tiles['1,1'], undefined);
  assert.equal(ctx.world.S.maps[0].tiles['2,2'].id, 'path');
  assert.equal(handTaps(ctx).filter((k) => k === '2,2').length, 1);
});

test('倉庫滿了也照撿（標本不佔農產倉庫）', async () => {
  const ctx = farm({ tiles: {}, cap: 10, inv: { wheat: 10 }, deadBugs: [dead(0, 0)] }, { flags: { autoSell: false } });
  await run(ctx, 3);
  assert.equal(ctx.t.stats.specimen, 1);
});

test('機器、建物、鐵軌、柵欄門上的遺體不點', async () => {
  const ctx = farm({
    tiles: { '1,1': { t: 'building', id: 'robot_charger' }, '1,2': { t: 'deco', id: 'rail' }, '1,3': { t: 'deco', id: 'gate_x' }, '1,4': { t: 'device', id: 'bug_box', bx: { list: [], dead: [] } } },
    deadBugs: [dead(1, 1), dead(1, 2), dead(1, 3), dead(1, 4)],
  });
  ctx.world.CFG.decos = Object.assign({}, ctx.world.CFG.decos, { gate_x: { name: '門', fenceGate: true } });
  await run(ctx, 4);
  assert.deepEqual(handTaps(ctx), []);
  assert.equal(ctx.world.gateMenus || 0, 0);
  assert.equal(ctx.world.S.bug261.dead.length, 4);
});

test('別座島的遺體在鐵軌上（撿不了）：不算有事做，不會一直切過去', async () => {
  const ctx = farm({ tiles: {}, maps: [{ tiles: { '1,1': { t: 'deco', id: 'rail' } } }], deadBugs: [dead(1, 1, LOW, { mi: 1 })] }, { flags: { islandMode: 'all' } });
  await run(ctx, 20);
  assert.equal(ctx.t.stats.hops, 0);
});

test('排好之後那一格蓋了別的東西（機器）：不點', async () => {
  const ctx = farm({ tiles: {}, deadBugs: [dead(0, 0), dead(0, 1)] });
  ctx.world.S.sel.tool = 'hand';
  ctx.world.afterAct = () => { ctx.world.S.maps[0].tiles['0,1'] = { t: 'building', id: 'robot_charger' }; };
  await run(ctx, 3);
  assert.deepEqual(handTaps(ctx), ['0,0']);
});

test('關掉 autoPickSpecimens：不去撿', async () => {
  const ctx = farm({ tiles: {}, deadBugs: [dead(0, 0)] }, { flags: { autoPickSpecimens: false } });
  await run(ctx, 3);
  assert.deepEqual(handTaps(ctx), []);
});

test('撿不起來（遊戲沒反應）：退避，不會每個週期狂點，也不算數', async () => {
  const ctx = farm({ tiles: {}, deadBugs: [dead(0, 0)], deadBroken: true });
  await run(ctx, 20);
  assert.ok(handTaps(ctx).length >= 2 && handTaps(ctx).length <= 4, '點了 ' + handTaps(ctx).length + ' 下');
  assert.equal(ctx.t.stats.specimen, 0);
});

test('排好之後遺體不見了：那一格不點（不然會變成收成別的東西）', async () => {
  const ctx = farm({ tiles: {}, deadBugs: [dead(0, 0), dead(0, 1)] });
  ctx.world.S.sel.tool = 'hand';
  ctx.world.afterAct = () => { ctx.world.S.bug261.dead = []; }; // 撿第一個的當下，另一個剛好消失
  await run(ctx, 3);
  assert.equal(handTaps(ctx).length, 1);
});

test('動物離家時，牠家那一格的遺體也撿得到', async () => {
  const ctx = farm({ tiles: { '2,2': { t: 'animal', id: 'egg_hen', stage: 9, stack: 0, timer: 99999, cycles: 5 } }, deadBugs: [dead(2, 2)] });
  ctx.world.RT.agents['0:2,2'] = { x: 4, y: 4 };
  await run(ctx, 3);
  assert.equal(ctx.t.stats.specimen, 1);
});

test('別座島有遺體：全島輪流時會切過去撿；只做這座時不動', async () => {
  const mk = (islandMode) => farm({ tiles: {}, maps: [{ tiles: {} }], deadBugs: [dead(1, 1, LOW, { mi: 1 })] }, { flags: { islandMode } });
  const all = mk('all');
  await run(all, 20);
  assert.equal(all.t.stats.specimen, 1);
  const cur = mk('current');
  await run(cur, 20);
  assert.equal(cur.t.stats.specimen, 0);
  assert.deepEqual(handTaps(cur), []);
});

// ───── 飼育箱裡的遺體（使用者 2026-12-20：「要，一起撿」）─────

const boxWith = (nDead, n = 3) => { const b = box(n); b.bx.dead = Array.from({ length: nDead }, (_, i) => ({ sp: i ? LOW : BUG, t: 0 })); return b; };
const deadIn = (ctx, k = '5,5', mi = 0) => ctx.world.S.maps[mi].tiles[k].bx.dead.length;

test('飼育箱裡 3 具遺體：開一次箱子全撿完、關掉面板，活的昆蟲一隻都沒少', async () => {
  const ctx = farm({ tiles: { '5,5': boxWith(3, 6) } });
  await run(ctx, 4);
  assert.equal(deadIn(ctx), 0);
  assert.deepEqual({ ...ctx.world.S.bug261.spec }, { [BUG]: 1, [LOW]: 2 });
  assert.equal(ctx.t.stats.specimen, 3);
  assert.equal(ctx.world.boxOpens, 1);
  assert.equal(ctx.world.boxPicks || 0, 0, '沒有點到活的');
  assert.equal(list(ctx).length, 6);
  assert.equal(ctx.world.modal.hidden, true);
});

test('箱子那一格的地上也躺著遺體：先撿地上的，再打開箱子撿裡面的', async () => {
  const ctx = farm({ tiles: { '5,5': boxWith(2) }, deadBugs: [dead(5, 5)] });
  await run(ctx, 3);
  assert.equal(deadIn(ctx), 0);
  assert.equal(ctx.world.S.bug261.dead.length, 0);
  assert.equal(ctx.t.stats.specimen, 3);
  assert.equal(ctx.world.boxOpens, 1);
  assert.doesNotMatch(ctx.t.status, /打不開/);
});

test('飼育箱沒有遺體、開關關掉、分頁在背景：不去開箱子', async () => {
  for (const [n, flags, hidden] of [[0, {}, false], [2, { autoPickSpecimens: false }, false], [2, {}, true]]) {
    const ctx = farm({ tiles: { '5,5': boxWith(n) } }, { flags });
    ctx.doc.hidden = hidden;
    await run(ctx, 4);
    assert.equal(ctx.world.boxOpens || 0, 0);
  }
});

test('點不到（畫面沒反應）：關掉面板、寫出原因、退避，不會一直開箱子', async () => {
  const ctx = farm({ tiles: { '5,5': boxWith(1) }, boxFrozen: true });
  await run(ctx, 30);
  assert.equal(ctx.world.modal.hidden, true);
  assert.equal(ctx.t.stats.specimen, 0);
  assert.equal(ctx.world.boxOpens, 1);
  assert.match(ctx.t.status, /飼育箱：點了飼育箱裡的遺體但沒撿起來/);
  await ctx.clock.advance(31000);
  await run(ctx, 3);
  assert.equal(ctx.world.boxOpens, 2);
  await ctx.clock.advance(31000);
  await run(ctx, 3);
  assert.equal(ctx.world.boxOpens, 2, '第二次失敗之後要等更久');
});

test('打不開箱子：退避並寫出原因', async () => {
  const ctx = farm({ tiles: { '5,5': boxWith(1) }, boxWontOpen: true });
  await run(ctx, 6);
  assert.match(ctx.t.status, /打不開飼育箱/);
  assert.equal(ctx.world.acts.filter((a) => a.k === '5,5').length, 1);
});

test('撿到一半玩家關掉、改開別的視窗：馬上停手，不關玩家的視窗', async () => {
  const ctx = farm({ tiles: { '5,5': boxWith(3) } });
  ctx.world.afterBoxClick = () => { ctx.world.modalTitle.textContent = '倉庫'; };
  await run(ctx, 3);
  assert.equal(deadIn(ctx), 2);
  assert.equal(ctx.t.stats.specimen, 1);
  assert.equal(ctx.world.modal.hidden, false);
  assert.equal(ctx.world.modalTitle.textContent, '倉庫');
});

test('撿到一半玩家改開另一個飼育箱：那一箱不碰、也不關', async () => {
  const ctx = farm({ tiles: { '5,5': boxWith(3), '6,6': boxWith(0) } });
  ctx.world.afterBoxClick = () => { ctx.world.RT.box61 = { M: ctx.world.S.maps[0], k: '6,6' }; };
  await run(ctx, 3);
  assert.equal(deadIn(ctx), 2);
  assert.equal(ctx.world.modal.hidden, false);
});

test('別座島的飼育箱有遺體：全島輪流時切過去撿；只做這座時不動', async () => {
  const mk = (islandMode) => farm({ tiles: {}, maps: [{ tiles: { '4,4': boxWith(2) } }] }, { flags: { islandMode } });
  const all = mk('all');
  await run(all, 20);
  assert.equal(deadIn(all, '4,4', 1), 0);
  const cur = mk('current');
  await run(cur, 20);
  assert.equal(deadIn(cur, '4,4', 1), 2);
});

test('拿著別的工具：先切到收成工具才點箱子', async () => {
  const ctx = farm({ tiles: { '5,5': boxWith(1) }, sel: { tool: 'remove' } });
  await run(ctx, 4);
  assert.deepEqual(ctx.world.acts.filter((a) => a.k === '5,5').map((a) => a.tool), ['hand']);
  assert.equal(deadIn(ctx), 0);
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
