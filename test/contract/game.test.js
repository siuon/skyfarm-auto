'use strict';
/*
 * 契約測試：對「官方遊戲目前的網頁與設定」確認腳本依賴的東西都還在。
 * 資料來源是 tools/fetch-game.js 下載到 .cache/game/ 的唯讀快取（只當文字／JSON 讀取，不執行）。
 * 這些測試失敗＝官方改版動到了腳本依賴的地方：先看是哪一項，再調整假遊戲、測試與（必要時）腳本。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const contract = require('./contract');

const DIR = path.join(__dirname, '..', '..', '.cache', 'game');
const need = (f) => {
  const p = path.join(DIR, f);
  assert.ok(fs.existsSync(p), '找不到 .cache/game/' + f + '，請先跑 npm run fetch-game');
  return fs.readFileSync(p, 'utf8');
};
const page = need('index.html');
const html = need('game-full.txt'); // 頁面＋遊戲分包（2.72.9 起程式在 js/pNN.js）接起來的完整原始碼
const version = JSON.parse(need('version.json'));
const CFG = JSON.parse(need('game-config.json'));

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

test('官方版號資訊完整，設定檔版本與 version.json 一致', () => {
  // 官方版號有兩段式（2.67）也有三段式（2.68.1，2026-11-18 起），後面可以接 -<雜湊>
  assert.match(version.version, /^\d+\.\d+(\.\d+)?(-[0-9a-f]+)?$/);
  assert.match(version.configVersion, /^\d+\.\d+(\.\d+)?$/);
  assert.equal(CFG.meta.configVersion, version.configVersion, 'game-config.json 的 meta.configVersion 要等於 version.json');
  assert.ok(isNum(CFG.meta.saveFormatVersion));
  console.log('  官方遊戲版號 ' + version.version + '（config ' + version.configVersion + '，存檔格式 ' + CFG.meta.saveFormatVersion + '）');
});

test('網頁是遊戲本體', () => {
  assert.ok(page.includes('<title>浮島農場 SkyFarm</title>'));
  assert.ok(html.length > page.length * 10 || html === page, '遊戲程式有接進來（2.72.9 起在分包裡）');
});

for (const { id, game } of contract.ids) {
  test('介面 id「' + id + '」在官方網頁裡', () => {
    for (const g of game) assert.ok(html.includes(g), '官方網頁找不到：' + g);
  });
}

for (const { prefix, game } of contract.selectors) {
  test('選擇器「' + prefix + '」依賴的標記都在', () => {
    for (const g of game) assert.ok(html.includes(g), '官方網頁找不到：' + g);
  });
}

for (const { name, game } of contract.behaviors) {
  test('行為：' + name, () => {
    for (const g of game) assert.ok(html.includes(g), '官方網頁找不到：' + g);
  });
}

// 遊戲把「玩家手上拿著什麼、正在選什麼」記成 RT.xxx = { …, mi: S.cur, … }。多了一種就會失敗：看它會不會改變點格子的意思，會的話加進腳本的 HOLDING
test('記著「現在這座島的哪一格」的旗標就是已知的這些；會改變點格子意思的，腳本的 HOLDING 都有', () => {
  const script = fs.readFileSync(path.join(__dirname, '..', '..', 'skyfarm-auto.js'), 'utf8');
  const held = ['mv', 'osel277', 'psel62', 'gsel55', 'plmv56', 'ghmv53', 'gmv', 'mv246', 'mv247', 'mv254'];
  const other = {
    farmMv53: '付費搬田、果樹：RT.mv 一定同時有值',
    pick53: '小選單（腳本另外看 #pick53）',
    tapBase: '最後點的基座',
    efPrev2543: '柵欄預覽',
    rln270: '按住滑鼠拉軌道，放開就結束',
    bfH83: '蝴蝶收成詢問：開著視窗',
  };
  const found = new Set([...html.matchAll(/RT\.(\w+) = \{ ?[^}\n]{0,40}?mi: S\.cur\b/g)].map((m) => m[1]));
  assert.deepEqual([...found].sort(), [...held, ...Object.keys(other)].sort());
  for (const k of [...held, 'padMove']) assert.ok(script.includes("    ['" + k + "', '你"), '腳本的 HOLDING 少了 ' + k);
});

test('設定 forest279：每種木材樹都有樹苗價錢、生長時間、木材份數；都在「木材樹」分頁裡', () => {
  const trees = CFG.forest279.trees;
  assert.ok(Object.keys(trees).length >= 3);
  for (const [id, D] of Object.entries(trees)) assert.ok(D.name && isNum(D.cost) && isNum(D.seconds) && isNum(D.wood), id);
  assert.deepEqual(CFG.ui.trayTabs.seed.find((t) => t.id === 'timber').ids.slice().sort(), Object.keys(trees).sort());
});

test('設定 terrain245～247：軌道、待命站、通行板、採集點的價格與解鎖等級都在；四個都在「建設 → 鐵道」分頁（匯入鐵軌規劃）', () => {
  const R = CFG.terrain245.rail;
  for (const k of ['cost', 'stone', 'costNoStone', 'unlockLevel']) assert.ok(isNum(R[k]), 'rail.' + k);
  for (const o of [CFG.terrain246.crossing, CFG.terrain246.station, CFG.terrain247.point]) assert.ok(o.name && isNum(o.cost) && isNum(o.unlockLevel));
  assert.ok(CFG.decos.rail.name && isNum(CFG.rules.blockSize));
  const ids = CFG.ui.trayTabs.build.find((t) => t.id === 'rail').ids;
  for (const id of ['rail', 'rail_cross', 'rail_station', 'collect_point']) assert.ok(ids.includes(id), id);
});

test('設定 achievements：每種作物剛好一個成就，四階叫銅／銀／金／白金（輸入建議標的獎牌）', () => {
  const A = CFG.achievements;
  for (const id of Object.keys(CFG.crops)) {
    const hit = A.list.filter((a) => a.stat === 'crop:' + id);
    assert.equal(hit.length, 1, id);
    assert.equal(hit[0].tiers.length, 4, id);
  }
  assert.deepEqual(['bronze', 'silver', 'gold', 'platinum'].map((k) => A.tierNames[k]), ['銅', '銀', '金', '白金']);
});

test('設定 rules：澆水與動物堆疊上限', () => {
  const R = CFG.rules;
  assert.ok(isNum(R.moistMaxLevel) && R.moistMaxLevel > 0);
  assert.ok(isNum(R.waterPerTap) && R.waterPerTap > 0);
  assert.ok(isNum(R.animalStackMax) && R.animalStackMax >= 0);
});

test('設定 levels：每一級有 level 與 unlocks 陣列（解鎖判斷用）', () => {
  assert.ok(Array.isArray(CFG.levels) && CFG.levels.length > 3);
  for (const L of CFG.levels) {
    assert.ok(isNum(L.level));
    assert.ok(Array.isArray(L.unlocks));
  }
});

test('設定 crops：名稱、種子價、成長秒數、產量、售價', () => {
  const ids = Object.keys(CFG.crops);
  assert.ok(ids.length > 5);
  for (const id of ids) {
    const c = CFG.crops[id];
    assert.equal(typeof c.name, 'string', id);
    assert.ok(isNum(c.seedCost) && c.seedCost >= 0, id + '.seedCost');
    assert.ok(isNum(c.growSeconds) && c.growSeconds > 0, id + '.growSeconds');
    assert.ok(c.yield === undefined || isNum(c.yield), id + '.yield');
    assert.ok(isNum(c.sellPrice), id + '.sellPrice');
    assert.ok(CFG.items[id], '每種作物在 items 裡都要有同名物品：' + id);
    assert.ok(isNum(CFG.items[id].sellPrice), id + ' 物品要有售價');
  }
});

test('設定 items：有機版物品命名是 org_<作物代號>，並用 organicOf 指回作物（賣出判斷靠這個命名）', () => {
  const organic = Object.entries(CFG.items).filter(([, v]) => v.organicOf);
  assert.ok(organic.length > 0, '至少要有一種有機物品');
  // 菇類（2.71 起）不是田裡種的，從菇菇室的菇菇包收成
  const mushrooms = Object.values((CFG.mushrooms271 || {}).bags || {}).map((b) => b.item);
  for (const [id, v] of organic) {
    assert.equal(id, 'org_' + v.organicOf, id);
    assert.ok(CFG.crops[v.organicOf] || CFG.trees[v.organicOf] || mushrooms.includes(v.organicOf), id + ' 對應的作物、果樹或菇類要存在');
    assert.ok(CFG.items[v.organicOf], id + ' 對應的一般版物品要存在');
  }
  assert.ok(CFG.items.org_wheat && CFG.items.org_wheat.organicOf === 'wheat');
});

test('設定 trees：第一次結果與之後的結果間隔', () => {
  for (const [id, t] of Object.entries(CFG.trees)) {
    assert.ok(isNum(t.firstFruitSeconds) && t.firstFruitSeconds > 0, id + '.firstFruitSeconds');
    assert.ok(isNum(t.fruitIntervalSeconds) && t.fruitIntervalSeconds > 0, id + '.fruitIntervalSeconds');
    assert.ok(CFG.items[id], '果樹的果實物品要存在：' + id);
  }
});

test('設定 animals：類型只有 producer／meat；餵食與產物欄位齊全', () => {
  for (const [id, a] of Object.entries(CFG.animals)) {
    assert.ok(a.type === 'producer' || a.type === 'meat', id + '.type 只能是 producer 或 meat（腳本靠它決定能不能點）：' + a.type);
    assert.ok(isNum(a.growStages), id + '.growStages');
    assert.ok(isNum(a.stageFeedQty), id + '.stageFeedQty');
    assert.equal(typeof a.feedItem, 'string', id + '.feedItem');
    assert.ok(isNum(CFG.feedShop[a.feedItem]), id + ' 的飼料要有商店價：' + a.feedItem);
    assert.ok(CFG.items[a.productItem], id + ' 的產物物品要存在：' + a.productItem);
    if (a.type === 'producer') {
      assert.ok(isNum(a.cycleFeedQty), id + '.cycleFeedQty');
      assert.ok(isNum(a.cycleSeconds), id + '.cycleSeconds');
      assert.ok(isNum(a.lifespanCycles), id + '.lifespanCycles');
    }
  }
  assert.ok(Object.values(CFG.animals).some((a) => a.type === 'meat'), '遊戲裡有肉用動物（出貨的測試才有意義）');
  for (const [id, a] of Object.entries(CFG.animals)) {
    if (a.type === 'meat') assert.ok(CFG.items[a.productItem], id + ' 出貨的肉要是倉庫物品：' + a.productItem);
  }
});

test('設定 rules：長大的肉用動物放著 2 天會死（所以不收就是損失）', () => {
  assert.ok(isNum(CFG.rules.meatAdultLifespanSeconds) && CFG.rules.meatAdultLifespanSeconds > 0);
});

test('設定 devices 與 bees：蜂箱是 kind=hive 的設備，蜂蜜品項存在於物品表', () => {
  const hives = Object.entries(CFG.devices).filter(([, d]) => d.kind === 'hive');
  assert.ok(hives.length >= 1, '至少有一種蜂箱（腳本靠 kind === hive 認蜂箱）');
  assert.ok(CFG.devices.beehive && CFG.devices.beehive.kind === 'hive');
  assert.equal(CFG.bees.collectTool, 'hand', '蜂蜜用收成（hand）工具收');
  assert.ok(isNum(CFG.bees.storeMax) && CFG.bees.storeMax > 0);
  assert.ok(CFG.items[CFG.bees.wildHoney], '野蜂蜜要是倉庫物品：' + CFG.bees.wildHoney);
  assert.ok(CFG.items.honey_rose, '花蜜品項（honey_*）存在');
});

test('設定 fish 與 fishPool：長大階段、餵食量、連通加成', () => {
  for (const [id, f] of Object.entries(CFG.fish)) {
    assert.ok(isNum(f.stages), id + '.stages');
    assert.ok(isNum(f.stageSeconds), id + '.stageSeconds');
    assert.ok(isNum(f.stageFeedQtyPerTile), id + '.stageFeedQtyPerTile');
    assert.ok(isNum(CFG.feedShop[f.feedItem]), id + ' 的飼料要有商店價');
    assert.ok(CFG.items[id], '魚的物品要存在：' + id);
  }
  assert.ok(Array.isArray(CFG.fishPool.sizeBonus));
  for (const s of CFG.fishPool.sizeBonus) {
    assert.ok(isNum(s.minTiles) && isNum(s.bonus));
  }
});

test('設定 machines 與 machineUpgrade：投入／產出、升級規則', () => {
  for (const [id, m] of Object.entries(CFG.machines)) {
    assert.ok(isObj(m.input) && isObj(m.output), id);
    for (const q of [...Object.values(m.input), ...Object.values(m.output)]) assert.ok(isNum(q) && q > 0, id);
    for (const item of [...Object.keys(m.input), ...Object.keys(m.output)]) assert.ok(CFG.items[item], id + ' 用到的物品要存在：' + item);
  }
  const U = CFG.machineUpgrade;
  assert.ok(isNum(U.maxLevel) && isNum(U.batchesPerLevel));
  assert.ok(Array.isArray(U.appliesTo));
  for (const id of ['compost_bin', 'fish_feed_machine', 'corn_cake_machine']) assert.ok(CFG.machines[id], '機器要存在：' + id);
});

test('設定 compost_bin：原料是便便與雜草（雜草每批數量用來算「賣雜草時要留多少」）、產出有機肥、可升級、成品手動收', () => {
  const D = CFG.machines.compost_bin;
  assert.deepEqual(Object.keys(D.input).sort(), ['poop', 'weed'], '堆肥桶的原料只有便便與雜草（都是免費的）');
  assert.ok(isNum(D.input.weed) && D.input.weed > 0, '腳本用 machines.compost_bin.input.weed 算每批要幾株雜草');
  assert.ok(isNum(D.input.poop) && D.input.poop > 0);
  assert.deepEqual(Object.keys(D.output), ['organic_fert']);
  assert.equal(D.collect, 'manual', '成品要手動收（腳本的 autoCollectMachines）');
  assert.ok(CFG.machineUpgrade.appliesTo.includes('compost_bin'), '堆肥桶可以升級：一次放幾批看等級（腳本照遊戲公式算）');
  assert.ok(isNum(CFG.machineUpgrade.maxLevel) && isNum(CFG.machineUpgrade.batchesPerLevel));
  assert.equal(CFG.items.poop.sellPrice, 0, '便便賣價 0：腳本本來就不賣便便，所以不需要保留量');
});

test('設定：糞便與雜草的物品代號、捉蟲的選項與次數', () => {
  assert.equal(CFG.weeds.item, 'weed', '腳本直接用 S.inv.weed 算雜草庫存');
  assert.ok(CFG.items.poop && CFG.items.weed);
  assert.ok(isNum(CFG.items.weed.sellPrice), '雜草有售價，倉庫批次賣出才會給它勾選框（賣作物時一併賣雜草）');
  assert.equal(CFG.items.weed.category, 'material', '雜草在倉庫的「肥料」分類（農產倉庫分頁內）');
  assert.ok(CFG.care.options.catch, '照顧工具要有「捉蟲」選項（id=catch）');
  assert.ok(CFG.care.options.pesticide && CFG.care.options.chem, '農藥與化肥選項還在（腳本用「只選 catch／org」來避開它們）');
  assert.ok(isNum(CFG.pests.catchTaps) && CFG.pests.catchTaps >= 1);
});

test('設定 ui：種子列有「作物」分頁，作物分類（穀物…）涵蓋腳本會選的作物，每個作物最多屬於一類', () => {
  const tabs = CFG.ui.trayTabs.seed.map((t) => t.id);
  assert.ok(tabs.includes('crops'), '種子列要有「作物」分頁（id=crops）：' + tabs.join(','));
  const groups = (CFG.ui.cropGroups || {}).groups;
  assert.ok(Array.isArray(groups) && groups.length > 0, '作物分類在 ui.cropGroups.groups');
  const seen = new Map();
  for (const g of groups) {
    assert.ok(g.id && Array.isArray(g.ids), '每個分類有 id 與 ids');
    for (const id of g.ids) {
      assert.ok(CFG.crops[id], '分類裡的 ' + id + ' 要是作物');
      assert.ok(!seen.has(id), id + ' 同時在 ' + seen.get(id) + ' 與 ' + g.id);
      seen.set(id, g.id);
    }
  }
  assert.equal(seen.get('corn'), 'grain', '玉米在「穀物」分類（使用者回報的情境）');
  // 2.72.24 起分類分散在幾個分頁底下（trayTabs.seed[].groups）：每一類都要剛好列在一個分頁，輔助才知道要點哪個分頁
  for (const g of groups) {
    const at = CFG.ui.trayTabs.seed.filter((t) => (t.groups || []).includes(g.id)).map((t) => t.id);
    assert.equal(at.length, 1, '分類 ' + g.id + ' 要剛好在一個分頁底下：' + at.join(','));
  }
  // 每種作物都要找得到：不是在作物分類裡，就是在「爬藤」分頁裡，而且只在其中一邊（花苗不在 crops）
  const vines = (CFG.ui.trayTabs.seed.find((t) => t.id === 'vines') || {}).ids;
  assert.ok(Array.isArray(vines) && vines.length > 0, '「爬藤」分頁列出有哪些爬藤');
  for (const id of vines) assert.ok(CFG.crops[id] && !seen.has(id), id + ' 是作物，而且不在作物分類裡');
  assert.deepEqual(Object.keys(CFG.crops).filter((id) => CFG.crops[id].vine).sort(), [...vines].sort(), 'vine 記號和「爬藤」分頁列的一致');
});

test('設定 mushrooms271、truffle271：菇菇包有每次收幾朵、收成的品項存在；松露的品項存在；菇菇室是建築、橡樹是裝飾', () => {
  const bags = Object.entries((CFG.mushrooms271 || {}).bags || {});
  assert.ok(bags.length > 0, '至少有一種菇菇包');
  for (const [id, b] of bags) {
    assert.ok(isNum(b.perFlush) && b.perFlush >= 1, id + '.perFlush（輔助用它算倉庫放不放得下）');
    assert.ok(CFG.items[b.item], id + ' 收成的品項要存在：' + b.item);
    assert.ok(!CFG.crops[b.item], b.item + ' 不是田裡的作物（所以不會被選成設定作物、不會自動賣）');
  }
  assert.ok(CFG.buildings.mushroom_room, '菇菇室的代號是 mushroom_room');
  assert.ok(CFG.items[CFG.truffle271.item || 'truffle'], '松露是倉庫物品');
  assert.ok(isNum(CFG.truffle271.expireDays) && CFG.truffle271.expireDays >= 1);
  assert.ok(CFG.decos.oak, '橡樹是裝飾 oak');
});

test('設定 meteor272：每顆隕石噴碎塊、碎塊放在地上不會消失、碎塊不是倉庫物品', () => {
  const H = CFG.meteor272 && CFG.meteor272.shards;
  assert.ok(H && isNum(H.perFall) && H.perFall >= 1);
  assert.equal(H.lifeHours, 0, '不會消失（會的話說明文字要跟著改）');
  assert.ok(!CFG.items.meteor_shard, '不佔農產倉庫，所以倉庫滿了也能撿');
});

test('設定 onsen277：硫磺每 8 小時結一次、最多存 3 次、放建材小屋（說明文字靠這些）', () => {
  const O = CFG.onsen277 && CFG.onsen277.sulfur;
  assert.equal(O.item, 'sulfur');
  assert.equal(O.seconds, 28800);
  assert.equal(O.keepRounds, 3);
  assert.equal(CFG.items.sulfur.store, 'material_shed');
  assert.ok(CFG.decos.onsen);
});

test('設定 rats：9 級起、倉庫與垃圾站各有老鼠上限、點老鼠 3 下抓 1 隻（腳本點畫面上的老鼠）', () => {
  const R = CFG.rats;
  assert.ok(R && isNum(R.startLevel) && R.startLevel >= 1, '老鼠從幾級開始');
  assert.ok(R.barn && isNum(R.barn.max) && R.barn.max >= 1, '倉庫老鼠上限');
  assert.ok(R.trash && isNum(R.trash.max) && R.trash.max >= 1, '垃圾站老鼠上限');
  assert.equal(R.catchTaps, 3, '同一處點 3 下抓 1 隻（腳本每隻最多點 3 下）');
  assert.ok(CFG.buildings.barn && CFG.buildings.trash_station, '農產倉庫（barn）與垃圾站（trash_station）是建築，老鼠的位置看這兩種建築格子');
});

test('設定 predators：三種天敵（腳本的名稱表對得上）、點 3 下趕走、出現後給的時間、柵欄擋不住；沒有新種類（腳本只認這三種）', () => {
  const P = CFG.predators;
  assert.ok(P, '設定要有 predators');
  assert.equal(P.chaseTaps, 3, '點 3 下趕走（腳本讀 chaseTaps，這裡鎖住預設）');
  assert.ok(isNum(P.approachSeconds) && P.approachSeconds >= 10 && P.approachSeconds <= 600, '出現後給的時間（秒）：' + P.approachSeconds);
  assert.equal(P.fencesStop, false, '柵欄擋不住天敵（所以腳本不管圍欄）');
  for (const [k, name] of [['weasel', '黃鼠狼'], ['fox', '狐狸'], ['wolf', '野狼']]) {
    assert.ok(P[k] && P[k].name === name && isNum(P[k].level), k + ' 要叫「' + name + '」（腳本的狀態列用這三個名字）');
  }
  const kinds = Object.keys(P).filter((k) => P[k] && typeof P[k] === 'object' && P[k].name && isNum(P[k].level)).sort();
  assert.deepEqual(kinds, ['fox', 'weasel', 'wolf'], '天敵種類變了：腳本的 PRED_NAMES 要跟著改');
});

test('設定 predators.rescueTools：受傷的動物用「照顧」或「收成」工具點就救護（腳本用照顧工具，因為它點沒受傷的動物不會有任何動作）', () => {
  const P = CFG.predators;
  assert.ok(Array.isArray(P.rescueTools), '要有 rescueTools');
  assert.ok(P.rescueTools.includes('care'), '照顧工具要能救護（腳本用的就是它）：' + JSON.stringify(P.rescueTools));
  assert.ok(isNum(P.fox.injureSeconds) && P.fox.injureSeconds >= 60, '狐狸咬傷多久（秒）：' + P.fox.injureSeconds);
  assert.ok(CFG.care && CFG.care.options && CFG.care.options.catch, '照顧工具有「捉蟲」選項（腳本救護時選的）');
});

test('設定 trash 與集塵袋：垃圾費／回收獎勵（腳本估倒垃圾的錢）、垃圾車時間、逾期代收；集塵袋是基座的耗材', () => {
  const T = CFG.trash;
  assert.ok(T && T.fees, '要有 trash.fees');
  for (const k of ['generalPerBag', 'sewagePer100Drops', 'recycleRewardPerBag']) assert.ok(isNum(T.fees[k]), 'fees.' + k);
  assert.equal(T.trucks.arrive, '16:00', '垃圾車幾點來（README 與設定說明寫 16:00）');
  assert.ok(isNum(T.overdue.daysWithoutDumping) && isNum(T.overdue.multiplier), '逾期代收規則');
  const D = CFG.consumables.parts.dustbag;
  assert.ok(D && isNum(D.price) && D.price > 0 && Array.isArray(D.for) && D.for.includes('sweeper_dock'), '集塵袋（掃地機器人基座）');
  assert.ok(CFG.buildings.sweeper_dock && CFG.buildings.trash_station, '基座、垃圾站是建築');
  assert.ok(CFG.buildings.shop, '浮島雜貨店是建築（building shop）');
});

test('設定 care.org（有機肥）：用倉庫的 organic_fert、每次種植 1 個、仍是有機作物；化肥則會讓作物失去有機身分且要花錢（腳本絕不用）', () => {
  const O = CFG.care.options.org;
  assert.ok(O, '照顧工具要有「有機肥」選項（id=org）');
  assert.equal(O.item, 'organic_fert', '腳本用 S.inv.organic_fert 判斷有沒有肥料');
  assert.equal(O.organicOK, true, '有機肥不會讓有機作物變一般作物');
  assert.ok(isNum(O.growth) && isNum(O.yield) && O.yield > 0, '有機肥增產、加速');
  assert.equal(CFG.care.oneFertPerPlanting, true, '每次種植只能施一個肥（腳本用 fert 旗標判斷這一季施過沒）');
  assert.ok(CFG.items.organic_fert, '有機肥是倉庫物品');
  assert.equal(CFG.care.options.chem.organicOK, false, '化肥會讓作物失去有機身分（所以腳本不用）');
  for (const [id, C] of Object.entries(CFG.crops)) assert.ok(isNum(C.growSeconds) && C.growSeconds > 0, id + ' 要有生長時間（腳本用它挑要施肥的作物）');
});

test('設定 consumables 與 robots：耗材欄位、重型機器人手動換、機器人種類的充電樁都存在', () => {
  const parts = CFG.consumables.parts;
  assert.ok(Array.isArray(CFG.consumables.bulkDiscount), '買 5 個 9 折、10 個 8 折（腳本只買 1 個，用不到折扣）');
  for (const [id, P] of Object.entries(parts)) {
    assert.equal(typeof P.name, 'string', id);
    assert.ok(Array.isArray(P.for) && P.for.length > 0, id + '.for');
    assert.ok(isNum(P.price) && P.price > 0, id + '.price（腳本用它核對面板標的價格）');
    for (const k of P.for) assert.ok(CFG.robots.kinds[k] || k === 'sweeper_dock', id + ' 的機器人種類要存在：' + k);
  }
  for (const id of ['saw_chain', 'drill', 'blade']) assert.equal(parts[id].manualSwap, true, id + ' 遊戲要求手動換（腳本替玩家按「換耗材」）');
  for (const id of ['wheel', 'propeller', 'roller', 'brush']) assert.ok(!parts[id].manualSwap, id + ' 倉庫有備品遊戲自己換');
  for (const [k, K] of Object.entries(CFG.robots.kinds)) {
    assert.equal(typeof K.base, 'string', k + '.base（腳本用它找充電樁）');
    assert.ok(CFG.buildings[K.base], k + ' 的充電樁要存在：' + K.base);
  }
  const heavy = Object.keys(CFG.terrain243.robots.kinds);
  assert.deepEqual(heavy.sort(), ['grade', 'lumber', 'mine'], '重型機器人種類（面板的「要換耗材」卡片只列這幾種）');
  for (const k of heavy) assert.equal(CFG.robots.kinds[k].base, 'heavy_charger', k);
  for (const [id, P] of Object.entries(parts)) {
    if (P.manualSwap) for (const k of P.for) assert.ok(heavy.includes(k), id + ' 的手動換機器人都要在重型清單裡：' + k);
  }
  for (const id of Object.keys(parts)) assert.ok(CFG.items['part_' + id], '耗材的倉庫物品存在：part_' + id);
  assert.ok(!CFG.items.part_saw_chain.sellPrice, '耗材沒有售價（不會被賣出）');
});

test('設定 birds240、owls262 與 feedShop：寵物鳥吃鳥飼料、商店有賣；貓頭鷹仍然「不用餵」（改成要餵的話腳本也要跟著補貨）', () => {
  assert.equal(CFG.birds240.food.item, 'bird_food');
  assert.equal(CFG.birds240.food.everyHours, 8);
  assert.ok(isNum(CFG.feedShop.bird_food) && CFG.feedShop.bird_food > 0);
  assert.equal(typeof CFG.items.bird_food.name, 'string');
  assert.equal(CFG.items.bird_food.category, 'feed');
  assert.match(CFG.owls262.note, /不用餵/);
  assert.equal(CFG.owls262.food, undefined);
  assert.equal(CFG.owls262.lure.item, 'frozen_mouse', '冷凍小鼠是引誘道具');
});

test('設定 bugs261 的稀有度：每種昆蟲都有，珍稀（epic）是野外最少出現的那一級（腳本靠 wildWeight 判斷最高稀有度）', () => {
  const B = CFG.bugs261;
  for (const [id, d] of Object.entries(B.species)) assert.ok(B.rarity[d.rarity], id + ' 的稀有度 ' + d.rarity);
  const w = Object.entries(B.rarity).sort((a, b) => a[1].wildWeight - b[1].wildWeight);
  assert.equal(w[0][0], 'epic');
  assert.equal(w[0][1].name, '珍稀');
  assert.ok(w[0][1].wildWeight < w[1][1].wildWeight);
});

test('設定 bugs261：會啃作物的只有二十八星瓢蟲（普通級，所以會放生）、有一半機會留下遺體', () => {
  const B = CFG.bugs261;
  assert.deepEqual(Object.keys(B.effects).filter((k) => Array.isArray(B.effects[k].eatsCrops)), ['twentyeight']);
  assert.equal(B.species.twentyeight.rarity, 'common');
  assert.equal(B.specimenChance, 0.5);
});

test('設定 bugs261 與 feedShop：飼育箱每天吃 1 個昆蟲果凍、商店有賣、糞金龜的分類是 dung', () => {
  const B = CFG.bugs261;
  assert.equal(B.box.id, 'bug_box');
  assert.equal(B.box.food.item, 'bug_jelly');
  assert.equal(B.box.food.perDay, 1, '腳本以「每箱每天 1 個」估庫存');
  assert.equal(B.box.food.dungEats, 'poop');
  assert.equal(B.groups.dung.name, '糞金龜');
  assert.ok(Object.values(B.species).some((d) => d.group === 'dung'));
  assert.ok(isNum(CFG.feedShop.bug_jelly) && CFG.feedShop.bug_jelly > 0);
  assert.equal(CFG.items.bug_jelly.name, '昆蟲果凍');
  assert.equal(CFG.items.bug_jelly.category, 'feed');
});

test('設定 pets 與 feedShop：貓、狗吃的飼料品項、商店單價、物品名稱', () => {
  assert.equal(CFG.pets.food.dog.item, 'dog_food', '腳本用 dog_food 當狗飼料的物品代號');
  assert.equal(CFG.pets.food.cat.item, 'cat_food', '腳本用 cat_food 當貓飼料的物品代號');
  assert.ok(isNum(CFG.pets.food.dog.everyHours) && isNum(CFG.pets.food.cat.everyHours));
  for (const id of ['dog_food', 'cat_food']) {
    assert.ok(isNum(CFG.feedShop[id]) && CFG.feedShop[id] > 0, id + ' 要在飼料商店賣（腳本用單價 × 10 核對確認視窗的價格）');
    assert.equal(typeof CFG.items[id].name, 'string', id + ' 的物品名稱（確認視窗標題「名稱 ×10」要用）');
    assert.equal(CFG.items[id].category, 'feed', id);
  }
  assert.ok(CFG.pets.dogs && CFG.pets.cats, '狗、貓的品種表在 pets.dogs／pets.cats');
});

test('設定：預設白名單與腳本的假設對得上（loadMachineIds、飼料品項）', () => {
  const { load } = require('../helpers/harness');
  const { t } = load();
  for (const id of t.CONFIG.loadMachineIds) assert.ok(CFG.machines[id], '投料白名單的機器要存在：' + id);
  assert.ok(CFG.machines.corn_cake_machine, '玉米餅機存在，且刻意不在白名單內');
  assert.ok(!t.CONFIG.loadMachineIds.includes('corn_cake_machine'));
});
