'use strict';
// 玩家手上拿著東西、正在多選時整個暫停（遊戲 2.77 新增「多選溫泉」時發現；隔離副本實測：
// 多選溫泉時輔助一直空點，拿著水底燈時輔助去收魚會把燈裝進那個魚池，其他搬移一切換工具就被取消）。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, step } = require('../helpers/boot');

const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const farm = () => boot({ sel: { tool: 'move' }, tiles: { '2,2': { t: 'weed' }, '3,2': { t: 'weed' } } });

const CASES = [
  ['osel277', /多選溫泉池，暫停中.*取消/], ['psel62', /多選魚池，暫停中.*取消/], ['gsel55', /多選溫室，暫停中.*取消/],
  ['plmv56', /水底燈，暫停中.*點原本那格取消/], ['ghmv53', /生長燈，暫停中.*點原本那格取消/],
  ['gmv', /搬移溫室，暫停中/], ['mv246', /搬移軌道，暫停中/], ['mv247', /搬移採集點，暫停中/], ['mv254', /搬移柵欄，暫停中/],
  ['padMove', /搬移垃圾車停車場，暫停中/], ['mv', /搬移物件，暫停中/],
  ['rc272g', /回憶你離開的這段時間，暫停中/], // 演回憶時農場還在快轉（隔離副本實測 v0.39.0 會躲在蓋板後面收成、播種）
  ['fw278', /放煙火，暫停中.*放完/], // 遊戲 2.78：鏡頭對著煙火，切島、開倉庫會打斷
];
for (const [key, re] of CASES) {
  test('RT.' + key + '：不點格子、不切工具、寫出原因；放下之後照常做', async () => {
    const ctx = farm();
    ctx.world.RT[key] = key === 'padMove' ? true : { mi: 0, k: '9,9' };
    await run(ctx, 4);
    assert.equal(ctx.world.acts.length, 0);
    assert.equal(ctx.world.S.sel.tool, 'move', '切換工具會取消玩家的搬移');
    assert.match(ctx.t.status, re);
    ctx.world.RT[key] = null;
    await run(ctx, 5);
    assert.equal(ctx.t.stats.clean, 2);
  });
}

test('放煙火時不切去別座島（別座有事做也一樣），放完才去', async () => {
  const ctx = boot({ tiles: {}, sel: { tool: 'hand' }, maps: [{ tiles: { '2,2': { t: 'weed' } } }] }, { flags: { islandMode: 'all' } });
  ctx.world.RT.fw278 = { mi: 0, q: [], live: [] };
  await run(ctx, 12);
  assert.equal(ctx.world.S.cur, 0);
  assert.ok(ctx.world.S.maps[1].tiles['2,2']);
  ctx.world.RT.fw278 = null;
  await run(ctx, 12);
  assert.equal(ctx.world.S.maps[1].tiles['2,2'], undefined);
});

test('做到一半玩家開始多選、拿起東西：剩下的不做', async () => {
  for (const key of ['osel277', 'plmv56', 'mv', 'rc272g', 'fw278']) {
    const ctx = farm();
    ctx.world.afterAct = () => { ctx.world.RT[key] = { mi: 0, k: '9,9' }; };
    await run(ctx, 4);
    assert.equal(ctx.world.acts.length, 1, key);
    assert.equal(ctx.world.heldTaps || 0, 0, key);
  }
});
