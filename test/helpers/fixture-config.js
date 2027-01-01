'use strict';
/*
 * 手寫的最小遊戲設定：結構與官方 game-config.json 相同（契約測試會確認官方設定真的有這些欄位），
 * 數字另外挑成容易心算。單元測試不依賴官方的實際數值，所以官方調整平衡不會讓單元測試失敗。
 */
function makeCfg() {
  return {
    meta: { configVersion: 'fixture', saveFormatVersion: 1 },
    // 種子列的分頁與作物分類（結構同官方 ui.trayTabs.seed／ui.cropGroups；分類只列測試用得到的作物）
    ui: {
      trayTabs: { seed: [{ id: 'facility' }, { id: 'crops', label: '作物', groups: ['forage', 'grain'] }, { id: 'veg', label: '蔬果', groups: ['root', 'fruitveg'] }, { id: 'trees' }, { id: 'timber', label: '木材樹' }, { id: 'vines', label: '爬藤', ids: ['passion_fruit', 'kiwi'] }, { id: 'flowers', label: '花苗', groups: ['flower', 'herb'] }, { id: 'bfgarden' }] },
      cropGroups: {
        groups: [
          { id: 'forage', label: '牧草', ids: ['pasture'] },
          { id: 'grain', label: '穀物', ids: ['wheat', 'corn', 'rice'] },
          { id: 'root', label: '根莖', ids: ['potato', 'taro'] },
          { id: 'fruitveg', label: '果菜', ids: ['tomato', 'pumpkin'] },
          { id: 'herb', label: '香草', ids: ['mint'] },
        ],
        ungrouped: [],
      },
    },
    rules: { moistMaxLevel: 4, waterPerTap: 1, animalStackMax: 0, droughtWitherSeconds: 14400 },
    // 天敵（結構同官方 predators：點 3 下趕走、出現後給 60 秒、柵欄擋不住；只放腳本讀得到的欄位）
    predators: { weasel: { name: '黃鼠狼', level: 9 }, fox: { name: '狐狸', level: 10 }, wolf: { name: '野狼', level: 12 }, approachSeconds: 60, chaseTaps: 3, fencesStop: false },
    // 造林（結構同官方 forest279；成就同官方 achievements.list，只放測試用得到的）
    forest279: { name: '林地', plowCost: 20, stumpChance: 0.2, trees: { timber_birch: { name: '白樺', cost: 10, seconds: 28800, wood: 4 }, timber_oak: { name: '闊葉樹', cost: 70, seconds: 172800, wood: 32 } } },
    achievements: { list: [
      { id: 'harvest', stat: 'harvest', tiers: [100, 1000, 10000, 100000] },
      ...['wheat', 'corn', 'tomato', 'pasture'].map((id) => ({ id: 'crop_' + id, stat: 'crop:' + id, tiers: [100, 1000, 5000, 10000] })),
    ] },
    levels: [
      { level: 1, unlocks: ['wheat', 'pasture', 'egg_hen'] },
      { level: 2, unlocks: ['corn', 'corn_cake_machine'] },
      { level: 3, unlocks: ['tomato', 'orange', 'care', 'compost_bin'] },
      { level: 5, unlocks: ['potato'] },
    ],
    crops: {
      wheat: { name: '小麥', seedCost: 5, growSeconds: 120, yield: 1, sellPrice: 15 },
      corn: { name: '玉米', seedCost: 30, growSeconds: 1800, yield: 1, sellPrice: 105 },
      tomato: { name: '番茄', seedCost: 8, growSeconds: 300, yield: 2, sellPrice: 20 },
      potato: { name: '馬鈴薯', seedCost: 12, growSeconds: 600, yield: 3, sellPrice: 30 },
      mint: { name: '薄荷', seedCost: 6, growSeconds: 240, yield: 1, sellPrice: 12 }, // 香草：分類在「花苗」分頁底下（官方 2.72.24 起）
      pasture: { name: '牧草', seedCost: 2, growSeconds: 60, yield: 5, sellPrice: 1 },
      // 長時間作物（施有機肥的門檻是 3 小時＝10800 秒；數值取自官方 2.68.1）
      taro: { name: '芋頭', seedCost: 125, growSeconds: 9000, yield: 1, sellPrice: 480 },
      rice: { name: '水稻', seedCost: 120, growSeconds: 10800, yield: 1, sellPrice: 510 },
      pumpkin: { name: '南瓜', seedCost: 140, growSeconds: 14400, yield: 1, sellPrice: 580 },
      // 爬藤（官方 2.71 起）：當作物種，但放在播種的「爬藤」分頁
      passion_fruit: { name: '百香果', seedCost: 60, growSeconds: 14400, yield: 1, sellPrice: 115, vine: true },
      kiwi: { name: '奇異果', seedCost: 72, growSeconds: 18000, yield: 1, sellPrice: 138, vine: true },
      coffee: { name: '咖啡', seedCost: 460, growSeconds: 36000, yield: 1, sellPrice: 1770 },
    },
    trees: {
      orange: { name: '柳丁', firstFruitSeconds: 36000, fruitIntervalSeconds: 10800 },
    },
    animals: {
      egg_hen: {
        name: '蛋雞', type: 'producer', growStages: 2, stageSeconds: 1800, cycleSeconds: 1800,
        stageFeedQty: 1, cycleFeedQty: 1, feedItem: 'corn_cake', productItem: 'egg', lifespanCycles: 40,
      },
      wool_sheep: {
        name: '毛羊', type: 'producer', growStages: 2, stageSeconds: 7200, cycleSeconds: 7200,
        stageFeedQty: 5, cycleFeedQty: 5, feedItem: 'pasture', productItem: 'wool', lifespanCycles: 30,
      },
      broiler: {
        name: '肉雞', type: 'meat', growStages: 3, stageSeconds: 3600,
        stageFeedQty: 2, feedItem: 'corn_cake', productItem: 'chicken_meat',
      },
    },
    fish: {
      tilapia: { name: '吳郭魚', stages: 2, stageSeconds: 10800, stageFeedQtyPerTile: 2, feedItem: 'fish_feed' },
    },
    fishPool: { sizeBonus: [{ minTiles: 1, bonus: 0 }, { minTiles: 4, bonus: 0.1 }, { minTiles: 9, bonus: 0.2 }] },
    machines: {
      compost_bin: { name: '堆肥桶', input: { poop: 4, weed: 2 }, output: { organic_fert: 2 }, seconds: 3600 },
      fish_feed_machine: { name: '魚飼料機', input: { wheat: 1 }, output: { fish_feed: 8 }, seconds: 900 },
      corn_cake_machine: { name: '玉米餅機', input: { corn: 1 }, output: { corn_cake: 20 }, seconds: 600 },
    },
    machineUpgrade: {
      maxLevel: 5, batchesPerLevel: 1,
      appliesTo: ['fish_feed_machine', 'corn_cake_machine', 'compost_bin'],
    },
    devices: {
      beehive: { name: '蜂箱', kind: 'hive' },
      well: { name: '水井', kind: 'well' },
    },
    feedShop: { pasture: 4, corn_cake: 6, fish_feed: 5, dog_food: 8, cat_food: 6, bird_food: 2, frozen_mouse: 6, bug_jelly: 2 },
    bugs261: {
      rarity: { common: { name: '普通', wildWeight: 70 }, rare: { name: '稀有', wildWeight: 25 }, epic: { name: '珍稀', wildWeight: 5 } },
      species: {
        twentyeight: { name: '二十八星瓢蟲', group: 'lady', rarity: 'common' },
        tw_rhino: { name: '台灣獨角仙', group: 'rhino', rarity: 'common' }, dung_a: { name: '糞金龜', group: 'dung', rarity: 'common' },
        thai_rhino: { name: '泰國獨角仙', group: 'rhino', rarity: 'rare' }, hercules: { name: '長戟大兜蟲', group: 'rhino', rarity: 'epic' },
        snow_firefly: { name: '雪螢', group: 'firefly', rarity: 'epic' }, df_a: { name: '薄翅蜻蜓', group: 'dragonfly', rarity: 'common' },
        df_e: { name: '彩裳蜻蜓', group: 'dragonfly', rarity: 'epic' }, odd: { name: '沒寫稀有度', group: 'rhino' },
      },
    },
    // 菇菇室的菇菇包（官方 mushrooms271：每次出菇收 perFlush 朵，出 flushes 次就沒了）
    mushrooms271: {
      waterPerFlush: 2,
      bags: {
        mbag_shiitake: { name: '香菇包', cost: 30, flushSeconds: 5400, perFlush: 2, flushes: 3, item: 'shiitake' },
        mbag_button: { name: '洋菇包', cost: 20, flushSeconds: 3600, perFlush: 3, flushes: 3, item: 'button_mushroom' },
      },
    },
    // 機器人與耗材（結構同官方設定；數字與官方一致，方便對照）
    buildings: {
      robot_charger: { name: '機器人充電站', size: [1, 1], serves: 'feed' },
      drone_pad: { name: '無人機停機坪', size: [1, 1], serves: 'water' },
      heavy_charger: { name: '重型充電樁', size: [1, 1], serves: 'mine' },
      sweeper_dock: { name: '掃地機器人基座', size: [1, 1], serves: 'sweep' },
      trash_station: { name: '垃圾站', size: [1, 1] },
      mushroom_room: { name: '菇菇室', size: [1, 1] },
    },
    robots: {
      kinds: {
        water: { name: '澆水無人機', base: 'drone_pad' },
        feed: { name: '餵食機器人', base: 'robot_charger' },
        poop: { name: '鏟屎官機器人', base: 'robot_charger' },
        lumber: { name: '伐木機器人', base: 'heavy_charger' },
        mine: { name: '採礦機器人', base: 'heavy_charger' },
        grade: { name: '整地機器人', base: 'heavy_charger' },
      },
    },
    terrain243: { robots: { kinds: { lumber: 'forest', mine: 'mine', grade: 'mound' } } },
    trash: { fees: { generalPerBag: 5, sewagePer100Drops: 1, recycleRewardPerBag: 5 } },
    consumables: {
      bulkDiscount: [{ qty: 5, rate: 0.9 }, { qty: 10, rate: 0.8 }],
      parts: {
        wheel: { name: '輪子', for: ['feed', 'poop'], lifeWorkHours: 240, price: 50 },
        propeller: { name: '螺旋槳', for: ['water'], lifeWorkHours: 200, price: 60 },
        saw_chain: { name: '鋸鏈', for: ['lumber'], lifeWorkHours: 20, price: 150, manualSwap: true },
        drill: { name: '鑽頭', for: ['mine'], lifeWorkHours: 20, price: 250, manualSwap: true },
        blade: { name: '鏟刃', for: ['grade'], lifeWorkHours: 30, price: 100, manualSwap: true },
        dustbag: { name: '集塵袋', for: ['sweeper_dock'], lifeCleans: 40, price: 2 }, // 掃地機器人基座的集塵袋（用「清潔次數」算，不是工作小時）
      },
    },
    items: {
      wheat: { name: '小麥', category: 'crop', sellPrice: 15 },
      org_wheat: { name: '有機小麥', category: 'crop', sellPrice: 21 },
      corn: { name: '玉米', category: 'crop', sellPrice: 105 },
      org_corn: { name: '有機玉米', category: 'crop', sellPrice: 147 },
      tomato: { name: '番茄', category: 'crop', sellPrice: 20 },
      potato: { name: '馬鈴薯', category: 'crop', sellPrice: 30 },
      org_potato: { name: '有機馬鈴薯', category: 'crop', sellPrice: 42 },
      pasture: { name: '牧草', category: 'feed', sellPrice: 1 },
      corn_cake: { name: '玉米餅', category: 'feed', sellPrice: 2 },
      fish_feed: { name: '魚飼料', category: 'feed', sellPrice: 2 },
      egg: { name: '雞蛋', category: 'product', sellPrice: 30 },
      wool: { name: '羊毛', category: 'product', sellPrice: 120 },
      chicken_meat: { name: '雞肉', category: 'meat', sellPrice: 220 },
      poop: { name: '糞便', category: 'material', sellPrice: 0 },
      weed: { name: '雜草', category: 'material', sellPrice: 1 },
      // 耗材在官方倉庫的「耗材」分類，沒有售價（不能賣）
      dog_food: { name: '狗飼料', category: 'feed', sellPrice: 4, shopOnly: true },
      cat_food: { name: '貓飼料', category: 'feed', sellPrice: 3, shopOnly: true },
      bird_food: { name: '鳥飼料', category: 'feed', sellPrice: 1, shopOnly: true },
      frozen_mouse: { name: '冷凍小鼠', category: 'feed', sellPrice: 1, shopOnly: true },
      bug_jelly: { name: '昆蟲果凍', category: 'feed', sellPrice: 1, shopOnly: true },
      part_wheel: { name: '輪子', category: 'part' },
      part_propeller: { name: '螺旋槳', category: 'part' },
      part_saw_chain: { name: '鋸鏈', category: 'part' },
      part_drill: { name: '鑽頭', category: 'part' },
      part_blade: { name: '鏟刃', category: 'part' },
      organic_fert: { name: '有機肥', category: 'material', sellPrice: 5 },
      orange: { name: '柳丁', category: 'fruit', sellPrice: 40 },
      shiitake: { name: '香菇', category: 'crop', sellPrice: 14 },
      button_mushroom: { name: '洋菇', category: 'crop', sellPrice: 8 },
      truffle: { name: '松露', category: 'crop', sellPrice: 400 },
      tilapia: { name: '吳郭魚', category: 'fish', sellPrice: 25 },
      honey_wild: { name: '野蜂蜜', category: 'honey', sellPrice: 20 },
      honey_rose: { name: '玫瑰蜜', category: 'honey', sellPrice: 40 },
    },
  };
}

module.exports = { makeCfg };
