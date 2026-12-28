// Only count edited links in this document. Never store their URLs or text.
(() => {
  let enabled = false;
  let strict = false;
  let cleaned = 0;
  const seen = new WeakSet();
  const counters = ['ping', 'data-counter', 'data-bem-click', 'onmousedown',
    'onpointerdown', 'onmouseenter', 'onclick', 'onauxclick'];

  function clean(link) {
    const raw = link.getAttribute('href');
    if (!raw || raw.startsWith('#')) return;
    const address = YaCleanLinks.cleanUrl(raw, location.href);
    if (!/^https?:\/\//i.test(address)) return;
    const url = new URL(address);
    const opaque = YaCleanLinks.isOpaque(address);
    const external = url.origin !== location.origin;
    let changed = false;
    if (address !== link.href) {
      link.href = address;
      changed = true;
    }
    for (const name of counters) {
      if (!link.hasAttribute(name) || (name !== 'ping' && !external && !opaque)) continue;
      link.removeAttribute(name);
      changed = true;
    }
    if (external || opaque) {
      if (!link.relList.contains('noreferrer') || !link.relList.contains('noopener')) {
        link.relList.add('noreferrer','noopener');
      }
      if (link.referrerPolicy !== 'no-referrer') link.referrerPolicy = 'no-referrer';
    }
    if (changed && !seen.has(link)) {
      seen.add(link);
      cleaned++;
    }
    return {external, opaque};
  }

  function handle(event) {
    if (!enabled || !/^\/(?:search|images|video)(?:\/|$)/.test(location.pathname)) return;
    const link = event.target?.closest?.('a[href]');
    if (!link) return;
    const target = clean(link);
    if (!target || (!target.external && !target.opaque)) return;
    event.stopImmediatePropagation();
    if (!target.opaque || !['click','auxclick'].includes(event.type) || event.button > 1) return;
    if (strict) {
      event.preventDefault();
      window.alert('Строгий режим заблокировал переход через Яндекс. Конечный адрес скрыт.');
    } else if (!window.confirm('Конечный адрес скрыт. Яндекс может узнать о переходе. Открыть ссылку?')) {
      event.preventDefault();
    }
  }
  for (const event of ['pointerdown','mousedown','click','auxclick']) {
    window.addEventListener(event, handle, true);
  }
  globalThis.YaCleanOutbound = Object.freeze({
    clean,
    count: () => cleaned,
    configure(active, strictMode) {
      enabled = active;
      strict = strictMode;
    }
  });
})();
