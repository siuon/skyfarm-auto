'use strict';
// 林地的木材樹（遊戲 2.79 起）：使用者 2027-01-01「要，砍完補種」。
// 長好的用收成工具砍，木材進礦產貨架、建材小屋；腳本砍空的那一格補種同一種樹苗。
// 假遊戲照官方規則：放不下、點還沒長好的樹樁都會跳視窗（groveAsks），跳了輔助就會一直暫停，所以每個測試都確認沒有跳。
const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, soil, ripe, step } = require('../helpers/boot');

const run = async (ctx, n, ms = 500) => { for (let i = 0; i < n; i++) await step(ctx, ms); };
const taps = (ctx) => ctx.world.acts.map((a) => a.k);
const LATE = Number.MAX_SAFE_INTEGER;
const tree = (id = 'birch', up = 1, more = {}) => ({ t: 'grove', w: Object.assign({ id: 'timber_' + id, up }, more) });
const bare = () => ({ t: 'grove', w: null });
const go = (o = {}, flags = {}) => boot(Object.assign({ seedTray: true, coins: 5000, cap: 5000, sel: { tool: 'hand' } }, o), { flags });
const noAsk = (ctx) => { assert.deepEqual(ctx.world.groveAsks, []); assert.equal(ctx.world.modal.hidden, true); assert.equal(ctx.t.enabled, true); };

test('長好的砍掉、補種同一種；只砍一次、只種一次，金幣只花樹苗錢；標籤、診斷有數字', async () => {
  const ctx = go({ tiles: { '2,2': tree('oak') } });
  assert.deepEqual({ ...ctx.t.describeGame().timber }, { groves: 1, ripe: 1, empty: 0, toReplant: 0 });
  await run(ctx, 1);
  assert.deepEqual({ ...ctx.t.describeGame().timber }, { groves: 1, ripe: 0, empty: 1, toReplant: 1 });
  await run(ctx, 12);
  assert.deepEqual(ctx.world.acts.map((a) => [a.k, a.tool]), [['2,2', 'hand'], ['2,2', 'seed']]);
  assert.deepEqual(ctx.world.wood, [[0, 32]]);
  const w = ctx.world.M.tiles['2,2'].w;
  assert.equal(w.id, 'timber_oak');
  assert.equal(w.s, undefined);
  assert.equal(ctx.world.S.player.coins, 4930);
  assert.deepEqual(ctx.world.timberPicks, ['timber_oak']);
  assert.equal(ctx.t.stats.timber, 1);
  assert.equal(ctx.t.stats.sapling, 1);
  assert.equal(ctx.t.describeGame().timber.toReplant, 0);
  ctx.t.collapsed = false;
  ctx.t.renderBadge();
  assert.match(ctx.doc.getElementById('skyfarm-auto-badge').textContent, /砍樹 1｜種樹苗 1/);
  noAsk(ctx);
});

test('剛好長好的那一刻才砍；前一刻不點', async () => {
  const ctx = go({ tiles: { '2,2': tree() } });
  ctx.world.M.tiles['2,2'].w.up = ctx.clock.now + 1;
  await run(ctx, 1);
  assert.deepEqual(taps(ctx), []);
  ctx.world.M.tiles['2,2'].w.up = ctx.clock.now;
  await run(ctx, 1);
  assert.equal(ctx.t.stats.timber, 1);
});

test('留下樹樁：不補種、不花錢，也不去點它（點了會跳「剷掉樹樁」）；樹樁長好了再砍', async () => {
  let n = 0;
  const ctx = go({ tiles: { '2,2': tree() }, stump: () => n++ === 0 });
  await run(ctx, 1);
  assert.equal(ctx.t.describeGame().timber.toReplant, 0);
  await run(ctx, 15);
  assert.deepEqual(taps(ctx), ['2,2']);
  assert.equal(ctx.world.S.player.coins, 5000);
  ctx.world.M.tiles['2,2'].w.up = 1;
  await run(ctx, 15);
  assert.equal(ctx.t.stats.timber, 2);
  assert.equal(ctx.t.stats.sapling, 1);
  noAsk(ctx);
});

