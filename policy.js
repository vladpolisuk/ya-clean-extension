export const DEFAULTS = Object.freeze({
  enabled: true,
  localHome: true,
  clean: true,
  privacy: true,
  cookieMode: 'session'
});

export const TRACKER_DOMAINS = Object.freeze([
  'mc.yandex.ru', 'mc.yandex.com', 'mc.webvisor.org', 'webvisor.com',
  'appmetrica.yandex.ru', 'yabs.yandex.ru', 'an.yandex.ru',
  'ads.yandex.ru', 'adfox.ru', 'yandexadexchange.net', 'clck.yandex.ru'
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
  for (const key of ['enabled', 'localHome', 'clean', 'privacy']) {
    if (typeof value[key] === 'boolean') settings[key] = value[key];
  }
  if (['session', 'block', 'unchanged'].includes(value.cookieMode)) settings.cookieMode = value.cookieMode;
  return settings;
}

export function buildRules(raw) {
  const s = normalizeSettings(raw);
  if (!s.enabled) return [];
  const rules = [];
  if (s.localHome) rules.push({
    id: 1, priority: 100,
    action: {type: 'redirect', redirect: {extensionPath: '/home.html'}},
    condition: {regexFilter: '^https?://ya\\.ru/([?].*)?$', resourceTypes: ['main_frame']}
  });
  if (s.privacy) {
    rules.push({
      id: 10, priority: 10, action: {type: 'block'},
      condition: {initiatorDomains: ['ya.ru'], requestDomains: TRACKER_DOMAINS, resourceTypes: SUBRESOURCES}
    }, {
      id: 11, priority: 10, action: {type: 'block'},
      condition: {
        initiatorDomains: ['ya.ru'],
        regexFilter: '^https?://(ya\\.ru|yandex\\.ru)/(clck|jclck|watch|search/(log|stat))(/|[?]|$)',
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
    });
  }
  if (s.cookieMode === 'block') rules.push({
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
  });
  return rules;
}
