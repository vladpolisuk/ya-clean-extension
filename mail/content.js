(() => {
  'use strict';
  const root = document.documentElement;
  const bodySelector = '.js-message-body, article:has(.react-message-wrapper__body), .react-message-wrapper__body:not(article *)';
  const paneSelector = '[data-testid="main-content_first-pane_container"]';
  const handleSelector = '[data-testid="main-content_first-pane_resize-handler"]';
  const targets = bodySelector + ',' + handleSelector;
  const english = () => root.lang.startsWith('en');
  const text = (ru, en) => english() ? en : ru;
  const controls = new Map();
  let revealed = new WeakMap();
  let observedPane;
  const paneObserver = new ResizeObserver(() => {
    if (!drag) width(settings.width);
  });
  let settings = MailOptions.defaults;
  let active = false;
  let drag;
  let route = location.hash;

  function width(value) {
    const pane = observedPane;
    if (!pane) return;
    const available = pane.parentElement.clientWidth;
    const limit = Math.max(240, Math.min(1200, available * .65, available - 340));
    const pixels = Math.round(Math.max(240, Math.min(value, limit)));
    root.style.setProperty('--ym-list-width', pixels + 'px');
    root.toggleAttribute('data-ym-width', active && available >= 580);
    const handle = pane.querySelector(handleSelector);
    if (!handle) return;
    handle.setAttribute('aria-valuenow', pixels);
    handle.setAttribute('aria-valuemax', Math.round(limit));
  }

  function saveWidth() {
    const value = parseInt(root.style.getPropertyValue('--ym-list-width'), 10);
    if (Number.isFinite(value)) chrome.storage.local.set({mail: {...settings, width: value}});
  }

  function resize(event) {
    const handle = event.target.closest?.(handleSelector);
    if (!handle || !root.hasAttribute('data-ym-width')) return;
    const pane = handle.closest(paneSelector);
    if (event.type === 'pointerdown') {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      drag = {id: event.pointerId, start: event.clientX, width: pane.offsetWidth};
      handle.setPointerCapture(event.pointerId);
      root.setAttribute('data-ym-dragging', '');
    } else if (event.type === 'keydown') {
      const step = {ArrowLeft: -20, ArrowRight: 20}[event.key];
      if (!step) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      width(pane.offsetWidth + step);
      saveWidth();
    } else if (drag?.id === event.pointerId) {
      if (event.type === 'pointermove') width(drag.width + event.clientX - drag.start);
      else {
        drag = null;
        root.removeAttribute('data-ym-dragging');
        saveWidth();
      }
    }
  }

  for (const event of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'keydown']) {
    window.addEventListener(event, resize, true);
  }
  window.addEventListener('resize', () => width(settings.width));

  function prepareLink(link) {
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#') || !/^https?:\/\//i.test(link.href)) return;
    const target = YaCleanLinks.cleanUrl(link.href);
    if (link.href !== target) link.href = target;
    link.removeAttribute('ping');
    if (!link.relList.contains('noopener') || !link.relList.contains('noreferrer')) {
      link.relList.add('noopener', 'noreferrer');
    }
    if (link.referrerPolicy !== 'no-referrer') link.referrerPolicy = 'no-referrer';
    return target;
  }

  function follow(event) {
    if (!active || !settings.links || event.button > 1) return;
    const link = event.target.closest('a[href]');
    if (!link?.closest(bodySelector)) return;
    const target = prepareLink(link);
    if (!target) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.isTrusted) return;
    const prompt = YaCleanLinks.isOpaque(target)
      ? text('Конечный адрес скрыт. Открыть ссылку через посредника?', 'The destination is hidden. Open the redirect link?')
      : text('Открыть ссылку в новой вкладке?', 'Open this link in a new tab?');
    if (window.confirm(prompt + '\n\n' + target)) window.open(target, '_blank', 'noopener,noreferrer');
  }
  window.addEventListener('click', follow, true);
  window.addEventListener('auxclick', follow, true);

  function imageSource(img) {
    return img.srcset ? img.currentSrc || img.src : img.src;
  }

  async function showImages(body, button) {
    const images = [...body.querySelectorAll('img[data-ym-remote]')];
    const urls = images.map(imageSource);
    const current = location.hash;
    button.disabled = true;
    try {
      const result = await chrome.runtime.sendMessage({type: 'MAIL_IMAGES', urls});
      if (!body.isConnected || location.hash !== current || !active || !settings.images) return;
      if (!result?.count) throw Error();
      for (const [index, img] of images.entries()) {
        if (!body.contains(img) || imageSource(img) !== urls[index]) continue;
        revealed.set(img, urls[index]);
        img.removeAttribute('data-ym-remote');
        img.referrerPolicy = 'no-referrer';
        // A blocked image needs a fresh request, even when its URL has not changed.
        img.removeAttribute('src');
        img.src = urls[index];
      }
      updateBody(body);
    } catch {
      button.textContent = text('Не удалось загрузить картинки. Повторить', 'Could not load images. Retry');
    } finally {
      button.disabled = false;
    }
  }

  function updateBody(body) {
    if (active && settings.links) body.querySelectorAll('a[href]').forEach(prepareLink);
    let remote = false;
    for (const img of body.querySelectorAll('img')) {
      const source = imageSource(img);
      const hide = active && settings.images && revealed.get(img) !== source && MailImages.remoteImage(source);
      img.toggleAttribute('data-ym-remote', hide);
      if (hide) remote = true;
    }
    const control = controls.get(body);
    if (!remote) {
      control?.remove();
      controls.delete(body);
    } else if (!control?.isConnected) {
      const host = document.createElement('div');
      const shadow = host.attachShadow({mode: 'closed'});
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text('Показать картинки в этом письме', 'Show images in this email');
      button.style.cssText = 'font: 14px system-ui; padding: 8px 14px; margin: 8px 0; border: 1px solid #ccc; border-radius: 8px; background: #f5f5f5; color: #242424; cursor: pointer';
      button.addEventListener('click', event => {
        if (event.isTrusted) showImages(body, button);
      });
      shadow.append(button);
      body.before(host);
      controls.set(body, host);
    }
  }

  function refresh() {
    if (location.hash !== route) {
      route = location.hash;
      revealed = new WeakMap();
      if (active) chrome.runtime.sendMessage({type: 'MAIL_IMAGES', urls: []}).catch(() => {});
    }
    const handle = document.querySelector(handleSelector);
    const pane = handle?.closest(paneSelector);
    if (pane !== observedPane) {
      paneObserver.disconnect();
      observedPane = pane;
      if (pane) paneObserver.observe(pane.parentElement);
    }
    if (active && handle && !handle.hasAttribute('data-ym-resize')) {
      handle.setAttribute('data-ym-resize', '');
      handle.setAttribute('role', 'separator');
      handle.setAttribute('aria-orientation', 'vertical');
      handle.setAttribute('aria-label', text('Ширина списка писем', 'Message list width'));
      handle.setAttribute('aria-valuemin', '240');
      handle.tabIndex = 0;
      width(settings.width);
    }
    for (const [body, control] of controls) {
      if (!body.isConnected) {
        control.remove();
        controls.delete(body);
      }
    }
    document.querySelectorAll(bodySelector).forEach(updateBody);
  }

  async function apply() {
    const stored = await chrome.storage.local.get(['mail', 'mailAccess', 'settings']);
    settings = MailOptions.settings(stored.mail);
    active = Boolean(stored.mailAccess && stored.settings?.enabled);
    root.toggleAttribute('data-ym-clean', active && settings.clean);
    root.toggleAttribute('data-ym-compact', active && settings.compact);
    root.toggleAttribute('data-ym-no-preview', active && !settings.preview);
    root.toggleAttribute('data-ym-images', active && settings.images);
    if (!active) {
      root.removeAttribute('data-ym-width');
      root.removeAttribute('data-ym-dragging');
      drag = null;
    }
    width(settings.width);
    refresh();
  }
  apply();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.mail || changes.mailAccess || changes.settings)) apply();
  });
  window.addEventListener('hashchange', refresh);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.target.closest?.(bodySelector) || (observedPane && !observedPane.isConnected) ||
          [...record.addedNodes].some(node => node.matches?.(targets) || node.querySelector?.(targets)) ||
          [...controls.keys()].some(body => !body.isConnected)) {
        refresh();
        break;
      }
    }
  });
  observer.observe(root, {childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset', 'href']});
})();