test('本來就空著的林地、還沒長好的、遊戲新增而設定裡沒有的樹種：都不點', async () => {
  const ctx = go({ tiles: { '0,0': bare(), '1,0': tree('birch', LATE), '2,0': tree('birch', LATE, { s: 1 }), '3,0': tree('unknown') } });
  await run(ctx, 10);
  assert.deepEqual(taps(ctx), []);
  noAsk(ctx);
});

test('玩家自己砍空的不補種', async () => {
  const ctx = go({ tiles: { '0,0': tree('birch', LATE) } });
  await run(ctx, 2);
  ctx.world.M.tiles['0,0'].w = null;
  await run(ctx, 6);
  assert.deepEqual(taps(ctx), []);
});

test('開關：不砍；只砍不補種（之後再打開也不補以前的）；關掉補種就不種等著的', async () => {
  const off = go({ tiles: { '2,2': tree() } }, { autoChopTimber: false });
  await run(off, 6);
  assert.deepEqual(taps(off), []);
  const chop = go({ tiles: { '2,2': tree() } }, { autoReplantTimber: false });
  await run(chop, 6);
  chop.t.CONFIG.autoReplantTimber = true;
  await run(chop, 6);
  assert.deepEqual(taps(chop), ['2,2']);
  assert.equal(chop.world.S.player.coins, 5000);
  const later = go({ tiles: { '2,2': tree() } });
  await run(later, 1);
  later.t.CONFIG.autoReplantTimber = false;
  await run(later, 6);
  assert.deepEqual(taps(later), ['2,2']);
});

test('建材小屋：放進去剛好留 50 份就砍；少 1 份就不砍、寫原因；有空位之後才砍', async () => {
  const ok = go({ tiles: { '2,2': tree() }, wood: { shed: 54 } });
  await run(ok, 3);
  assert.equal(ok.t.stats.timber, 1);
  const ctx = go({ tiles: { '2,2': tree() }, wood: { shed: 53 } });
  await run(ctx, 4);
  assert.deepEqual(taps(ctx), []);
  assert.match(ctx.t.status, /1 棵長好的木材樹先不砍：建材小屋只剩 53 份空位（要保留 50 份）/);
  ctx.world.woodRooms[0].shed = 200;
  await run(ctx, 4);
  assert.equal(ctx.t.stats.timber, 1);
  noAsk(ctx);
});

test('副島先放礦產貨架：貨架放得下就砍，不管小屋；貨架不夠的部分才看小屋要留的空位', async () => {
  for (const [wood, want] of [
    [{ ore: 4, shed: null }, 1], [{ ore: 4, shed: 0 }, 1], [{ ore: 3, shed: 51 }, 1], [{ ore: 3, shed: 50 }, 0], [{ ore: 3, shed: null }, 0], [{ ore: 0, shed: null }, 0],
  ]) {
    const ctx = go({ tiles: { '2,2': tree() }, wood });
    await run(ctx, 4);
    assert.equal(ctx.t.stats.timber, want, JSON.stringify(wood));
    if (!want && wood.shed === null) assert.match(ctx.t.status, wood.ore ? /先不砍：礦產貨架只剩 3 份空位，也沒有建材小屋/ : /先不砍：這座島沒有建材小屋/);
    noAsk(ctx);
  }
});

