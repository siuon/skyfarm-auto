'use strict';
// 匯入鐵軌規劃（使用者 2027-01-01）：先列出預計花費，按「開始排設」才照著鋪。
// 重點：外來檔案只收固定格式、不符就整份不做、絕不拆別的東西、花費不超過預覽、車停著也收得了、停掉可以接著做、不和自動功能搶工具。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, soil } = require('../helpers/boot');
const { attachRail } = require('../helpers/fake-rail');

const DIR = { 1: [0, -1], 2: [1, 0], 4: [0, 1], 8: [-1, 0] };
// 折線（一格一格）→ 軌道接法
function net(lines) {
  const cm = {};
  for (const l of lines) l.forEach((k, i) => {
    cm[k] = cm[k] || 0;
    if (!i) return;
    const [x, y] = k.split(',').map(Number), [u, v] = l[i - 1].split(',').map(Number);
    const b = Number(Object.keys(DIR).find((d) => DIR[d][0] === u - x && DIR[d][1] === v - y));
    cm[k] |= b;
    cm[l[i - 1]] |= { 1: 4, 2: 8, 4: 1, 8: 2 }[b];
  });
  return cm;
}
const OLD = net([['4,2', '4,3', '3,3', '2,3']]);
const NEW = net([['4,2', '4,3', '4,4', '4,5'], ['4,4', '5,4', '6,4', '7,4']]);
// 新規劃：門口 4,2、通行板 4,3、待命站 4,5、採集點 8,4
function plan(over = {}) {
  const rails = {};
  for (const k of Object.keys(NEW)) rails[k] = [NEW[k], { '4,2': 'd', '4,3': 'x', '4,5': 's' }[k] || ''];
  return Object.assign({ format: 'skyfarm-rail-plan/1', island: 1, shed: [4, 0, 'y'], rails, points: ['8,4'] }, over);
}
function island(o = {}, railOpts = {}, cfg = {}) {
  const shed = { t: 'building', id: 'material_shed', rx: 4, ry: 0 };
  const tiles = { '4,0': shed, '5,0': shed, '4,1': shed, '5,1': shed, '0,3': { t: 'terrain', kind: 'forest', g: 'f' }, '9,4': { t: 'terrain', kind: 'mine', g: 'm' }, '1,3': { t: 'cp247', g: 'f', n: 1 }, '5,4': { t: 'weed' } };
  Object.keys(OLD).forEach((k, i) => { tiles[k] = { t: 'deco', id: 'rail', cm: OLD[k], sq: i + 1, ...(k === '4,2' ? { sj251: 1 } : {}) }; });
  const ctx = boot(Object.assign({ tiles: Object.assign(tiles, o.tiles), coins: 5000 }, o.world), Object.assign({ enable: false }, cfg));
  const { S } = ctx.world;
  S.maps[0].blocks = [[0, 0]];
  S.mats243 = { 0: { stone: 0 } };
  S.rail246 = { 0: { tr: {} } };
  ctx.W = attachRail(ctx, railOpts);
  return ctx;
}
const tiles = (ctx) => ctx.world.S.maps[0].tiles;
const ui = (ctx) => {
  if (!ctx.t.settingsPanel) ctx.env.key('KeyG');
  const p = ctx.t.settingsPanel;
  const btn = (t) => p.findAll((e) => e.tagName === 'BUTTON' && e.textContent === t && e.style.display !== 'none')[0];
  return { p, btn, file: p.findAll((e) => e.type === 'file')[0], text: ctx.t.railMsg };
};
// 從設定視窗選檔案
async function pick(ctx, what, size) {
  const text = typeof what === 'string' ? what : JSON.stringify(what);
  const u = ui(ctx);
  u.file.files = [{ size: size ?? text.length, text: async () => text }];
  u.file.dispatch('change');
  await ctx.clock.advance(1);
  return ctx.t.railMsg;
}
async function finish(ctx, sec = 200) {
  for (let i = 0; i < sec * 10 && ctx.t.railJob; i++) await ctx.clock.advance(100);
  assert.equal(ctx.t.railJob, null, '排設一直沒結束：' + ctx.t.railMsg);
  return ctx.t.railMsg;
}
// 走到條件成立；60 秒（假時間）還沒成立或排設已經結束就失敗，不會轉不停
async function until(ctx, ok) {
  for (let i = 0; i < 3000; i++) {
    if (ok()) return;
    assert.ok(ctx.t.railJob, '排設提早結束：' + ctx.t.railMsg);
    await ctx.clock.advance(20);
  }
  assert.fail('等不到：' + ctx.t.railMsg);
}
const start = (ctx) => ui(ctx).btn('開始排設').click();
async function run(ctx, p = plan()) {
  await pick(ctx, p);
  assert.ok(ui(ctx).btn('開始排設'), '預覽沒過：' + ctx.t.railMsg);
  start(ctx);
  return finish(ctx);
}
// 放到第 n 個的時候發生別的事
async function runAnd(ctx, n, fn) {
  await pick(ctx, plan());
  start(ctx);
  await until(ctx, () => ctx.W.placed.length >= n);
  fn();
  return finish(ctx);
}
function assertDone(ctx, p = plan()) {
  const T = tiles(ctx), got = {};
  for (const k in T) if (T[k] && T[k].id === 'rail') got[k] = [T[k].cm, (T[k].sj251 ? 'd' : '') + (T[k].st246 ? 's' : '') + (T[k].xp ? 'x' : '')];
  assert.deepEqual(got, p.rails);
  assert.deepEqual(Object.keys(T).filter((k) => T[k] && T[k].t === 'cp247').sort(), p.points.slice().sort());
}

