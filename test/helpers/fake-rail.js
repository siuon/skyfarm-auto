'use strict';
/*
 * 假鐵道：把 fake-game 的 act 換成「建設 → 鐵道」的官方行為（依官方 v2.80 原始碼與隔離副本實測）：
 *   - 鋪軌：自動接旁邊「還沒接滿的末端」（最先鋪的那個）；旁邊還有別的軌道就跳選單問要不要接（按「不接」之後這次都不再問）；門口那格自動接進小屋
 *   - 拿著軌道點軌道：跳小選單（接上、斷開、收回、接小屋…），接上／斷開之後會再打開一次
 *   - 小選單打開 350 毫秒內按了沒反應
 *   - 收回軌道後品項列是空的，要再按一次「建設」才重畫
 *   - 車停著的格子不給收；車所在的格子沒接到小屋時，下一秒列車自己回小屋
 *   - 接法變了：不在直線上的通行板、不在盡頭支線上的待命站自動收回倉庫
 */
const { FakeEl } = require('./fake-dom');
const DIRS = [[1, 0, -1, 4], [2, 1, 0, 8], [4, 0, 1, 1], [8, -1, 0, 2]];
const at = (k, dx, dy) => { const [x, y] = k.split(',').map(Number); return (x + dx) + ',' + (y + dy); };
const pc = (m) => DIRS.filter(([b]) => m & b).length;
const isRail = (T) => !!T && T.t === 'deco' && T.id === 'rail';
const opp = (b) => DIRS.find((d) => d[0] === b)[3];
const nb = (k, b) => { const d = DIRS.find((q) => q[0] === b); return at(k, d[1], d[2]); };

const RAIL_CFG = {
  terrain245: { rail: { cost: 30, stone: 1, costNoStone: 40, unlockLevel: 3 } },
  terrain246: { crossing: { name: '通行板', cost: 20, unlockLevel: 3 }, station: { name: '待命站', cost: 200, unlockLevel: 3 } },
  terrain247: { point: { name: '採集點', cost: 150, unlockLevel: 3 } },
};

