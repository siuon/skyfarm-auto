'use strict';
// 菇菇室、松露（遊戲 2.71 起）：使用者 2026-12-22「要，兩個都做」。
// 菇菇室有可以收的菇時，收成工具點一下整間一次收；沒有的話會開面板（上面有會花錢的按鈕），所以點之前一定再確認。
// 松露冒在橡樹下（T.tf271），點橡樹就撿起來，3 天沒撿會消失。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, step } = require('../helpers/boot');

const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const bag = (id, ready, n = 0) => ({ id, n, prog: ready ? 9999 : 10, paid: true, ready });
const room = (...bags) => ({ t: 'building', id: 'mushroom_room', mr271: { cap: 0, bags } });
const oak = (truffle = true, extra = {}) => Object.assign({ t: 'deco', id: 'oak' }, truffle ? { tf271: { t: 1 } } : {}, extra);
const SH = 'mbag_shiitake', BU = 'mbag_button';
const taps = (ctx, k) => ctx.world.acts.filter((a) => a.k === k);

test('菇菇室：可以收的一次全收進倉庫；沒好的包不動；收完不再點、不開面板', async () => {
  const ctx = boot({ tiles: { '2,2': room(bag(SH, true), bag(SH, true, 1), bag(BU, true), bag(BU, false)) } });
  await run(ctx, 6);
  assert.equal(ctx.world.S.inv.shiitake, 4);
  assert.equal(ctx.world.S.inv.button_mushroom, 3);
  assert.equal(taps(ctx, '2,2').length, 1);
  assert.equal(taps(ctx, '2,2')[0].tool, 'hand');
  assert.equal(ctx.world.mushroomPanels || 0, 0);
  assert.equal(ctx.t.stats.mushroom, 1);
  ctx.t.collapsed = false;
  ctx.t.renderBadge();
  assert.match(ctx.doc.getElementById('skyfarm-auto-badge').textContent, /收菇 1｜松露 0/);
});

test('菇菇室：沒有可以收的（空的、還在長、沒資料、不認得的包）一下都不點，不會開出面板', async () => {
  const ctx = boot({ tiles: {
    '0,0': room(), '1,0': room(bag(SH, false)), '2,0': { t: 'building', id: 'mushroom_room' }, '3,0': room(bag('mbag_new', true)),
    '4,0': { t: 'building', id: 'mushroom_room', mr271: {} },
  } });
  const tool = ctx.world.S.sel.tool = 'water';
  await run(ctx, 6);
  assert.equal(ctx.world.acts.length, 0);
  assert.equal(ctx.world.mushroomPanels || 0, 0);
  assert.equal(ctx.world.S.sel.tool, tool, '沒有事做就不換工具（也不會為它切島）');
  assert.match(ctx.t.status, /暫時沒有事做/);
});

test('別的建物就算帶著一樣的資料也不點', async () => {
  const ctx = boot({ tiles: { '0,0': { t: 'building', id: 'drone_pad', mr271: { bags: [bag(SH, true)] } } } });
  await run(ctx, 4);
  assert.equal(ctx.world.acts.length, 0);
});

test('菇菇室：最後一次收完，廢菇包沒了，變空房間也不去點、不花錢買菇菇包', async () => {
  const ctx = boot({ coins: 5000, tiles: { '2,2': room(bag(SH, true, 2)) } });
  await run(ctx, 6);
  assert.equal(ctx.world.S.inv.shiitake, 2);
  assert.equal(ctx.world.M.tiles['2,2'].mr271.bags.length, 0);
  assert.equal(taps(ctx, '2,2').length, 1);
  assert.equal(ctx.world.S.player.coins, 5000);
});