// ───── 檔案檢查 ─────

const BAD = {
  '不是 JSON': '<img src=x onerror=alert(1)>',
  '是 null': 'null',
  '格式標記不對': plan({ format: 'x' }),
  '匯出的地圖': { format: 'skyfarm-map/1' },
  '島的編號不是整數': plan({ island: '1' }),
  '島的編號太大': plan({ island: 100 }),
  '小屋位置是文字': plan({ shed: ['a', 0, 'y'] }),
  '小屋方向不對': plan({ shed: [4, 0, 'z'] }),
  '小屋資料太長': plan({ shed: [4, 0, 'y', 1] }),
  '沒有軌道': plan({ rails: {} }),
  '軌道是陣列': plan({ rails: [] }),
  '座標怪異': plan({ rails: { '4,2"]': [0, ''] } }),
  '座標前面補 0': plan({ rails: { '04,2': [0, ''] } }),
  '接法超出範圍': plan({ rails: { '4,2': [16, ''] } }),
  '接法是負的': plan({ rails: { '4,2': [-1, ''] } }),
  '接法不是整數': plan({ rails: { '4,2': ['5', ''] } }),
  '旗標不認得': plan({ rails: { '4,2': [0, 'z'] } }),
  '接到空的格子': plan({ rails: { '4,2': [4, ''] } }),
  '接法只有一邊': plan({ rails: { '4,2': [4, ''], '4,3': [0, ''] } }),
  '彎道放通行板': plan({ rails: { '4,2': [4, ''], '4,3': [1, 'x'] } }),
  '通行板和待命站同一格': plan({ rails: { '4,2': [4, ''], '4,3': [5, 'sx'], '4,4': [1, ''] } }),
  '採集點不是陣列': plan({ points: '8,4' }),
  '採集點座標怪異': plan({ points: ['8,4;'] }),
  '採集點重複': plan({ points: ['8,4', '8,4'] }),
  '採集點和軌道同一格': plan({ points: ['4,5'] }),
  '採集點太多': plan({ points: Array.from({ length: 101 }, (_, i) => i + ',50') }),
};
for (const [name, file] of Object.entries(BAD)) {
  test('檔案不收：' + name, async () => {
    const ctx = island();
    const before = JSON.stringify(tiles(ctx));
    const msg = await pick(ctx, file);
    assert.match(msg, /^這份檔案不能用：/);
    assert.ok(!msg.includes('onerror'), '檔案裡的文字不可以顯示出來');
    assert.ok(!ui(ctx).btn('開始排設'));
    assert.equal(JSON.stringify(tiles(ctx)), before);
  });
}

