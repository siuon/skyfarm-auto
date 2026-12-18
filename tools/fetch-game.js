'use strict';
/*
 * 下載官方遊戲的公開檔案（唯讀），供「契約測試」對照用：
 *   version.json、game-config.json、index.html  →  .cache/game/
 *   遊戲 2.72.9 起程式拆成分包 js/pNN.js（頁面再把它們接起來執行）：照 index.html 列的清單下載，
 *   每包的內容是 __sfpk(編號, "程式碼字串")，只用 JSON.parse 解析那個字串（絕不執行），接起來和 index.html 一起寫成
 *   game-full.txt（合約測試、列出更新項目都讀這份）。舊版（程式直接寫在 index.html 裡）game-full.txt 就等於 index.html。
 *
 * 資安與授權：
 *   - 只允許從官方網址（下面的 BASE）下載，且只當成文字／JSON 讀取，絕不執行。
 *   - 存放在 .cache/（已加入 .gitignore），不進版控：這些檔案不是本專案的。
 *   - 只用 GET，不送出任何本機資料，也不開啟遊戲、不碰任何存檔。
 */
const fs = require('node:fs');
const path = require('node:path');

const BASE = 'https://phoenixruby.github.io/skyfarm/';
const ROOT = path.join(__dirname, '..');
const CACHE_DIR = path.join(ROOT, '.cache', 'game');
const FILES = [
  { url: BASE + 'version.json', name: 'version.json', json: true },
  { url: BASE + 'game-config.json', name: 'game-config.json', json: true },
  { url: BASE, name: 'index.html', json: false },
];

async function get(url) {
  if (!url.startsWith(BASE)) throw new Error('只允許從官方網址下載：' + url);
  const res = await fetch(url, { signal: AbortSignal.timeout(60000), redirect: 'error' });
  if (!res.ok) throw new Error('下載失敗 ' + res.status + '：' + url);
  return res.text();
}

const MAX_PACKS = 40;
const MAX_PACK_BYTES = 8 * 1024 * 1024;
const BUILD_MARK = '__BUIL' + 'D69__';

// index.html 裡的分包清單（const ... PK = ["js/p01.js?v=…", …]）。沒有＝舊版，程式直接寫在頁面裡
function packList(html) {
  const m = /\bPK = (\[[^\]]*\])/.exec(html);
  if (!m) return [];
  const list = JSON.parse(m[1]);
  if (!Array.isArray(list) || list.length > MAX_PACKS) throw new Error('分包清單格式不對');
  for (const p of list) if (typeof p !== 'string' || !/^js\/p\d{2}\.js\?v=[0-9a-f]{6,64}$/.test(p)) throw new Error('分包網址格式不對：' + String(p).slice(0, 80));
  return list;
}

// 一包的內容 → 程式碼字串。只接受「__sfpk(第 n 包, "…");」這個樣子，字串用 JSON.parse 解析（不執行任何東西）
function packText(text, n) {
  if (text.length > MAX_PACK_BYTES) throw new Error('第 ' + n + ' 包太大');
  const m = /^__sfpk\((\d+), ("[\s\S]*")\);\s*$/.exec(text);
  if (!m || Number(m[1]) !== n) throw new Error('第 ' + n + ' 包格式不對');
  let s;
  try {
    s = JSON.parse(m[2]);
  } catch (e) {
    s = null;
  }
  if (typeof s !== 'string') throw new Error('第 ' + n + ' 包格式不對（不是單純的字串）');
  return s;
}

// 頁面＋分包接起來的完整原始碼（文字）
function fullSource(html, packs, version) {
  if (!packs.length) return html;
  return html + '\n/* 以下是 js/p01～p' + String(packs.length).padStart(2, '0') + ' 分包接起來的遊戲程式（tools/fetch-game.js 產生，只供比對） */\n' + packs.join('').split(BUILD_MARK).join(version);
}

async function fetchGame(dir = CACHE_DIR) {
  fs.mkdirSync(dir, { recursive: true });
  const got = {};
  for (const f of FILES) {
    const text = await get(f.url);
    got[f.name] = text;
    if (f.json) JSON.parse(text); // 確認真的是 JSON，才寫進去
    else if (!text.includes('<title>浮島農場')) throw new Error('index.html 看起來不是遊戲頁面');
    fs.writeFileSync(path.join(dir, f.name), text);
  }
  const version = JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8'));
  const list = packList(got['index.html']);
  const packs = [];
  for (const [i, p] of list.entries()) packs.push(packText(await get(BASE + p), i + 1));
  fs.writeFileSync(path.join(dir, 'game-full.txt'), fullSource(got['index.html'], packs, version.version));
  fs.writeFileSync(
    path.join(dir, 'fetched.json'),
    JSON.stringify({ fetchedAt: new Date().toISOString(), version: version.version, configVersion: version.configVersion }, null, 2)
  );
  return version;
}

module.exports = { fetchGame, CACHE_DIR, BASE, packList, packText, fullSource };

if (require.main === module) {
  fetchGame().then(
    (v) => console.log('已下載官方遊戲檔案到 .cache/game/，版號 ' + v.version + '（configVersion ' + v.configVersion + '）'),
    (e) => {
      console.error('下載官方遊戲檔案失敗：' + e.message);
      process.exit(1);
    }
  );
}
