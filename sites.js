(() => {
  'use strict';
  const defaults = Object.freeze([
    'gosuslugi.ru','xn--h1ajim.xn--p1ai','znanierussian.ru','znanierussia.ru',
    'ruwiki.ru','rutube.ru','vk.com','vk.ru','vkontakte.ru','vkvideo.ru','vkvideo.com',
    'vkplay.ru','vkplay.live','vk.company','vk.team','vk.me','vk.link','vk.cc','vkmusic.ru',
    'vklive.ru','vk-apps.ru','rustore.ru','ok.ru','odnoklassniki.ru','mail.ru','dzen.ru',
    'zen.yandex.ru','max.ru','youla.ru','yula.ru',
    'ya.ru','yandex.ru','yandex.com','yandex.by','yandex.kz','yandex.uz','yandex.com.tr',
    'yandex.cloud','yandex.net','yandex-team.ru','kinopoisk.ru','berizaryad.ru',
    'shedevrum.ai','sourcecraft.dev','elama.ru','*.yandex'
  ]);

  function normalize(value) {
    if (typeof value !== 'string') return '';
    const text = value.trim().toLowerCase();
    if (text === '*.yandex' || text === '.yandex') return '*.yandex';
    const address = text.replace(/^https?:\/\//, '').replace(/^\/\//, '');
    const authority = address.split(/[/?#]/, 1)[0];
    if (!authority || /[\s@\\%]/.test(authority)) return '';
    let host;
    try { host = new URL('https://' + address).hostname.replace(/\.$/, ''); }
    catch { return ''; }
    if (host.length > 253 || !host.includes('.') || /\.\d+$/.test(host)) return '';
    return host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))
      ? host : '';
  }

  // An absent list upgrades to the original filters. An empty list is intentional.
  function rules(value) {
    const entries = new Map();
    for (const raw of Array.isArray(value) ? value : defaults) {
      if (typeof raw !== 'string') continue;
      const allow = raw.startsWith('!');
      const domain = normalize(allow ? raw.slice(1) : raw);
      if (domain) entries.set(domain, allow ? '!' + domain : domain);
    }
    return [...entries.values()];
  }

  let blocked, allowed;
  function configure(value) {
    const list = rules(value);
    blocked = new Set(list.filter(item => !item.startsWith('!')));
    allowed = new Set(list.filter(item => item.startsWith('!')).map(item => item.slice(1)));
  }
  configure();

  function isBlocked(hostname) {
    let host = hostname.toLowerCase().replace(/\.$/, '');
    if (/[^\x00-\x7f]/.test(host)) host = normalize(host);
    while (host.includes('.')) {
      if (allowed.has(host)) return false;
      if (blocked.has(host)) return true;
      host = host.slice(host.indexOf('.') + 1);
    }
    return blocked.has('*.' + host);
  }

  globalThis.YaCleanSites = Object.freeze({defaults, normalize, rules, configure, isBlocked});
})();