test('檔案太大：不讀內容就拒絕；讀不到檔案也只寫訊息', async () => {
  const ctx = island();
  assert.match(await pick(ctx, plan(), 5e6), /檔案太大/);
  assert.match(await pick(ctx, ' '.repeat(300001)), /檔案太大/);
  const u = ui(ctx);
  u.file.files = [{ size: 10, text: async () => { throw new Error('x'); } }];
  u.file.dispatch('change');
  await ctx.clock.advance(1);
  assert.match(ctx.t.railMsg, /不能用/);
  u.file.files = [];
  u.file.dispatch('change'); // 按了取消
});

test('軌道格數太多：拒絕', () => {
  const ctx = island();
  const rails = {};
  for (let i = 0; i < 2001; i++) rails[(i % 100) + ',' + Math.floor(i / 100)] = [0, ''];
  assert.match(ctx.t.parsePlan(JSON.stringify(plan({ rails, points: [] }))).error, /格數/);
});

// ───── 預覽 ─────

test('預覽：列出每一種要放幾個、買幾個、多少金幣；倉庫現有的和收回來的先抵；沒按開始什麼都不動', async () => {
  const ctx = island();
  const before = JSON.stringify(ctx.world.S);
  const msg = await pick(ctx, plan());
  // 要鋪 5 格（4,4 4,5 5,4 6,4 7,4），收回 2 格（3,3 2,3）→ 買 3 格 × 40
  assert.match(msg, /^預計花費 340 金幣（現在有 5,000，做完剩 4,660）/);
  assert.match(msg, /軌道：放 5 個，要買 3 個，120 金幣\n/);
  assert.match(msg, /待命站：放 1 個，要買 1 個，200 金幣/);
  assert.match(msg, /通行板：放 1 個，要買 1 個，20 金幣/);
  assert.match(msg, /採集點：放 1 個，要買 0 個，0 金幣/);
  assert.match(msg, /收回軌道 2 格、採集點 1 個；留著的軌道改接法 0 處/);
  await ctx.clock.advance(5000);
  assert.equal(JSON.stringify(ctx.world.S), before);
  assert.equal(ctx.W.taps.length, 0);
});

test('預覽：有石材的格子 30 金幣，石材不夠的 40；倉庫的待命站、通行板、軌道不用錢', async () => {
  const ctx = island();
  ctx.world.S.mats243[0].stone = 2;
  assert.match(await pick(ctx, plan()), /買 3 個，100 金幣＋石材 2/);
  Object.assign(ctx.world.S.buildStore, { rail: 1, rail_station: 1, rail_cross: 3 });
  const msg = await pick(ctx, plan());
  assert.match(msg, /^預計花費 60 金幣/);
});

test('預覽：地圖上搬走的待命站、通行板可以再用，不重複算錢', async () => {
  const ctx = island();
  tiles(ctx)['2,3'].st246 = 1;
  assert.match(await pick(ctx, plan()), /待命站：放 1 個，要買 0 個，0 金幣/);
  assert.match(await (start(ctx), finish(ctx)), /完成/);
  assertDone(ctx);
});

test('預覽：金幣不夠、等級不夠、已經一樣，都不給開始', async () => {
  const ctx = island({ world: { coins: 339 } });
  assert.match(await pick(ctx, plan()), /金幣不夠/);
  assert.ok(!ui(ctx).btn('開始排設'));
  ctx.world.S.player.coins = 340;
  await pick(ctx, plan());
  assert.ok(ui(ctx).btn('開始排設'));
  ctx.world.S.player.level = 2;
  assert.match(await pick(ctx, plan()), /等級還不能放：軌道（Lv 3）/);
  assert.ok(!ui(ctx).btn('開始排設'));
  ctx.world.S.player.level = 5;
  await pick(ctx, plan());
  start(ctx);
  await finish(ctx);
  assert.match(await pick(ctx, plan()), /已經和規劃一樣/);
  assert.ok(!ui(ctx).btn('開始排設'));
});

test('預覽：別座島、小屋搬過或轉向、沒有小屋都不給做', async () => {
  const ctx = island();
  assert.match(await pick(ctx, plan({ island: 2 })), /第 2 座島/);
  assert.match(await pick(ctx, plan({ shed: [3, 0, 'y'] })), /建材小屋/);
  assert.match(await pick(ctx, plan({ shed: [4, 1, 'y'] })), /建材小屋/);
  assert.match(await pick(ctx, plan({ shed: [4, 0, 'x'] })), /建材小屋/);
  for (const k of ['4,0', '5,0', '4,1', '5,1']) delete tiles(ctx)[k];
  assert.match(await pick(ctx, plan()), /建材小屋/);
  assert.ok(!ui(ctx).btn('開始排設'));
});

