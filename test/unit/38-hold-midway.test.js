'use strict';
// 賣東西、買飼料、換耗材、點動物、開飼育箱、按小選單做到一半，才開始演回憶（或你拿起東西）：
// 剩下的不做、收掉自己開的視窗、不當成失敗，演完馬上重做（使用者 2026-12-28 要求）。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, soil, ripe, step } = require('../helpers/boot');

const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const hold = (ctx) => { ctx.world.RT.rc272g = { fake: true }; };
const release = (ctx) => { ctx.world.RT.rc272g = null; };
// 按下某顆按鈕的「之後」才開始演回憶（只有第一次）
const holdAfterClick = (ctx, el) => {
  const f = el.onclick;
  el.onclick = (e) => { const r = f && f(e); el.onclick = f; hold(ctx); return r; };
};
// 確認視窗（#ask47）一跳出來就開始演回憶
const holdOnAsk = (ctx) => {
  const reg = ctx.doc.register;
  ctx.doc.register = function (id, el) { if (id === 'ask47') { ctx.doc.register = reg; hold(ctx); } return reg.call(this, id, el); };
};
// 停手之後：沒有留下任何視窗、標籤寫出原因、自動功能還開著
const assertHalted = (ctx, name) => {
  assert.equal(ctx.world.modal.hidden, true, name + '：我們開的視窗要關掉');
  assert.equal(ctx.doc.getElementById('ask47'), null, name + '：確認視窗要取消');
  assert.equal(ctx.world.pop.hidden, true, name + '：小選單要收掉');
  assert.match(ctx.t.status, /回憶你離開的這段時間，暫停中/, name);
  assert.equal(ctx.t.enabled, true, name + '：不是錯誤，不能關掉自動功能');
};

// ───── 賣出 ─────

const full = (o = {}) => boot({ cap: 20, inv: { wheat: 12, egg: 5 }, coins: 100, ...o });
for (const [name, arm] of [
  ['剛打開倉庫', (ctx) => holdAfterClick(ctx, ctx.world.storageBtn)],
  ['確認視窗跳出來了', holdOnAsk],
]) {
  test('賣出到一半（' + name + '）開始演回憶：不賣、視窗收乾淨、不算失敗；演完馬上賣', async () => {
    const ctx = full();
    arm(ctx);
    await run(ctx, 1);
    assertHalted(ctx, name + '（當輪）');
    await run(ctx, 2);
    assert.deepEqual(ctx.world.storageUI.sold, []);
    assert.equal(ctx.world.storageUI.opens, 1, '暫停中不再開倉庫');
    assertHalted(ctx, name);
    assert.equal(ctx.t.sellBlockedUntil, 0, '不進入 30 秒的重試等待');
    assert.equal(ctx.t.note, '', '不寫「沒有賣出」');
    release(ctx);
    await run(ctx, 1);
    assert.deepEqual(ctx.world.storageUI.sold, [['wheat', 12]]);
    assert.equal(ctx.t.stats.sellRuns, 1);
  });
}

test('賣出到一半被叫停：「要賣出」留著；快轉時庫存自己變少，不能當成賣掉了', async () => {
  const ctx = full({ cap: 5000 });
  ctx.t.needSell = true;
  const open = ctx.world.storageBtn.onclick;
  ctx.world.storageBtn.onclick = () => { open(); ctx.world.storageBtn.onclick = open; hold(ctx); ctx.world.S.inv.egg = 1; };
  await run(ctx, 2);
  assert.equal(ctx.t.needSell, true);
  assert.equal(ctx.t.stats.sellRuns, 0);
  release(ctx);
  await run(ctx, 1);
  assert.deepEqual(ctx.world.storageUI.sold, [['wheat', 12]]);
  assert.equal(ctx.t.needSell, false);
});

test('按下「確定賣出」之後才開始演回憶：已經賣掉的照算，不會再賣一次', async () => {
  const ctx = full({ cap: 5000 });
  ctx.t.needSell = true;
  const go = ctx.world.storageUI.goBtn.onclick;
  ctx.world.storageUI.goBtn.onclick = () => { go(); holdAfterClick(ctx, ctx.world.storageUI.purchaseYes); };
  await run(ctx, 2);
  assert.deepEqual(ctx.world.storageUI.sold, [['wheat', 12]]);
  assert.equal(ctx.t.stats.sellRuns, 1);
  assert.equal(ctx.t.needSell, false);
  assertHalted(ctx, '賣完');
});

