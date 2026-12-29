const mail = ['mail.yandex.ru'];
const assets = ['yastatic.net', 'yandex.ru', 'yandex.net', 'yandex.com'];
const image = {initiatorDomains: mail, resourceTypes: ['image']};
const proxy = /^https?:\/\/resize[.]yandex[.]net\/mailservice([/?]|$)/i;

const imageRules = [
  {id: 201, priority: 10, action: {type: 'block'}, condition: {
    ...image, excludedRequestDomains: assets, regexFilter: '^https?://'
  }},
  {id: 202, priority: 10, action: {type: 'block'}, condition: {
    ...image, regexFilter: proxy.source
  }}
];

function remoteImage(value) {
  let url;
  try { url = new URL(value); } catch { return false; }
  if (!['http:', 'https:'].includes(url.protocol)) return false;
  return proxy.test(url.href) ||
    !assets.some(domain => url.hostname === domain || url.hostname.endsWith('.' + domain));
}

// Scope the exception to the selected image, never to the sender or the whole inbox.
function imageExceptions(tabId, urls, occupied) {
  const rules = [];
  const allowed = new Set();
  let id = 1000;
  for (const value of new Set(urls)) {
    if (!remoteImage(value)) continue;
    const url = new URL(value);
    url.hash = '';
    if (url.username || url.password || /[|*^]/.test(url.href) || allowed.has(url.href)) continue;
    allowed.add(url.href);
    while (occupied.has(id)) id++;
    rules.push({
      id: id++, priority: 20, action: {type: 'allow'},
      condition: {...image, tabIds: [tabId], urlFilter: '|' + url.href + '|', isUrlFilterCaseSensitive: true}
    });
  }
  return rules;
}

globalThis.MailImages = Object.freeze({imageRules, remoteImage, imageExceptions});