test('路上有別的東西（田、裝飾、作物）：整份不做，絕不拆', async () => {
  for (const T of [soil(), { t: 'deco', id: 'maple' }, { t: 'building', id: 'well' }, { t: 'terrain', kind: 'river', g: 'r' }]) {
    const ctx = island({ tiles: { '6,4': T } });
    assert.match(await pick(ctx, plan()), /有別的東西，輔助不會拆：（6,4）/);
    assert.ok(!ui(ctx).btn('開始排設'));
    const c2 = island({ tiles: { '8,4': T } });
    assert.match(await pick(c2, plan()), /有別的東西，輔助不會拆：（8,4）/);
  }
});

test('格子不在島上、採集點旁邊沒有地形（或只有河）：不做', async () => {
  const ctx = island();
  ctx.world.S.maps[0].blocks = [[1, 0]];
  assert.match(await pick(ctx, plan({ points: ['1,3'] })), /不在這座島上：（4,4）（4,5）（5,4）…共 5 格/);
  assert.match(await pick(ctx, plan()), /不在這座島上/);
  const c2 = island();
  delete tiles(c2)['9,4'];
  assert.match(await pick(c2, plan()), /採集點（8,4）旁邊已經沒有地形/);
  tiles(c2)['9,4'] = { t: 'terrain', kind: 'river', g: 'r' };
  assert.match(await pick(c2, plan()), /採集點（8,4）旁邊已經沒有地形/);
});

test('橋或傳送門上的軌道規劃沒留著、傳送門要接兩邊：不做', async () => {
  for (const extra of [{ br247: 1 }, { pt269: { s: 'arch' } }]) {
    const ctx = island();
    Object.assign(tiles(ctx)['2,3'], extra);
    assert.match(await pick(ctx, plan()), /橋或傳送門上的軌道不能動，規劃沒有留著：（2,3）/);
    assert.ok(!ui(ctx).btn('開始排設'));
  }
  const ctx = island();
  tiles(ctx)['4,3'].pt269 = { s: 'arch' };
  assert.match(await pick(ctx, plan()), /傳送門/);
});

test('預覽會說明：收回的軌道上有柵欄、路燈；要拆的格子現在停著車', async () => {
  const ctx = island();
  Object.assign(tiles(ctx)['3,3'], { fen: 1, lamp247: 2 });
  ctx.world.S.rail246[0].tr = { 'mine:a': { cells: ['2,3', '3,3'], st: 'park' } };
  const msg = await pick(ctx, plan());
  assert.match(msg, /柵欄 1、小路燈 1/);
  assert.match(msg, /有 2 格現在停著車/);
});

// ───── 排設 ─────

test('照規劃做完：軌道接法、門口、待命站、通行板、採集點全對，實際花費等於預覽', async () => {
  const ctx = island();
  const msg = await run(ctx);
  assert.match(msg, /鐵軌排設完成.*花了 340 金幣/);
  assertDone(ctx);
  assert.equal(ctx.world.S.player.coins, 5000 - 340);
  assert.equal(ctx.world.S.buildStore.rail, 0);
  assert.equal(ctx.world.S.sel.tool, 'hand'); // 手上不留軌道
  assert.equal(ctx.W.refused, 0, '小選單打開 350 毫秒內就按，遊戲不理');
  assert.ok(ctx.W.taps.every((t) => t.tool === 'build'), '只用「建設」工具點地圖');
  assert.ok(ctx.world.pop.hidden);
  assert.equal(ctx.t.railLine, '');
});

