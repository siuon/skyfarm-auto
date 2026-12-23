'use strict';
/*
 * 列出「官方遊戲這次更新了什麼」（使用者 2026-12-17 要求：檢查到遊戲更新時要列出更新項目）。
 *
 * 官方沒有給玩家看的更新公告，但網頁原始碼裡每一段改動都有標版本與標題的註解：
 *   /* ===== 196. v2.72.7 沿邊柵欄擋機器人…（大標題）   /* ---------- 二、視窗變窄（小標題）
 * 改既有功能時不一定有標題，只在程式旁邊寫一行「// v2.72.16：…」（2.72.17 就是這樣），所以標了版本的單行註解也要列。
 * 所以做法是：新版有、舊版沒有的標題與單行註解＝這次的更新項目；再加上 game-config.json 新增／移除的東西與價格變動。
 * 舊版＝ .cache/baseline/（npm run record-version 通過時留下的那一版）。沒有舊版可比（例如剛換電腦）時，
 * 改列「標題的版本號比測試對應的版號新」之後的所有標題，並說明沒有比對設定。
 *
 * 資安：下載來的內容一律當成文字，只比對、不執行；印到終端機前拿掉控制字元（避免夾帶終端機控制碼）並限制長度。
 *
 * 單獨使用：node tools/game-changes.js（會先下載最新版到 .cache/game/）
 */
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const BASELINE_DIR = path.join(ROOT, '.cache', 'baseline');
const RECORD = path.join(ROOT, 'test', 'GAME_VERSION.json');
const MAX_LEN = 110;
const MAX_ROWS = 80;

