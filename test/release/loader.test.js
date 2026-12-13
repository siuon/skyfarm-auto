'use strict';
/*
 * GitHub 簽章載入器（skyfarm-auto.loader.github.user.js）的行為測試。
 * 用 Node 內建的 WebCrypto 產生一組「測試用」金鑰，把載入器內建的公鑰換成測試公鑰，在 vm 裡跑載入器：
 * 假的 fetch 回傳我們準備的發佈資訊與腳本，確認「只有簽章、SHA-256、版本都對才執行」，其他一律不執行。
 * 最後一段把載入器本身改壞（突變），確認這些測試真的會抓到。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '..', '..');
const LOADER_SRC = fs.readFileSync(path.join(ROOT, 'skyfarm-auto.loader.github.user.js'), 'utf8');
const REPO = 'https://raw.githubusercontent.com/siuon/skyfarm-auto/';
const COMMIT = 'a'.repeat(40);

const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const other = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwkOf = (k) => { const j = k.export({ format: 'jwk' }); return { kty: j.kty, crv: j.crv, x: j.x, y: j.y }; };
const TEST_JWK = jwkOf(publicKey);

const KEY_LINE = /const PUBLIC_KEY = \{[^}]*\};/;
const withKey = (src, jwk) => src.replace(KEY_LINE, 'const PUBLIC_KEY = ' + JSON.stringify(jwk) + ';');

const script = (version, body = 'window.__ran = (window.__ran || 0) + 1;') => Buffer.from("(function(){ const VERSION = '" + version + "'; " + body + ' })();\n');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
function release(bytes, o = {}) {
  const payload = JSON.stringify(Object.assign({ name: 'skyfarm-auto', version: '9.9.9', commit: COMMIT, file: 'skyfarm-auto.js', sha256: sha(bytes), signedAt: '2026-12-13T00:00:00Z' }, o.fields || {}));
  const signed = o.signPayload !== undefined ? o.signPayload : payload;
  const sig = crypto.sign('sha256', Buffer.from(signed, 'utf8'), { key: o.key || privateKey, dsaEncoding: 'ieee-p1363' });
  return Buffer.from(JSON.stringify({ payload, sig: o.sig || sig.toString('base64') }));
}

// 在 vm 裡跑載入器。files：網址（不含 ?t=）→ Buffer 或 { status }；回傳觀察結果
// storage：{ 鍵: 值 } 的物件（會被改寫，方便檢查）；storageBlocked：讀寫都丟錯（私密視窗、被封鎖）
async function runLoader({ src = withKey(LOADER_SRC, TEST_JWK), files, storage = {}, storageBlocked = false }) {
  const fetched = [];
  const notes = [];
  const intervals = [];
  let reloaded = 0;
  const el = () => ({ style: {}, remove() { this.removed = true; }, set textContent(v) { notes.push(v); this._t = v; }, get textContent() { return this._t; } });
  const document = {
    body: { appendChild() {} },
    documentElement: { appendChild() {} },
    getElementById: () => null,
    createElement: el,
    addEventListener() {},
  };
  const sandbox = {
    fetch: async (url, opt) => {
      fetched.push({ url, opt });
      const key = url.split('?')[0];
      const f = files[key];
      if (!f) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
      if (f.status) return { ok: false, status: f.status, arrayBuffer: async () => new ArrayBuffer(0) };
      return { ok: true, status: 200, arrayBuffer: async () => f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) };
    },
    crypto: crypto.webcrypto,
    TextEncoder, TextDecoder, atob, Uint8Array, ArrayBuffer, JSON, Array, Error, Date, Promise,
    console: { warn() {}, log() {} },
    setInterval: (fn, ms) => { intervals.push({ fn, ms }); return 1; },
    document,
    location: { reload: () => { reloaded += 1; } },
    localStorage: {
      getItem: (k) => { if (storageBlocked) throw new Error('SecurityError'); return Object.prototype.hasOwnProperty.call(storage, k) ? storage[k] : null; },
      setItem: (k, v) => { if (storageBlocked) throw new Error('SecurityError'); storage[k] = String(v); },
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox);
  await settle();
  return { ran: sandbox.__ran || 0, fetched, notes, intervals, reload: () => reloaded, sandbox };
}

// WebCrypto 的運算在背景執行緒，要給它一點真實時間
function settle() { return new Promise((r) => setTimeout(r, 120)); }

const relUrl = REPO + 'main/skyfarm-auto.release.json';
const jsUrl = REPO + COMMIT + '/skyfarm-auto.js';

test('簽章、SHA-256、版本都對：執行腳本一次；之後每 30 分鐘檢查新版', async () => {
  const js = script('9.9.9');
  const r = await runLoader({ files: { [relUrl]: release(js), [jsUrl]: js } });
  assert.equal(r.ran, 1);
  assert.deepEqual(r.notes, []);
  assert.equal(r.intervals.length, 1);
  assert.equal(r.intervals[0].ms, 30 * 60 * 1000);
});

test('抓檔方式：發佈資訊加時間參數、不用快取、不帶 cookie／來源、不跟隨轉址；腳本抓的是「固定 commit」的網址', async () => {
  const js = script('9.9.9');
  const r = await runLoader({ files: { [relUrl]: release(js), [jsUrl]: js } });
  assert.match(r.fetched[0].url, /^https:\/\/raw\.githubusercontent\.com\/siuon\/skyfarm-auto\/main\/skyfarm-auto\.release\.json\?t=\d+$/);
  assert.equal(r.fetched[1].url, jsUrl);
  for (const f of r.fetched) assert.deepEqual({ ...f.opt }, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
});

test('腳本內容被改過（SHA-256 對不上）：不執行，左下角說明', async () => {
  const js = script('9.9.9');
  const evil = script('9.9.9', 'window.__ran = 999;');
  const r = await runLoader({ files: { [relUrl]: release(js), [jsUrl]: evil } });
  assert.equal(r.ran, 0);
  assert.match(r.notes.join(), /SHA-256 和簽章裡的不符/);
});

test('發佈資訊被改過（換了雜湊但簽章是舊的）：不執行，也不去抓腳本', async () => {
  const evil = script('9.9.9', 'window.__ran = 999;');
  const good = release(script('9.9.9'));
  const obj = JSON.parse(good.toString());
  const p = JSON.parse(obj.payload);
  p.sha256 = sha(evil);
  obj.payload = JSON.stringify(p);
  const r = await runLoader({ files: { [relUrl]: Buffer.from(JSON.stringify(obj)), [jsUrl]: evil } });
  assert.equal(r.ran, 0);
  assert.equal(r.fetched.length, 1, '簽章不符就停，不抓腳本');
  assert.match(r.notes.join(), /簽章不符/);
});

test('用別把私鑰簽的（例如 GitHub 被盜、對方自己簽）：不執行', async () => {
  const js = script('9.9.9');
  const r = await runLoader({ files: { [relUrl]: release(js, { key: other.privateKey }), [jsUrl]: js } });
  assert.equal(r.ran, 0);
  assert.match(r.notes.join(), /簽章不符/);
});

test('簽章長度不對、不是 base64、發佈資訊不是 JSON、欄位缺少或格式不對：都不執行', async () => {
  const js = script('9.9.9');
  const cases = [
    release(js, { sig: 'AAAA' }),
    release(js, { sig: '!!!不是base64' }),
    Buffer.from('不是 JSON'),
    Buffer.from(JSON.stringify({ payload: 1, sig: 'x' })),
    release(js, { fields: { commit: 'main' } }),
    release(js, { fields: { name: 'other' } }),
    release(js, { fields: { version: '1.0' } }),
    release(js, { fields: { file: '../evil.js' } }),
  ];
  for (const rel of cases) {
    const r = await runLoader({ files: { [relUrl]: rel, [jsUrl]: js } });
    assert.equal(r.ran, 0, rel.toString().slice(0, 80));
    assert.equal(r.notes.length, 1);
  }
});

test('腳本裡的版本號和簽章裡的不一樣：不執行', async () => {
  const js = script('9.9.8');
  const r = await runLoader({ files: { [relUrl]: release(js, { fields: { version: '9.9.9' } }), [jsUrl]: js } });
  assert.equal(r.ran, 0);
  assert.match(r.notes.join(), /版本和簽章裡的不符/);
});

test('抓不到（GitHub 連不上、404）：不執行，左下角說明、遊戲照常', async () => {
  const js = script('9.9.9');
  for (const files of [{}, { [relUrl]: { status: 503 } }, { [relUrl]: release(js) }]) {
    const r = await runLoader({ files });
    assert.equal(r.ran, 0);
    assert.match(r.notes.join(), /沒有載入/);
  }
});

test('檔案太大（超過上限）：不執行', async () => {
  const js = Buffer.concat([script('9.9.9'), Buffer.alloc(4 * 1024 * 1024 + 1, 0x20)]);
  const r = await runLoader({ files: { [relUrl]: release(js), [jsUrl]: js } });
  assert.equal(r.ran, 0);
  assert.match(r.notes.join(), /太大/);
});

test('開著時檢查到新版：左下角提示，點了才重新整理（不自動重新整理）；同版本不提示；檢查失敗不影響', async () => {
  const js = script('9.9.9');
  const files = { [relUrl]: release(js), [jsUrl]: js };
  const r = await runLoader({ files });
  const tick = async () => { r.intervals[0].fn(); await settle(); };
  await tick();
  assert.deepEqual(r.notes, [], '同版本不提示');
  files[relUrl] = release(script('9.9.10'), { fields: { version: '9.9.10', sha256: sha(script('9.9.10')) } });
  await tick();
  assert.match(r.notes.join(), /有新版 v9\.9\.10（目前 v9\.9\.9）/);
  assert.equal(r.reload(), 0, '不自動重新整理');
  files[relUrl] = { status: 500 };
  await tick();
  assert.equal(r.ran, 1, '舊版照跑，沒有重跑');
});

test('檢查新版時遇到簽章不符的發佈資訊：不提示（不能被假的新版騙去重新整理）', async () => {
  const js = script('9.9.9');
  const files = { [relUrl]: release(js), [jsUrl]: js };
  const r = await runLoader({ files });
  files[relUrl] = release(script('9.9.10'), { fields: { version: '9.9.10' }, key: other.privateKey });
  r.intervals[0].fn();
  await settle();
  assert.deepEqual(r.notes, []);
});

test('載入器的標頭：只在遊戲網站、@grant none、文件開始時、不讓 Tampermonkey 自己更新載入器（@downloadURL none）、沒有 @require', () => {
  const h = /==UserScript==([\s\S]*?)==\/UserScript==/.exec(LOADER_SRC)[1];
  assert.match(h, /@match\s+https:\/\/phoenixruby\.github\.io\/skyfarm\/\*\s*$/m);
  assert.match(h, /@grant\s+none\s*$/m);
  assert.match(h, /@run-at\s+document-start\s*$/m);
  assert.match(h, /@noframes/);
  assert.match(h, /@downloadURL\s+none\s*$/m);
  assert.doesNotMatch(h, /@updateURL/);
  assert.doesNotMatch(h, /@require/);
  assert.match(h, /@name\s+SkyFarm Auto 載入器（GitHub 版）\s*$/m, '名稱和舊版一樣，Tampermonkey 才會當成更新而不是另一支');
  assert.match(h, /@namespace\s+skyfarm-auto\.github\s*$/m);
});

test('載入器內建的公鑰＝專案裡的 release-public-key.json', () => {
  const m = /const PUBLIC_KEY = (\{[^}]*\});/.exec(LOADER_SRC);
  assert.ok(m);
  const embedded = vm.runInNewContext('(' + m[1] + ')');
  const file = JSON.parse(fs.readFileSync(path.join(ROOT, 'release-public-key.json'), 'utf8'));
  assert.deepEqual({ ...embedded }, file);
});

test('載入器沒有其他危險寫法：不用 innerHTML、eval、localStorage；只有一個執行點，而且在核對 SHA-256 之後', () => {
  assert.doesNotMatch(LOADER_SRC, /innerHTML|\beval\(|GM_|removeItem|clear\(\)/);
  const uses = LOADER_SRC.match(/localStorage\.\w+\(([^)]*)\)/g) || [];
  assert.equal(uses.length, 2, '只讀、寫一次');
  for (const u of uses) assert.match(u, /\(MAXVER_KEY/, 'localStorage 只碰自己的鍵：' + u);
  assert.match(LOADER_SRC, /const MAXVER_KEY = 'skyfarm-auto-loader-maxver';/);
  const execAt = LOADER_SRC.indexOf('(0, Function)(code');
  assert.ok(execAt > 0);
  assert.equal(LOADER_SRC.split('Function)(').length - 1, 1, '只有一個執行點');
  assert.ok(LOADER_SRC.indexOf("if (digest !== p.sha256)") < execAt, '核對 SHA-256 在執行之前');
  assert.ok(LOADER_SRC.indexOf('const p = await fetchRelease();') < execAt, '驗簽章在執行之前');
});

// ───── 防降版：記住這台瀏覽器執行過的最高版本 ─────
const MAXKEY = 'skyfarm-auto-loader-maxver';

test('載入成功就記下版本；之後 GitHub 上換回較舊的正式簽章（降版）：不執行，左下角說明', async () => {
  const storage = {};
  const js = script('9.9.9');
  const r1 = await runLoader({ files: { [relUrl]: release(js), [jsUrl]: js }, storage });
  assert.equal(r1.ran, 1);
  assert.equal(storage[MAXKEY], '9.9.9');
  const old = script('9.9.8');
  const r2 = await runLoader({ files: { [relUrl]: release(old, { fields: { version: '9.9.8' } }), [jsUrl]: old }, storage });
  assert.equal(r2.ran, 0, '較舊的版本不執行，即使簽章是真的');
  assert.match(r2.notes.join(), /v9\.9\.8 比這台上次執行過的 v9\.9\.9 還舊（可能被降版）/);
  assert.equal(r2.fetched.length, 1, '降版就停，連腳本都不抓');
  assert.equal(storage[MAXKEY], '9.9.9', '紀錄不會被往回改');
});

test('同版本照常執行；較新的版本執行並把紀錄往上改；版本比大小是數字比（0.10.0 > 0.9.9）', async () => {
  const storage = { [MAXKEY]: '0.9.9' };
  const js = script('0.10.0');
  const r = await runLoader({ files: { [relUrl]: release(js, { fields: { version: '0.10.0' } }), [jsUrl]: js }, storage });
  assert.equal(r.ran, 1);
  assert.equal(storage[MAXKEY], '0.10.0');
  const same = await runLoader({ files: { [relUrl]: release(js, { fields: { version: '0.10.0' } }), [jsUrl]: js }, storage });
  assert.equal(same.ran, 1);
});

test('驗證沒過（簽章不符、雜湊不符）的版本不會被記進最高版本（否則可以用假的高版本號把正式版鎖死）', async () => {
  const storage = { [MAXKEY]: '9.9.9' };
  const fake = script('99.0.0');
  await runLoader({ files: { [relUrl]: release(fake, { fields: { version: '99.0.0' }, key: other.privateKey }), [jsUrl]: fake }, storage });
  assert.equal(storage[MAXKEY], '9.9.9');
  const js = script('10.0.0');
  await runLoader({ files: { [relUrl]: release(js, { fields: { version: '10.0.0' } }), [jsUrl]: script('10.0.0', 'window.__ran = 999;') }, storage });
  assert.equal(storage[MAXKEY], '9.9.9', 'SHA-256 不符的不記');
});

test('紀錄是壞資料（不是 x.y.z）：當作沒有紀錄，照常載入並寫回正確的值', async () => {
  const storage = { [MAXKEY]: '<script>' };
  const js = script('9.9.9');
  const r = await runLoader({ files: { [relUrl]: release(js), [jsUrl]: js }, storage });
  assert.equal(r.ran, 1);
  assert.equal(storage[MAXKEY], '9.9.9');
});

test('儲存空間用不了（私密視窗、被封鎖）：照常載入（這時擋不了降版），不會丟錯', async () => {
  const js = script('9.9.9');
  const r = await runLoader({ files: { [relUrl]: release(js), [jsUrl]: js }, storageBlocked: true });
  assert.equal(r.ran, 1);
  assert.deepEqual(r.notes, []);
});

test('開著時檢查到「較舊」的版本（降版、或快取）：不提示重新整理', async () => {
  const js = script('9.9.9');
  const files = { [relUrl]: release(js), [jsUrl]: js };
  const r = await runLoader({ files });
  files[relUrl] = release(script('9.9.8'), { fields: { version: '9.9.8', sha256: sha(script('9.9.8')) } });
  r.intervals[0].fn();
  await settle();
  assert.deepEqual(r.notes, []);
});

// ───── 突變：把載入器的關鍵檢查改壞，上面的情境一定要抓到 ─────
test('突變檢查：拿掉任何一道防線，被竄改的腳本或發佈資訊就會被執行（＝測試抓得到）', async () => {
  const js = script('9.9.9');
  const evil = script('9.9.9', 'window.__ran = 999;');
  const forgedOtherKey = release(evil, { key: other.privateKey });
  const scenarios = [
    { name: '腳本被改', files: { [relUrl]: release(js), [jsUrl]: evil } },
    { name: '別把私鑰簽', files: { [relUrl]: forgedOtherKey, [jsUrl]: evil } },
    { name: '降版', storage: { 'skyfarm-auto-loader-maxver': '9.9.10' }, files: { [relUrl]: release(js), [jsUrl]: js } },
    { name: '版本不符', files: { [relUrl]: release(script('9.9.8'), { fields: { version: '9.9.9', sha256: sha(script('9.9.8')) } }), [jsUrl]: script('9.9.8') } },
  ];
  const mutants = [
    ['不擋降版', 'if (maxVer && cmpVer(p.version, maxVer) < 0) {', 'if (false) {'],
    ['不驗簽章', "if (!ok) throw new Error('簽章不符（檔案可能被改過）');", ''],
    ['不核對 SHA-256', "if (digest !== p.sha256) throw new Error('腳本的 SHA-256 和簽章裡的不符');", ''],
    ['不核對版本', "if (code.indexOf(\"const VERSION = '\" + p.version + \"';\") < 0) throw new Error('腳本版本和簽章裡的不符');", ''],
  ];
  for (const [name, find, rep] of mutants) {
    assert.equal(LOADER_SRC.split(find).length - 1, 1, '原文對不上：' + name);
    const src = withKey(LOADER_SRC.replace(find, rep), TEST_JWK);
    let caught = false;
    for (const sc of scenarios) {
      const r = await runLoader({ src, files: sc.files, storage: Object.assign({}, sc.storage || {}) });
      if (r.ran > 0) caught = true;
    }
    assert.ok(caught, '突變沒被抓到：' + name);
  }
});