test('會走錯的接法（鋪的時候自動接到隔壁）也會改成規劃的樣子', async () => {
  const ctx = island();
  // 兩條並排、不相連的線
  const cm = net([['4,2', '4,3', '4,4', '4,5'], ['5,2', '5,3', '5,4', '5,5']]);
  const rails = {};
  for (const k of Object.keys(cm)) rails[k] = [cm[k], k === '4,2' || k === '5,2' ? 'd' : ''];
  const p = plan({ rails, points: [] });
  assert.match(await run(ctx, p), /完成/);
  assertDone(ctx, p);
  // 遊戲第一次問「要不要接上旁邊的」就按「不接」，之後整批都不再問
  assert.equal(ctx.W.log.filter((s) => s.includes('data-j246')).join(), '[data-j246="0"]');
});

test('門口不要接進小屋、多出來的待命站與通行板：改掉並收回倉庫', async () => {
  const ctx = island();
  tiles(ctx)['2,3'].st246 = 1;
  tiles(ctx)['3,3'].xp = 1;
  const rails = {};
  for (const k of Object.keys(OLD)) rails[k] = [OLD[k], ''];
  const p = plan({ rails, points: ['1,3'] });
  assert.match(await pick(ctx, p), /^預計花費 0 金幣/);
  start(ctx);
  assert.match(await finish(ctx), /完成/);
  assertDone(ctx, p);
  assert.equal(ctx.world.S.buildStore.rail_station, 1);
  assert.equal(ctx.world.S.buildStore.rail_cross, 1);
});

test('車停在要收的軌道上：斷開讓車回小屋再收，不去點有車的「收回」', async () => {
  const ctx = island();
  const TR = { key: 'mine:a', cells: ['2,3', '3,3'], st: 'park', load: { stone: 5 } };
  ctx.world.S.rail246[0].tr = { 'mine:a': TR };
  assert.match(await run(ctx), /完成/);
  assertDone(ctx);
  assert.equal(ctx.W.carOn, undefined);
  assert.equal(TR.st, 'yard');
  assert.deepEqual(TR.load, { stone: 5 });
});

test('車頭單獨出去、下一格已經訂走、運輸列車停著的格子也算有車', async () => {
  const ctx = island();
  const S = ctx.world.S;
  const busy = async () => /有 (\d) 格現在停著車/.exec(await pick(ctx, plan()));
  S.rail246[0].tr = { a: { cells: [], sl: { cells: ['2,3'], rsv: '3,3' } } };
  assert.equal((await busy())[1], '2');
  S.rail246[0].tr = { a: { cells: ['2,3'], rsv: '3,3' } };
  assert.equal((await busy())[1], '2');
  S.rail246[0].tr = {};
});

test('島與島的運輸列車停在要收的軌道上：先不給做，寫出是哪一格；別座島的不管；做到一半才開來就等它走、不去斷開', async () => {
  const ctx = island();
  const S = ctx.world.S;
  S.tr269 = { 0: { at: 0, mv: { cells: ['2,3'], rsv: '3,3' } } };
  assert.match(await pick(ctx, plan()), /運輸列車現在停在要收回的軌道上：（3,3）（2,3）|運輸列車現在停在要收回的軌道上：（2,3）（3,3）/);
  assert.ok(!ui(ctx).btn('開始排設'));
  S.tr269 = { 1: { at: 1, mv: { cells: ['2,3', '3,3'] } } };
  assert.match(await pick(ctx, plan()), /^預計花費/);
  S.tr269 = {};
  await pick(ctx, plan());
  start(ctx);
  S.tr269 = { 0: { at: 0, mv: { cells: ['2,3', '3,3'] } } };
  await ctx.clock.advance(20000);
  assert.match(ctx.t.railMsg, /等車離開/);
  assert.equal(tiles(ctx)['2,3'].cm, 2);
  assert.equal(ctx.W.carOn, undefined);
  S.tr269 = {};
  assert.match(await finish(ctx), /完成/);
  assertDone(ctx);
});

test('機器人搭在要收的軌道上（遊戲不給收）：先收別格，等一下再回來收；一直不走就停', async () => {
  let riding = true;
  const ctx = island({}, { rider: (k) => riding && k === '3,3' });
  await pick(ctx, plan());
  start(ctx);
  await ctx.clock.advance(15000);
  assert.ok(!tiles(ctx)['2,3'], '別格先收掉了');
  assert.ok(tiles(ctx)['3,3']);
  assert.ok(ctx.W.riderOn >= 2 && ctx.W.riderOn <= 6, '隔幾秒才再試：' + ctx.W.riderOn);
  riding = false;
  assert.match(await finish(ctx), /完成/);
  assertDone(ctx);
  const c2 = island({}, { rider: (k) => k === '3,3' });
  assert.match(await run(c2), /沒做完：車或機器人一直停在（3,3）/);
  assert.equal(c2.world.S.player.coins, 5000);
});

