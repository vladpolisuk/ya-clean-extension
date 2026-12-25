(() => {
  'use strict';
  // Captcha is a separate application. Do not modify its DOM, links, or form.
  const isSearchPage = () => /^\/(?:search(?:\/|$)|video(?:\/search(?:\/|$)|\/?$)|images(?:\/|$)|$)/.test(location.pathname);
  let settings = {enabled: false, clean: false, privacy: false};
  const results = '.serp-item,.Organic,.OrganicTitle,.serp-list,.SerpList,.CbirSites,.CbirSimilar';
  const chromeAreas = '.serp-header,.HeaderDesktop,.Header,header,nav,[role="banner"],[role="navigation"],.navigation,.HeaderNav,.serp-navigation,.HeaderNavigation,.search2,.search3,.mini-suggest,.HeaderForm';
  const serviceHosts = /^(?:(?:alice|mail|passport|id|music|disk|market|games|bank|realty|travel|afisha|translate|orders)\.yandex\.(?:ru|com)|dzen\.ru)$/;
  const servicePaths = /^\/(?:medicine|alice|chat|neuro|finance|bank|realty|pogoda|weather|maps|services|mail|promo|all|products|translate|translator|orders)(?:\/|$)/;
  const junkLabel = /^(?:(?:товары|поиск по товарам|переводчик|(?:мои |ваши )?заказы|products|translator|orders)(?:\s*\(?\d+\)?)?|(?:голосовой поиск|поиск голосом|искать голосом|voice search)(?:\s*[(—–:\-].*)?)$/i;
  const junkId = /^(?:products|goods|translate|translator|orders|voice|voice-search)$/i;
  const controlSelector = 'a,button,[role="button"],[role="tab"],[aria-label],[title],[data-tab-id],[data-id],[data-name]';
  const pending = new Set();
  let timer;
  function syncRoot() {
    const expected=isSearchPage() && settings.enabled && settings.clean;
    const html=document.documentElement;
    if (html && html.hasAttribute('data-yp-clean')!==Boolean(expected)) html.toggleAttribute('data-yp-clean',Boolean(expected));
  }

  function select(root, selector) {
    const elements = [...root.querySelectorAll(selector)];
    if (root.nodeType === 1 && root.matches(selector)) elements.unshift(root);
    return elements;
  }

  function cleanChrome(root) {
    const areas = new Set(select(root, chromeAreas));
    if (root.nodeType === 1 && root.closest(chromeAreas)) areas.add(root.closest(chromeAreas));
    for (const area of areas) {
      // Text matching is confined to browser chrome, never organic result content.
      // This also catches icon-only buttons and tabs routed through /search/.
      for (const control of area.querySelectorAll(controlSelector)) {
        if (control.closest(results)) continue;
        const ids = ['data-tab-id','data-id','data-name'].map(name => control.getAttribute(name) || '');
        const labels = ['aria-label','title','data-tooltip'].map(name => control.getAttribute(name) || '');
        if (control.matches('a,button,[role="button"],[role="tab"]')) labels.push(control.textContent || '');
        if (ids.some(value => junkId.test(value)) || labels.some(value => junkLabel.test(value.replace(/\s+/g,' ').trim()))) {
          const wrapper = control.closest('.navigation__item,.HeaderNav-Item,.ServiceItem,.serp-navigation__item') || control;
          wrapper.setAttribute('data-yp-hidden', '');
        }
      }
      for (const link of area.querySelectorAll('a[href]')) {
        if (link.closest(results)) continue;
        try {
          const url = new URL(link.href, location.href);
          if (url.hostname === 'ya.ru' && /^\/favs(?:\/|$)/.test(url.pathname)) {
            const button = link.closest('.HeaderDesktopActions-Item,.HeaderNav-Item,.navigation__item') || link;
            button.setAttribute('data-yp-hidden', '');
            continue;
          }
          const tab = link.closest('.HeaderNav,.navigation,.serp-navigation,.HeaderNavigation');
          const nonSearchTab = tab && !link.getAttribute('href').startsWith('#') &&
            !((url.hostname === 'ya.ru' || /^yandex\.(ru|com)$/.test(url.hostname)) &&
              (url.pathname === '/' || /^\/(search|images|video)(\/|$)/.test(url.pathname)));
          if (nonSearchTab || serviceHosts.test(url.hostname) ||
              ((url.hostname === 'ya.ru' || /^yandex\.(ru|com)$/.test(url.hostname)) && servicePaths.test(url.pathname))) {
            const wrapper = link.closest('.navigation__item,.HeaderNav-Item,.ServiceItem') || link;
            wrapper.setAttribute('data-yp-hidden', '');
          }
        } catch { /* malformed links are left alone */ }
      }
    }
  }

  function cleanLink(link) {
    link.removeAttribute('ping');
    const original = link.getAttribute('href');
    if (!original || original.startsWith('#')) return;
    const cleaned = YaCleanLinks.cleanUrl(original, location.href);
    if (cleaned !== link.href && /^https?:/.test(cleaned)) link.href = cleaned;
    let url;
    try { url = new URL(link.href); } catch { return; }
    if (!['http:', 'https:'].includes(url.protocol) || url.origin === location.origin) return;
    link.relList.add('noreferrer', 'noopener');
    link.referrerPolicy = 'no-referrer';
    for (const attr of ['onmousedown','onpointerdown','onmouseenter','onclick']) link.removeAttribute(attr);
  }

  function scan(root) {
    if (!root.querySelectorAll) return;
    syncRoot();
    if (!isSearchPage()) return;
    if (settings.enabled && settings.clean) { cleanChrome(root); YaCleanResults.scan(root); }
    if (settings.enabled && settings.privacy) {
      const address = YaCleanLinks.cleanUrl(location.href);
      if (address !== location.href) {
        try { history.replaceState(history.state,'',address); } catch { /* do not interrupt search */ }
      }
      for (const link of select(root, 'a[href]')) cleanLink(link);
      for (const hint of select(root, 'link[rel="prefetch"],link[rel="prerender"],link[rel="preconnect"],link[rel="dns-prefetch"]')) hint.remove();
    }
  }

  function update(raw) {
    settings = {...settings, ...raw};
    syncRoot();
    if (!settings.enabled || !settings.clean) {
      document.querySelectorAll('[data-yp-hidden]').forEach(node => node.removeAttribute('data-yp-hidden'));
      YaCleanResults.clear();
    }
    scan(document);
  }
  chrome.storage.local.get('settings').then(({settings: value}) => update(value || {
    enabled: true, clean: true, privacy: true
  })).catch(() => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) update(changes.settings.newValue || {});
  });
  new MutationObserver(mutations => {
    for (const mutation of mutations) {
      if (mutation.type==='attributes' && mutation.attributeName==='data-yp-clean') {syncRoot();continue;}
      if (mutation.type==='attributes' && ['style','data-yp-filter'].includes(mutation.attributeName)) {
        if (settings.enabled && settings.clean && isSearchPage()) YaCleanResults.enforce(mutation.target);
        continue;
      }
      if (mutation.type === 'attributes' && mutation.target.nodeType === 1) pending.add(mutation.target);
      if (mutation.type === 'characterData' && mutation.target.parentElement) pending.add(mutation.target.parentElement);
      if (mutation.removedNodes.length && mutation.target.nodeType === 1) pending.add(mutation.target);
      if ([...mutation.addedNodes].some(node => node.nodeType === 3) && mutation.target.nodeType === 1) pending.add(mutation.target);
      for (const node of mutation.addedNodes) if (node.nodeType === 1) pending.add(node);
    }
    if (timer || !pending.size) return;
    timer = setTimeout(() => {
      const roots = pending.size > 40 ? [document] : [...pending];
      pending.clear(); timer = null;
      syncRoot();
      for (const root of roots) if (root === document || root.isConnected) scan(root);
    }, 80);
  }).observe(document, {childList: true, subtree: true, attributes: true, characterData: true,
    attributeFilter: ['href','src','id','aria-label','title','alt','data-tab-id','data-id','data-name','class','style','data-yp-clean','data-yp-filter']});

  // Captcha / SPA transitions and server re-hydration can replace an entire list.
  // Keep the observer alive on captcha pages, but never modify their content.
  function sweep() { if (document.visibilityState==='visible') scan(document); }
  for (const event of ['pageshow','popstate','hashchange']) window.addEventListener(event,sweep);
  document.addEventListener('visibilitychange',sweep);
  setInterval(sweep,1500);

  // Keep the browser's native link behavior (middle click / Ctrl / keyboard), but
  // stop page-level click counters for outbound links. Never intercept forms or photo upload.
  for (const eventName of ['pointerdown', 'mousedown', 'click', 'auxclick']) {
    window.addEventListener(eventName, event => {
      if (!isSearchPage() || !settings.enabled || !settings.privacy) return;
      const link = event.target?.closest?.('a[href]');
      if (!link) return;
      cleanLink(link);
      try {
        const url = new URL(link.href);
        if (['http:', 'https:'].includes(url.protocol) && url.origin !== location.origin) event.stopImmediatePropagation();
      } catch { /* keep native behavior */ }
    }, true);
  }
})();
