(() => {
  'use strict';
  const searchParams = new Set(['clid','from','win','src','yclid','yadclid','yadordid']);
  const externalParams = new Set(['yclid','yadclid','yadordid']);
  // Branded domains plus separate service domains listed at https://yandex.ru/all
  // Checked 2026-12-25; a local list, never fetched by the installed extension.
  const serviceDomains = Object.freeze([
    'ya.ru','yandex.ru','yandex.com','yandex.by','yandex.kz','yandex.uz','yandex.com.tr',
    'yandex.cloud','yandex.net','yandex-team.ru','kinopoisk.ru','berizaryad.ru',
    'shedevrum.ai','sourcecraft.dev','elama.ru'
  ]);
  const redirectHost = /^(?:ya\.ru|(?:www\.|clck\.)?yandex\.(?:ru|com))$/;
  const redirectPath = /^\/(?:search\/_sttc|clck|jclck|redir|redirect|go)(?:\/|$)/;
  const navigationTags = new Set(['primary_reqid','parent-reqid','parent_reqid','rnd','serp-reload-from']);
  function isOpaque(value, base = 'https://ya.ru/') {
    try {
      const url = new URL(value, base);
      return redirectHost.test(url.hostname) && redirectPath.test(url.pathname);
    } catch { return false; }
  }
  const isTracking = (key, params) => params.has(key.toLowerCase()) || /^utm_/i.test(key);
  function stripParams(params, names) {
    let changed = false;
    const keys = new Set();
    params.forEach((value, key) => keys.add(key));
    for (const key of keys) {
      if (isTracking(key, names)) { params.delete(key); changed = true; }
    }
    return changed;
  }
  function cleanFragment(hash) {
    if (!hash) return hash;
    const text = hash.slice(1);
    const separator = text.indexOf('?');
    // Keep ordinary anchors, routes and tokens. Only edit query-shaped fragments.
    const prefix = separator < 0 ? '' : text.slice(0, separator + 1);
    const query = separator < 0 ? text : text.slice(separator + 1);
    if (!/^[^=&?#]+=[^#]*$/.test(query)) return hash;
    const params = new URLSearchParams(query);
    if (!stripParams(params, externalParams)) return hash;
    const remaining = params.toString();
    return remaining ? '#' + prefix + remaining : (prefix ? '#' + prefix.slice(0,-1) : '');
  }
  function cleanUrl(value, base = 'https://ya.ru/') {
    let url;
    try { url = new URL(value, base); } catch { return value; }
    if (!['http:', 'https:'].includes(url.protocol)) return value;
    for (let depth = 0; depth < 3; depth++) {
      if (!redirectHost.test(url.hostname) || !redirectPath.test(url.pathname)) break;
      const target = ['url','u','target','to','redirect_url','destination','dest'].map(key => url.searchParams.get(key)).find(Boolean);
      if (!target) break;
      try {
        const next = new URL(target);
        if (!['http:', 'https:'].includes(next.protocol) || next.username || next.password) break;
        url = next;
      } catch { break; }
    }
    const params = url.hostname === 'ya.ru' && /^\/(?:search|video(?:\/search)?)\/?$/.test(url.pathname) ? searchParams : externalParams;
    stripParams(url.searchParams, params);
    if (url.hostname === 'ya.ru' && /^\/(?:search|(?:video|images)(?:\/search)?)\/?$/.test(url.pathname)) {
      stripParams(url.searchParams, navigationTags);
    }
    url.hash = cleanFragment(url.hash);
    return url.href;
  }
  function isYandexServiceHost(hostname) {
    const host = String(hostname).toLowerCase().replace(/\.$/,'');
    return host.endsWith('.yandex') || serviceDomains.some(domain => host === domain || host.endsWith('.' + domain));
  }
  function isYandexServiceUrl(value, base = 'https://ya.ru/') {
    let url;
    try { url = new URL(cleanUrl(value, base), base); } catch { return false; }
    if (!['http:','https:'].includes(url.protocol)) return false;
    // Opaque click counters may lead to ANY site; never classify them as a service.
    if (redirectHost.test(url.hostname) && redirectPath.test(url.pathname)) return false;
    if (!isYandexServiceHost(url.hostname)) return false;
    // These are search UI navigation, not unwanted company services.
    if (/^(ya\.ru|yandex\.(ru|com))$/.test(url.hostname) &&
        /^\/(search|images|video)(\/|$)/.test(url.pathname)) return false;
    return true;
  }
  globalThis.YaCleanLinks = Object.freeze({cleanUrl,isOpaque,isYandexServiceHost,isYandexServiceUrl,serviceDomains});
})();