test('空位只夠幾棵：砍到要保留的份數為止，其餘留著；大棵放不下時小棵照砍', async () => {
  const many = {};
  for (let i = 0; i < 5; i++) many[i + ',0'] = tree();
  const ctx = go({ tiles: many, wood: { shed: 59 } }, { maxActionsPerTick: 10, autoReplantTimber: false });
  await run(ctx, 5);
  assert.equal(ctx.t.stats.timber, 2);
  assert.match(ctx.t.status, /3 棵長好的木材樹先不砍：建材小屋只剩 51 份/);
  const mix = go({ tiles: { '0,0': tree('oak'), '1,0': tree('birch') }, wood: { shed: 60 } }, { autoReplantTimber: false });
  await run(mix, 3);
  assert.deepEqual(taps(mix), ['1,0']);
  const plan = go({ tiles: { '0,0': tree(), '1,0': tree() }, wood: { shed: 54 } });
  const r = plan.t.doFields(plan.t.game(), 0, true);
  assert.equal(r.work, true);
  await run(plan, 1);
  assert.match(plan.t.status, /1 棵長好的木材樹先不砍/, '排第二棵時要扣掉第一棵');
});

test('排好之後、點之前空位沒了：不點（點了會跳視窗）', async () => {
  const ctx = go({ tiles: { '0,0': tree(), '1,0': tree() } }, { maxActionsPerTick: 10 });
  ctx.world.afterAct = () => { ctx.world.woodRooms[0].shed = 0; };
  await run(ctx, 1);
  assert.deepEqual(taps(ctx), ['0,0']);
  noAsk(ctx);
});

test('排好之後、點之前那棵變成樹樁（你自己砍了）：不點', async () => {
  const ctx = go({ tiles: { '0,0': tree(), '1,0': tree() } }, { maxActionsPerTick: 10 });
  ctx.world.afterAct = () => { ctx.world.M.tiles['1,0'].w = { id: 'timber_birch', up: LATE, s: 1 }; };
  await run(ctx, 1);
  assert.deepEqual(taps(ctx), ['0,0']);
  noAsk(ctx);
});

test('排好之後、點之前工具被換掉：不砍', async () => {
  const ctx = go({ tiles: { '0,0': tree(), '1,0': tree() } }, { maxActionsPerTick: 10 });
  ctx.world.afterAct = () => { ctx.world.S.sel.tool = 'remove'; };
  await run(ctx, 1);
  assert.deepEqual(taps(ctx), ['0,0']);
});

test('遊戲沒有這些介面、讀到的空位不是數字：不砍，不出錯', async () => {
  for (const o of [{ noGroveApi: true }, { noShedApi: true }, { wood: { ore: NaN } }, { wood: { shed: NaN } }]) {
    const ctx = go(Object.assign({ tiles: { '2,2': tree() } }, o));
    await run(ctx, 4);
    assert.deepEqual(taps(ctx), []);
    assert.match(ctx.t.status, /先不砍：讀不到建材小屋的空位/);
    noAsk(ctx);
  }
});

test('農產倉庫滿了也砍（木材不進農產倉庫）', async () => {
  const ctx = go({ cap: 5, inv: { filler: 5 }, tiles: { '2,2': tree() } }, { autoSell: false });
  await run(ctx, 8);
  assert.equal(ctx.t.stats.sapling, 1);
});

test('金幣：種完剛好留 100 就種；少 1 就不種、寫原因；有錢了才種，不會為了這個去賣東西', async () => {
  const ok = go({ coins: 110, tiles: { '2,2': tree() } });
  await run(ok, 8);
  assert.equal(ok.world.S.player.coins, 100);
  const ctx = go({ coins: 109, inv: { wheat: 50 }, tiles: { '2,2': tree() } });
  await run(ctx, 8);
  assert.deepEqual(taps(ctx), ['2,2']);
  assert.match(ctx.t.status, /1 格林地先不補種：金幣不夠（要 110，有 109）/);
  assert.equal(ctx.t.stats.sellRuns, 0);
  ctx.world.S.player.coins = 500;
  await run(ctx, 8);
  assert.equal(ctx.t.stats.sapling, 1);
});

