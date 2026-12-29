import test from 'node:test';
import assert from 'node:assert/strict';
import '../mail/images.js';
import '../mail/settings.js';
import '../links.js';
import {mailRules} from '../mail/background.js';

const proxy = 'https://resize.yandex.net/mailservice?url=https%3A%2F%2Fexample.org%2Fpixel.png';
const external = 'https://images.example.org/pixel.png?t=abc';
const {remoteImage, imageExceptions} = MailImages;

test('mail rules only affect resources loaded by mail, never opening the mailbox', () => {
  const rules = mailRules(MailOptions.defaults);
  assert.equal(rules.length, 3);
  for (const {condition} of rules) {
    assert.deepEqual(condition.initiatorDomains, ['mail.yandex.ru']);
    assert.ok(condition.excludedResourceTypes?.includes('main_frame') || condition.resourceTypes?.includes('image'));
  }
  assert.deepEqual(mailRules({clean: false, images: false}), []);
});

test('mail image protection covers the proxy and third parties, preserving local and embedded images', () => {
  for (const url of [proxy, external, 'https://assets.yandex.net.example.org/a.png']) {
    assert.ok(remoteImage(url));
  }
  for (const url of ['data:image/jpeg;base64,abc', 'cid:image', 'blob:https://mail.yandex.ru/123',
    'https://yastatic.net/logo.png', 'https://mail.yandex.ru/attachment/123', 'https://resize.yandex.net/avatars/123']) {
    assert.equal(remoteImage(url), false);
  }
});

test('an image exception only applies to the exact resource and the requesting tab', () => {
  const rules = imageExceptions(9, [proxy, proxy + '#a', external, 'data:image/png;base64,abc',
    'https://example.org/*', 'https://user@example.com/secret'], new Set([20, 1000]));
  assert.deepEqual(rules.map(rule => rule.id), [1001, 1002]);
  assert.deepEqual(rules.map(rule => rule.condition.urlFilter), ['|' + proxy + '|', '|' + external + '|']);
  for (const rule of rules) {
    assert.deepEqual(rule.condition.tabIds, [9]);
    assert.deepEqual(rule.condition.resourceTypes, ['image']);
    assert.deepEqual(rule.condition.initiatorDomains, ['mail.yandex.ru']);
    assert.equal(rule.condition.isUrlFilterCaseSensitive, true);
  }
});

test('mail links reveal explicit destinations and retain non-tracking parameters', () => {
  const {cleanUrl, isOpaque} = YaCleanLinks;
  const target = 'https://example.org/read?utm_campaign=test&order=3';
  assert.equal(cleanUrl('https://mail.yandex.ru/redirect?url=' + encodeURIComponent(target)),
    'https://example.org/read?order=3');
  assert.ok(isOpaque('https://mail.yandex.ru/redirect?opaque=1'));
  assert.equal(cleanUrl('mailto:test@example.org'), 'mailto:test@example.org');
});

test('mail settings preserve disabled switches and clamp invalid list widths', () => {
  const {settings} = MailOptions;
  assert.equal(settings({images: false}).images, false);
  assert.equal(settings({images: 'false'}).images, true);
  assert.equal(settings({width: -100}).width, 240);
  assert.equal(settings({width: NaN}).width, 460);
});
