(() => {
  const defaults = Object.freeze({
    clean: true, compact: true, preview: false, images: true, links: true, width: 460
  });
  function settings(value = {}) {
    const result = {...defaults};
    for (const key of ['clean', 'compact', 'preview', 'images', 'links']) {
      if (typeof value[key] === 'boolean') result[key] = value[key];
    }
    if (Number.isInteger(value.width)) result.width = Math.max(240, Math.min(1200, value.width));
    return result;
  }
  const origin = 'https://mail.yandex.ru/*';
  globalThis.MailOptions = Object.freeze({defaults, settings, origin});
})();
