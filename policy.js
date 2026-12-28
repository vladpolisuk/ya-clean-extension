export const DEFAULTS = Object.freeze({
  enabled: true,
  localHome: true,
  clean: true,
  privacy: true,
  strict: false,
  blockYandex: false,
  satire: true,
  cookieMode: 'session'
});

export const TRACKER_DOMAINS = Object.freeze([
  'mc.yandex.ru', 'mc.yandex.com', 'mc.webvisor.org', 'webvisor.com',
  'appmetrica.yandex.ru', 'yabs.yandex.ru', 'an.yandex.ru',
  'ads.yandex.ru', 'adfox.ru', 'yandexadexchange.net', 'clck.yandex.ru',
  'adfstat.yandex.ru', 'mc.yandex.by', 'mc.yandex.kz', 'mc.yandex.com.tr',
  'metrika.yandex.ru', 'an.yandex.com', 'yabs.yandex.com'
]);

const SUBRESOURCES = ['script', 'image', 'xmlhttprequest', 'ping', 'sub_frame', 'other', 'websocket'];
export const TRACKING_PARAMS = [
  'clid', 'from', 'win', 'src', 'yclid', 'yadclid', 'yadordid',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'utm_id',
  'utm_source_platform', 'utm_creative_format', 'utm_marketing_tactic'
];
const BASE_TRACKING_PARAMS = TRACKING_PARAMS.slice(0, 10);
const EXTRA_TRACKING_PARAMS = TRACKING_PARAMS.slice(10);

export function normalizeSettings(value = {}) {
  const settings = { ...DEFAULTS };
  for (const key of ['enabled', 'localHome', 'clean', 'privacy', 'strict', 'blockYandex', 'satire']) {
    if (typeof value[key] === 'boolean') settings[key] = value[key];
  }
  if (['session', 'block', 'unchanged'].includes(value.cookieMode)) settings.cookieMode = value.cookieMode;
  if (settings.strict) settings.privacy = true;
  return settings;
}

export function blockedDomain(id) {
  if (id >= 100 && id < 100 + TRACKER_DOMAINS.length) return TRACKER_DOMAINS[id - 100];
  return ({2:'ya.ru',11:'ya.ru / yandex.ru',12:'Счётчики переходов',13:'Алиса',
    15:'Подсказки',18:'Ссылки через Яндекс',19:'Счётчики Яндекса'})[id];
}

