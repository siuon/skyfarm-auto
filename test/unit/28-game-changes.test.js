'use strict';
// 檢查到遊戲更新時列出更新項目（使用者 2026-12-17 要求）：tools/game-changes.js 的純函式。離線、不碰真的快取。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { changeLines, configChanges, titleOf, readBaseline, saveBaseline } = require('../../tools/game-changes');

const OLD = ['/* ===== 195. v2.72.6 機器人門（玩家 2026-12-15）=====', '/* ---------- 開門、關門 ---------- */', 'code();'].join('\n');
const NEW = OLD + '\n' + [
  '/* ===== 196. v2.72.7 沿邊柵欄擋機器人（規則文件「v2.72.7」；玩家 2026-12-15 20:48 確認三點）=====',
  '/* ---------- 一、找路 ---------- */',
  'const s = "/* ===== 不在行首的不算 =====";',
  '/* ===== 2026-12-16 20:39：沒寫版本的大標題 ===== */',
].join('\n');

test('有上一版：只列新版才有的標題，大小標題分層，拿掉編號、裝飾線與開發者附註', () => {
  const L = changeLines({ newHtml: NEW, oldHtml: OLD, newCfg: {}, oldCfg: {}, recordedVersion: '2.72.6-abc' });
  assert.deepEqual(L, ['■ v2.72.7 沿邊柵欄擋機器人', '    - 一、找路', '■ 2026-12-16 20:39：沒寫版本的大標題']);
});

test('沒有上一版：從第一個「版本比測試對應的新」的大標題開始列，並說明設定檔沒有比對', () => {
  const L = changeLines({ newHtml: NEW, oldHtml: null, newCfg: {}, oldCfg: null, recordedVersion: '2.72.6-abc' });
  assert.deepEqual(L.slice(0, 3), ['■ v2.72.7 沿邊柵欄擋機器人', '    - 一、找路', '■ 2026-12-16 20:39：沒寫版本的大標題']);
  assert.match(L[3], /沒有上一版可以比對/);
  const same = changeLines({ newHtml: NEW, oldHtml: null, newCfg: {}, oldCfg: null, recordedVersion: '2.72.10-abc' });
  assert.match(same[0], /沒有新的改動標題/, '2.72.10 比 2.72.7 新（數字比大小，不是字串比）');
});

test('設定檔：新增／移除的項目、價格、商店價、整塊設定', () => {
  const a = { items: { x: { name: '甲', sellPrice: 1 }, y: { name: '乙' } }, feedShop: { x: 2, y: 3 }, gone: {} };
  const b = { items: { x: { name: '甲', sellPrice: 5 }, z: { name: '丙' } }, feedShop: { x: 4, z: 1 }, v2727: {} };
  assert.deepEqual(configChanges(a, b), [
    '新增 items：丙', '移除 items：乙', '甲 的 sellPrice：1 → 5', '新增設定區塊 v2727', '移除設定區塊 gone',
    '商店價 甲：2 → 4', '商店價 y：3 → 不賣了', '商店價 丙：沒有賣 → 1',
  ]);
});

test('印出來的文字拿掉控制字元（終端機控制碼、雙向文字）並限制長度；項目太多會截斷並說明', () => {
  assert.equal(titleOf('v1.2.3 a\u001b[31mb\u202ec ====='), 'v1.2.3 a [31mb c');
  assert.ok(titleOf('字'.repeat(500)).length <= 111);
  const many = Array.from({ length: 100 }, (_, i) => '/* ---------- 第' + i + '項 ---------- */').join('\n');
  const L = changeLines({ newHtml: many, oldHtml: 'x', newCfg: {}, oldCfg: {}, recordedVersion: '1.0.0' });
  assert.equal(L.length, 81);
  assert.match(L[80], /還有 20 項/);
});

test('上一版的快取：存得進、讀得回；版號和記錄的不一致、或缺檔就當作沒有', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skyfarm-base-'));
  try {
    const from = path.join(tmp, 'game'), to = path.join(tmp, 'baseline');
    fs.mkdirSync(from);
    fs.writeFileSync(path.join(from, 'index.html'), OLD);
    fs.writeFileSync(path.join(from, 'game-config.json'), '{"a":1}');
    fs.writeFileSync(path.join(from, 'version.json'), '{"version":"2.72.6-abc"}');
    assert.equal(readBaseline('2.72.6-abc', to), null, '還沒存過');
    saveBaseline(from, to);
    assert.deepEqual(readBaseline('2.72.6-abc', to), { html: OLD, cfg: { a: 1 } });
    assert.equal(readBaseline('2.72.7-def', to), null, '不是測試對應的那一版，不能拿來比');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
