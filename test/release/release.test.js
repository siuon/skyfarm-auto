'use strict';
/*
 * 發佈一致性（2026-12-13 起是「簽章發佈」）：skyfarm-auto.release.json 的簽章要用 release-public-key.json 驗得過，
 * 它指到的 commit 要存在、是 HEAD 的祖先，那個 commit 裡的 skyfarm-auto.js 雜湊與版本要和簽章裡寫的完全相符。
 * 注意：不要求指到的 commit 就是最新的（發佈是兩個 commit：先推主程式、再簽章），只要求它說的全部屬實。
 * 這些檢查只需要公鑰——別台電腦（沒有私鑰）也能跑 pre-commit。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const git = (...args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const hasGit = fs.existsSync(path.join(ROOT, '.git')) && git('--version').status === 0;

const header = (text) => {
  const m = /==UserScript==([\s\S]*?)==\/UserScript==/.exec(text);
  assert.ok(m, '載入器缺少 ==UserScript== 標頭');
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const mm = /^\/\/\s*@(\S+)\s+(.*)$/.exec(line.trim());
    if (mm) (out[mm[1]] = out[mm[1]] || []).push(mm[2].trim());
    else if (/^\/\/\s*@(\S+)\s*$/.test(line.trim())) (out[/@(\S+)/.exec(line)[1]] = out[/@(\S+)/.exec(line)[1]] || []).push('');
  }
  return out;
};
const scriptVersion = (text) => /const VERSION = '([^']+)'/.exec(text)[1];
const GAME_MATCH = 'https://phoenixruby.github.io/skyfarm/*';

const REL = JSON.parse(read('skyfarm-auto.release.json'));
const PAYLOAD = JSON.parse(REL.payload);
const PUB = crypto.createPublicKey({ key: JSON.parse(read('release-public-key.json')), format: 'jwk' });

test('發佈資訊的簽章用專案的公鑰驗得過（ECDSA P-256、r‖s 64 位元組）', () => {
  const sig = Buffer.from(REL.sig, 'base64');
  assert.equal(sig.length, 64);
  assert.ok(crypto.verify('sha256', Buffer.from(REL.payload, 'utf8'), { key: PUB, dsaEncoding: 'ieee-p1363' }, sig), '簽章驗不過');
  assert.equal(PAYLOAD.name, 'skyfarm-auto');
  assert.equal(PAYLOAD.file, 'skyfarm-auto.js');
  assert.match(PAYLOAD.commit, /^[0-9a-f]{40}$/);
  assert.match(PAYLOAD.sha256, /^[0-9a-f]{64}$/);
  assert.match(PAYLOAD.version, /^\d+\.\d+\.\d+$/);
});

test('簽章指到的 commit 存在、裡面的 skyfarm-auto.js 雜湊與版本和簽章寫的一致、沒有 CRLF', { skip: !hasGit && '沒有 git 倉庫' }, () => {
  assert.equal(git('cat-file', '-e', PAYLOAD.commit + '^{commit}').status, 0, '指到的 commit 不存在：' + PAYLOAD.commit);
  const blob = spawnSync('git', ['show', PAYLOAD.commit + ':skyfarm-auto.js'], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });
  assert.equal(blob.status, 0);
  assert.equal(crypto.createHash('sha256').update(blob.stdout).digest('hex'), PAYLOAD.sha256, '雜湊對不上');
  assert.equal(scriptVersion(blob.stdout.toString('utf8')), PAYLOAD.version, '版本對不上');
  assert.ok(!blob.stdout.includes(0x0d), '檔案不能有 CRLF');
});

test('簽章指到的 commit 是目前 HEAD 的祖先（不會指到被丟掉的分支）', { skip: !hasGit && '沒有 git 倉庫' }, () => {
  if (git('rev-parse', 'HEAD').status !== 0) return;
  assert.equal(git('merge-base', '--is-ancestor', PAYLOAD.commit, 'HEAD').status, 0);
});

test('私鑰絕不進版控：沒有任何被追蹤的檔案含私鑰、.gitignore 擋 *.pem／*.key', { skip: !hasGit && '沒有 git 倉庫' }, () => {
  const ga = read('.gitignore');
  assert.match(ga, /^\*\.pem$/m);
  assert.match(ga, /^\*\.key$/m);
  const tracked = git('ls-files').stdout.split('\n').filter(Boolean);
  for (const f of tracked) {
    if (/\.(png|jpg|gif|ico)$/.test(f)) continue;
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) continue;
    assert.ok(!fs.readFileSync(p, 'utf8').includes(['PRIVATE', 'KEY-----'].join(' ')), '被追蹤的檔案含私鑰：' + f); // 拆開寫：這支測試自己不能含那串字
  }
});

test('目前工作目錄的腳本版本號不低於已簽章發佈的版本', () => {
  const cur = scriptVersion(read('skyfarm-auto.js')).split('.').map(Number);
  const pin = PAYLOAD.version.split('.').map(Number);
  const cmp = cur[0] - pin[0] || cur[1] - pin[1] || cur[2] - pin[2];
  assert.ok(cmp >= 0, '腳本版本 ' + cur.join('.') + ' < 已發佈 ' + pin.join('.'));
});

test('腳本檔頭說明的版本與 VERSION 常數一致', () => {
  const text = read('skyfarm-auto.js');
  const v = scriptVersion(text);
  assert.match(text, new RegExp('功能（' + v.replace(/\./g, '\\.') + '）'));
});

test('本機載入器（若存在）：只在遊戲網站、用 file:/// 載入同一支腳本、版本與腳本一致', () => {
  const p = path.join(ROOT, 'skyfarm-auto.loader.user.js');
  if (!fs.existsSync(p)) return; // 本機專用檔案，沒有就算了（它不進版控）
  const h = header(fs.readFileSync(p, 'utf8'));
  assert.deepEqual(h.match, [GAME_MATCH]);
  assert.deepEqual(h.grant, ['none']);
  assert.equal(h.require.length, 1);
  assert.match(h.require[0], /^file:\/\/\/.*skyfarm-auto\.js$/);
  assert.deepEqual(h.version, [scriptVersion(read('skyfarm-auto.js'))], '本機載入器的版本要等於目前腳本版本');
});

test('換行：*.js 一律 LF（雜湊穩定）、hook 也是 LF（CRLF 會讓 shebang 失效）', () => {
  const ga = read('.gitattributes');
  assert.match(ga, /^\*\.js\s+text\s+eol=lf/m);
  assert.match(ga, /^tools\/hooks\/\*\s+text\s+eol=lf/m);
  assert.ok(!fs.readFileSync(path.join(ROOT, 'skyfarm-auto.js')).includes(0x0d), 'skyfarm-auto.js 不能有 CRLF');
  assert.ok(!fs.readFileSync(path.join(ROOT, 'tools', 'hooks', 'pre-commit')).includes(0x0d), 'pre-commit 不能有 CRLF');
});

test('對應的官方版號有記錄，格式正確，且有說明是在什麼條件下記下的', () => {
  const g = JSON.parse(read('test/GAME_VERSION.json'));
  // 官方版號有兩段式（2.67）也有三段式（2.68.1，2026-11-18 起），後面可以接 -<雜湊>
  assert.match(g.version, /^\d+\.\d+(\.\d+)?(-[0-9a-f]+)?$/);
  assert.match(g.configVersion, /^\d+\.\d+(\.\d+)?$/);
  assert.ok(g.version.startsWith(g.configVersion), 'version 以 configVersion 開頭：' + g.version);
  assert.match(g.recordedAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(g.note && g.note.length > 10);
});

test('不可進版控的東西沒有被追蹤：官方遊戲快取、本機載入器', { skip: !hasGit && '沒有 git 倉庫' }, () => {
  const tracked = git('ls-files').stdout.split('\n');
  assert.ok(!tracked.some((f) => f.startsWith('.cache/')), '官方遊戲檔案不是本專案的，不能進版控');
  assert.ok(!tracked.includes('skyfarm-auto.loader.user.js'), '本機載入器不進版控');
  assert.ok(!tracked.some((f) => f.startsWith('node_modules/')));
});

test('commit 前驗證的 hook 存在，且會跑單元測試與版號檢查', () => {
  const hook = read('tools/hooks/pre-commit');
  assert.match(hook, /^#!\/bin\/sh/);
  assert.match(hook, /node --test/);
  assert.match(hook, /check-game-version/);
});
