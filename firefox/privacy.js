// Firefox exposes page APIs through Xray wrappers. Export only the denial
// callbacks, with no access to extension storage or privileged objects.
(() => {
  const page = window.wrappedJSObject;
  const geo = page.navigator.geolocation;
  const notifications = page.Notification;
  const overrides = [];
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
})();
