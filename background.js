import {DEFAULTS, normalizeSettings, buildRules, strictRules, blockedDomain} from './policy.js';

const net = chrome.declarativeNetRequest;
const site = '*://ya.ru/*';
const lifetime = 10 * 60 * 1000;
const alarmName = 'cookie-exceptions';
let queue = Promise.resolve();

async function configureChromium(settings, exceptions) {
  const permissions = chrome.contentSettings;
  if (!permissions) return;
  const enabled = settings.enabled && !settings.blockYandex;
  const privacy = enabled && settings.privacy;
  const mode = settings.strict
    ? (exceptions.length ? 'session' : 'block')
    : settings.cookieMode;
  // Chromium content settings are site-wide. Network rules keep other tabs
  // protected while one tab has a temporary exception.
  const set = (api, value) => value
    ? api.set({primaryPattern: site, setting: value, scope: 'regular'})
    : api.clear({scope: 'regular'});
  await Promise.all([
    set(permissions.location, privacy ? 'block' : null),
    set(permissions.notifications, privacy ? 'block' : null),
    set(permissions.cookies, enabled && mode !== 'unchanged'
      ? (mode === 'block' ? 'block' : 'session_only') : null)
  ]);
}

async function applySettings(change = {}) {
  const {settings: raw} = await chrome.storage.local.get('settings');
  const settings = normalizeSettings(change.settings ?? raw);
  const {exceptions: saved = {}} = await chrome.storage.session.get('exceptions');
  const exceptions = settings.enabled && settings.strict && !settings.blockYandex ? {...saved} : {};
  if (change.removeTab !== undefined) delete exceptions[change.removeTab];
  if (change.allowTab !== undefined) {
    if (!settings.strict || !settings.enabled || settings.blockYandex) throw Error('Включите строгий режим.');
    exceptions[change.allowTab] = Date.now() + lifetime;
  }
  for (const [tab, expires] of Object.entries(exceptions)) {
    if (expires <= Date.now()) delete exceptions[tab];
  }
  const tabs = Object.keys(exceptions).map(Number);
  const dynamic = buildRules(settings);
  const session = strictRules(settings, tabs);
  const [previous, previousSession] = await Promise.all([net.getDynamicRules(), net.getSessionRules()]);
  // Install stricter cookie rules before lifting any previous restrictions.
  await net.updateSessionRules({removeRuleIds: previousSession.map(r => r.id), addRules: session});
  await net.updateDynamicRules({removeRuleIds: previous.map(r => r.id), addRules: dynamic});
  await configureChromium(settings, tabs);
  await chrome.storage.session.set({exceptions});
  for (const id of Object.keys(saved)) {
    if (!exceptions[id]) {
      chrome.tabs.sendMessage(Number(id), {type:'COOKIE_EXPIRED'}).catch(() => {});
    }
  }
  if (tabs.length) await chrome.alarms.create(alarmName, {when: Math.min(...Object.values(exceptions))});
  else await chrome.alarms.clear(alarmName);
  const status = {ok: true, ruleCount: dynamic.length + session.length};
  await chrome.storage.local.set({status, settings});
  if (settings.blockYandex && !raw?.blockYandex) {
    const open = await chrome.tabs.query({url: site});
    await Promise.allSettled(open.map(tab => chrome.tabs.update(tab.id, {url: 'https://www.google.com/'})));
  }
  return {settings, status};
}

function synchronize(change) {
  const task = queue.then(() => applySettings(change));
  queue = task.catch(async error => {
    await chrome.storage.local.set({status: {ok: false, error: String(error.message || error)}});
    console.error('Cannot apply extension settings:', error);
  });
  return task;
}

chrome.runtime.onInstalled.addListener(() => synchronize());
chrome.runtime.onStartup.addListener(() => synchronize());
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings && !changes.status) synchronize();
});
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === alarmName) synchronize();
});
async function forgetTab(tabId) {
  const {exceptions} = await chrome.storage.session.get('exceptions');
  if (exceptions?.[tabId]) await synchronize({removeTab: tabId});
}
chrome.tabs.onRemoved.addListener(forgetTab);
chrome.tabs.onUpdated.addListener((id, change) => {
  if (change.url && !/^https?:\/\/ya\.ru\//.test(change.url)) forgetTab(id);
});

async function report(tab) {
  if (!tab?.url || !/^https?:\/\/ya\.ru\//.test(tab.url)) return null;
  const {exceptions = {}} = await chrome.storage.session.get('exceptions');
  const result = {tabId: tab.id, expires: exceptions[tab.id] || 0, cleaned: null, blocked: null, domains: {}};
  try {
    const stats = await chrome.tabs.sendMessage(tab.id, {type: 'PAGE_STATS'});
    result.cleaned = stats?.cleaned ?? null;
  } catch { /* The active tab may still be loading. */ }
  try {
    const matches = await net.getMatchedRules({tabId: tab.id});
    result.blocked = 0;
    for (const match of matches.rulesMatchedInfo) {
      const domain = blockedDomain(match.rule.ruleId);
      if (!domain) continue;
      result.domains[domain] = (result.domains[domain] || 0) + 1;
      result.blocked++;
    }
  } catch { /* Some browsers limit feedback to a toolbar gesture. */ }
  return result;
}

async function handle(message, sender) {
  if (!sender.url?.startsWith(chrome.runtime.getURL(''))) throw Error('Недоступно для сайта.');
  const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
  if (message.type === 'GET_STATUS') {
    await queue;
    const {settings, status} = await chrome.storage.local.get(['settings','status']);
    return {settings: normalizeSettings(settings || DEFAULTS), status, report: await report(tab)};
  }
  if (message.type === 'SAVE_SETTINGS') return synchronize({settings: message.settings});
  if (message.type === 'COOKIE_EXCEPTION') {
    if (!tab?.url || !/^https?:\/\/ya\.ru\//.test(tab.url) || tab.id !== message.tabId) {
      throw Error('Откройте настройки на нужной вкладке ya.ru.');
    }
    const change = message.allow ? {allowTab: tab.id} : {removeTab: tab.id};
    const result = await synchronize(change);
    await chrome.tabs.reload(tab.id);
    return result;
  }
  throw Error('Неизвестная команда.');
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'COOKIE_STATE' && sender.tab && /^https?:\/\/ya\.ru\//.test(sender.url)) {
    chrome.storage.session.get('exceptions').then(({exceptions}) => {
      sendResponse({allowed: (exceptions?.[sender.tab.id] || 0) > Date.now()});
    }, () => sendResponse({allowed: false}));
    return true;
  }
  if (!['GET_STATUS','SAVE_SETTINGS','COOKIE_EXCEPTION'].includes(message?.type)) return;
  handle(message, sender).then(result => sendResponse({ok: true, ...result}),
    error => sendResponse({ok: false, error: String(error.message || error)}));
  return true;
});
