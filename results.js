(() => {
  'use strict';
  const LIST_CARD = '.SerpListFeature > li,.VideoSnippetSerpFeature,#search-result > li,#search-result > [role="listitem"],.serp-list > li';
  const CARD = LIST_CARD + ',.VideoSnippet,.serp-item,.SerpItem,.Organic,[data-fast-name="organic"]';
  const PRIMARY = '.VideoSnippet-Title,.OrganicTitle-Link,.organic__url,.OrganicTitle a[href],.Organic-Title a[href],.serp-item__title a[href],.serp-item__title-link,h2 a[href],h3 a[href],a:has(>h2),a:has(>h3)';
  const AD_BLOCK = '.DirectBanner,.BannerPlace,.SerpBanner,.AdvBanner,.RightColumn-Banner,[data-fast-name="banner"],.serp-adv__item,.serp-adv-item,.AdvBlock,.AdBlock,.PromoBlock,[data-fast-name="direct"],[data-fast-name="direct-post"],[data-fast-name="adv"],[data-fast-name="yabs"],[data-fast-name="promo"]';
  const BOUNDARY = 'html,body,main,ol,ul,[role="main"],[role="list"],.serp-list,.SerpList,#search-result';
  const NON_LABEL = 'h1,h2,h3,h4,h5,h6,blockquote,pre,code,script,style,noscript,textarea';
  const PLAIN_DESCRIPTION = 'p,.OrganicText,.Organic-Text,.organic__text,.serp-item__text,.Organic-ContentDescription';
  const KNOWN_LABEL = '.AdvLabel,.Organic-Label_label_ad,[data-ad-label]';
  const DISPLAY_HOST = 'cite,.Organic-Path,.Organic-Url,.organic__path,.Path,.Path-Item,.OrganicHeader-Subtitle,.VideoSnippet-Source,[data-domain]';
  const SIDE_PANEL = '.content__right,.main__right,.main__aside,aside,[role="complementary"],[data-fast-name="realty"],.RealtySerp';
  const AD_TEXT = /^(реклама|промо|advertisement|sponsored)(?:\s*[·•|:—–-]\s*(?:(?:0|6|12|16|18)\+)?)?$/i;
  const AD_PREFIX = /^(?:реклама|промо|advertisement|sponsored)\s*[·•|:]\s*\S/i;
  const normal = value => String(value || '').replace(/[\u200b-\u200f\ufeff]/g,'').replace(/\s+/g,' ').trim();
  const excluded = ['gosuslugi.ru','xn--h1ajim.xn--p1ai','руни.рф','znanierussian.ru','znanierussia.ru',
    'ruwiki.ru','rutube.ru','vk.com','vk.ru','vkontakte.ru','vkvideo.ru','vkvideo.com','vkplay.ru','vkplay.live',
    'vk.company','vk.team','vk.me','vk.link','vk.cc','vkmusic.ru','vklive.ru','vk-apps.ru','rustore.ru',
    'ok.ru','odnoklassniki.ru','mail.ru','dzen.ru','zen.yandex.ru','max.ru','youla.ru','yula.ru'];
  function blockedHost(value) {
    const text = normal(value).toLowerCase();
    let host = text.split(/[\s/›»→:?#]/)[0];
    if (/^https?:\/\//.test(text)) {
      try { host = new URL(text).hostname; } catch { return false; }
    }
    host = host.replace(/\.$/,'');
    return excluded.some(domain=>host===domain || host.endsWith('.'+domain));
  }
  function hasBlockedDestination(link) {
    let url;
    try { url = new URL(YaCleanLinks.cleanUrl(link.href, location.href), location.href); }
    catch { return false; }
    if (blockedHost(url.hostname)) return true;
    if (!/^(?:ya\.ru|(?:www\.|clck\.)?yandex\.(?:ru|com))$/.test(url.hostname)) return false;
    return ['url','u','target','to','redirect_url','source','video_url','original_url']
      .some(key => blockedHost(url.searchParams.get(key)));
  }
  function blockedSource(card,link) {
    const video=card.matches('.VideoSnippet,.VideoSnippetSerpFeature') || !!card.querySelector('.VideoSnippet');
    if (link && hasBlockedDestination(link)) return true;
    if (!video && link && !/^https?:\/\/(?:ya\.ru|(?:\w+\.)?yandex\.(?:ru|com))\//.test(link.href)) return false;
    if ([...card.querySelectorAll(DISPLAY_HOST)].some(node => {
      const source = node.getAttribute('data-domain') || node.textContent;
      if (blockedHost(source)) return true;
      if (node.matches('a[href]') && hasBlockedDestination(node)) return true;
      return [...node.querySelectorAll('a[href]')].some(hasBlockedDestination);
    })) return true;
    if (!video) return false;
    for (const a of card.querySelectorAll('a[href]')) {
      if (hasBlockedDestination(a)) return true;
    }
    const source=/^(?:vk(?:\s*(?:видео|video|клипы|музыка|music|play))?|рутуб|rutube|вконтакте|одноклассники|дзен|(?:видео\s+)?mail(?:\.ru)?|госуслуги)(?:$|\s*[·•|›»])/i;
    return [...card.querySelectorAll('span,div,[aria-label]')].some(n=>{
      if (n.closest('.VideoSnippet-Title,h2,h3')) return false;
      const label=normal(n.getAttribute('aria-label') || (!n.children.length && n.textContent));
      return source.test(label) || blockedHost(label);
    });
  }
  const notes=new Map();
  const joke='🤡 РКН: Мы долбаебы, поэтому блокируем этот сервис!';
  function expandVideo(card) {
    card.removeAttribute('data-yp-compact');
    card.querySelector(':scope > .yp-video-row')?.remove();
  }
  function compactVideo(card) {
    const links=[...card.querySelectorAll('a[href]')].filter(a=>!a.closest('.yp-video-row,[data-yp-filter]'));
    const searchLinks=links.filter(a=>/^https?:\/\/ya\.ru\/video\/search[/?]/.test(a.href));
    const all=searchLinks.find(a=>/Смотреть все видео/i.test(normal(a.textContent))) || searchLinks.at(-1);
    const remaining=links.some(a=>a!==all && !searchLinks.includes(a) &&
      (a.href.includes('/video/preview/') || (a.closest('li,[role=listitem]')!==card &&
        (a.querySelector('img') || normal(a.textContent).length>2))));
    if (!all || remaining || !card.querySelector('[data-yp-filter="excluded-video"],[id^="VideoWiz"]')) {
      if (card.hasAttribute('data-yp-compact')) expandVideo(card);
      return;
    }
    let row=card.querySelector(':scope > .yp-video-row');
    if (!row) {
      row=document.createElement('div');
      row.className='yp-video-row';
      const link=document.createElement('a');
      link.textContent='Смотреть все видео';
      link.rel='noopener noreferrer';
      row.append(link,document.createElement('span'));
      card.append(row);
    }
    const link=row.firstElementChild;
    if (link.href!==all.href) link.href=all.href;
    if (link.target!==all.target) link.target=all.target;
    const note=[...notes.keys()].some(n=>n.data===joke && card.contains(n) && !n.parentElement.closest('[data-yp-filter]')) ? joke : '';
    if (row.lastElementChild.textContent!==note) row.lastElementChild.textContent=note;
    if (!card.hasAttribute('data-yp-compact')) card.setAttribute('data-yp-compact','');
  }
  const warning=/^РКН\s*:\s*иностранный владелец ресурса.{0,220}?нарушает закон РФ[.!]?$/i;
  function restoreNotes() {
    for (const [node,original] of notes) if (node.data===joke || node.data==='') node.data=original;
    notes.clear();
  }
  function extras(scope,desired) {
    for (const message of select(scope,'.RequestMeta.Notification .RequestMeta-Message')) {
      if (/^Некоторые ссылки отсутствуют в результатах поиска в силу действующих ограничений\.?$/i.test(normal(message.textContent))) {
        desired.set(message.closest('.RequestMeta'),'restriction');
      }
    }
    for (const slot of select(scope,'[id^="search-list-"][id*="-R-I-"]')) {
      if (/^search-list-\d+-R-I-\d+-\d+$/.test(slot.id)) {
        desired.set(slot.closest('li,[role="listitem"]') || slot,'rsya');
      }
    }
    for (const group of select(scope,'.EcomGroup:has(.EcomGroupItems .SerpItem)')) {
      const entries = [...group.querySelectorAll('.EcomGroupItems .SerpItem')];
      if (entries.length && entries.every(isServiceResult)) {
        desired.set(group.closest('li') || group,'excluded-group');
      } else {
        for (const entry of entries) if (isServiceResult(entry)) desired.set(entry,'excluded-source');
      }
    }
    // A mixed video carousel can have a nested breadcrumb list for each clip.
    for (const link of select(scope,'a[href]')) {
      if (!blockedHost(link.href) && !link.href.includes('ya.ru/') && !link.href.includes('yandex.')) continue;
      if (!hasBlockedDestination(link)) continue;
      const outer=link.closest(LIST_CARD);
      for (let box=link.parentElement; box && box!==outer && !box.matches('body,main,#search-result,.serp-list,.SerpListFeature'); box=box.parentElement) {
        if (box.matches('.VideoSnippet,.VideoItem,.VideoCard') ||
            (box.matches('li,[role="listitem"],article') && box.querySelector('a[href*="/video/preview"],a[href*="/video/search"],video,[aria-label*="Длительность"],img') && box.querySelectorAll('a[href*="/video/"]').length<=4)) {
          desired.set(box,'excluded-video');
          break;
        }
      }
    }
    for (const node of notes.keys()) if (!node.isConnected || (node.data!==joke && node.data!=='')) notes.delete(node);
    for (const a of select(scope,'a[href*="/project/browser/sert/"]')) {
      const box=a.closest('.RequestMeta,.RequestMeta-Level,.RequestMeta-Message');
      if (box) desired.set(box,'browser');
    }
    for (const frame of select(scope,'iframe,[data-ad-slot],[id^="yandex_rtb_"],[id^="yandex_ad_"]')) {
      if (frame.matches('iframe') && !/yandex_rtb|yandex_ad|yabs\.|an\.yandex\.|adfox|direct\.yandex|реклама|advertisement/i.test([frame.id,frame.name,frame.src,frame.title].join(' ')) &&
          !(location.pathname.startsWith('/search') && ((frame.width==='300' && frame.height==='500') ||
            (frame.style.width==='300px' && frame.style.height==='500px')))) continue;
      desired.set(frame.closest('.Banner,.AdContainer,.Adv,.DirectBanner') || frame,'advertisement');
    }
    const walker=document.createTreeWalker(scope,NodeFilter.SHOW_TEXT);
    for(let text=walker.nextNode();text;text=walker.nextNode()){
      const value=normal(text.data);
      if (!/^(?:РКН|Также по теме$|Некоторые сайты могут не открываться)/i.test(value)) continue;
      const n=text.parentElement;
      if (!n || n.closest('script,style,textarea,pre,code,[contenteditable=true]')) continue;
      if (/^Также по теме$/i.test(value) && !n.closest('a')) {
        const box=n.closest('.RelatedBottom,.Related,.RelatedQueries,[aria-labelledby="RelatedBottom"],'+LIST_CARD) || n.parentElement;
        if (box && !box.matches(BOUNDARY) && !box.querySelector('#search-result,.serp-list')) desired.set(box,'related');
      } else if (value.startsWith('Некоторые сайты') && n.closest('.RequestMeta')) desired.set(n.closest('.RequestMeta'),'browser');
      else if (document.documentElement.hasAttribute('data-yp-satire') && /^РКН/i.test(value)) {
        let box=n;
        for(let i=0;box && i<4 && !box.matches(BOUNDARY);i++,box=box.parentElement){
          if (!warning.test(normal(box.textContent))) continue;
          const parts=document.createTreeWalker(box,NodeFilter.SHOW_TEXT);
          for(let part=parts.nextNode();part;part=parts.nextNode()){
            notes.set(part,part.data);
            part.data=part===text ? joke : '';
          }
          break;
        }
      }
    }
  }

  const hidden = new Map();

  function hide(node, reason) {
    if (!hidden.has(node)) hidden.set(node, {reason, display:node.style.getPropertyValue('display'),priority:node.style.getPropertyPriority('display')});
    hidden.get(node).reason=reason;
    if (node.getAttribute('data-yp-filter')!==reason) node.setAttribute('data-yp-filter',reason);
    if (node.style.getPropertyValue('display')!=='none' || node.style.getPropertyPriority('display')!=='important') node.style.setProperty('display','none','important');
  }
  function restore(node) {
    const saved=hidden.get(node);
    hidden.delete(node);
    node.removeAttribute('data-yp-filter');
    if (saved && node.style.getPropertyValue('display')==='none' && node.style.getPropertyPriority('display')==='important') {
      if (saved.display) node.style.setProperty('display',saved.display,saved.priority);
      else node.style.removeProperty('display');
    }
  }
  function enforce(node) {
    const state=hidden.get(node);
    if (state) hide(node,state.reason);
  }
  const rsya='[id^="advRsya" i],[id*="_rsya-guarantee" i],[data-rtb-ssr-shell="root"]';
  // Collapse only shells whose other children are non-rendering metadata.
  // Re-evaluate from scratch so a reused slot can display new organic content.
  let collapseQueued=false;
  function collapseShells() {
    collapseQueued=false;
    if (!document.documentElement?.hasAttribute('data-yp-clean')) return;
    const empty=new Set();
    const metadata='script,style,template,noscript,link,meta,.A11yHidden';
    const candidates=new Set();
    for (const leaf of document.querySelectorAll('[data-yp-filter],.RelatedBottom,[aria-labelledby="RelatedBottom"]')) {
      const row=leaf.closest('li,[role="listitem"],.serp-item,.SerpItem');
      const column=leaf.closest('[data-layout-part="cr"]');
      const stop=column || row;
      if (!stop || stop===leaf) continue;
      for (let n=leaf.parentElement;n && !n.matches('body,main,#search-result');n=n.parentElement) {
        candidates.add(n);
        if (n===stop) break;
      }
    }
    function vacant(n) {
      if (n.nodeType===3) return !normal(n.data);
      if (n.nodeType!==1 || n.matches(metadata+', [data-yp-filter],.RelatedBottom,[aria-labelledby="RelatedBottom"]')) return true;
      if (!candidates.has(n)) return n.matches('div:empty') && [...n.attributes].some(a=>a.value.includes('/search/_sttc/') && a.value.includes('renderTo'));
      if (empty.has(n)) return true;
      if (![...n.childNodes].every(vacant)) return false;
      empty.add(n);
      return true;
    }
    for (const n of candidates) vacant(n);
    for (const n of document.querySelectorAll('[data-yp-empty]')) if (!empty.has(n)) n.removeAttribute('data-yp-empty');
    for (const n of empty) if (!n.hasAttribute('data-yp-empty')) n.setAttribute('data-yp-empty','');
  }
  function clear() {
    document.querySelectorAll('[data-yp-empty]').forEach(n=>n.removeAttribute('data-yp-empty'));
    document.querySelectorAll('[data-yp-compact]').forEach(expandVideo);
    restoreNotes();
    for (const node of [...hidden.keys()]) restore(node);
  }

  function select(root, selector) {
    const nodes = [...root.querySelectorAll(selector)];
    if (root.nodeType === 1 && root.matches(selector)) nodes.unshift(root);
    return nodes;
  }
  function cardOf(node) {
    const entry = node.closest('.EcomGroupItems .SerpItem');
    if (entry) return entry;
    if (node.querySelector('.EcomGroupItems .SerpItem')) return null;
    return node.closest(LIST_CARD) || node.closest('.serp-item,.SerpItem') || node.closest(CARD);
  }
  function primaryLink(card) {
    return card.querySelector(PRIMARY) || [...card.querySelectorAll('a[href]')].find(link =>
      !link.closest('.Sitelinks,.serp-sitelinks,.Organic-Footer,.Organic-Contacts') &&
      /^https?:/.test(link.href) && normal(link.textContent).length > 1);
  }
  function isServiceResult(card) {
    const link = primaryLink(card);
    if (blockedSource(card,link)) return true;
    if (!link) return false;
    const cleaned = YaCleanLinks.cleanUrl(link.href, location.href);
    if (YaCleanLinks.isYandexServiceUrl(cleaned)) return true;
    // Displayed domains help with opaque redirect URLs. Never inspect arbitrary
    // snippet text or auxiliary links to maps / translate / company references.
    let url;
    try { url = new URL(cleaned); } catch { return false; }
    if (!/^\/(clck|jclck|redir|redirect|go)(\/|$)/.test(url.pathname) ||
        !/^(ya\.ru|(?:www\.|clck\.)?yandex\.(ru|com))$/.test(url.hostname)) return false;
    return [...card.querySelectorAll(DISPLAY_HOST)].some(node => {
      const text = normal(node.textContent).replace(/^https?:\/\//i,'');
      const match = text.match(/^([a-z0-9][a-z0-9.-]*\.[a-z]{2,})(?=[\s/:›»→]|$)/i);
      return match && YaCleanLinks.isYandexServiceHost(match[1]);
    });
  }
  function isAdMarker(node) {
    if (!node || node.closest(NON_LABEL)) return false;
    // A separate badge INSIDE a description counts, too. Do not treat a plain
    // paragraph whose whole text is the topic word "Промо" as an ad label.
    if (node.matches(PLAIN_DESCRIPTION) && !node.children.length && !node.matches(KNOWN_LABEL) &&
        !node.hasAttribute('aria-label') && !node.hasAttribute('title')) return false;
    const card = cardOf(node);
    const title = card && primaryLink(card);
    if (title && title.contains(node) && !node.closest(KNOWN_LABEL)) return false;
    return true;
  }
  function adContainer(marker) {
    if (location.pathname.startsWith('/video/')) {
      const item = marker.closest('li,[role="listitem"],.VideoSnippet');
      if (item) return item;
    }
    const explicit = marker.closest(AD_BLOCK);
    if (explicit) return explicit;
    const card = cardOf(marker);
    if (card) return card;
    // Unknown layout (e.g. "Может заинтересовать"): stop at the result list;
    // never hide a whole page or a shared list merely for containing a label.
    for (let node=marker.parentElement, depth=0; node && depth<7; node=node.parentElement,depth++) {
      if (node.matches(BOUNDARY)) break;
      if (node.matches(SIDE_PANEL) || node.querySelector('iframe,canvas,a[href*="/project/browser/"],a[href*="browser.yandex.ru"]')) {
        if (!node.querySelector('#search-result,.serp-list,.SerpListFeature') && node.querySelectorAll(PRIMARY).length<=1) return node;
      }
      const titles=node.querySelectorAll(PRIMARY);
      if (titles.length > 6) break; // an unknown shared column, not one card
      if (titles.length) return node;
      const links = [...node.querySelectorAll('a[href]')].filter(link =>
        !link.contains(marker) && !AD_TEXT.test(normal(link.textContent)) && normal(link.textContent).length > 5);
      if (links.length && normal(node.textContent).length > 70) return node;
    }
    return null;
  }
  function markers(root) {
    const found = new Set(select(root, KNOWN_LABEL));
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let text=walker.nextNode(); text; text=walker.nextNode()) {
      const value=normal(text.nodeValue);
      const label=AD_TEXT.test(value);
      const descriptionPrefix=AD_PREFIX.test(value) && text.parentElement?.closest(PLAIN_DESCRIPTION);
      if ((label || descriptionPrefix) && (descriptionPrefix || isAdMarker(text.parentElement))) found.add(text.parentElement);
    }
    for (const node of select(root,'[aria-label],[title],img[alt],svg title')) {
      const labels=['aria-label','title','alt'].map(name=>node.getAttribute(name));
      if (node.matches('svg title')) labels.push(node.textContent);
      if (labels.some(value=>AD_TEXT.test(normal(value))) && isAdMarker(node)) found.add(node);
    }
    return found;
  }
  function isTrackedAd(card, main) {
    const tracking = /^(?:https?:\/\/ya\.ru)?\/search\/_sttc\//;
    return main && tracking.test(main.getAttribute('href')) &&
      [...card.querySelectorAll('a[href]')].some(link => link !== main && tracking.test(link.getAttribute('href')));
  }

  function scan(root) {
    if (!document.documentElement.hasAttribute('data-yp-satire') && notes.size) restoreNotes();
    // Image / reverse-image UI uses ya.ru links for every thumbnail: leave it intact.
    if (!/^\/(?:search(?:\/|$)|video(?:\/search(?:\/|$)|\/?$))/.test(location.pathname)) return;
    const scopes = new Set([root]);
    if (root.nodeType === 1) {
      const card=cardOf(root), hidden=root.closest('[data-yp-filter]');
      if (card) scopes.add(card);
      if (hidden) scopes.add(hidden);
    }
    const cards = new Set();
    const foundMarkers = new Set();
    const previous = new Set();
    const desired = new Map();
    for (const scope of scopes) {
      extras(scope,desired);
      for (const node of select(scope,'[data-yp-filter]')) {
        if (!hidden.has(node)) hidden.set(node,{reason:node.getAttribute('data-yp-filter'),display:'',priority:''});
      }
      for (const node of hidden.keys()) if (node===scope || scope.contains(node)) previous.add(node);
      for (const node of select(scope,AD_BLOCK)) desired.set(node,'advertisement');
      for (const node of select(scope,rsya)) desired.set(node,'rsya');
      for (const link of select(scope,'a[href*="/alice"]')) {
        if (!/^https?:\/\/ya\.ru\/alice(?:[/?#]|$)/.test(link.href)) continue;
        if (![link.textContent,link.title,link.getAttribute('aria-label')].some(s=>/быстрый ответ ии/i.test(normal(s)))) continue;
        const box=link.closest(LIST_CARD) || link.closest('li,[role="listitem"],article,section,.serp-item,.SerpItem') || cardOf(link);
        if (box) desired.set(box,'assistant');
      }
      for (const panel of select(scope,SIDE_PANEL)) if (isServiceResult(panel)) desired.set(panel,'yandex-service');
      for (const node of select(scope,CARD)) {
        const card = cardOf(node);
        if (card) cards.add(card);
      }
      for (const marker of markers(scope)) foundMarkers.add(marker);
    }
    for (const card of cards) {
      if (isServiceResult(card)) desired.set(card,'yandex-service');
      const heading = card.querySelector('h1,h2,h3,[role="heading"]');
      const assistant = /^(быстрый ответ ии|ответ алисы|алиса ai)/i;
      if (card.querySelector('a:is([href^="/alice/"],[href^="https://ya.ru/alice/"]):has(h2,h3,[role="heading"])') ||
          (assistant.test(normal(card.textContent)) && (!primaryLink(card) ||
            !(heading?.closest('a[href]') || heading?.querySelector('a[href]')) ||
            card.querySelector('a[href*="/alice/"]')))) desired.set(card,'assistant');
      // Multiple opaque links (title and breadcrumb) survive even if the badge
      // is painted with CSS. A single secondary tracking link is insufficient.
      if (isTrackedAd(card, primaryLink(card))) {
        desired.set(card,'advertisement');
      }
    }
    for (const marker of foundMarkers) {
      const container=adContainer(marker);
      if (container && !container.matches(BOUNDARY)) desired.set(container,'advertisement');
    }
    for (const node of previous) if (!desired.has(node)) restore(node);
    for (const [node,reason] of desired) hide(node,reason);
    if (location.pathname.startsWith('/search')) {
      const boxes=new Set(document.querySelectorAll('[data-yp-compact]'));
      for (const wiz of document.querySelectorAll('[id^="VideoWiz"],[data-yp-filter="excluded-video"]')) {
        const box=wiz.closest(LIST_CARD) || wiz.parentElement?.closest('li,[role=listitem]');
        if (box) boxes.add(box);
      }
      for (const box of boxes) compactVideo(box);
    }
    for (const node of hidden.keys()) if (!node.isConnected) hidden.delete(node);
    if (!collapseQueued) {
      collapseQueued=true;
      queueMicrotask(collapseShells);
    }
  }
  globalThis.YaCleanResults = Object.freeze({scan,clear,enforce});
})();