test('賣出到一半你拿起東西（不是回憶）：一樣停手', async () => {
  const ctx = full();
  const open = ctx.world.storageBtn.onclick;
  ctx.world.storageBtn.onclick = () => { open(); ctx.world.RT.mv = { k: '9,9' }; };
  await run(ctx, 2);
  assert.deepEqual(ctx.world.storageUI.sold, []);
  assert.equal(ctx.world.modal.hidden, true);
  assert.match(ctx.t.status, /搬移物件，暫停中/);
});

// ───── 買飼料 ─────

const dog = () => ({ kind: 'dog', breed: 'shiba', hungry: true, food: 0 });
const deco = (ctx) => ctx.doc.querySelector('#modalTabs button[data-k="deco"]');
for (const [name, arm] of [
  ['剛打開倉庫', (ctx) => holdAfterClick(ctx, ctx.world.storageBtn)],
  ['切到裝飾倉庫', (ctx) => holdAfterClick(ctx, deco(ctx))],
  ['購買確認視窗跳出來了', holdOnAsk],
]) {
  test('買飼料到一半（' + name + '）開始演回憶：不買、視窗收乾淨、不算失敗；演完馬上買', async () => {
    const ctx = boot({ cap: 1000, coins: 1000, pets: [dog(), dog()] });
    arm(ctx);
    await run(ctx, 3);
    assert.deepEqual(ctx.world.shopBuys, []);
    assert.equal(ctx.world.S.player.coins, 1000);
    assertHalted(ctx, name);
    release(ctx);
    await run(ctx, 1);
    assert.equal(ctx.world.shopBuys.length, 2, '不用等重試時間');
  });
}

test('買完第一份才開始演回憶：第二份先不買，第一份照算；演完接著補', async () => {
  const ctx = boot({ cap: 1000, coins: 1000, pets: [dog(), { kind: 'cat', breed: 'orange', hungry: true, food: 0 }] });
  let yes = null;
  Object.defineProperty(ctx.world, 'askYes', { configurable: true, get: () => yes, set: (el) => { if (!yes) holdAfterClick(ctx, el); yes = el; } });
  await run(ctx, 2);
  assert.deepEqual(ctx.world.shopBuys, [['dog_food', 10]]);
  assert.equal(ctx.t.stats.petFood, 1);
  assertHalted(ctx, '買完一份');
  release(ctx);
  await run(ctx, 1);
  assert.deepEqual(ctx.world.shopBuys, [['dog_food', 10], ['cat_food', 10]]);
});

// ───── 換耗材 ─────

const unit = (part) => ({ id: 'u', tier: 0, on: true, state: 'idle', needPart: part, wear: {} });
const waiting = (ctx) => Object.values(ctx.world.S.fleet).flat().filter((u) => u.needPart).length;

test('換耗材：購買確認視窗跳出來才開始演回憶 → 取消、不花錢、面板關掉；演完馬上換', async () => {
  const ctx = boot({ tiles: { '5,5': { t: 'building', id: 'heavy_charger' } }, coins: 1000, fleet: { lumber: [unit('saw_chain')] } });
  holdOnAsk(ctx);
  await run(ctx, 4);
  assert.deepEqual(ctx.world.partBuys, []);
  assert.equal(ctx.world.S.player.coins, 1000);
  assertHalted(ctx, '換耗材');
  release(ctx);
  await run(ctx, 2);
  assert.deepEqual(ctx.world.partBuys, ['saw_chain']);
});

test('換耗材：面板剛打開就開始演回憶 → 面板關掉、什麼都沒按', async () => {
  const ctx = boot({ tiles: { '5,5': { t: 'building', id: 'heavy_charger' } }, fleet: { lumber: [unit('saw_chain')] }, inv: { part_saw_chain: 1 } });
  ctx.world.afterAct = () => { ctx.world.afterAct = null; hold(ctx); };
  await run(ctx, 4);
  assert.equal(waiting(ctx), 1);
  assertHalted(ctx, '面板剛打開');
  release(ctx);
  await run(ctx, 1);
  assert.equal(waiting(ctx), 0);
});

