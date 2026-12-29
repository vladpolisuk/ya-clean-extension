import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {DEFAULTS, normalizeSettings, buildRules, strictRules, blockedDomain} from '../policy.js';
const sandbox = {URL, URLSearchParams};
for (const file of ['sites.js', 'links.js']) {
  vm.runInNewContext(fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8'), sandbox);
}
const {cleanUrl,isBlockedUrl} = sandbox.YaCleanLinks;
const {isBlocked,configure,normalize,rules} = sandbox.YaCleanSites;
const matches = (rule, url) => new RegExp(rule.condition.regexFilter).test(url);

test('Block Yandex takes precedence over local home and never sends the query to Google', () => {
  const rules = buildRules({...DEFAULTS, blockYandex:true, strict:true});
  const redirect = rules.find(r => r.action.type === 'redirect');
  assert.equal(redirect.action.redirect.url,'https://www.google.com/');
  assert.ok(matches(redirect,'https://ya.ru/images/search?rpt=imageview'));
  assert.ok(matches(redirect,'http://ya.ru/search/?text=private'));
  assert.ok(!matches(redirect,'https://ya.ru.example.org/'));
  assert.ok(!matches(redirect, 'https://mail.yandex.ru/'));
  assert.ok(rules.every(rule => !rule.condition.requestDomains?.includes('mail.yandex.ru')));
  assert.ok(!rules.some(r=>r.id===1));
  assert.deepEqual(strictRules({...DEFAULTS, blockYandex:true, strict:true}),[]);
});
test('strict mode, tab exceptions and normal settings are independent', () => {
  const settings = normalizeSettings({...DEFAULTS, strict:true, privacy:false});
  assert.ok(settings.privacy);
  assert.deepEqual(strictRules(settings,[23])[0].condition.excludedTabIds,[23]);
  assert.deepEqual(strictRules({...settings,strict:false}),[]);
  assert.ok(!buildRules(settings).some(r=>r.id===20));
  const opaque = buildRules(settings).find(r=>r.id===18);
  assert.ok(matches(opaque,'https://ya.ru/search/_sttc/token'));
  assert.ok(!matches(opaque,'https://ya.ru/images/search?rpt=imageview'));
  assert.ok(!matches(opaque,'https://ya.ru/showcaptcha'));
  assert.equal(blockedDomain(100),'mc.yandex.ru');
});
test('direct links and navigation tags preserve image tokens and the search page', () => {
  const link = 'https://ya.ru/search/_sttc/token?url='+encodeURIComponent('https://example.org/a?utm_source=ya&x=3');
  assert.equal(cleanUrl(link),'https://example.org/a?x=3');
  assert.ok(!sandbox.YaCleanLinks.isOpaque(cleanUrl(link)));
  assert.ok(sandbox.YaCleanLinks.isOpaque('https://ya.ru/search/_sttc/token'));
  assert.equal(cleanUrl('https://ya.ru/search?text=test&p=2&lr=4&primary_reqid=x&rnd=9'),'https://ya.ru/search?text=test&p=2&lr=4');
  assert.equal(cleanUrl('https://ya.ru/images/search?rpt=imageview&cbir_id=abc&parent-reqid=x'),'https://ya.ru/images/search?rpt=imageview&cbir_id=abc');
  assert.equal(cleanUrl('https://ya.ru/showcaptcha?rnd=13&key=secret'),'https://ya.ru/showcaptcha?rnd=13&key=secret');
});

test('no restrictions when disabled; settings types are validated', () => {
  assert.deepEqual(buildRules({...DEFAULTS, enabled:false}), []);
  assert.equal(normalizeSettings({enabled:'false', cookieMode:'invalid'}).enabled, true);
  assert.equal(normalizeSettings({cookieMode:'invalid'}).cookieMode, 'session');
});
test('local home matches only the exact root, not search / images / captcha / another domain', () => {
  const rule = buildRules(DEFAULTS).find(r=>r.id===1);
  for (const url of ['https://ya.ru/','http://ya.ru/','https://ya.ru/?from=anything']) assert.ok(matches(rule,url),url);
  for (const url of ['https://ya.ru/search/?text=cat','https://ya.ru/images/','https://ya.ru/showcaptcha','https://ya.ru.evil.test/','https://ya.ru/search']) assert.ok(!matches(rule,url),url);
});
test('tracking redirect cannot loop and preserves search filters and pagination', () => {
  const rule = buildRules(DEFAULTS).find(r=>r.id===14);
  assert.ok(matches(rule,'https://ya.ru/search/?text=cat&clid=12&lr=2'));
  assert.ok(!matches(rule,'https://ya.ru/search/?text=cat&lr=2&p=2'));
  assert.ok(!matches(rule,'https://ya.ru/images/search?rpt=imageview&cbir_id=abc&from=button'));
  assert.ok(!matches(rule,'https://ya.ru/checkcaptcha?from=search'));
  const url = new URL('https://ya.ru/search/?text=cat&clid=12&lr=2&p=2');
  for (const key of rule.action.redirect.transform.queryTransform.removeParams) url.searchParams.delete(key);
  assert.equal(url.searchParams.get('lr'),'2'); assert.equal(url.searchParams.get('p'),'2');
  assert.ok(!matches(rule,url.href));
  const extra=buildRules(DEFAULTS).find(r=>r.id===16);
  assert.ok(matches(extra,'https://ya.ru/search/?text=cat&utm_marketing_tactic=ad'));
  assert.ok(!matches(extra,'https://ya.ru/search/?text=cat'));
});
test('captcha and photo endpoints are not blanket blocked', () => {
  const rules = buildRules(DEFAULTS).filter(r=>r.action.type==='block' && r.condition.regexFilter);
  for(const url of ['https://ya.ru/checkcaptcha','https://ya.ru/showcaptcha','https://ya.ru/images-apphost/image-download','https://ya.ru/images/search?rpt=imageview']) {
    for (const rule of rules) assert.ok(!matches(rule,url),url);
  }
  assert.ok(!buildRules(DEFAULTS).some(r=>r.id===20));
});
test('strict mode strips request / response cookies only on ya.ru', () => {
  const rule = buildRules({...DEFAULTS, cookieMode:'block'}).find(r=>r.id===20);
  assert.ok(matches(rule,'https://ya.ru/images/search'));
  assert.ok(!matches(rule,'https://mail.yandex.ru/'));
  assert.ok(!matches(rule,'https://example.com/'));
  assert.equal(rule.action.requestHeaders[0].header,'cookie');
  assert.equal(rule.action.responseHeaders[0].header,'set-cookie');
});
test('remote autocomplete is blocked without touching photo / search requests', () => {
  const rule = buildRules(DEFAULTS).find(r=>r.id===15);
  for (const url of ['https://suggest.yandex.ru/suggest-ya.cgi?part=cat','https://ya.ru/suggest/suggest-ya.cgi?part=cat']) assert.ok(matches(rule,url),url);
  for (const url of ['https://ya.ru/search/?text=cat','https://ya.ru/images-apphost/image-download','https://ya.ru/checkcaptcha']) assert.ok(!matches(rule,url),url);
});
test('clean links unwrap redirects, drop tracking, retain semantic external params', () => {
  assert.equal(cleanUrl('https://yandex.ru/clck/jsredir?url='+encodeURIComponent('https://example.org/a?utm_source=ya&from=library&src=photo&x=1#s')), 'https://example.org/a?from=library&src=photo&x=1#s');
  assert.equal(cleanUrl('https://example.org/?yclid=1&utm_campaign=2&q=Alice'), 'https://example.org/?q=Alice');
  assert.equal(cleanUrl('https://ya.ru/search/?text=погода&from=tab&p=1&lr=2'), 'https://ya.ru/search/?text=%D0%BF%D0%BE%D0%B3%D0%BE%D0%B4%D0%B0&p=1&lr=2');
});
test('image search tokens and unsafe schemes remain untouched', () => {
  const photo = 'https://ya.ru/images/search?rpt=imageview&cbir_id=xyz&cbird=1&url=https%3A%2F%2Fexample.org%2Fa.png';
  assert.equal(cleanUrl(photo), photo);
  assert.equal(cleanUrl('javascript:alert(1)'), 'javascript:alert(1)');
  const redirect = 'https://yandex.ru/clck/jsredir?url=javascript%3Aalert(1)';
  assert.equal(cleanUrl(redirect), redirect);
  assert.equal(cleanUrl('https://yandex.ru.evil.test/clck?url=https://example.org'), 'https://yandex.ru.evil.test/clck?url=https://example.org');
});
test('all UTM keys are stripped case-insensitively, including repeats and URL fragments', () => {
  assert.equal(cleanUrl('https://example.org/?UtM_Source=a&utm_source=b&utm_custom=x&from=docs#utm_medium=c&section=2'), 'https://example.org/?from=docs#section=2');
  assert.equal(cleanUrl('https://example.org/#/docs?utm_id=123&chapter=2'), 'https://example.org/#/docs?chapter=2');
  assert.equal(cleanUrl('https://example.org/#utm_source=ya'), 'https://example.org/');
  assert.equal(cleanUrl('https://example.org/#chapter-utm_source'), 'https://example.org/#chapter-utm_source');
});
test('DNR tracking redirect is case-sensitive to avoid loops for mixed-case keys', () => {
  const rule=buildRules(DEFAULTS).find(r=>r.id===14);
  assert.equal(rule.condition.isUrlFilterCaseSensitive,true);
  assert.ok(!matches(rule,'https://ya.ru/search/?text=cat&UtM_Source=1'));
  assert.equal(cleanUrl('https://ya.ru/search/?text=cat&UtM_Source=1'), 'https://ya.ru/search/?text=cat');
});
test('Yandex service domain boundaries cover subdomains and verified separate service domains', () => {
  assert.equal(isBlockedUrl('https://mail.yandex.ru/'), true);
  for (const host of ['partner.browser.yandex.ru','market.yandex.ru','disk.yandex.com','expert.ya.ru','business.go.yandex','yandex.cloud','www.kinopoisk.ru','shedevrum.ai']) assert.equal(isBlocked(host),true,host);
  for (const host of ['example.org','yandex.ru.example.org','notyandex.ru','kinopoisk.ru.example.org']) assert.equal(isBlocked(host),false,host);
  assert.equal(isBlockedUrl('https://market.yandex.ru/'),true);
  assert.equal(isBlockedUrl('https://ya.ru/images/search?rpt=imageview'),false);
});
test('redirects are classified by destination; opaque trackers and search navigation are preserved', () => {
  assert.equal(isBlockedUrl('https://yandex.ru/clck/jsredir?url='+encodeURIComponent('https://example.org/')),false);
  assert.equal(isBlockedUrl('https://yandex.ru/clck/jsredir?url='+encodeURIComponent('https://browser.yandex.ru/')),true);
  assert.equal(isBlockedUrl('https://yandex.ru/clck/jsredir?data=unknown'),false);
  assert.equal(isBlockedUrl('https://ya.ru/search/?text=test'),false);
  assert.equal(isBlockedUrl('https://yandex.ru/video/search?text=test'),false);
});
test('editable domains normalize URLs, IDNs and duplicate rules', () => {
  assert.equal(normalize(' HTTPS://Example.Org.:443/a?q=1 '), 'example.org');
  assert.equal(normalize('руни.рф'), 'xn--h1ajim.xn--p1ai');
  assert.deepEqual([...rules(['руни.рф', 'xn--h1ajim.xn--p1ai', '!РУНИ.РФ'])], ['!xn--h1ajim.xn--p1ai']);
  for (const raw of ['','https://','javascript:alert(1)','a..org','example.org@bad.org','bad host','*.ru','127.0.0.1']) {
    assert.equal(normalize(raw), '', raw);
  }
});
test('upgrades keep the original sites, while clearing and subdomain exceptions persist', t => {
  t.after(() => configure());
  configure();
  for (const host of ['руни.рф','www.gosuslugi.ru','news.mail.ru','vk.ru','vklive.ru','vk-apps.ru','rustore.ru','ruwiki.ru','rutube.ru','znanierussian.ru']) assert.ok(isBlocked(host),host);
  configure([]);
  for (const host of ['mail.ru','ya.ru','vk.ru','business.go.yandex']) assert.equal(isBlocked(host),false,host);
  configure(['example.org','!news.example.org','local.news.example.org']);
  assert.equal(isBlocked('a.example.org'),true);
  assert.equal(isBlocked('a.news.example.org'),false);
  assert.equal(isBlocked('local.news.example.org'),true);
  assert.equal(isBlocked('notexample.org'),false);
  assert.equal(isBlockedUrl('https://ya.ru/clck/?url=https://example.org/'),true);
  assert.equal(isBlockedUrl('https://market.yandex.ru/'),false);
});