test('同一輪種好幾格：每種一格都重看金幣，不會花到底線以下', async () => {
  const ctx = go({ coins: 125, tiles: { '0,0': tree(), '1,0': tree(), '2,0': tree() } }, { maxActionsPerTick: 10 });
  await run(ctx, 12);
  assert.equal(ctx.t.stats.sapling, 2);
  assert.equal(ctx.world.S.player.coins, 105);
});

test('兩種樹混著：各補各的，樹苗只換一次', async () => {
  const ctx = go({ tiles: { '0,0': tree('birch'), '1,0': tree('oak'), '2,0': tree('birch'), '3,0': tree('oak') } }, { maxActionsPerTick: 1 });
  await run(ctx, 25);
  assert.deepEqual(['0,0', '1,0', '2,0', '3,0'].map((k) => ctx.world.M.tiles[k].w.id), ['timber_birch', 'timber_oak', 'timber_birch', 'timber_oak']);
  assert.equal(ctx.world.timberPicks.length, 2);
  assert.equal(ctx.world.S.player.coins, 5000 - 160);
});

test('已經停在木材樹分頁、之前選過同一種：換工具之後遊戲要重新選一次，所以還是會再點樹苗', async () => {
  const ctx = go({ tiles: { '2,2': tree() }, sel: { tool: 'hand', seedTab: 'timber', seedTimber: 'timber_birch', none49: false } });
  await run(ctx, 8);
  assert.deepEqual(ctx.world.timberPicks, ['timber_birch']);
  assert.equal(ctx.t.stats.sapling, 1);
});

test('等著補種時你先種了別種、或把林地剷掉又重新開墾：不再補', async () => {
  const mk = async () => { const ctx = go({ coins: 50, tiles: { '2,2': tree('oak') } }); await run(ctx, 3); return ctx; };
  const a = await mk();
  a.world.M.tiles['2,2'].w = { id: 'timber_birch', up: LATE };
  await run(a, 2);
  a.world.M.tiles['2,2'].w = null;
  a.world.S.player.coins = 5000;
  await run(a, 8);
  assert.deepEqual(taps(a), ['2,2']);
  const b = await mk();
  delete b.world.M.tiles['2,2'];
  await run(b, 2);
  b.world.M.tiles['2,2'] = bare();
  b.world.S.player.coins = 5000;
  await run(b, 8);
  assert.deepEqual(taps(b), ['2,2']);
});

test('補種的當中分頁、樹苗、選取狀態、林地被改掉：剩下的不點', async () => {
  for (const change of [
    (S) => { S.sel.seedTab = 'facility'; }, (S) => { S.sel.seedTimber = 'timber_oak'; }, (S) => { S.sel.none49 = true; }, (S) => { S.sel.tool = 'remove'; },
    (S) => { S.maps[0].tiles['1,0'].w = { id: 'timber_oak', up: LATE }; },
  ]) {
    const ctx = go({ tiles: { '0,0': tree(), '1,0': tree() } }, { maxActionsPerTick: 10 });
    await run(ctx, 1);
    assert.equal(ctx.t.stats.timber, 2);
    ctx.world.afterAct = () => { ctx.world.afterAct = null; change(ctx.world.S); };
    for (let i = 0; i < 8 && ctx.world.afterAct; i++) await run(ctx, 1);
    assert.equal(ctx.world.acts.length, 3, String(change));
  }
});

test('田也要種：先種完設定的作物，再換「木材樹」分頁；之後作物熟了會切回「作物」分頁', async () => {
  const ctx = go({ tiles: { '0,0': tree(), '5,5': soil() } });
  await run(ctx, 15);
  assert.equal(ctx.world.M.tiles['5,5'].crop.id, 'wheat');
  assert.equal(ctx.t.stats.sapling, 1);
  assert.equal(ctx.world.S.sel.seedTab, 'timber');
  ctx.world.M.tiles['5,5'].crop = ripe();
  await run(ctx, 10);
  assert.equal(ctx.t.stats.harvest, 1);
  assert.equal(ctx.world.S.sel.seedTab, 'crops');
});