test('每一格各等一陣子、加起來超過 2 分鐘：有進展就繼續等，不會誤判成車不走', async () => {
  let t0;
  const ctx = island({}, { rider: (k) => ctx.clock.now - t0 < { '3,3': 80000, '2,3': 160000 }[k] });
  t0 = ctx.clock.now;
  assert.match(await run(ctx), /完成/);
  assert.ok(ctx.clock.now - t0 > 150000);
  assertDone(ctx);
});

test('採集點要花錢買：照預覽扣 150', async () => {
  const ctx = island({ tiles: { '9,7': { t: 'terrain', kind: 'mound', g: 'd' } } });
  const p = plan({ points: ['8,4', '8,7'] });
  assert.match(await pick(ctx, p), /^預計花費 490 [^]*採集點：放 2 個，要買 1 個，150 金幣/);
  start(ctx);
  assert.match(await finish(ctx), /完成.*花了 490/);
  assertDone(ctx, p);
});

test('車一直不走：等 2 分鐘就停下來說明，沒有多花錢', async () => {
  const ctx = island({}, { stuckTrain: true });
  ctx.world.S.rail246[0].tr = { a: { cells: ['3,3'], st: 'park' } };
  const t0 = ctx.clock.now;
  const msg = await run(ctx);
  assert.match(msg, /沒做完：車或機器人一直停在（3,3）/);
  assert.ok(ctx.clock.now - t0 > 110000);
  assert.equal(ctx.world.S.player.coins, 5000);
});

test('按「停止」馬上停；再匯入同一份就接著做，總花費不變', async () => {
  const ctx = island();
  await pick(ctx, plan());
  start(ctx);
  await until(ctx, () => ctx.W.placed.length >= 3);
  assert.match(ctx.t.railLine, /還有 \d+ 步/);
  ui(ctx).btn('停止').click();
  assert.match(await finish(ctx), /已停止。這次花了 \d+ 金幣。再匯入/);
  const n = ctx.W.taps.length;
  await ctx.clock.advance(5000);
  assert.equal(ctx.W.taps.length, n);
  assert.match(await run(ctx), /完成/);
  assertDone(ctx);
  assert.equal(ctx.world.S.player.coins, 5000 - 340);
});

test('按「取消」：預覽收起來，不能再開始', async () => {
  const ctx = island();
  await pick(ctx, plan());
  ui(ctx).btn('取消').click();
  assert.equal(ctx.t.railMsg, '');
  assert.ok(!ui(ctx).btn('開始排設') && !ui(ctx).btn('取消'));
});

test('預覽之後地圖變了、變貴了：按開始只重新給看，不動工；再按才做', async () => {
  const ctx = island();
  await pick(ctx, plan());
  ctx.world.S.maps[0].tiles['3,3'] = undefined; // 可以收回來用的少一格
  start(ctx);
  assert.match(ctx.t.railMsg, /^剛才之後有變動[^]*預計花費 380 金幣/);
  await ctx.clock.advance(3000);
  assert.equal(ctx.W.taps.length, 0);
  ctx.world.S.maps[0].tiles['6,4'] = soil();
  start(ctx);
  assert.match(ctx.t.railMsg, /有別的東西/);
  assert.ok(!ui(ctx).btn('開始排設'));
  assert.equal(ctx.t.railJob, null);
});

test('遊戲扣的金幣比單價多：馬上停', async () => {
  const ctx = island({}, { surcharge: 1 });
  const msg = await run(ctx);
  assert.match(msg, /扣的金幣比預計多/);
  assert.equal(ctx.W.placed.filter((p) => p[0] === 'rail').length, 3); // 前 2 格用收回來的，第 3 格才要錢
});

