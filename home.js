const form = document.querySelector('form');
const query = document.querySelector('#query');
form.addEventListener('submit', event => {
  event.preventDefault();
  const text = query.value.trim();
  if (!text) { query.focus(); return; }
  const url = new URL('https://ya.ru/search/');
  url.searchParams.set('text', text);
  location.assign(url.href);
});
const dialog = document.querySelector('#settings-dialog');
document.querySelector('#settings').addEventListener('click', () => dialog.showModal());
document.querySelector('#close-settings').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