test('找不到分頁、找不到樹苗、樹苗鎖著：不種、標籤說明，其他事照做', async () => {
  const noTab = go({ tiles: { '2,2': tree() }, noTabBar: true });
  const locked = go({ tiles: { '2,2': tree() }, lockedTray: ['timber_birch'] });
  const gone = go({ tiles: { '2,2': tree() } });
  gone.world.onTimberTab.length = 0;
  for (const ctx of [noTab, locked, gone]) {
    await run(ctx, 8);
    assert.match(ctx.t.status, /選不到要補種的樹苗/);
    ctx.world.M.tiles['4,4'] = { t: 'weed' };
    await run(ctx, 4);
    assert.deepEqual(taps(ctx), ['2,2', '4,4']);
  }
});

test('砍了沒反應、種了沒反應：不算成功，隔越來越久才再試', async () => {
  const chop = go({ tiles: { '2,2': tree() }, chopBroken: true });
  await run(chop, 20);
  assert.equal(chop.t.stats.timber, 0);
  assert.ok(chop.world.acts.length >= 1 && chop.world.acts.length <= 4, String(chop.world.acts.length));
  const plant = go({ tiles: { '2,2': tree() }, plantBroken: true });
  await run(plant, 20);
  assert.equal(plant.t.stats.sapling, 0);
  assert.ok(plant.world.acts.length >= 2 && plant.world.acts.length <= 5, String(plant.world.acts.length));
});

test('別座島：全島輪流會過去砍、補種，用那座島的空位；只做這座時不動；放不下時不為了它切過去', async () => {
  const mk = (islandMode, wood) => go({ tiles: {}, maps: [{ tiles: { '2,2': tree() } }], wood }, { islandMode });
  const all = mk('all', [{ ore: 0, shed: null }, { ore: 40, shed: null }]);
  await run(all, 25);
  assert.deepEqual(all.world.wood, [[1, 4]]);
  assert.equal(all.t.stats.sapling, 1);
  assert.deepEqual(all.world.acts.map((a) => a.cur), [1, 1]);
  const cur = mk('current', undefined);
  await run(cur, 10);
  assert.deepEqual(taps(cur), []);
  const full = mk('all', [{ ore: 0, shed: 500 }, { ore: 0, shed: null }]);
  await run(full, 20);
  assert.deepEqual(full.world.switches, []);
});

test('別座島同一個座標等著補種：不會把這座島的空林地當成要補的', async () => {
  const ctx = go({ coins: 50, tiles: { '2,2': tree() }, maps: [{ tiles: { '2,2': bare() } }] }, { islandMode: 'current' });
  await run(ctx, 3);
  assert.equal(ctx.t.stats.timber, 1);
  ctx.world.S.cur = 1;
  ctx.doc.querySelector('#maps button[data-map="1"]').click();
  ctx.world.S.player.coins = 5000;
  await run(ctx, 8);
  assert.equal(ctx.world.S.maps[1].tiles['2,2'].w, null);
});

test('換了存檔（同座標也是空林地）：忘掉之前等著補種的', async () => {
  const ctx = go({ coins: 50, tiles: { '2,2': tree() } });
  await run(ctx, 3);
  assert.equal(ctx.t.describeGame().timber.toReplant, 1);
  const other = Object.assign({}, ctx.world.S);
  const old = ctx.env.win.__farm18;
  ctx.env.win.__farm18 = { S: other, RT: old.RT, act: old.act };
  await run(ctx, 2);
  assert.equal(ctx.t.describeGame().timber.toReplant, 0);
});

test('那一格有沿邊柵欄：先選「那一格的東西」再砍', async () => {
  const ctx = go({ tiles: { '2,2': tree() }, edgeFence: ['2,2'] });
  await run(ctx, 10);
  assert.equal(ctx.t.stats.timber, 1);
  assert.equal(ctx.t.stats.sapling, 1);
});