test('換耗材：換好第一台才開始演回憶 → 第二台先不換', async () => {
  const ctx = boot({
    tiles: { '5,5': { t: 'building', id: 'heavy_charger' } }, inv: { part_saw_chain: 1, part_drill: 1 },
    fleet: { lumber: [unit('saw_chain')], mine: [unit('drill')] },
  });
  let n = 0;
  Object.defineProperty(ctx.world, 'swaps', { get: () => n, set: (v) => { n = v; if (v === 1) hold(ctx); }, configurable: true });
  await run(ctx, 4);
  assert.equal(waiting(ctx), 1);
  assertHalted(ctx, '換好一台');
  release(ctx);
  await run(ctx, 1);
  assert.equal(waiting(ctx), 0);
});

// ───── 老鼠、寵物、垃圾、飼育箱 ─────

const onTap = (ctx, fn) => { // 遊戲收到第一次「點動物」之後
  const api = ctx.env.win.__farm222, tap = api.meteorTap;
  api.meteorTap = (x, y) => { const r = tap(x, y); api.meteorTap = tap; fn(); return r; };
};

test('抓老鼠點到第 1 下才開始演回憶：不再點；演完馬上抓', async () => {
  const ctx = boot({ tiles: { '6,3': { t: 'building', id: 'barn', rx: 6, ry: 3 } }, rats: { barn: 1 }, cap: 5000 });
  onTap(ctx, () => hold(ctx));
  await run(ctx, 3);
  assert.equal(ctx.world.taps.length, 1);
  assertHalted(ctx, '抓老鼠');
  release(ctx);
  await run(ctx, 1);
  assert.equal(ctx.world.ratsCaught, 1, '不算失敗，不用等 15 秒');
});

test('老鼠被昆蟲擋著、等牠爬開時開始演回憶：不再等、不點', async () => {
  const ctx = boot({ tiles: { '6,3': { t: 'building', id: 'barn', rx: 6, ry: 3 } }, rats: { barn: 1 }, cap: 5000, relBugs: [{ near: 'rat', dx: 0, dy: 0 }] });
  ctx.clock.setTimeout(() => { hold(ctx); ctx.world.relBugs = []; }, 220);
  await run(ctx, 2);
  assert.equal(ctx.world.taps.length, 0);
  assertHalted(ctx, '等昆蟲爬開');
});

test('替狗洗澡時小選單跳出來才開始演回憶：不按、選單收掉；演完馬上洗', async () => {
  const ctx = boot({ tiles: { '4,4': { t: 'deco', id: 'dog_house', uid: 'dh1' } }, cap: 5000,
    pets: [{ id: 2, kind: 'dog', name: '旺財', den: 'dh1', aff2672: { p: 0, dirty: true } }] });
  onTap(ctx, () => ctx.clock.setTimeout(() => hold(ctx), 200)); // 正在等小選單可以按的那 350 毫秒
  await run(ctx, 2);
  assert.deepEqual(ctx.world.groomed, []);
  assertHalted(ctx, '洗澡');
  release(ctx);
  await run(ctx, 1);
  assert.deepEqual(ctx.world.groomed, [2]);
});

test('倒垃圾點下去沒倒成、同時開始演回憶：不當成失敗，演完馬上再倒', async () => {
  const ctx = boot({ tiles: { '3,3': { t: 'building', id: 'trash_station', g: 3, r: 0, s: 0 } }, trucksHere: true, coins: 500, cap: 5000 });
  ctx.world.afterAct = () => { ctx.world.afterAct = null; ctx.world.M.tiles['3,3'].g = 9; hold(ctx); }; // 快轉時垃圾又變多了
  await run(ctx, 4);
  const before = ctx.world.dumps.length;
  assertHalted(ctx, '倒垃圾');
  assert.doesNotMatch(ctx.t.status, /垃圾沒有變少/);
  release(ctx);
  await run(ctx, 1);
  assert.equal(ctx.world.dumps.length, before + 1, '不用等 60 秒');
});

