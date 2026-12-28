// Firefox exposes page APIs through Xray wrappers. Export only the denial
// callbacks, with no access to extension storage or privileged objects.
(() => {
  const page = window.wrappedJSObject;
  const geo = page.navigator.geolocation;
  const notifications = page.Notification;
  const overrides = [];
  const target = document.wrappedJSObject;
  let cookieOverride;
  let cookieGeneration = 0;
  async function applyCookies(settings) {
    const generation = ++cookieGeneration;
    const block = settings?.enabled && (settings.strict || settings.cookieMode === 'block');
    if (!block) {
      cookieOverride?.();
      cookieOverride = null;
      return;
    }
    if (!cookieOverride) {
      const previous = Object.getOwnPropertyDescriptor(target, 'cookie');
      Object.defineProperty(target, 'cookie', {
        configurable: true,
        get: exportFunction(() => '', target),
        set: exportFunction(() => {}, target)
      });
      cookieOverride = () => {
        if (previous) Object.defineProperty(target, 'cookie', previous);
        else delete target.cookie;
      };
    }
    if (!settings.strict) return;
    const reply = await browser.runtime.sendMessage({type:'COOKIE_STATE'}).catch(() => null);
    if (reply?.allowed && generation === cookieGeneration) {
      cookieOverride?.();
      cookieOverride = null;
    }
  }
  function override(target, name, handler) {
    const original = Object.getOwnPropertyDescriptor(target, name);
    const replacement = exportFunction(handler, target);
    Object.defineProperty(target, name, {value: replacement, configurable: true, writable: true});
    overrides.push(() => {
      if (target[name] !== replacement) return;
      if (original) Object.defineProperty(target, name, original);
      else delete target[name];
    });
  }
  function denyLocation(success, error) {
    if (typeof error === 'function') {
      const reason = cloneInto({code: 1, message: 'Permission denied'}, page);
      window.setTimeout(() => error(reason), 0);
    }
  }
  function apply(settings) {
    applyCookies(settings);
    if (settings?.enabled === false || settings?.privacy === false) {
      while (overrides.length) overrides.pop()();
      return;
    }
    if (overrides.length) return;
    if (geo) {
      override(geo, 'getCurrentPosition', denyLocation);
      override(geo, 'watchPosition', (success, error) => {
        denyLocation(success, error);
        return 0;
      });
    }
    if (notifications) {
      override(notifications, 'requestPermission', callback => {
        if (typeof callback === 'function') window.setTimeout(() => callback('denied'), 0);
        return page.Promise.resolve('denied');
      });
    }
  }
  apply();
  browser.storage.local.get('settings').then(({settings}) => apply(settings));
  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.settings) apply(changes.settings.newValue);
  });
  browser.runtime.onMessage.addListener(message => {
    if (message?.type === 'COOKIE_EXPIRED') {
      browser.storage.local.get('settings').then(({settings}) => applyCookies(settings));
    }
  });
})();