test('會超過預覽的總額（做到一半倉庫的軌道被用掉）：停在總額以內', async () => {
  const ctx = island();
  const msg = await runAnd(ctx, 1, () => { ctx.world.S.buildStore.rail = 0; });
  assert.match(msg, /超過預計的 340 金幣/);
  assert.ok(5000 - ctx.world.S.player.coins <= 340);
});

test('做到一半金幣被花掉、不夠買下一格：停下來', async () => {
  const ctx = island();
  assert.match(await runAnd(ctx, 2, () => { ctx.world.S.player.coins = 10; }), /金幣不夠了/);
  assert.equal(ctx.world.S.player.coins, 10);
});

test('遊戲跳出購買確認：名稱和價格都對才按確定；不對就取消並停下來', async () => {
  const ok = island({}, { ask: (id, cost, go) => ok.world.askBuy(id === 'rail' ? '軌道' : { rail_station: '待命站', rail_cross: '通行板' }[id], cost, go) });
  assert.match(await run(ok), /完成.*花了 340 金幣/);
  assert.equal(ok.world.askShown, 5);
  assertDone(ok);
  const bad = island({}, { ask: (id, cost, go) => bad.world.askBuy('噴泉', cost, go) });
  assert.match(await run(bad), /沒做完：購買確認視窗買的東西和預期不同/);
  assert.equal(bad.world.S.player.coins, 5000);
});

test('遊戲不讓做的格子：試 3 次就停，說是哪一格', async () => {
  const ctx = island({}, { linkBroken: true });
  const msg = await run(ctx);
  assert.match(msg, /沒做完：（\d+,\d+）這一格遊戲不讓我改/);
  assert.equal(ctx.W.log.filter((s) => s.includes('r246="link') || s.includes('r246="cut')).length, 3);
});

test('切到別座島：停下來，不在別座島上動任何東西', async () => {
  const ctx = island({ world: { maps: [{ tiles: { '4,4': soil() } }] } });
  await pick(ctx, plan());
  start(ctx);
  await until(ctx, () => ctx.W.placed.length >= 2);
  ctx.world.S.cur = 1;
  const n = ctx.W.taps.length;
  assert.match(await finish(ctx), /切到別座島/);
  assert.equal(ctx.W.taps.length, n);
});

test('玩家開視窗、拿起東西、開選單：先等著，關掉就繼續做完', async () => {
  const ctx = island();
  await pick(ctx, plan());
  start(ctx);
  const holds = [
    [() => { ctx.world.modal.hidden = false; }, () => { ctx.world.modal.hidden = true; }, /有視窗開啟/],
    [() => { ctx.world.RT.mv = {}; }, () => { ctx.world.RT.mv = null; }, /搬移/],
    [() => { ctx.world.setExpand(true); }, () => { ctx.world.setExpand(false); }, /擴地模式/],
    [() => { ctx.world.askBuy('別的東西', 5, () => {}); }, () => { ctx.world.askNo.click(); }, /確認視窗/],
    [() => { ctx.world.pop.hidden = false; }, () => { ctx.world.pop.hidden = true; }, /有選單/],
    [() => { ctx.world.RT.fac270 = 1; }, () => { ctx.world.RT.fac270 = null; }, /農場畫面/],
    [() => { ctx.doc.body.classList.add('ui-hide'); }, () => { ctx.doc.body.classList.remove('ui-hide'); }, /被隱藏/],
  ];
  for (const [on, off, why] of holds) {
    const before = ctx.W.placed.length;
    await until(ctx, () => ctx.W.placed.length > before);
    on();
    await ctx.clock.advance(1500);
    assert.match(ctx.t.railMsg, why);
    const n = ctx.W.taps.length, c = ctx.world.S.player.coins;
    await ctx.clock.advance(20000);
    assert.equal(ctx.W.taps.length, n);
    assert.equal(ctx.world.S.player.coins, c);
    off();
  }
  assert.match(await finish(ctx), /完成/);
  assertDone(ctx);
});

test('按小選單前的等待中玩家拿起東西：收掉我們開的選單、先等，放下後接著做完（不當成錯誤）', async () => {
  const ctx = island();
  await pick(ctx, plan());
  start(ctx);
  await until(ctx, () => ctx.W.menus.length > 0 && !ctx.world.pop.hidden);
  ctx.world.RT.mv = {};
  await ctx.clock.advance(3000);
  assert.ok(ctx.world.pop.hidden);
  assert.match(ctx.t.railMsg, /搬移/);
  ctx.world.RT.mv = null;
  assert.match(await finish(ctx), /完成/);
  assertDone(ctx);
});

