'use strict';
// 溫泉的硫磺（遊戲 2.77 起）：使用者 2026-12-27「要，自動收硫磺」。
// 點溫泉跳小選單，只按「收硫磺」；收進那座島的建材小屋，收完要留 sulfurKeepFree 份空位（小屋滿了清地形機器人會停工）。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, step } = require('../helpers/boot');

const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const taps = (ctx) => ctx.world.acts.map((a) => a.k);
const popOpen = (ctx) => !ctx.doc.getElementById('pick53').hidden;

test('有硫磺：點一格溫泉、按「收硫磺」，只點一次；小選單收乾淨；標籤有數字', async () => {
  const ctx = boot({ tiles: {}, onsen: { q: 9.5 } });
  await run(ctx, 6);
  assert.deepEqual(taps(ctx), ['4,4']);
  assert.equal(ctx.world.acts[0].tool, 'hand');
  assert.equal(ctx.world.sulfur, 9);
  assert.equal(ctx.world.S.on277.q, 0.5);
  assert.equal(ctx.t.stats.sulfur, 1);
  assert.equal(popOpen(ctx), false);
  assert.equal(ctx.world.RT.osel277 || null, null, '沒有按到「多選搬移」');
  ctx.t.collapsed = false;
  ctx.t.renderBadge();
  assert.match(ctx.doc.getElementById('skyfarm-auto-badge').textContent, /隕石碎塊 0｜收硫磺 1/);
});

test('農產倉庫滿了也收（硫磺不進農產倉庫）；診斷有還沒收的份數', async () => {
  const ctx = boot({ cap: 5, inv: { filler: 5 }, tiles: {}, onsen: { q: 3 } }, { flags: { autoSell: false } });
  assert.equal(ctx.t.describeGame().sulfurWaiting, 3);
  await run(ctx, 5);
  assert.equal(ctx.world.sulfur, 3);
  assert.equal(ctx.t.describeGame().sulfurWaiting, 0);
});

test('不到 1 份、開關關掉、舊存檔沒有溫泉資料：不點', async () => {
  const less = boot({ tiles: {}, onsen: { q: 0.5 } });
  const off = boot({ tiles: {}, onsen: { q: 9 } }, { flags: { autoCollectSulfur: false } });
  const old = boot({ tiles: {}, onsen: { q: 9 } });
  delete old.world.S.on277;
  for (const ctx of [less, off, old]) {
    await run(ctx, 4);
    assert.deepEqual(taps(ctx), []);
    assert.doesNotMatch(ctx.t.status, /硫磺/);
    assert.equal(ctx.t.enabled, true);
  }
});

test('建材小屋：收完剛好留 50 份就收，少 1 份就不收並寫原因；有空位之後才收', async () => {
  const ok = boot({ tiles: {}, onsen: { q: 9, room: 59 } });
  await run(ok, 4);
  assert.equal(ok.world.sulfur, 9);
  const ctx = boot({ tiles: {}, onsen: { q: 9, room: 58 } });
  await run(ctx, 4);
  assert.deepEqual(taps(ctx), []);
  assert.match(ctx.t.status, /溫泉的硫磺先不收：建材小屋只剩 58 份空位（要保留 50 份）/);
  ctx.world.onsen.room = 100;
  await run(ctx, 4);
  assert.equal(ctx.world.sulfur, 9);
});

test('那座島沒有建材小屋：不點、寫原因', async () => {
  const ctx = boot({ tiles: {}, onsen: { q: 9, shed: false } });
  await run(ctx, 4);
  assert.deepEqual(taps(ctx), []);
  assert.match(ctx.t.status, /溫泉的硫磺先不收：這座島沒有建材小屋/);
});

test('遊戲沒有這些介面、讀到的空位不是數字、溫泉格已經不在：不點，也不會出錯', async () => {
  const noInfo = boot({ tiles: {}, noOnsenApi: true, onsen: { q: 9 } });
  const noShed = boot({ tiles: {}, noShedApi: true, onsen: { q: 9 } });
  const nan = boot({ tiles: {}, onsen: { q: 9, room: NaN } });
  const gone = boot({ tiles: {}, onsen: { q: 9 } });
  gone.world.S.maps[0].tiles['4,4'] = { t: 'deco', id: 'oak' };
  const empty = boot({ tiles: {}, onsen: { q: 9, cells: [] } });
  for (const ctx of [noInfo, noShed, nan, gone, empty]) {
    await run(ctx, 4);
    assert.deepEqual(taps(ctx), []);
    assert.equal(ctx.t.enabled, true);
  }
});

test('「收硫磺」按不下去、按了沒收到：不算成功，選單收掉，隔越來越久才再試', async () => {
  for (const o of [{ sulfurOff: true }, { sulfurBroken: true }]) {
    const ctx = boot(Object.assign({ tiles: {}, onsen: { q: 9 } }, o));
    await run(ctx, 20);
    assert.equal(ctx.t.stats.sulfur, 0);
    assert.equal(popOpen(ctx), false);
    assert.ok(ctx.world.acts.length >= 1 && ctx.world.acts.length <= 4, '點了 ' + ctx.world.acts.length + ' 次');
  }
});

test('溫泉格邊上有沿邊柵欄：先選「那一格的東西」，再按「收硫磺」', async () => {
  const ctx = boot({ tiles: {}, onsen: { q: 9 }, edgeFence: ['4,4'] });
  await run(ctx, 6);
  assert.equal(ctx.world.sulfur, 9);
  assert.equal(popOpen(ctx), false);
});

test('排好之後、點之前小屋滿了：不點', async () => {
  const ctx = boot({ sel: { tool: 'hand' }, tiles: {}, shards: [{ k: '0,0' }], onsen: { q: 9 } });
  ctx.world.afterAct = () => { ctx.world.onsen.room = 0; };
  await run(ctx, 1);
  assert.deepEqual(taps(ctx), ['0,0']);
});

test('溫泉在別座島：全島輪流會過去收，不會在這座島點；只做這座時不動', async () => {
  const mk = (islandMode) => boot({ tiles: {}, maps: [{ tiles: {} }], onsen: { mi: 1, q: 9 } }, { flags: { islandMode } });
  const all = mk('all');
  await run(all, 20);
  assert.equal(all.world.sulfur, 9);
  assert.deepEqual(all.world.acts.map((a) => a.cur), [1]);
  const cur = mk('current');
  await run(cur, 20);
  assert.deepEqual(taps(cur), []);
});

test('這座島同座標也有一格沒連著噴氣孔的溫泉：硫磺在別座島，這裡不點、也不寫原因', async () => {
  const ctx = boot({ tiles: { '4,4': { t: 'deco', id: 'onsen' } }, maps: [{ tiles: {} }], onsen: { mi: 1, q: 9 } }, { flags: { islandMode: 'current' } });
  await run(ctx, 5);
  assert.deepEqual(taps(ctx), []);
  assert.doesNotMatch(ctx.t.status, /硫磺/);
});
