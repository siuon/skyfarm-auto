'use strict';
// 匯出畫面上這座島的地圖（使用者 2027-01-01：要把實際地圖給人規劃鐵軌）。
// 重點：規劃要用的資料齊全、白名單以外的（島名、金幣、倉庫、作物…）一律不外流、只讀不改、瀏覽器不給複製時還拿得到文字。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, soil } = require('../helpers/boot');
const { load } = require('../helpers/harness');

const plain = (x) => JSON.parse(JSON.stringify(x)); // 沙盒裡的物件原型不同，先轉成一般物件再比
const rail = (cm, extra = {}) => Object.assign({ t: 'deco', id: 'rail', cm, sq: 7 }, extra);
const shed = (extra = {}) => Object.assign({ t: 'building', id: 'material_shed', rx: 0, ry: 0 }, extra);

function island() {
  const ctx = boot({ tiles: {} }, { enable: false });
  const { S } = ctx.world;
  const M = S.maps[S.cur];
  M.name = '秘密的島名';
  M.blocks = [[0, 0], [1, 0]];
  M.glass = { '7,7': 1, '8,8': null };
  M.tiles = {
    '0,0': shed({ dir254: 'x' }), '1,0': shed({ dir254: 'x' }),
    '2,0': rail(2), '3,0': rail(10), '4,0': rail(10), '5,0': rail(8, { st246: 1, stop: 'yellow' }),
    '6,0': { t: 'cp247', g: 'm1', n: 1 },
    '7,0': { t: 'terrain', kind: 'mine', g: 'm1' },
    '0,5': { t: 'terrain', kind: 'forest', g: 'f1', r0: 100, r: 40 },
    '1,5': { t: 'terrain', kind: 'forest', g: 'f1', r0: 100, r: 0 },
    '9,9': soil({ crop: { id: 'wheat', prog: 5 } }),
    '9,8': { t: 'deco', id: 'sign', text: '玩家寫的字', note: 'secret' },
    '9,7': { t: 'deco', id: '玩家取的名字' },
    '9,6': null,
    'bad key': { t: 'deco', id: 'x' },
  };
  M.ter242 = { g: {
    m1: { kind: 'mine', vein: 'iron_ore', look: 'granite', front: '7,0', open: true, r0: 900, r: 321, cells: ['7,0'], core: { x0: 7, y0: 0, n: 3, memo: '備註' }, memo: '備註' },
    f1: { kind: 'forest', cells: ['0,5', '1,5'] },
    gone: null,
  } };
  S.rail246 = { [S.cur]: { yard: {}, tr: {
    'mine:mine1': { n: 3, st: 'park', lp: '5,0', cells: ['5,0', '4,0', '3,0'], blk: 0, load: { iron_ore: 12 } },
    'lumber:lumber1': { n: 2, st: 'solo', cells: [], sl: { cells: ['2,0'], blk: 12.4 } },
    '壞 鍵': { n: 1, cells: [] },
  } } };
  S.tr269 = { 1: { at: S.cur, sub: 'home', load: { farm: { wheat: 3 } }, mv: { cells: ['9,1', '9,2'] } }, 2: { at: S.cur + 1, mv: { cells: ['1,1'] } } };
  S.fleet = {
    mine: [{ id: 'mine1', tier: 2, on: true, batt: 5, home: S.cur + '|3,3|0' }, { id: 'mine2', tier: 0, on: true, home: (S.cur + 1) + '|3,3|0' }, { id: 'mine3', tier: 0 }],
    lumber: [{ id: 'lumber1', tier: 1, on: false, home: S.cur + '|4,4|0' }],
    water: [{ id: 'water1', tier: 1, home: S.cur + '|5,5|0' }],
  };
  return ctx;
}
const exported = (ctx) => plain(ctx.t.exportMap(ctx.t.game()));
const find = (x, cell) => x.tiles.filter(([, cells]) => cells.split(' ').includes(cell));

