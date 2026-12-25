import {copyFile, mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.argv[2] || 'dist/firefox');
const read = file => readFile(join(root, file), 'utf8');
const write = (file, data) => writeFile(join(output, file), data);
const manifest = JSON.parse(await read('manifest.json'));
delete manifest.minimum_chrome_version;
manifest.permissions = ['storage', 'declarativeNetRequest'];
manifest.background = {scripts: ['background.js'], type: 'module'};
manifest.browser_specific_settings = {
  gecko: {
    id: 'ya-clean-extension@vladpolisuk.github.io',
    strict_min_version: '142.0',
    data_collection_permissions: {required: ['none']}
  }
};
manifest.description = 'Локальная главная, чистая выдача и поиск по фото. Фильтры телеметрии и cookies для ya.ru.';
manifest.content_scripts.unshift({
  matches: manifest.host_permissions,
  js: ['privacy.js'],
  run_at: 'document_start',
  all_frames: true
});
await mkdir(join(output, 'icons'), {recursive: true});
await write('manifest.json', JSON.stringify(manifest, null, 2) + '\n');
for (const file of [...Object.values(manifest.icons), 'clean.css', 'home.html', 'home.css',
  'home.js', 'links.js', 'results.js', 'popup.css']) {
  await copyFile(join(root, file), join(output, file));
}
await write('privacy.js', await read('firefox/privacy.js'));
for (const file of ['content.js', 'popup.js', 'background.js', 'policy.js']) {
  let source = (await read(file)).replaceAll('chrome.', 'browser.');
  if (file === 'background.js') {
    const start = source.indexOf('  // clear()');
    const end = source.indexOf('  const status =', start);
    if (start < 0 || end < 0) throw new Error('Review the Chromium settings block');
    source = source.slice(0, start) + source.slice(end);
  }
  if (file === 'policy.js') {
    source = source.replace("cookieMode: 'session'", "cookieMode: 'unchanged'");
  }
  await write(file, source);
}
const popup = (await read('popup.html'))
  .replace('<option value="session">Только сеансовые</option>', '')
  .replace('Блокировать полностью', 'Удалять заголовки Cookie и Set-Cookie')
  .replace('В таком случае выберите «Только сеансовые».', 'При проблемах выберите «Настройки браузера».')
  .replace('Полная блокировка', 'Блокировка заголовков')
  .replace('геолокацию и уведомления', 'запросы геолокации и уведомлений');
await write('popup.html', popup);