test('菇菇室：倉庫放不下整間就先不收，賣出設定作物騰出空間後再收', async () => {
  const full = boot({ cap: 10, inv: { filler: 7 }, tiles: { '2,2': room(bag(SH, true), bag(SH, true)) } });
  await run(full, 4);
  assert.equal(taps(full, '2,2').length, 0, '要 4 格、只剩 3 格');
  assert.match(full.t.status, /倉庫沒空位，暫停收.*菇、松露/);
  const just = boot({ cap: 10, inv: { filler: 6 }, tiles: { '2,2': room(bag(SH, true), bag(SH, true)) } });
  await run(just, 4);
  assert.equal(just.world.S.inv.shiitake, 4, '剛好放得下就收');
  const sell = boot({ cap: 10, inv: { wheat: 8 }, tiles: { '2,2': room(bag(SH, true), bag(SH, true)) } });
  await run(sell, 12);
  assert.equal(sell.world.S.inv.wheat || 0, 0);
  assert.equal(sell.world.S.inv.shiitake, 4);
});

test('兩間菇菇室：第一間收完只剩一點空位，第二間不硬收', async () => {
  const ctx = boot({ cap: 13, inv: { filler: 7 }, tiles: { '0,0': room(bag(SH, true), bag(SH, true)), '1,0': room(bag(SH, true), bag(SH, true)) } });
  await run(ctx, 6);
  assert.equal(ctx.world.S.inv.shiitake, 4);
  assert.equal(taps(ctx, '1,0').length, 0);
});

test('排好之後菇被別人收走了：那間不點（不然會開出面板）', async () => {
  const ctx = boot({ sel: { tool: 'hand' }, tiles: { '0,0': room(bag(SH, true)), '1,0': room(bag(SH, true)) } });
  ctx.world.afterAct = () => { for (const k of ['0,0', '1,0']) for (const b of ctx.world.M.tiles[k].mr271.bags) b.ready = false; };
  await run(ctx, 4);
  assert.equal(ctx.world.acts.length, 1);
  assert.equal(ctx.world.mushroomPanels || 0, 0);
});

test('點了沒收成：越隔越久才再試，也不算進統計', async () => {
  const ctx = boot({ mushroomBroken: true, truffleBroken: true, tiles: { '0,0': room(bag(SH, true)), '1,0': oak() } });
  await run(ctx, 20);
  for (const k of ['0,0', '1,0']) assert.ok(taps(ctx, k).length >= 2 && taps(ctx, k).length <= 4, k + ' 點了 ' + taps(ctx, k).length + ' 下');
  assert.equal(ctx.t.stats.mushroom + ctx.t.stats.truffle, 0);
});

test('松露：點橡樹撿起來；沒有松露的橡樹不點、別的樹也不點', async () => {
  const ctx = boot({ tiles: { '0,0': oak(), '1,0': oak(false), '2,0': { t: 'deco', id: 'maple', tf271: { t: 1 } } } });
  await run(ctx, 6);
  assert.equal(ctx.world.S.inv.truffle, 1);
  assert.deepEqual(ctx.world.acts.map((a) => [a.k, a.tool]), [['0,0', 'hand']]);
  assert.equal(ctx.t.stats.truffle, 1);
});

test('松露：倉庫沒空位先不撿；兩棵橡樹只剩一格就只撿一顆', async () => {
  const full = boot({ cap: 5, inv: { filler: 5 }, tiles: { '0,0': oak() } });
  await run(full, 4);
  assert.equal(full.world.acts.length, 0);
  const one = boot({ cap: 5, inv: { filler: 4 }, tiles: { '0,0': oak(), '1,0': oak() } });
  await run(one, 6);
  assert.equal(one.world.S.inv.truffle, 1);
  assert.equal(one.world.acts.length, 1);
});

test('橡樹歪掉、下面又有松露：先撿松露再扶正（扶正那一下會先變成撿松露）', async () => {
  const ctx = boot({ tiles: { '0,0': oak(true, { tilt: 1 }) } });
  await run(ctx, 8);
  assert.equal(ctx.world.S.inv.truffle, 1);
  assert.equal(ctx.world.M.tiles['0,0'].tilt, 0);
  assert.deepEqual(ctx.world.acts.map((a) => a.tool), ['hand', 'water']);
});

