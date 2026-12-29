import {normalizeSettings} from './policy.js';

const form = document.querySelector('#options');
const status = document.querySelector('#status');
const save = document.querySelector('#save');
const block = document.querySelector('#block-yandex');
const cookie = document.querySelector('#allow-cookie');
const keys = ['enabled','localHome','clean','privacy','strict','satire'];
const byId = id => document.getElementById(id);
let settings;
let tabReport;

function show(message, error = false) {
  status.textContent = 'v' + chrome.runtime.getManifest().version + ' · ' + message;
  status.classList.toggle('error', error);
}

function showReport(report) {
  tabReport = report;
  byId('report').hidden = !report;
  if (!report) return;
  byId('cleaned').textContent = report.cleaned ?? '—';
  byId('blocked').textContent = report.blocked ?? '—';
  if (report.blocked === null) byId('blocked').title = 'Откройте настройки через значок на панели браузера';
  const list = byId('domain-list');
  list.replaceChildren();
  for (const [site, count] of Object.entries(report.domains).sort((a,b) => b[1] - a[1])) {
    const item = document.createElement('li');
    item.textContent = site + ' · ' + count;
    list.append(item);
  }
  byId('domains').hidden = !list.childElementCount;
}

function updateControls() {
  const strict = form.elements.strict.checked;
  if (strict) form.elements.privacy.checked = true;
  form.elements.privacy.disabled = strict;
  byId('cookie-options').hidden = strict;
  byId('exception').hidden = !tabReport || !strict || !settings.strict || !settings.enabled || settings.blockYandex;
  const temporary = tabReport?.expires > Date.now();
  cookie.textContent = temporary ? 'Снова блокировать cookies' : 'Разрешить cookies на 10 минут';
  block.textContent = settings.blockYandex ? 'Unblock Yandex' : 'Block Yandex';
  block.setAttribute('aria-pressed', String(settings.blockYandex));
  byId('block-note').textContent = settings.blockYandex
    ? 'Блокировка включена. Открыть ya.ru можно после Unblock Yandex.'
    : 'Закрыть доступ к ya.ru и перейти на Google без передачи запроса.';
}

function fill(raw) {
  settings = normalizeSettings(raw);
  for (const key of keys) form.elements[key].checked = settings[key];
  form.elements.cookieMode.value = settings.cookieMode;
  updateControls();
}

async function request(message) {
  const reply = await chrome.runtime.sendMessage(message);
  if (!reply?.ok || reply.status?.ok === false) throw new Error(reply?.error || reply?.status?.error || 'Нет ответа от расширения');
  return reply;
}

async function apply(next) {
  save.disabled = block.disabled = true;
  try {
    const result = await request({type: 'SAVE_SETTINGS', settings: next});
    fill(result.settings);
    show(settings.blockYandex ? 'ya.ru заблокирован' : 'Сохранено. Обновите открытую страницу ya.ru.');
  } catch (error) {
    show(error.message, true);
  } finally {
    save.disabled = block.disabled = false;
  }
}

form.elements.strict.addEventListener('change', updateControls);
form.addEventListener('submit', event => {
  event.preventDefault();
  const next = Object.fromEntries(keys.map(key => [key, form.elements[key].checked]));
  apply({...settings, ...next, cookieMode: form.elements.cookieMode.value});
});
block.addEventListener('click', () => apply({...settings, blockYandex: !settings.blockYandex}));
byId('manage-sites').addEventListener('click', async () => {
  try {
    await chrome.tabs.create({url: chrome.runtime.getURL('editor.html')});
  } catch {
    show('Не удалось открыть список сайтов.', true);
  }
});
cookie.addEventListener('click', async () => {
  cookie.disabled = true;
  try {
    await request({type: 'COOKIE_EXCEPTION', tabId: tabReport.tabId, allow: tabReport.expires <= Date.now()});
    window.close();
  } catch (error) {
    show(error.message, true);
    cookie.disabled = false;
  }
});

const permissions = ['cookies'];
if (chrome.runtime.getManifest().permissions.includes('contextualIdentities')) {
  byId('isolation').hidden = false;
  byId('isolated').addEventListener('click', async () => {
    try {
      if (!await chrome.permissions.request({permissions})) return;
      const name = 'Только поиск';
      const [existing] = await chrome.contextualIdentities.query({name});
      const identity = existing || await chrome.contextualIdentities.create({name, color: 'blue', icon: 'fingerprint'});
      await chrome.tabs.create({cookieStoreId: identity.cookieStoreId, url: 'https://ya.ru/'});
    } catch (error) {
      show('Контейнер недоступен. Проверьте настройки Firefox.', true);
    }
  });
}

const mailPermission = {origins: [MailOptions.origin]};
const mailAccess = byId('mail-access');
const mailStatus = byId('mail-status');
let granted = false;
async function showMail() {
  granted = await chrome.permissions.contains(mailPermission);
  byId('mail-options').hidden = !granted;
  mailAccess.textContent = granted ? 'Отключить доступ к почте' : 'Разрешить доступ к mail.yandex.ru';
  mailStatus.textContent = granted
    ? 'Настройки сохраняются сразу. Для применения сетевых фильтров обновите почту.'
    : 'Доступ нужен для очистки интерфейса и защиты при чтении писем.';
  const {mail} = await chrome.storage.local.get('mail');
  const options = MailOptions.settings(mail);
  for (const input of byId('mail-options').querySelectorAll('input')) {
    input.checked = options[input.name.replace(/^mail-/, '')];
  }
}
mailAccess.addEventListener('click', async () => {
  try {
    if (granted) await chrome.permissions.remove(mailPermission);
    else await chrome.permissions.request(mailPermission);
    await showMail();
  } catch {
    mailStatus.textContent = 'Разрешение можно выдать из меню расширения на панели браузера.';
  }
});
async function saveMail(change) {
  const {mail} = await chrome.storage.local.get('mail');
  await chrome.storage.local.set({mail: {...MailOptions.settings(mail), ...change}});
  mailStatus.textContent = 'Сохранено. Для применения сетевых фильтров обновите почту.';
}
byId('mail-options').addEventListener('change', event => {
  saveMail({[event.target.name.replace(/^mail-/, '')]: event.target.checked});
});
byId('mail-reset').addEventListener('click', () => saveMail({width: MailOptions.defaults.width}));

try {
  const result = await request({type: 'GET_STATUS'});
  showReport(result.report);
  fill(result.settings);
  await showMail();
  show(settings.blockYandex ? 'ya.ru заблокирован' : settings.enabled
    ? 'Защита активна. Правил сети: ' + result.status.ruleCount : 'Расширение выключено.');
} catch (error) {
  show(error.message, true);
}