test('撿飼育箱的遺體：撿起第 1 具才開始演回憶 → 其他先不撿、箱子關掉；演完撿完', async () => {
  const dead = [{ id: 'd1', sp: 'ladybug' }, { id: 'd2', sp: 'ladybug' }, { id: 'd3', sp: 'ladybug' }];
  const ctx = boot({ tiles: { '2,2': { t: 'device', id: 'bug_box', bx: { list: [], dead } } }, cap: 1000, inv: { bug_jelly: 50 } });
  const cut = dead.splice;
  dead.splice = function (...a) { dead.splice = cut; hold(ctx); return cut.apply(this, a); };
  await run(ctx, 4);
  assert.equal(dead.length, 2);
  assertHalted(ctx, '飼育箱');
  release(ctx);
  await run(ctx, 2);
  assert.equal(dead.length, 0);
});

// ───── 逐格動作的小選單、切島 ─────

test('收硫磺的小選單跳出來才開始演回憶：不按、選單收掉；演完馬上收', async () => {
  const ctx = boot({ cap: 5000, onsen: { q: 5 } });
  ctx.world.afterAct = () => { ctx.world.afterAct = null; ctx.clock.setTimeout(() => hold(ctx), 200); };
  await run(ctx, 4);
  assert.equal(ctx.world.sulfur, 0);
  assertHalted(ctx, '小選單');
  release(ctx);
  await run(ctx, 2);
  assert.equal(ctx.world.sulfur, 5);
});

test('逐格做到一半開始演回憶：這一輪也不切去別座島', async () => {
  const hen = { t: 'animal', id: 'egg_hen', stage: 2, timer: 100, cycles: 10, stack: 0 };
  const ctx = boot({ tiles: { '0,0': { t: 'weed' } }, sel: { tool: 'hand' }, maps: [{ tiles: { '2,2': hen } }], preds: [{ kind: 'fox', mi: 1, untilIn: 60000 }], cap: 5000 });
  ctx.world.afterAct = () => { ctx.world.afterAct = null; hold(ctx); };
  await run(ctx, 4);
  assert.equal(ctx.world.acts.length, 1, '真的有做到一半');
  assert.deepEqual(ctx.world.switches, [], '別座島有天敵也等演完');
  release(ctx);
  await run(ctx, 3);
  assert.equal(ctx.world.switches[0], 1, '演完就切過去趕');
});

// ───── 電腦睡醒：輔助比遊戲先跑到 ─────

test('農場落後 30 分鐘以上、遊戲還沒開始回憶：不動手；補上之後照做', async () => {
  const ctx = boot({ tiles: { '2,2': soil({ crop: ripe('wheat') }) }, sel: { tool: 'seed' }, cap: 5000 });
  ctx.world.S.lastSim = ctx.clock.now - 30 * 60e3;
  await run(ctx, 3);
  assert.equal(ctx.world.acts.length, 0);
  assert.match(ctx.t.status, /還沒補完你離開的這段時間，暫停中/);
  ctx.world.S.lastSim = ctx.clock.now;
  await run(ctx, 4);
  assert.ok(ctx.t.stats.harvest >= 1);
});

test('農場只落後幾秒到幾分鐘（平常就會）、或讀不到時間：照常做；在加工廠時寫的還是加工廠', async () => {
  for (const lag of [1000, 25 * 60e3, undefined]) {
    const ctx = boot({ tiles: { '2,2': { t: 'weed' } }, cap: 5000 });
    if (lag === undefined) delete ctx.world.S.lastSim; else ctx.world.S.lastSim = ctx.clock.now - lag;
    await run(ctx, 4);
    assert.equal(ctx.t.stats.clean, 1, String(lag));
  }
  const ctx = boot({ tiles: { '2,2': { t: 'weed' } }, cap: 5000 });
  ctx.world.S.lastSim = ctx.clock.now - 3600e3;
  ctx.world.RT.fac270 = {};
  await run(ctx, 2);
  assert.match(ctx.t.status, /加工廠/);
});

test('真的出錯時照樣關掉自動功能（只有「暫停」不算錯誤）', async () => {
  const ctx = full();
  ctx.world.storageBtn.onclick = () => { throw new Error('壞掉'); };
  await assert.rejects(ctx.t.tick(), /壞掉/);
});
