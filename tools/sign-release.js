'use strict';
/*
 * 發佈：替「目前 HEAD commit 裡的 skyfarm-auto.js」簽章，寫出 skyfarm-auto.release.json。
 *
 * 發佈步驟（兩個 commit）：
 *   1. 改好 skyfarm-auto.js（版本號加一）→ commit → push（GitHub 上要先有這個 commit，別台電腦才抓得到）
 *   2. npm run sign-release → commit skyfarm-auto.release.json → push
 * 之後每台電腦重新整理遊戲頁面就會載入新版（不用再動 Tampermonkey）。
 *
 * skyfarm-auto.release.json = { payload: "<JSON 字串>", sig: "<base64>" }
 *   payload 是 { name, version, commit（完整 40 字元）, file, sha256, signedAt } 的 JSON 字串；
 *   sig 是用發佈私鑰對 payload（UTF-8 位元組）做的 ECDSA P-256／SHA-256 簽章，格式是 WebCrypto 要的 r‖s（64 位元組）。
 * 載入器驗過簽章，才去抓「那個固定 commit」的 skyfarm-auto.js，再核對 SHA-256，全部對了才執行。
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { loadPrivateKey, readPublicFile, publicJwk, sameKey } = require('./release-key');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'skyfarm-auto.release.json');
const git = (...a) => spawnSync('git', a, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });

function main() {
  const head = git('rev-parse', 'HEAD');
  if (head.status !== 0) throw new Error('讀不到 HEAD');
  const commit = head.stdout.toString().trim();
  const blob = git('show', commit + ':skyfarm-auto.js');
  if (blob.status !== 0) throw new Error('HEAD 裡沒有 skyfarm-auto.js');
  const bytes = blob.stdout;
  const work = fs.readFileSync(path.join(ROOT, 'skyfarm-auto.js'));
  if (!work.equals(bytes)) throw new Error('工作目錄的 skyfarm-auto.js 和 HEAD 的不一樣：先 commit 主程式再簽章');
  if (bytes.includes(0x0d)) throw new Error('skyfarm-auto.js 不能有 CRLF');
  const m = /const VERSION = '(\d+\.\d+\.\d+)';/.exec(bytes.toString('utf8'));
  if (!m) throw new Error('找不到 VERSION');
  const remote = git('branch', '-r', '--contains', commit);
  if (remote.status !== 0 || !/origin\/main/.test(remote.stdout.toString())) {
    throw new Error('這個 commit 還沒推上 GitHub（origin/main 沒有它）：先 git push，別台電腦才抓得到');
  }
  // 防降版：載入器會拒絕比上次執行過的還舊的版本，所以這裡也不簽「不比目前發佈更新」的版本（要退回舊程式就發一個版本號更大的新版）
  if (fs.existsSync(OUT)) {
    const prev = JSON.parse(JSON.parse(fs.readFileSync(OUT, 'utf8')).payload);
    const x = m[1].split('.').map(Number), y = String(prev.version).split('.').map(Number);
    const cmp = x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
    if (cmp < 0 || (cmp === 0 && prev.commit !== commit && prev.sha256 !== crypto.createHash('sha256').update(bytes).digest('hex'))) {
      throw new Error('v' + m[1] + ' 不比目前發佈的 v' + prev.version + ' 新：版本號要加一（同版本號只能重簽同一份內容）');
    }
  }
  const key = loadPrivateKey();
  if (!sameKey(publicJwk(key), readPublicFile())) throw new Error('私鑰和 release-public-key.json 不是同一對');
  const payload = JSON.stringify({
    name: 'skyfarm-auto',
    version: m[1],
    commit,
    file: 'skyfarm-auto.js',
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    signedAt: new Date().toISOString(),
  });
  const sig = crypto.sign('sha256', Buffer.from(payload, 'utf8'), { key, dsaEncoding: 'ieee-p1363' });
  const ok = crypto.verify('sha256', Buffer.from(payload, 'utf8'), { key: crypto.createPublicKey({ key: readPublicFile(), format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, sig);
  if (!ok) throw new Error('簽完自己驗不過（不該發生）');
  fs.writeFileSync(OUT, JSON.stringify({ payload, sig: sig.toString('base64') }, null, 2) + '\n');
  console.log('已簽章：v' + m[1] + '（commit ' + commit.slice(0, 7) + '）→ skyfarm-auto.release.json；請 commit 並 push。');
}

try {
  main();
} catch (e) {
  console.error('[sign-release] ' + e.message);
  process.exit(1);
}