function attachRail(ctx, o = {}) {
  const { world, env, doc } = ctx;
  const { S, RT, CFG } = world;
  Object.assign(CFG, JSON.parse(JSON.stringify(RAIL_CFG)));
  CFG.rules.blockSize = 10;
  CFG.decos = Object.assign({}, CFG.decos, { rail: { name: '軌道' } });
  S.buildStore = S.buildStore || {};
  const W = { taps: [], menus: [], placed: [], noAsk: false, refused: 0, log: [] };
  const M = () => S.maps[S.cur];
  const pop = doc.getElementById('pick53');
  const store = (id) => { S.buildStore[id] = (S.buildStore[id] || 0) + 1; };
  const occ = () => { const s = new Set(); for (const t of Object.values(((S.rail246 || {})[S.cur] || {}).tr || {})) for (const k of t.cells || []) s.add(k); return s; };

  // 品項列：drawn＝現在畫著哪些品項（收回軌道後是空的）
  const ITEMS = ['rail', 'rail_cross', 'rail_station', 'collect_point'];
  const itemEls = {};
  for (const id of ITEMS) {
    const el = new FakeEl(doc, 'button');
    el.onclick = () => { S.sel.build = id; S.sel.none49 = false; };
    itemEls[id] = el;
  }
  const draw = (on) => { for (const id of ITEMS) doc.q1('#tray .item[data-id="' + id + '"]', on ? itemEls[id] : null); };
  draw(false);
  const tab = new FakeEl(doc, 'button');
  tab.onclick = () => { S.sel.buildTab = 'rail'; draw(true); };
  doc.q1('#trayTabs button[data-tab="rail"]', tab);
  const build = new FakeEl(doc, 'button');
  build.onclick = () => { S.sel.tool = 'build'; W.noAsk = false; draw(S.sel.buildTab === 'rail'); };
  doc.q1('#dock .tool[data-tool="build"]', build);

  // 小選單
  let openedAt = 0;
  function show(list) {
    pop.hidden = false;
    pop._q1.clear();
    openedAt = env.win.performance.now();
    RT.pop272 = openedAt;
    W.menus.push(list.map((e) => e[0]));
    for (const [sel, fn] of list) {
      const b = new FakeEl(doc, 'button');
      b.onclick = () => {
        if (env.win.performance.now() - openedAt < 350) { W.refused += 1; return; }
        W.log.push(sel);
        pop.hidden = true;
        pop._q1.clear();
        fn();
      };
      pop.q1('button' + sel, b);
    }
  }
  function settle(k) {
    for (const q of [k, ...DIRS.map(([b]) => nb(k, b))]) {
      const T = M().tiles[q];
      if (!isRail(T)) continue;
      if (T.xp && T.cm !== 5 && T.cm !== 10) { delete T.xp; store('rail_cross'); }
      if (T.st246 && pc(T.cm) !== 1) { delete T.st246; store('rail_station'); }
    }
  }
  function link(k, b, on) {
    const T = M().tiles[k], N = M().tiles[nb(k, b)];
    if (!isRail(T) || !isRail(N)) return;
    if (on && ((T.pt269 && pc(T.cm)) || (N.pt269 && pc(N.cm)))) return; // 傳送門只能接一邊
    T.cm = on ? T.cm | b : T.cm & ~b;
    N.cm = on ? N.cm | opp(b) : N.cm & ~opp(b);
    settle(k);
  }
  const doors = () => { const sh = Object.values(M().tiles).find((T) => T && T.id === 'material_shed'); return sh ? (sh.dir254 === 'x' ? [[2, 0], [2, 1]] : [[0, 2], [1, 2]]).map(([a, b]) => (sh.rx + a) + ',' + (sh.ry + b)) : []; };
  function railMenu(k) {
    const T = M().tiles[k], l = [];
    for (const [b] of DIRS) if (isRail(M().tiles[nb(k, b)])) l.push(['[data-r246="' + (T.cm & b ? 'cut:' : 'link:') + b + '"]', () => { if (!o.linkBroken) link(k, b, !(T.cm & b)); env.win.setTimeout(() => railMenu(k), 0); }]);
    if (T.st246) l.push(['[data-r246="sstore"]', () => { delete T.st246; store('rail_station'); }]);
    if (T.xp) l.push(['[data-r246="xstore"]', () => { delete T.xp; store('rail_cross'); }]);
    l.push(['[data-r246="rstore"]', () => {
      if (occ().has(k)) { W.carOn = (W.carOn || 0) + 1; return; }
      if (o.rider && o.rider(k)) { W.riderOn = (W.riderOn || 0) + 1; return; } // 官方 riders272：機器人正搭在軌道上
      for (const [b] of DIRS) if (T.cm & b) link(k, b, false);
      if (T.xp) store('rail_cross');
      if (T.st246) store('rail_station');
      delete M().tiles[k];
      store('rail');
      draw(false);
    }]);
    if (doors().includes(k)) l.push(['[data-sj251="' + (T.sj251 ? 'cut' : 'link') + '"]', () => { if (T.sj251) delete T.sj251; else T.sj251 = 1; }]);
    show(l);
  }
  function pay(id, cost, done) {
    if (S.buildStore[id] > 0) { S.buildStore[id] -= 1; done(); return; }
    if (S.player.coins < cost) return;
    const go = () => { S.player.coins -= cost; done(); };
    if (o.ask) o.ask(id, cost, go); else go();
  }
  function act(x, y) {
    const k = x + ',' + y, T = M().tiles[k], id = S.sel.build;
    W.taps.push({ k, tool: S.sel.tool, id, t: T && T.t, tid: T && T.id });
    if (o.onAct) o.onAct(k, W);
    if (S.sel.tool !== 'build' || S.sel.buildTab !== 'rail') { W.wrongTap = (W.wrongTap || 0) + 1; return; }
    if (T && T.pt269) return;
    if (id === 'rail') {
      if (isRail(T)) { railMenu(k); return; }
      if (T && T.t !== 'weed') return;
      const mats = ((S.mats243 || {})[S.cur]) || {};
      const stone = !(S.buildStore.rail > 0) && mats.stone >= 1;
      pay('rail', (stone ? 30 : 40) + (o.surcharge || 0), () => {
        if (stone) mats.stone -= 1;
        W.placed.push(['rail', k]);
        const N = M().tiles[k] = { t: 'deco', id: 'rail', cm: 0, sq: ++W.sq };
        const end = DIRS.map(([b]) => ({ b, N: M().tiles[nb(k, b)] })).filter((e) => isRail(e.N) && pc(e.N.cm) <= 1 && !e.N.xp && !(e.N.pt269 && e.N.cm)).sort((a, c) => a.N.sq - c.N.sq)[0];
        if (end) link(k, end.b, true);
        if (doors().includes(k)) N.sj251 = 1;
        const more = DIRS.filter(([b]) => !(N.cm & b) && isRail(M().tiles[nb(k, b)]));
        if (more.length && !W.noAsk) show([['[data-j246="0"]', () => { W.noAsk = true; }], ...more.map(([b]) => ['[data-j246="' + b + '"]', () => link(k, b, true)])]);
      });
      return;
    }
    if (id === 'collect_point') {
      if (T && T.t === 'cp247') { show([['[data-c247="store"]', () => { delete M().tiles[k]; store('collect_point'); }]]); return; }
      if (T && T.t !== 'weed') return;
      const near = DIRS.map(([, dx, dy]) => M().tiles[at(k, dx, dy)]).find((N) => N && N.t === 'terrain' && N.kind !== 'river');
      if (near) pay(id, 150, () => { W.placed.push([id, k]); M().tiles[k] = { t: 'cp247', g: near.g, n: 1 }; });
      return;
    }
    if (!isRail(T)) return;
    if (id === 'rail_cross' && (T.cm === 5 || T.cm === 10) && !T.xp && !T.st246) pay(id, 20, () => { W.placed.push([id, k]); T.xp = 1; });
    if (id === 'rail_station' && pc(T.cm) === 1 && !T.xp && !T.st246) pay(id, 200, () => { W.placed.push([id, k]); T.st246 = 1; });
  }
  W.sq = 1000;
  env.win.__farm18.act = (x, y) => act(x, y);
  // 每秒：車所在的格子沒接到小屋，就自己回小屋
  env.win.setInterval(() => {
    if (o.stuckTrain) return;
    const net = new Set(), q = doors().filter((k) => isRail(M().tiles[k]));
    for (const k of q) net.add(k);
    while (q.length) { const c = q.pop(); for (const [b] of DIRS) if (M().tiles[c].cm & b && isRail(M().tiles[nb(c, b)]) && !net.has(nb(c, b))) { net.add(nb(c, b)); q.push(nb(c, b)); } }
    for (const t of Object.values(((S.rail246 || {})[S.cur] || {}).tr || {})) if (t.cells.some((c) => !net.has(c))) { t.cells = []; t.st = 'yard'; }
  }, 1000);
  return W;
}

module.exports = { attachRail };
