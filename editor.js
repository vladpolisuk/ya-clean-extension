'use strict';
const byId = id => document.getElementById(id);
const {defaults, normalize, rules} = YaCleanSites;
const list = byId('list');
const search = byId('search');
const dialog = byId('edit');
const addresses = byId('addresses');
const domainOf = rule => rule.replace(/^!/, '');
const display = domain => domain === 'xn--h1ajim.xn--p1ai' ? 'руни.рф' : domain;
let current = [];
let editing;
let saving = false;

function status(message, error = false) {
  const node = byId('status');
  node.textContent = message;
  node.classList.toggle('error', error);
}

function button(text, domain, handler) {
  const node = document.createElement('button');
  node.textContent = text;
  node.setAttribute('aria-label', text + ' ' + domain);
  node.addEventListener('click', handler);
  return node;
}

function render() {
  const query = search.value.trim().toLowerCase();
  const matches = current.filter(rule => {
    const domain = domainOf(rule);
    return domain.includes(query) || display(domain).includes(query);
  });
  matches.sort((a, b) => display(domainOf(a)).localeCompare(display(domainOf(b)), 'ru'));
  byId('count').textContent = query ? 'Найдено: ' + matches.length
    : 'Скрывать: ' + current.filter(rule => !rule.startsWith('!')).length +
      ' · Показывать: ' + current.filter(rule => rule.startsWith('!')).length;
  byId('clear').disabled = !current.length;
  list.replaceChildren();
  for (const rule of matches) {
    const domain = display(domainOf(rule));
    const row = document.createElement('li');
    const title = document.createElement('span');
    title.textContent = domain;
    if (rule.startsWith('!')) {
      const label = document.createElement('small');
      label.textContent = 'Показывать';
      title.append(label);
    }
    const edit = button('Изменить', domain, () => {
      editing = rule;
      byId('domain').value = domain;
      byId('mode').value = rule.startsWith('!') ? '!' : '';
      byId('edit-status').textContent = '';
      dialog.showModal();
      byId('domain').select();
    });
    const remove = button('Удалить', domain, () => {
      const remaining = current.filter(item => item !== rule);
      YaCleanSites.configure(remaining);
      const inherited = YaCleanSites.isBlocked(domainOf(rule));
      const message = inherited
        ? domain + ' всё ещё скрыт правилом для родительского домена. Добавьте исключение «Показывать».'
        : 'Удалено правило для ' + domain;
      save(remaining, message);
    });
    remove.className = 'danger';
    row.append(title, edit, remove);
    list.append(row);
  }
}

async function save(next, message) {
  if (saving) return false;
  saving = true;
  try {
    const blockedSites = rules(next);
    await chrome.storage.local.set({blockedSites});
    current = blockedSites;
    render();
    status(message);
    return true;
  } catch {
    status('Не удалось сохранить список. Повторите попытку.', true);
    return false;
  } finally {
    saving = false;
  }
}

byId('add').addEventListener('submit', async event => {
  event.preventDefault();
  const inputs = addresses.value.split(/[\s,;]+/).filter(Boolean);
  const domains = new Set();
  for (const input of inputs) {
    const domain = normalize(input);
    if (!domain) return status('Проверьте адрес «' + input + '». Укажите домен или ссылку.', true);
    domains.add(domain);
  }
  if (!domains.size) return status('Укажите хотя бы один домен.', true);
  const additions = [...domains].map(domain => byId('action').value + domain);
  const changes = additions.filter(rule => !current.includes(rule));
  if (!changes.length) return status('Эти правила уже есть в списке.');
  search.value = '';
  if (await save([...current, ...changes], 'Сохранено правил: ' + changes.length)) {
    addresses.value = '';
    addresses.focus();
  }
});

byId('change').addEventListener('submit', async event => {
  event.preventDefault();
  const domain = normalize(byId('domain').value);
  const error = byId('edit-status');
  if (!domain) {
    error.textContent = 'Укажите домен или ссылку.';
    return;
  }
  if (!current.includes(editing)) {
    error.textContent = 'Правило уже изменено в другой вкладке.';
    return;
  }
  const other = current.filter(rule => rule !== editing);
  if (other.some(rule => domainOf(rule) === domain)) {
    error.textContent = 'Для этого домена уже есть правило.';
    return;
  }
  if (domain !== domainOf(editing)) search.value = '';
  if (await save([...other, byId('mode').value + domain], 'Правило сохранено.')) dialog.close();
  else error.textContent = 'Не удалось сохранить правило.';
});

byId('cancel').addEventListener('click', () => dialog.close());
search.addEventListener('input', render);
byId('reset').addEventListener('click', () => {
  if (confirm('Восстановить стандартный список? Ваши изменения будут удалены.')) {
    search.value = '';
    save(defaults, 'Стандартный список восстановлен.');
  }
});
byId('clear').addEventListener('click', () => {
  if (confirm('Удалить все правила для сайтов, включая исключения?')) save([], 'Список очищен.');
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.blockedSites) return;
  current = rules(changes.blockedSites.newValue);
  render();
});
chrome.storage.local.get('blockedSites').then(({blockedSites}) => {
  current = rules(blockedSites);
  render();
}).catch(() => status('Не удалось загрузить список. Обновите страницу.', true));