test('歪掉的橡樹有松露但倉庫滿了：連扶正也先不點（那一下會變成撿松露，跳出倉庫滿了）', async () => {
  const ctx = boot({ cap: 5, inv: { filler: 5 }, tiles: { '0,0': oak(true, { tilt: 1 }) } });
  await run(ctx, 5);
  assert.equal(ctx.world.acts.length, 0);
});

test('同一格有松露又有昆蟲遺體：各點一下，兩個都撿到，不會因為第一下沒撿到遺體就退避', async () => {
  const ctx = boot({ tiles: { '0,0': oak() }, deadBugs: [{ sp: 'x', x: 0, y: 0 }] });
  await run(ctx, 6);
  assert.equal(ctx.world.S.inv.truffle, 1);
  assert.equal(ctx.t.stats.specimen, 1);
  assert.equal(ctx.world.acts.length, 2);
});

test('排好之後松露不見了（剛好過期）：那棵橡樹不點', async () => {
  const ctx = boot({ sel: { tool: 'hand' }, tiles: { '0,0': oak(), '1,0': oak() } });
  ctx.world.afterAct = () => { delete ctx.world.M.tiles['1,0'].tf271; };
  await run(ctx, 3);
  assert.equal(ctx.world.acts.length, 1);
});

test('開關關掉：菇不收、松露不撿；歪掉的橡樹還有松露時也不去碰', async () => {
  const ctx = boot({ tiles: { '0,0': room(bag(SH, true)), '1,0': oak(), '2,0': oak(true, { tilt: 1 }) }, deadBugs: [{ sp: 'x', x: 1, y: 0 }] },
    { flags: { autoCollectMushrooms: false, autoPickTruffles: false } });
  await run(ctx, 6);
  assert.equal(ctx.world.acts.length, 0);
});

test('別座島有菇、有松露：全島輪流會切過去收，放進那座島的轉運貨架；貨架滿了不白跑', async () => {
  const tiles = () => ({ '1,0': room(bag(SH, true)), '2,0': oak() });
  const ctx = boot({ tiles: {}, maps: [{ tiles: tiles(), shelf: { cap: 40, used: 0 } }] });
  await run(ctx, 20);
  assert.equal(ctx.world.shelves[0].it.shiitake, 2);
  assert.equal(ctx.world.shelves[0].it.truffle, 1);
  const full = boot({ tiles: {}, maps: [{ tiles: tiles(), shelf: { cap: 40, used: 40 } }] });
  await run(full, 20);
  assert.deepEqual(full.world.switches, []);
  assert.deepEqual(full.world.shelfRefused, []);
});

test('菇、松露不會被自動賣掉；診斷列出菇菇室與松露', async () => {
  const ctx = boot({ tiles: { '0,0': room(bag(SH, true), bag(SH, false)), '1,0': room(), '2,0': oak(), '3,0': oak(false) } }, { enable: false });
  for (const id of ['shiitake', 'org_shiitake', 'button_mushroom', 'truffle']) assert.equal(ctx.t.isSellTarget(id), false, id);
  assert.deepEqual({ ...ctx.t.describeGame().mushrooms }, { rooms: 2, ready: 1, empty: 1, truffles: 1 });
});

test('預設都開；設定視窗裡有這兩個開關', () => {
  const { t } = boot({}, { enable: false });
  assert.equal(t.CONFIG.autoCollectMushrooms, true);
  assert.equal(t.CONFIG.autoPickTruffles, true);
  const keys = t.SETTING_DEFS instanceof Map ? [...t.SETTING_DEFS.keys()] : JSON.stringify(t.SCHEMA);
  for (const k of ['autoCollectMushrooms', 'autoPickTruffles']) assert.ok(keys.includes(k), k);
});
