// Connect-wallet fallback links for browsers with no injected provider.
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RefinedPixConnect = api;
})(typeof globalThis !== "undefined" ? globalThis : null, function () {
  const UP_SCHEME = "io.universaleverything.universalprofiles";
  const UP_DOWNLOAD = "https://my.universalprofile.cloud/apps?network=mainnet";
  const UP_IOS = "https://apps.apple.com/us/app/universal-profiles/id6702018631";
  const UP_ANDROID = "https://play.google.com/store/apps/details?id=io.universaleverything.universalprofiles";
  const RABBY_OPEN = "https://go.rabby.io/mobile/";
  const RABBY_DOWNLOAD = "https://rabby.io/?platform=mobile";
  const RABBY_IOS = "https://apps.apple.com/us/app/rabby-wallet-crypto-evm/id6474381673";
  const RABBY_ANDROID = "https://play.google.com/store/apps/details?id=com.debank.rabbymobile";
  const COPY_HINT = "Open this link in UP Mobile or Rabby browser";

  function pageUrl(href) {
    try {
      const url = new URL(href);
      return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
    } catch {
      return "";
    }
  }

  function isIPadDesktopUa(ua, maxTouchPoints) {
    return /Macintosh/i.test(ua || "") && Number(maxTouchPoints || 0) > 1;
  }

  function isHandoffDevice(ua, maxTouchPoints) {
    return /Android|iPhone|iPad|iPod/i.test(ua || "") || isIPadDesktopUa(ua, maxTouchPoints);
  }

  function isAndroidChrome(ua) {
    const value = String(ua || "");
    return /Android/i.test(value) && /Chrome\//i.test(value) && !/EdgA|OPR\/|SamsungBrowser|Firefox|FxiOS/i.test(value);
  }

  function isIOS(ua, maxTouchPoints) {
    return /iPhone|iPad|iPod/i.test(ua || "") || isIPadDesktopUa(ua, maxTouchPoints);
  }

  function isAndroid(ua) {
    return /Android/i.test(ua || "");
  }

  function upAppBrowserDeepLink(href) {
    const target = pageUrl(href);
    return target ? `${UP_SCHEME}://browser?url=${encodeURIComponent(target)}` : "";
  }

  function upAppBrowserIntentUrl(href, fallbackUrl) {
    const target = pageUrl(href);
    if (!target) return "";
    const fallback = fallbackUrl || UP_DOWNLOAD;
    return `intent://browser?url=${encodeURIComponent(target)}#Intent;scheme=${UP_SCHEME};package=${UP_SCHEME};S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
  }

  function rabbyOpenDappUrl(href) {
    const target = pageUrl(href);
    return target ? `${RABBY_OPEN}?_cmd=open-dapp&dapp=${encodeURIComponent(target)}` : RABBY_DOWNLOAD;
  }

  function upGetUrl(ua, maxTouchPoints) {
    if (isIOS(ua, maxTouchPoints)) return UP_IOS;
    if (isAndroid(ua)) return UP_ANDROID;
    return UP_DOWNLOAD;
  }

  function rabbyGetUrl(ua, maxTouchPoints) {
    if (isIOS(ua, maxTouchPoints)) return RABBY_IOS;
    if (isAndroid(ua)) return RABBY_ANDROID;
    return RABBY_DOWNLOAD;
  }

  function connectChoices(input) {
    const href = input && input.href;
    const ua = (input && input.ua) || "";
    const maxTouchPoints = input && input.maxTouchPoints;
    const handoff = isHandoffDevice(ua, maxTouchPoints);
    const upHref = handoff
      ? (isAndroidChrome(ua) ? upAppBrowserIntentUrl(href, UP_DOWNLOAD) : upAppBrowserDeepLink(href))
      : upGetUrl(ua, maxTouchPoints);
    const rabbyHref = handoff ? rabbyOpenDappUrl(href) : rabbyGetUrl(ua, maxTouchPoints);
    return {
      handoff,
      up: { label: "UP Mobile", href: upHref || upGetUrl(ua, maxTouchPoints) },
      rabby: { label: "Rabby Wallet", href: rabbyHref || rabbyGetUrl(ua, maxTouchPoints) },
      copyHint: COPY_HINT,
      siteUrl: pageUrl(href),
    };
  }

  return {
    UP_SCHEME,
    UP_DOWNLOAD,
    UP_IOS,
    UP_ANDROID,
    RABBY_OPEN,
    RABBY_DOWNLOAD,
    RABBY_IOS,
    RABBY_ANDROID,
    COPY_HINT,
    pageUrl,
    isHandoffDevice,
    isAndroidChrome,
    upAppBrowserDeepLink,
    upAppBrowserIntentUrl,
    rabbyOpenDappUrl,
    connectChoices,
  };
});
