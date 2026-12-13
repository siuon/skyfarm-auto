// ==UserScript==
// @name         SkyFarm Auto 載入器（GitHub 版）
// @namespace    skyfarm-auto.github
// @version      1.0.0
// @description  從 GitHub 載入浮島農場 SkyFarm 遊戲輔助的最新版；每次都驗證發佈簽章與 SHA-256，對不上就不執行。之後發佈新版不用再更新這個載入器
// @match        https://phoenixruby.github.io/skyfarm/*
// @run-at       document-start
// @noframes
// @grant        none
// @downloadURL  none
// ==/UserScript==

// 這是「GitHub 簽章載入器」（2026-12-13 起）：安裝一次就好，之後發佈新版，各台電腦重新整理遊戲頁面就會載入新版。
//
// 每次開遊戲：
//   1. 抓 GitHub main 上的 skyfarm-auto.release.json（{ payload, sig }）
//   2. 用下面內建的公鑰驗證 sig 是不是發佈私鑰對 payload 簽的（私鑰只在發佈的那台電腦，不在 GitHub）
//   3. payload 寫著版本、固定的 commit 與 SHA-256：去抓「那個 commit」的 skyfarm-auto.js（內容不會再變），核對 SHA-256
//   4. 全部對了才執行；任何一步不對（被改過、抓不到、太大…）就不執行，左下角寫原因
// 開著遊戲時每 30 分鐘問一次有沒有新版，有就在左下角提示「重新整理就會套用」（不自動重新整理：重新整理後輔助一律回到 OFF）。
//
// @downloadURL none：Tampermonkey 不會自己去更新這個載入器（否則誰能改 GitHub，誰就能連公鑰一起換掉）。
// 要換載入器（例如換金鑰）時，手動重開安裝網址。

(function () {
  'use strict';

  const REPO = 'https://raw.githubusercontent.com/siuon/skyfarm-auto/';
  const RELEASE_URL = REPO + 'main/skyfarm-auto.release.json';
  // 發佈公鑰（ECDSA P-256；和專案裡的 release-public-key.json 同一把）
  const PUBLIC_KEY = { kty: 'EC', crv: 'P-256', x: 'ApQd94TtRB4vPH5vGW50T10Wca_I52zL0R6mWUXce1Y', y: 'oCJ4aRy2lLmpha9eZZ6ybGx6G_Yzkw0cf-wUNBM_3Io' };
  const MAX_RELEASE_BYTES = 16 * 1024;
  const MAX_SCRIPT_BYTES = 4 * 1024 * 1024;
  const CHECK_EVERY_MS = 30 * 60 * 1000;
  const NOTE_ID = 'skyfarm-auto-loader-note';

  let loadedVersion = null;

  // ── 抓檔：不帶 cookie、不帶來源網址、不跟隨轉址、不用快取，有大小上限 ──
  async function fetchBytes(url, max) {
    const r = await fetch(url, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
    if (!r.ok) throw new Error('下載失敗（HTTP ' + r.status + '）');
    const buf = await r.arrayBuffer();
    if (buf.byteLength > max) throw new Error('檔案太大');
    return new Uint8Array(buf);
  }

  const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  function b64(s) {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // ── 取得「驗過簽章」的發佈資訊 ──
  async function fetchRelease() {
    const raw = await fetchBytes(RELEASE_URL + '?t=' + Date.now(), MAX_RELEASE_BYTES);
    let rel;
    try {
      rel = JSON.parse(new TextDecoder().decode(raw));
    } catch (e) {
      throw new Error('發佈資訊格式不對');
    }
    if (!rel || typeof rel.payload !== 'string' || typeof rel.sig !== 'string') throw new Error('發佈資訊格式不對');
    let sig;
    try {
      sig = b64(rel.sig);
    } catch (e) {
      throw new Error('簽章格式不對');
    }
    if (sig.length !== 64) throw new Error('簽章格式不對');
    const key = await crypto.subtle.importKey('jwk', PUBLIC_KEY, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, new TextEncoder().encode(rel.payload));
    if (!ok) throw new Error('簽章不符（檔案可能被改過）');
    const p = JSON.parse(rel.payload);
    if (!p || p.name !== 'skyfarm-auto' || p.file !== 'skyfarm-auto.js' || !/^\d+\.\d+\.\d+$/.test(p.version) ||
        !/^[0-9a-f]{40}$/.test(p.commit) || !/^[0-9a-f]{64}$/.test(p.sha256)) {
      throw new Error('發佈資訊內容不對');
    }
    return p;
  }

  // ── 載入：驗簽章 → 抓固定 commit 的腳本 → 核對 SHA-256 → 執行 ──
  async function load() {
    const p = await fetchRelease();
    const bytes = await fetchBytes(REPO + p.commit + '/skyfarm-auto.js', MAX_SCRIPT_BYTES);
    const digest = hex(await crypto.subtle.digest('SHA-256', bytes));
    if (digest !== p.sha256) throw new Error('腳本的 SHA-256 和簽章裡的不符');
    const code = new TextDecoder().decode(bytes);
    if (code.indexOf("const VERSION = '" + p.version + "';") < 0) throw new Error('腳本版本和簽章裡的不符');
    loadedVersion = p.version;
    (0, Function)(code + '\n//# sourceURL=skyfarm-auto.js')(); // 只有驗證全部通過的位元組才會走到這裡
  }

  // ── 左下角的提示（載入器自己的；輔助沒載入時也看得到）──
  function note(text, onClick) {
    const show = () => {
      let el = document.getElementById(NOTE_ID);
      if (!el) {
        el = document.createElement('div');
        el.id = NOTE_ID;
        el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:2147483647;max-width:360px;padding:6px 10px;border-radius:8px;' +
          'background:rgba(40,40,40,.88);color:#fff;font:12px/1.5 sans-serif;cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,.3)';
        (document.body || document.documentElement).appendChild(el);
      }
      el.textContent = text;
      el.onclick = () => {
        el.remove();
        if (onClick) onClick();
      };
    };
    if (document.body) show();
    else document.addEventListener('DOMContentLoaded', show, { once: true });
  }

  async function checkUpdate() {
    try {
      const p = await fetchRelease();
      if (loadedVersion && p.version !== loadedVersion) {
        note('SkyFarm 輔助有新版 v' + p.version + '（目前 v' + loadedVersion + '）。點這裡重新整理就會套用（輔助會回到 OFF）', () => location.reload());
      }
    } catch (e) {
      // 檢查新版失敗不影響目前在跑的版本
    }
  }

  load().then(
    () => setInterval(checkUpdate, CHECK_EVERY_MS),
    (e) => {
      console.warn('[SkyFarm 載入器] 沒有載入：', e && e.message);
      note('SkyFarm 輔助沒有載入：' + ((e && e.message) || '未知錯誤') + '。重新整理再試（點這裡關掉）');
    }
  );
})();
