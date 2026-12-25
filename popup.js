import { normalizeSettings } from './policy.js';
const form = document.querySelector('#options');
const status = document.querySelector('#status');
const save = document.querySelector('#save');
function fill(settings) {
  for (const key of ['enabled', 'localHome', 'clean', 'privacy']) form.elements[key].checked = settings[key];
  form.elements.cookieMode.value = settings.cookieMode;
}
function show(message, error = false) { status.textContent = 'v' + chrome.runtime.getManifest().version + ' · ' + message; status.classList.toggle('error', error); }
try {
  const result = await chrome.runtime.sendMessage({type: 'GET_STATUS'});
  if (!result?.ok) throw new Error(result?.error || 'Нет ответа от расширения');
  fill(normalizeSettings(result.settings));
  show(result.settings.enabled ? 'Защита активна. Правил сети: ' + result.status.ruleCount : 'Расширение выключено. Ограничения сняты.');
} catch (error) { show(error.message, true); }
form.addEventListener('submit', async event => {
  event.preventDefault();
  save.disabled = true;
  const settings = Object.fromEntries(['enabled', 'localHome', 'clean', 'privacy'].map(key => [key, form.elements[key].checked]));
  settings.cookieMode = form.elements.cookieMode.value;
  try {
    const result = await chrome.runtime.sendMessage({type: 'SAVE_SETTINGS', settings});
    if (!result?.ok) throw new Error(result?.error || 'Не удалось сохранить');
    show('Сохранено. Обновите открытую страницу ya.ru.');
  } catch (error) { show(error.message, true); }
  finally { save.disabled = false; }
});
