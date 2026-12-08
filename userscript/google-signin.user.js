// ==UserScript==
// @name         Google sign-in autofill (Scio)
// @namespace    https://github.com/lofcz/authenticator
// @version      2.0.0
// @description  Sign in to ${ACCOUNT} on Google: password, skip the phone prompt for the authenticator code from the local 2fa-bridge; approve consent only for gchat.
// @author       lofcz
// @match        https://accounts.google.com/*
// @match        http://127.0.0.1/*
// @run-at       document-idle
// @connect      127.0.0.1
// @connect      localhost
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @grant        window.close
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // Menu values win over the constants below.
  const CONFIG = {
    account: "YOUR_ACCOUNT",
    password: "YOUR_PASSWORD",
    totpHost: '127.0.0.1',
    totpPort: 17321,
    totpAccount: 'work',          // 2fa alias of the Google account
    totpMinRemaining: 4,          // wait for the next code when the current one is about to expire
    trustDevice: true,            // tick "don't ask again on this device"
    // gchat (local CLI) OAuth client: only for this client are the account picked and consent approved automatically.
    gchatClientId: 'YOUR_CLIENT_ID.apps.googleusercontent.com',   // client_id from ~/gchat-client.json (or set it from the menu)
    stepDelayMs: 350,
    timeoutMs: 120000,
  };
  const LOG = '[google-signin]';
  const get = (k) => { const v = GM_getValue(k, undefined); return v === undefined || v === '' ? CONFIG[k] : v; };
  GM_registerMenuCommand('Set account', () => { const v = prompt('Google account', get('account')); if (v !== null) GM_setValue('account', v.trim()); });
  GM_registerMenuCommand('Set password', () => { const v = prompt('Password'); if (v !== null) GM_setValue('password', v); });
  GM_registerMenuCommand('Set 2fa alias', () => { const v = prompt('2fa account/alias', get('totpAccount')); if (v !== null) GM_setValue('totpAccount', v.trim()); });
  GM_registerMenuCommand('Set gchat OAuth client id', () => { const v = prompt('client_id', get('gchatClientId')); if (v !== null) GM_setValue('gchatClientId', v.trim()); });
  GM_registerMenuCommand('Clear stored credentials', () => { GM_setValue('account', ''); GM_setValue('password', ''); });

  // gchat's confirmation page on the loopback port: close the tab.
  if (location.hostname === '127.0.0.1') {
    if (document.title === 'gchat sign-in done') setTimeout(() => window.close(), 700);
    return;
  }

  const href = () => { try { return decodeURIComponent(decodeURIComponent(location.href)); } catch { return location.href; } };
  if (href().includes(get('gchatClientId'))) sessionStorage.setItem('gchat-signin', '1');
  const gchatFlow = sessionStorage.getItem('gchat-signin') === '1';
  const hinted = new URL(location.href).searchParams.get('login_hint') === get('account');

  const visible = (el) => !!el && el.offsetParent !== null && !el.disabled;
  const q = (sel) => [...document.querySelectorAll(sel)].find(visible);
  const pageMentionsAccount = () => (document.body?.innerText ?? '').toLowerCase().includes(get('account').toLowerCase());
  const setValue = (input, value) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const clickButton = (re) => {
    const b = [...document.querySelectorAll('button, [role="button"], [role="link"], input[type="submit"]')]
      .find((el) => visible(el) && re.test((el.innerText || el.value || el.getAttribute('aria-label') || '').trim()));
    if (b) { b.click(); return true; }
    return false;
  };
  const next = (id) => setTimeout(() => { const b = q('#' + id + ' button, #' + id); if (b) b.click(); else clickButton(/^(Další|Next)$/i); }, CONFIG.stepDelayMs);
  const totp = () => new Promise((resolve, reject) => {
    const ask = () => GM_xmlhttpRequest({
      method: 'GET', timeout: 5000,
      url: 'http://' + CONFIG.totpHost + ':' + CONFIG.totpPort + '/totp?account=' + encodeURIComponent(get('totpAccount')),
      onload: (r) => {
        try {
          const j = JSON.parse(r.responseText);
          if (!j.code) return reject(new Error(j.error || 'no code'));
          if (j.remaining < CONFIG.totpMinRemaining) return setTimeout(ask, (j.remaining + 1) * 1000);
          resolve(String(j.code));
        } catch (e) { reject(e); }
      },
      onerror: () => reject(new Error('2fa-bridge not reachable')), ontimeout: () => reject(new Error('2fa-bridge timeout')),
    });
    ask();
  });

  const done = new Set();
  const once = (key) => (done.has(key + location.pathname) ? false : (done.add(key + location.pathname), true));
  const step = async () => {
    const account = get('account');
    // 1. Account: pick/type it only when the sign-in is clearly for it (gchat, or login_hint); otherwise leave the choice to you.
    if (gchatFlow || hinted) {
      const chooser = q('[data-identifier="' + account + '"], [data-email="' + account + '"]');
      if (chooser && once('choose')) { console.log(LOG, 'choose account'); chooser.click(); return; }
      const email = q('input[type="email"]');
      if (email && !email.value && once('email')) { console.log(LOG, 'email'); setValue(email, account); next('identifierNext'); return; }
    }
    // Everything below only for this account's own sign-in.
    if (!pageMentionsAccount()) return;
    // 2. Password.
    const pw = q('input[type="password"][name="Passwd"], input[type="password"]');
    if (pw && once('password')) { console.log(LOG, 'password'); setValue(pw, get('password')); next('passwordNext'); return; }
    // 3. 2FA code page.
    const pin = q('input[name="totpPin"], #totpPin, input[autocomplete="one-time-code"]');
    if (pin && once('totp')) {
      console.log(LOG, 'authenticator code');
      const code = await totp();
      setValue(pin, code);
      if (CONFIG.trustDevice) for (const box of document.querySelectorAll('input[type="checkbox"]')) if (visible(box) && !box.checked) box.click();
      next('totpNext');
      return;
    }
    // 4. Choose the authenticator app among the 2FA options.
    const option = q('[data-challengetype="6"]') ||
      [...document.querySelectorAll('[role="link"], li, div[data-challengeid]')].find((el) => visible(el) && /Google Authenticator|ověřovací kód z aplikace/i.test(el.innerText || ''));
    if (option && once('select')) { console.log(LOG, 'choose authenticator'); option.click(); return; }
    // 5. Phone prompt by default: go to the other options.
    if (/\/challenge\/(dp|az|ipp|sk|ootp)|\/challenge\/(?!totp|pwd|selection)/.test(location.pathname) && once('other')) {
      if (clickButton(/^(Zkusit jiný způsob|Try another way|Vyzkoušet jiný způsob)$/i)) { console.log(LOG, 'try another way'); return; }
      done.delete('other' + location.pathname);
    }
    // 6. Consent: only for gchat, never for other apps.
    if (gchatFlow && /\/(consent|oauth|signin\/oauth)/.test(location.pathname)) {
      for (const box of document.querySelectorAll('input[type="checkbox"]')) if (visible(box) && !box.checked) box.click();
      if (clickButton(/^(Pokračovat|Continue|Povolit|Allow)$/i)) console.log(LOG, 'consent');
    }
  };
  const started = Date.now();
  let busy = false;
  const timer = setInterval(async () => {
    if (Date.now() - started > CONFIG.timeoutMs) return clearInterval(timer);
    if (busy) return;
    busy = true;
    try { await step(); } catch (e) { console.warn(LOG, e); } finally { busy = false; }
  }, 600);
})();