const clean = (s) => String(s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
const cut = (s) => (s.length > MAX_LEN ? s.slice(0, MAX_LEN) + '…' : s);

// 標題文字：拿掉編號、結尾的裝飾線、「（玩家 …）」「（規則文件 …）」這類給開發者看的附註
function titleOf(raw) {
  let t = clean(raw).replace(/\*\/\s*$/, '').replace(/[\s=-]+$/, '').replace(/^\d+\.\s*/, '');
  t = t.replace(/（(?:玩家|規則文件|設定)[^（）]*(?:（[^（）]*）[^（）]*)*(?:）|$)/g, '').trim();
  return cut(t);
}

// 原始碼裡的標題：[{ level: 1｜2, raw, title, version }]
function headings(html) {
  const out = [];
  for (const line of String(html).split('\n')) {
    const m = /^\/\* (={5,}|-{5,})\s*(.+)$/.exec(line);
    if (!m) continue;
    const title = titleOf(m[2]);
    if (!title) continue;
    const v = /v(\d+)\.(\d+)(?:\.(\d+))?/.exec(m[2]);
    out.push({ level: m[1][0] === '=' ? 1 : 2, raw: m[2].trim(), title, version: v ? [+v[1], +v[2], +(v[3] || 0)] : null });
  }
  return out;
}

// 標了版本的單行註解（改既有功能時官方只寫這種）：[{ raw, title, version }]
function notes(html) {
  const out = [];
  for (const line of String(html).split('\n')) {
    const m = /^\s*\/\/\s*(.+)$/.exec(line);
    const v = m && /v(\d+)\.(\d+)\.(\d+)/.exec(m[1]);
    if (v) out.push({ raw: m[1].trim(), title: titleOf(m[1]), version: [+v[1], +v[2], +v[3]] });
  }
  return out;
}

const verOf = (s) => (/^(\d+)\.(\d+)\.(\d+)/.exec(String(s)) || [0, 0, 0, 0]).slice(1).map(Number);
const cmpVer = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

function newHeadings(newHtml, oldHtml, recordedVersion) {
  const all = headings(newHtml);
  if (oldHtml) {
    const seen = new Set(headings(oldHtml).map((h) => h.raw));
    return all.filter((h) => !seen.has(h.raw));
  }
  const base = verOf(recordedVersion);
  const i = all.findIndex((h) => h.level === 1 && h.version && cmpVer(h.version, base) > 0); // 官方把新的改動接在檔案後面
  return i < 0 ? [] : all.slice(i);
}

function newNotes(newHtml, oldHtml, recordedVersion) {
  const base = verOf(recordedVersion);
  const seen = oldHtml ? new Set(notes(oldHtml).map((n) => n.raw)) : null;
  return notes(newHtml).filter((n) => n.title && (seen ? !seen.has(n.raw) : cmpVer(n.version, base) > 0));
}

// 設定檔：新增／移除的項目（有 name 的）、商店價與售價的變動、新增的整塊設定
function configChanges(oldCfg, newCfg) {
  const out = [];
  const name = (o, k) => clean((o && o.name) || k);
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  for (const sec of Object.keys(newCfg)) {
    const a = oldCfg[sec], b = newCfg[sec];
    if (a === undefined) { out.push('新增設定區塊 ' + clean(sec)); continue; }
    if (!isObj(a) || !isObj(b)) continue;
    const added = Object.keys(b).filter((k) => !(k in a) && isObj(b[k]) && b[k].name);
    const gone = Object.keys(a).filter((k) => !(k in b) && isObj(a[k]) && a[k].name);
    if (added.length) out.push('新增 ' + clean(sec) + '：' + added.map((k) => name(b[k], k)).join('、'));
    if (gone.length) out.push('移除 ' + clean(sec) + '：' + gone.map((k) => name(a[k], k)).join('、'));
    for (const k of Object.keys(b)) {
      if (!isObj(a[k]) || !isObj(b[k])) continue;
      for (const f of ['sellPrice', 'seedCost', 'cost', 'buildCost', 'growSeconds']) {
        if (typeof a[k][f] === 'number' && typeof b[k][f] === 'number' && a[k][f] !== b[k][f]) out.push(name(b[k], k) + ' 的 ' + f + '：' + a[k][f] + ' → ' + b[k][f]);
      }
    }
  }
  for (const sec of Object.keys(oldCfg)) if (!(sec in newCfg)) out.push('移除設定區塊 ' + clean(sec));
  const fa = oldCfg.feedShop || {}, fb = newCfg.feedShop || {};
  for (const k of new Set([...Object.keys(fa), ...Object.keys(fb)])) {
    if (fa[k] !== fb[k]) out.push('商店價 ' + name((newCfg.items || {})[k], k) + '：' + (fa[k] ?? '沒有賣') + ' → ' + (fb[k] ?? '不賣了'));
  }
  return out.map(cut);
}

// 回傳要印出來的每一行
function changeLines({ newHtml, oldHtml, newCfg, oldCfg, recordedVersion }) {
  const rows = newHeadings(newHtml, oldHtml, recordedVersion).map((h) => (h.level === 1 ? '■ ' : '    - ') + h.title);
  const small = newNotes(newHtml, oldHtml, recordedVersion);
  if (small.length) rows.push('■ 改既有功能（程式旁的單行註解）', ...small.map((n) => '    - ' + n.title));
  const lines = rows.slice(0, MAX_ROWS);
  if (rows.length > MAX_ROWS) lines.push('（還有 ' + (rows.length - MAX_ROWS) + ' 項沒列出）');
  if (!rows.length) lines.push('（原始碼裡沒有新的改動標題，可能只改了既有程式或圖片）');
  if (oldCfg && newCfg) {
    const c = configChanges(oldCfg, newCfg);
    if (c.length) lines.push('■ 設定檔（game-config.json）', ...c.slice(0, MAX_ROWS).map((x) => '    - ' + x));
    if (c.length > MAX_ROWS) lines.push('（設定檔還有 ' + (c.length - MAX_ROWS) + ' 項沒列出）');
  } else {
    lines.push('（這台電腦沒有上一版可以比對：只依標題的版本號列出，設定檔的變動沒有比對）');
  }
  return lines;
}

// 上一版（版號和 test/GAME_VERSION.json 一致才可信；不一致或缺檔就當作沒有）
function readBaseline(recordedVersion, dir = BASELINE_DIR) {
  try {
    if (JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8')).version !== recordedVersion) return null;
    const full = path.join(dir, 'game-full.txt'); // 2.72.9 以前的備份沒有這個檔：程式本來就在 index.html 裡
    return { html: fs.readFileSync(fs.existsSync(full) ? full : path.join(dir, 'index.html'), 'utf8'), cfg: JSON.parse(fs.readFileSync(path.join(dir, 'game-config.json'), 'utf8')) };
  } catch (e) {
    return null;
  }
}

// 契約測試通過、記下版號時，把那一版留著當下次比對的「上一版」
function saveBaseline(fromDir, dir = BASELINE_DIR) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of ['index.html', 'game-full.txt', 'game-config.json', 'version.json']) if (fs.existsSync(path.join(fromDir, f))) fs.copyFileSync(path.join(fromDir, f), path.join(dir, f));
}

// 下載最新版並列出更新項目
async function describeUpdate() {
  const { fetchGame, CACHE_DIR } = require('./fetch-game');
  const recorded = JSON.parse(fs.readFileSync(RECORD, 'utf8'));
  await fetchGame();
  const base = readBaseline(recorded.version);
  return changeLines({
    newHtml: fs.readFileSync(path.join(CACHE_DIR, 'game-full.txt'), 'utf8'),
    newCfg: JSON.parse(fs.readFileSync(path.join(CACHE_DIR, 'game-config.json'), 'utf8')),
    oldHtml: base && base.html,
    oldCfg: base && base.cfg,
    recordedVersion: recorded.version,
  });
}

module.exports = { changeLines, configChanges, headings, newHeadings, titleOf, readBaseline, saveBaseline, describeUpdate };

if (require.main === module) {
  describeUpdate().then(
    (lines) => console.log(lines.join('\n')),
    (e) => {
      console.error('列不出更新項目：' + e.message);
      process.exit(1);
    }
  );
}