test('地圖：軌道接法、待命站、建物方向、採集點、地形、溫室都在；內容一樣的格子合併成一筆', () => {
  const ctx = island();
  const x = exported(ctx);
  assert.equal(x.format, 'skyfarm-map/1');
  assert.equal(x.helper, ctx.t.VERSION);
  assert.equal(x.level, ctx.world.S.player.level);
  assert.equal(x.island, ctx.world.S.cur + 1);
  assert.equal(x.islands, ctx.world.S.maps.length);
  assert.deepEqual(x.blocks, [[0, 0], [1, 0]]);
  assert.deepEqual(find(x, '0,0'), [[{ t: 'building', id: 'material_shed', rx: 0, ry: 0, dir254: 'x' }, '0,0 1,0']]);
  assert.deepEqual(find(x, '3,0'), [[{ t: 'deco', id: 'rail', cm: 10 }, '3,0 4,0']]);
  assert.deepEqual(find(x, '5,0'), [[{ t: 'deco', id: 'rail', cm: 8, st246: 1, stop: 'yellow' }, '5,0']]);
  assert.deepEqual(find(x, '6,0'), [[{ t: 'cp247', g: 'm1', n: 1 }, '6,0']]);
  assert.deepEqual(find(x, '0,5'), [[{ t: 'terrain', kind: 'forest', g: 'f1' }, '0,5']]);
  assert.deepEqual(find(x, '1,5'), [[{ t: 'terrain', kind: 'forest', g: 'f1', empty: true }, '1,5']], '採完的格子要看得出來');
  assert.equal(x.glass, '7,7');
  assert.deepEqual(x.terrain, {
    m1: { kind: 'mine', vein: 'iron_ore', look: 'granite', front: '7,0', open: true, r: 321, core: { x0: 7, y0: 0, n: 3 } },
    f1: { kind: 'forest' },
  });
  assert.deepEqual(find(x, '9,6'), [], '空的格子不輸出');
  assert.deepEqual(find(x, 'bad'), [], '不是座標的鍵不輸出');
});

test('列車、運輸列車、機器人：只放這座島的；車頭單獨出去時寫車頭的位置與等了幾秒', () => {
  const x = exported(island());
  assert.deepEqual(x.trains, [
    { key: 'mine:mine1', n: 3, st: 'park', lp: '5,0', cells: '5,0 4,0 3,0', wait: 0 },
    { key: 'lumber:lumber1', n: 2, st: 'solo', cells: '2,0', wait: 12 },
  ]);
  assert.deepEqual(x.transport, [{ sub: 'home', cells: '9,1 9,2' }]);
  assert.deepEqual(x.robots, [
    { kind: 'lumber', id: 'lumber1', tier: 1, on: false, home: '4,4' },
    { kind: 'mine', id: 'mine1', tier: 2, on: true, home: '3,3' },
  ]);
});

test('白名單以外的都不輸出：島名、玩家打的字、金幣、倉庫、作物、載貨、電量', () => {
  const ctx = island();
  const { S } = ctx.world;
  S.player.coins = 987654321;
  S.player.name = 'PlayerName';
  S.inv = { wheat: 4321 };
  const text = JSON.stringify(ctx.t.exportMap(ctx.t.game()));
  for (const bad of ['秘密的島名', '玩家', 'secret', '備註', '987654321', 'PlayerName', '4321', 'crop', 'wheat', 'load', 'batt', 'sq']) assert.ok(!text.includes(bad), '不該出現：' + bad);
  assert.ok(!/[^\x20-\x7e]/.test(text), '只有代號與數字，沒有任何中文或特殊字元');
});

test('只讀：匯出前後存檔一模一樣，也沒有點任何東西', () => {
  const ctx = island();
  const before = JSON.stringify(ctx.world.S);
  exported(ctx);
  assert.equal(JSON.stringify(ctx.world.S), before);
  assert.equal(ctx.world.acts.length, 0);
});

test('沒有軌道、地形、機器人資料的島（舊存檔）也能匯出', () => {
  const ctx = boot({ tiles: {} }, { enable: false });
  const { S } = ctx.world;
  for (const k of ['rail246', 'tr269', 'fleet']) delete S[k];
  const M = S.maps[S.cur];
  delete M.ter242; delete M.glass; delete M.blocks;
  const x = exported(ctx);
  assert.deepEqual([x.terrain, x.trains, x.transport, x.robots, x.blocks, x.glass], [{}, [], [], [], [], '']);
});

// ───── 設定視窗的按鈕 ─────