test('預覽等玩家決定時：自動功能先暫停（不種田、不切島）；按取消或關掉視窗就繼續，而且不能再開始', async () => {
  const ctx = island({ tiles: { '0,9': soil() } }, {}, { enable: true, timer: true });
  for (const leave of [() => ui(ctx).btn('取消').click(), () => ctx.t.closeSettingsPanel()]) {
    await pick(ctx, plan());
    await ctx.clock.advance(1000);
    ctx.W.taps.length = 0;
    const seed = ctx.world.toolBtn.seed.clicks;
    ctx.world.S.sel.tool = 'hand';
    await ctx.clock.advance(5000);
    assert.equal(ctx.W.taps.length, 0);
    assert.equal(ctx.world.toolBtn.seed.clicks, seed);
    assert.match(ctx.t.status, /開始排設.*暫停中/);
    leave();
    await ctx.clock.advance(5000);
    assert.ok(ctx.W.taps.length > 0);
    assert.ok(!ui(ctx).btn('開始排設'));
    assert.equal(ctx.t.railMsg, '');
  }
});

test('自動功能開著：排設時不會搶著切工具、種田，做完才繼續', async () => {
  const ctx = island({ tiles: { '0,9': soil() } }, {}, { enable: true, timer: true });
  await ctx.clock.advance(3000);
  await pick(ctx, plan());
  ctx.W.taps.length = 0;
  start(ctx);
  await until(ctx, () => ctx.W.placed.length > 0);
  const seed = ctx.world.toolBtn.seed.clicks, hand = ctx.world.toolBtn.hand.clicks;
  assert.match(await finish(ctx), /完成/);
  assert.equal(ctx.world.toolBtn.seed.clicks, seed, '排設中不可以去拿播種工具');
  assert.ok(ctx.world.toolBtn.hand.clicks <= hand + 1, '最後才換回收成工具');
  assert.ok(ctx.W.taps.filter((t) => t.k !== '0,9').every((t) => t.tool === 'build'));
  const i = ctx.W.taps.findIndex((t) => t.tool !== 'build');
  assert.ok(i === -1 || ctx.W.taps.slice(i).every((t) => t.tool !== 'build'), '排設中間夾了自動功能的動作');
  assertDone(ctx);
  ctx.W.taps.length = 0;
  await ctx.clock.advance(5000);
  assert.ok(ctx.W.taps.length > 0, '排設完自動功能要繼續');
});

test('排設中：不能再匯入或再按一次；視窗關掉再打開還看得到進度和「停止」', async () => {
  const ctx = island();
  await pick(ctx, plan());
  const go = ui(ctx).btn('開始排設');
  go.click();
  go.click();
  await ctx.clock.advance(1000);
  const job = ctx.t.railJob;
  const msg = await pick(ctx, 'junk');
  assert.match(msg, /排設鐵軌/);
  ctx.t.closeSettingsPanel();
  await ctx.clock.advance(1000);
  assert.equal(ctx.t.railJob, job);
  assert.ok(ui(ctx).btn('停止'));
  assert.ok(!ui(ctx).btn('開始排設'));
  assert.match(await finish(ctx), /完成/);
  assert.equal(ctx.world.S.player.coins, 5000 - 340);
});

test('遊戲還沒載入：只寫訊息', async () => {
  const { load } = require('../helpers/harness');
  const env = load();
  const ctx = { env, t: env.t, clock: env.clock };
  assert.match(await pick(ctx, plan()), /還沒載入/);
});

test('匯出的地圖有傳送門、路燈標記（規劃時要避開）', () => {
  const ctx = island();
  Object.assign(tiles(ctx)['2,3'], { pt269: { s: 'arch', to: 1 }, lamp247: 2 });
  const x = JSON.parse(JSON.stringify(ctx.t.exportMap(ctx.t.game())));
  const d = x.tiles.find(([, c]) => c.split(' ').includes('2,3'))[0];
  assert.equal(d.portal, true);
  assert.equal(d.lamp247, 2);
});
