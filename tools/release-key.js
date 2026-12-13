'use strict';
/*
 * 發佈簽章用的金鑰（ECDSA P-256）。
 *
 *   node tools/release-key.js init     產生金鑰對：私鑰寫到這台電腦的使用者資料夾（不在專案裡、不進 GitHub），
 *                                     公鑰寫到 release-public-key.json（進版控，GitHub 版載入器內建同一把）
 *   node tools/release-key.js check    確認私鑰在、而且和 release-public-key.json 是同一對（不印出私鑰）
 *
 * 私鑰位置：環境變數 SKYFARM_SIGNING_KEY，沒有就用 <使用者資料夾>/.skyfarm-auto/release-signing-key.pem。
 * 私鑰遺失＝之後發佈的版本別台電腦驗不過；要換金鑰就得重裝一次載入器。請另外備份（例如密碼管理器的安全筆記）。
 * 絕不把私鑰放進專案資料夾、GitHub、聊天紀錄。
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..');
const PUBLIC_FILE = path.join(ROOT, 'release-public-key.json');
const keyPath = () => process.env.SKYFARM_SIGNING_KEY || path.join(os.homedir(), '.skyfarm-auto', 'release-signing-key.pem');

function publicJwk(keyObject) {
  const j = crypto.createPublicKey(keyObject).export({ format: 'jwk' });
  return { kty: j.kty, crv: j.crv, x: j.x, y: j.y };
}

function loadPrivateKey() {
  const p = keyPath();
  if (!fs.existsSync(p)) throw new Error('找不到發佈私鑰：' + p + '（第一次用請先 node tools/release-key.js init；別台電腦要發佈得把私鑰安全地複製過去）');
  const key = crypto.createPrivateKey(fs.readFileSync(p));
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails.namedCurve !== 'prime256v1') throw new Error('私鑰不是 ECDSA P-256');
  return key;
}

function readPublicFile() {
  return JSON.parse(fs.readFileSync(PUBLIC_FILE, 'utf8'));
}

function sameKey(a, b) {
  return a.kty === b.kty && a.crv === b.crv && a.x === b.x && a.y === b.y;
}

function init() {
  const p = keyPath();
  if (fs.existsSync(p)) throw new Error('私鑰已經存在，不覆蓋：' + p);
  if (path.resolve(p).toLowerCase().startsWith(path.resolve(ROOT).toLowerCase() + path.sep)) throw new Error('私鑰不能放在專案資料夾裡');
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 });
  fs.writeFileSync(p, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(PUBLIC_FILE, JSON.stringify(publicJwk(privateKey), null, 2) + '\n');
  console.log('已產生發佈金鑰對。');
  console.log('  私鑰（請備份、絕不外流）：' + p);
  console.log('  公鑰：release-public-key.json（要進版控；載入器內建同一把）');
}

function check() {
  const key = loadPrivateKey();
  if (!sameKey(publicJwk(key), readPublicFile())) throw new Error('私鑰和 release-public-key.json 不是同一對');
  console.log('私鑰在，而且和 release-public-key.json 是同一對：' + keyPath());
}

module.exports = { keyPath, loadPrivateKey, readPublicFile, publicJwk, sameKey };

if (require.main === module) {
  try {
    const cmd = process.argv[2];
    if (cmd === 'init') init();
    else if (cmd === 'check') check();
    else {
      console.error('用法：node tools/release-key.js init|check');
      process.exit(2);
    }
  } catch (e) {
    console.error('[release-key] ' + e.message);
    process.exit(1);
  }
}