export function buildRules(raw) {
  const s = normalizeSettings(raw);
  if (s.blockYandex) return [
    {id: 2, priority: 1000, action: {type: 'block'},
      condition: {requestDomains: ['ya.ru'], excludedResourceTypes: ['main_frame']}},
    {id: 3, priority: 1000, action: {type: 'redirect', redirect: {url: 'https://www.google.com/'}},
      condition: {regexFilter: '^https?://ya\\.ru(:[0-9]+)?/', resourceTypes: ['main_frame']}},
    {id: 4, priority: 999, action: {type: 'block'},
      condition: {requestDomains: ['ya.ru'], resourceTypes: ['main_frame']}}
  ];
  if (!s.enabled) return [];
  const rules = [];
  if (s.localHome) rules.push({
    id: 1, priority: 100,
    action: {type: 'redirect', redirect: {extensionPath: '/home.html'}},
    condition: {regexFilter: '^https?://ya\\.ru/([?].*)?$', resourceTypes: ['main_frame']}
  });
  if (s.privacy) {
    for (const [index, domain] of TRACKER_DOMAINS.entries()) {
      rules.push({id: 100 + index, priority: 15, action: {type: 'block'},
        condition: {initiatorDomains: ['ya.ru'], requestDomains: [domain], resourceTypes: SUBRESOURCES}});
    }
    rules.push({
      id: 11, priority: 10, action: {type: 'block'},
      condition: {
        initiatorDomains: ['ya.ru'],
        regexFilter: '^https?://(ya\\.ru|yandex\\.ru)/(clck|jclck|watch|search/(log|stat|logevent)|log/(click|view))(/|[?]|$)',
        resourceTypes: SUBRESOURCES
      }
    }, {
      id: 12, priority: 10, action: {type: 'block'},
      condition: {initiatorDomains: ['ya.ru'], resourceTypes: ['ping']}
    }, {
      id: 13, priority: 10, action: {type: 'block'},
      condition: {
        initiatorDomains: ['ya.ru'],
        requestDomains: ['alice.yandex.ru', 'alice.yandex.com'],
        resourceTypes: SUBRESOURCES
      }
    }, {
      id: 14, priority: 20,
      action: {type: 'redirect', redirect: {transform: {queryTransform: {removeParams: TRACKING_PARAMS}}}},
      condition: {
        regexFilter: '^https?://ya\\.ru/(search|video(/search)?)/?[?]([^#]*&)?(' + BASE_TRACKING_PARAMS.join('|') + ')=',
        // removeParams is case-sensitive. Mixed-case parameters are instead
        // cleaned by content.js; matching them here would cause redirect loops.
        isUrlFilterCaseSensitive: true,
        resourceTypes: ['main_frame']
      }
    }, {
      id: 15, priority: 10, action: {type: 'block'},
      condition: {
        initiatorDomains: ['ya.ru'],
        regexFilter: '^https?://(suggest\\.yandex\\.(ru|com)/|(ya\\.ru|yandex\\.ru)/(suggest/|suggest-ya[.]cgi))',
        resourceTypes: ['xmlhttprequest', 'script']
      }
    }, {
      // Separate regex keeps each compiled rule below Chromium's 2 KB limit.
      id: 16, priority: 20,
      action: {type: 'redirect', redirect: {transform: {queryTransform: {removeParams: TRACKING_PARAMS}}}},
      condition: {
        regexFilter: '^https?://ya\\.ru/(search|video(/search)?)/?[?]([^#]*&)?(' + EXTRA_TRACKING_PARAMS.join('|') + ')=',
        isUrlFilterCaseSensitive: true, resourceTypes: ['main_frame']
      }
    }, {
      id: 17, priority: 20,
      action: {type: 'redirect', redirect: {transform: {queryTransform: {
        removeParams: ['primary_reqid','parent-reqid','parent_reqid','rnd','serp-reload-from']
      }}}},
      condition: {
        regexFilter: '^https?://ya\\.ru/(search|video(/search)?|images(/search)?)/?[?]([^#]*&)?(primary_reqid|parent-reqid|parent_reqid|rnd|serp-reload-from)=',
        isUrlFilterCaseSensitive: true, resourceTypes: ['main_frame']
      }
    }, {
      id: 19, priority: 10, action: {type: 'block'},
      condition: {initiatorDomains: ['ya.ru'], resourceTypes: ['ping','xmlhttprequest','image'],
        regexFilter: '^https?://(ya\\.ru|yandex\\.ru)/(search/(click|view|telemetry)|metrika/|webvisor/|turbo/metrics/)'}
    });
  }
  if (s.strict) rules.push({
    id: 18, priority: 40, action: {type: 'block'},
    condition: {initiatorDomains: ['ya.ru'], resourceTypes: ['main_frame','sub_frame'],
      regexFilter: '^https?://(ya\\.ru|((www|clck)\\.)?yandex\\.(ru|com))/(search/_sttc|clck|jclck|redir|redirect|go)(/|[?]|$)'}
  });
  if (!s.strict && s.cookieMode === 'block') rules.push(cookieRule());
  return rules;
}

function cookieRule() {
  return {
    id: 20, priority: 30,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [{header: 'cookie', operation: 'remove'}],
      responseHeaders: [{header: 'set-cookie', operation: 'remove'}]
    },
    condition: {regexFilter: '^https?://ya\\.ru/', resourceTypes: [
      'main_frame', 'sub_frame', 'script', 'stylesheet', 'image', 'font', 'media',
      'xmlhttprequest', 'ping', 'other', 'websocket'
    ]}
  };
}

export function strictRules(raw, exceptions = []) {
  const settings = normalizeSettings(raw);
  if (!settings.enabled || settings.blockYandex || !settings.strict) return [];
  const rule = cookieRule();
  if (exceptions.length) rule.condition.excludedTabIds = exceptions;
  return [rule];
}
