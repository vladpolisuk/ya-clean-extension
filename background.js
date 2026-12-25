import { DEFAULTS, normalizeSettings, buildRules } from './policy.js';

let queue = Promise.resolve();
async function applySettings() {
  const { settings: raw } = await chrome.storage.local.get('settings');
  const settings = normalizeSettings(raw);
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map(rule => rule.id), addRules: buildRules(settings)
  });
  // clear() removes only settings owned by THIS extension, not the user's settings.
  await Promise.all([
    chrome.contentSettings.cookies.clear({scope: 'regular'}),
    chrome.contentSettings.location.clear({scope: 'regular'}),
    chrome.contentSettings.notifications.clear({scope: 'regular'})
  ]);
  if (settings.enabled) {
    if (settings.privacy) await Promise.all([
      chrome.contentSettings.location.set({primaryPattern: '*://ya.ru/*', setting: 'block', scope: 'regular'}),
      chrome.contentSettings.notifications.set({primaryPattern: '*://ya.ru/*', setting: 'block', scope: 'regular'})
    ]);
    if (settings.cookieMode !== 'unchanged') {
      await chrome.contentSettings.cookies.set({
        primaryPattern: '*://ya.ru/*',
        setting: settings.cookieMode === 'block' ? 'block' : 'session_only', scope: 'regular'
      });
    }
  }
  const status = {ok: true, ruleCount: buildRules(settings).length};
  await chrome.storage.local.set({status});
  return {settings, status};
}

function synchronize() {
  queue = queue.catch(() => {}).then(applySettings);
  queue.catch(async error => {
    await chrome.storage.local.set({status: {ok: false, error: String(error.message || error)}});
    console.error('Cannot apply extension settings:', error);
  });
  return queue;
}

chrome.runtime.onInstalled.addListener(async () => {
  const {settings} = await chrome.storage.local.get('settings');
  if (!settings) await chrome.storage.local.set({settings: {...DEFAULTS}});
  await synchronize();
});
chrome.runtime.onStartup.addListener(() => { synchronize(); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) synchronize();
});
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== 'SAVE_SETTINGS' && message?.type !== 'GET_STATUS') return;
  (async () => {
    if (message.type === 'SAVE_SETTINGS') {
      await chrome.storage.local.set({settings: normalizeSettings(message.settings)});
    }
    return {ok: true, ...await synchronize()};
  })().then(sendResponse, error => sendResponse({ok: false, error: String(error.message || error)}));
  return true;
});
