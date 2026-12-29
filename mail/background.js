import './settings.js';
import './images.js';

const script = {
  id: 'mail',
  matches: [MailOptions.origin],
  js: ['links.js', 'mail/settings.js', 'mail/images.js', 'mail/content.js'],
  css: ['mail/mail.css'],
  runAt: 'document_start',
  persistAcrossSessions: true
};

export async function registerMail() {
  const granted = await chrome.permissions.contains({origins: script.matches});
  const registered = await chrome.scripting.getRegisteredContentScripts({ids: [script.id]});
  if (granted && !registered.length) await chrome.scripting.registerContentScripts([script]);
  if (!granted && registered.length) await chrome.scripting.unregisterContentScripts({ids: [script.id]});
  return granted;
}

export function mailRules(options) {
  const rules = [];
  if (options.clean) rules.push({
    id: 200, priority: 10, action: {type: 'block'},
    condition: {
      initiatorDomains: ['mail.yandex.ru'],
      requestDomains: ['an.yandex.ru', 'an.yandex.com', 'yabs.yandex.ru', 'yabs.yandex.com',
        'adfox.ru', 'ads.yandex.ru', 'yandexadexchange.net', 'mc.yandex.ru', 'mc.yandex.com',
        'mc.webvisor.org', 'webvisor.com'],
      excludedResourceTypes: ['main_frame']
    }
  });
  if (options.images) rules.push(...MailImages.imageRules);
  return rules;
}

export async function replaceImages(tabId, urls = []) {
  const net = chrome.declarativeNetRequest;
  const previous = await net.getSessionRules();
  const removeRuleIds = previous.filter(rule => rule.id >= 1000 && rule.condition.tabIds.includes(tabId))
    .map(rule => rule.id);
  const occupied = new Set(previous.map(rule => rule.id));
  const addRules = MailImages.imageExceptions(tabId, urls, occupied);
  if (addRules.length) {
    const {mail, mailAccess, settings} = await chrome.storage.local.get(['mail', 'mailAccess', 'settings']);
    if (!mailAccess || !settings?.enabled || !MailOptions.settings(mail).images) return {count: 0};
    await chrome.alarms.create('images-' + tabId, {delayInMinutes: 1});
  } else if (removeRuleIds.length) {
    await chrome.alarms.clear('images-' + tabId);
  }
  if (removeRuleIds.length || addRules.length) await net.updateSessionRules({removeRuleIds, addRules});
  return {count: addRules.length};
}
