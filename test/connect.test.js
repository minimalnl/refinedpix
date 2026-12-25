const test = require("node:test");
const assert = require("node:assert/strict");
const Connect = require("../connect.js");

const PAGE = "https://refinedpix.com/?view=mine";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36";
const ANDROID_FIREFOX = "Mozilla/5.0 (Android 14; Mobile; rv:121.0) Gecko/121.0 Firefox/121.0";
const DESKTOP = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

test("UP Mobile deep link encodes the current page once", () => {
  assert.equal(
    Connect.upAppBrowserDeepLink(PAGE),
    "io.universaleverything.universalprofiles://browser?url=https%3A%2F%2Frefinedpix.com%2F%3Fview%3Dmine",
  );
  assert.equal(Connect.upAppBrowserDeepLink("javascript:alert(1)"), "");
});

test("Android Chrome uses the official UP intent with the download fallback", () => {
  const href = Connect.upAppBrowserIntentUrl(PAGE, Connect.UP_DOWNLOAD);
  assert.equal(
    href,
    "intent://browser?url=https%3A%2F%2Frefinedpix.com%2F%3Fview%3Dmine#Intent;scheme=io.universaleverything.universalprofiles;package=io.universaleverything.universalprofiles;S.browser_fallback_url=https%3A%2F%2Fmy.universalprofile.cloud%2Fapps%3Fnetwork%3Dmainnet;end",
  );
  assert.equal(Connect.isAndroidChrome(ANDROID_CHROME), true);
  assert.equal(Connect.isAndroidChrome(ANDROID_FIREFOX), false);
});

test("Rabby open-dapp uses the verified go.rabby.io universal link", () => {
  assert.equal(
    Connect.rabbyOpenDappUrl(PAGE),
    "https://go.rabby.io/mobile/?_cmd=open-dapp&dapp=https%3A%2F%2Frefinedpix.com%2F%3Fview%3Dmine",
  );
});

test("mobile fallback opens the site in UP Mobile or Rabby and keeps the copy hint", () => {
  const iphone = Connect.connectChoices({ href: PAGE, ua: IPHONE, maxTouchPoints: 5 });
  assert.equal(iphone.handoff, true);
  assert.equal(iphone.up.label, "UP Mobile");
  assert.equal(iphone.up.href, Connect.upAppBrowserDeepLink(PAGE));
  assert.equal(iphone.rabby.label, "Rabby Wallet");
  assert.equal(iphone.rabby.href, Connect.rabbyOpenDappUrl(PAGE));
  assert.equal(iphone.copyHint, "Open this link in UP Mobile or Rabby browser");
  assert.equal(iphone.siteUrl, PAGE);

  const android = Connect.connectChoices({ href: PAGE, ua: ANDROID_CHROME, maxTouchPoints: 5 });
  assert.equal(android.handoff, true);
  assert.equal(android.up.href, Connect.upAppBrowserIntentUrl(PAGE, Connect.UP_DOWNLOAD));
  assert.equal(android.rabby.href, Connect.rabbyOpenDappUrl(PAGE));
});

test("desktop with no provider offers official download pages", () => {
  const desktop = Connect.connectChoices({ href: PAGE, ua: DESKTOP, maxTouchPoints: 0 });
  assert.equal(desktop.handoff, false);
  assert.equal(desktop.up.href, Connect.UP_DOWNLOAD);
  assert.equal(desktop.rabby.href, Connect.RABBY_DOWNLOAD);
  assert.equal(Connect.UP_IOS, "https://apps.apple.com/us/app/universal-profiles/id6702018631");
  assert.equal(Connect.RABBY_IOS, "https://apps.apple.com/us/app/rabby-wallet-crypto-evm/id6474381673");
  assert.equal(Connect.RABBY_ANDROID, "https://play.google.com/store/apps/details?id=com.debank.rabbymobile");
});