const open = (ctx) => { ctx.env.key('KeyG'); return ctx.t.settingsPanel; };
const button = (p) => p.findAll((e) => e.tagName === 'BUTTON' && e.textContent === '匯出這座島的地圖')[0];
const area = (p) => p.findAll((e) => e.tagName === 'TEXTAREA')[0];
const noteText = (p) => p.findAll((e) => e.style && e.style.color === '#ffd27a')[0].textContent;
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

test('按「匯出這座島的地圖」：複製到剪貼簿並寫出是第幾座島；框框不出現', async () => {
  const ctx = island();
  const p = open(ctx);
  button(p).click();
  await flush();
  assert.deepEqual(JSON.parse(ctx.env.clip.text), exported(ctx));
  assert.match(noteText(p), /^已複製第 1 座島的地圖（[12] KB），直接貼上就可以$/);
  assert.equal(area(p).style.display, 'none');
  assert.equal(area(p).value || '', '');
});

test('按下匯出：按鈕自己變綠寫「已複製」，4 秒後變回來；連按會重新計時', async () => {
  const ctx = island();
  const b = button(open(ctx));
  const idle = b.style.background;
  b.click();
  await flush();
  assert.equal(b.textContent, '✓ 已複製，可以貼上');
  assert.equal(b.style.background, '#2e8b3d');
  await ctx.clock.advance(3000);
  b.click();
  await flush();
  await ctx.clock.advance(3000);
  assert.equal(b.textContent, '✓ 已複製，可以貼上', '第二次按要重新算 4 秒');
  await ctx.clock.advance(1100);
  assert.equal(b.textContent, '匯出這座島的地圖');
  assert.equal(b.style.background, idle);
});

test('沒複製成功：按鈕變橘色、請玩家看上面的說明，也會變回來', async () => {
  const ctx = island();
  const b = button(open(ctx));
  ctx.env.clip.fail = true;
  b.click();
  await flush();
  assert.equal(b.textContent, '✗ 沒複製成功，看上面');
  assert.equal(b.style.background, '#b3541e');
  await ctx.clock.advance(4100);
  assert.equal(b.textContent, '匯出這座島的地圖');
});

test('瀏覽器不給複製：把文字放進框框並選取，讓玩家自己複製；之後複製成功就收起來', async () => {
  const ctx = island();
  const p = open(ctx);
  let selected = 0;
  area(p).select = () => { selected += 1; };
  ctx.env.clip.fail = true;
  const b = button(p);
  b.click();
  await flush();
  assert.match(noteText(p), /Ctrl\+C/);
  assert.equal(area(p).style.display, 'block');
  assert.equal(area(p).readOnly, true);
  assert.deepEqual(JSON.parse(area(p).value), exported(ctx));
  assert.equal(selected, 1);
  ctx.env.clip.fail = false;
  b.click();
  await flush();
  assert.equal(area(p).style.display, 'none');
  assert.equal(area(p).value, '');
});

test('沒有剪貼簿功能的瀏覽器：同樣改用框框', async () => {
  const ctx = boot({ tiles: {} }, { enable: false, loadOpts: { noClipboard: true } });
  const p = open(ctx);
  button(p).click();
  await flush();
  assert.equal(area(p).style.display, 'block');
  assert.equal(JSON.parse(area(p).value).format, 'skyfarm-map/1');
});

test('遊戲還沒載入：只寫訊息，不複製也不出現框框', async () => {
  const env = load();
  env.key('KeyG');
  const p = env.t.settingsPanel;
  button(p).click();
  await flush();
  assert.match(noteText(p), /還沒載入/);
  assert.equal(env.clip.text, null);
  assert.equal(area(p).style.display, 'none');
});

test('存檔格式怪異導致匯出失敗：寫訊息、不丟錯、不複製', async () => {
  const ctx = island();
  ctx.world.S.maps[ctx.world.S.cur].blocks = [null];
  const p = open(ctx);
  button(p).click();
  await flush();
  assert.match(noteText(p), /匯出失敗/);
  assert.equal(ctx.env.clip.text, null);
});

test('複製完成前視窗就關了：不去動已經關掉的視窗', async () => {
  const ctx = island();
  const p = open(ctx);
  button(p).click();
  const before = noteText(p);
  ctx.t.closeSettingsPanel();
  await flush();
  assert.equal(noteText(p), before);
  assert.ok(ctx.env.clip.text);
});
