(() => {
  if (window.__cdbStoreExperience) return;
  window.__cdbStoreExperience = true;
  const fr = () => (window.CDL_I18N?.language || document.documentElement.lang) === 'fr';
  const tr = (a, b) => fr() ? a : b;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const money = item => {
    try { return new Intl.NumberFormat(fr() ? 'fr-FR' : 'en-US', {style:'currency', currency:item.currency}).format(item.price); }
    catch { return ''; }
  };
  const validLink = value => {
    try {
      const u = new URL(value);
      return u.protocol === 'https:' && ['payhip.com','www.payhip.com','etsy.com','www.etsy.com','cdbproject.etsy.com','books.apple.com','itunes.apple.com','buy.stripe.com'].includes(u.hostname) ? u.href : '';
    } catch { return ''; }
  };
  const validItem = item => {
    if (!item || typeof item.id !== 'string' || !/^[a-z0-9-]{1,160}$/i.test(item.id) ||
        typeof item.title !== 'string' || !Number.isFinite(item.price) || item.price <= 0 ||
        !/^[A-Z]{3}$/.test(item.currency || '')) return null;
    const cleanCheckout = x => {
      const url = validLink(x?.url);
      return x?.type === 'stripe' ? {type:'stripe'} : url ? {type:'link',url} : null;
    };
    const checkout = cleanCheckout(item.checkout);
    const checkouts = {fr:cleanCheckout(item.checkouts?.fr),en:cleanCheckout(item.checkouts?.en)};
    const cover = typeof item.cover === 'string' && /^(\/(?!\/)|https:\/\/)/i.test(item.cover) ? item.cover : '';
    const regularPrice = Number.isFinite(item.regularPrice) && item.regularPrice > 0 ? item.regularPrice : undefined;
    const amount = x => Number.isFinite(x) && x > 0 ? x : undefined;
    // Some products have one price per language: follow the language being read, like the payment link.
    const prices = item.prices ? {fr:amount(item.prices.fr),en:amount(item.prices.en)} : undefined;
    const price = prices?.[fr() ? 'fr' : 'en'] || item.price;
    const clean = {id:item.id,title:item.title.slice(0,250),price,regularPrice,prices,currency:item.currency,cover,checkout,checkouts};
    return window.CDB_STORE_LINKS?.refreshItem(clean) || clean;
  };
  const key = 'cdb-digital-store-v1';
  const read = () => {
    try {
      const data = JSON.parse(localStorage.getItem(key) || '{}');
      const list = a => Array.isArray(a) ? [...new Map(a.map(validItem).filter(Boolean).map(x => [x.id,x])).values()] : [];
      // The site no longer has a cart: items saved there earlier are kept as favorites.
      return {favorites:list([].concat(data.favorites || [], data.cart || []))};
    } catch { return {favorites:[]}; }
  };
  let state = read(), dialog, notice;
  const save = () => { try { localStorage.setItem(key, JSON.stringify(state)); } catch {} refresh(); };
  const parse = el => { try { return validItem(JSON.parse(el.dataset.storeBuy || el.dataset.storeFavorite)); } catch { return null; } };
  const measure = (name, items, fields) => { if (items.length) window.CDLMeasurement?.event(name, {...fields, items}); };
  const platforms = {'buy.stripe.com':'stripe','etsy.com':'etsy','cdbproject.etsy.com':'etsy','payhip.com':'payhip','books.apple.com':'apple_books','itunes.apple.com':'apple_books'};
  const upsert = (list,item) => {
    const old = list.find(x => x.id === item.id);
    if (old) Object.assign(old, item, {checkout:item.checkout || old.checkout});
    else list.push(item);
  };
  const refresh = () => {
    document.querySelectorAll('[data-store-open]').forEach(button => {
      button.querySelector('[data-store-count]').textContent = state.favorites.length;
      button.setAttribute('aria-label', tr('Mes favoris','My favorites') + ' · ' + state.favorites.length);
    });
    document.querySelectorAll('[data-store-favorite]').forEach(button => {
      const item = parse(button), saved = item && state.favorites.some(x => x.id === item.id);
      button.textContent = saved ? '♥' : '♡';
      button.setAttribute('aria-pressed', String(!!saved));
      button.setAttribute('aria-label', saved ? tr('Retirer des favoris','Remove from favorites') : tr('Ajouter aux favoris','Save to favorites'));
    });
    if (dialog?.open) render();
  };
  const announce = message => {
    if (!notice) {
      notice = document.createElement('div'); notice.className = 'store-announcement';
      notice.setAttribute('role','status'); document.body.append(notice);
    }
    notice.textContent = message;
    clearTimeout(announce.timer);
    announce.timer = setTimeout(() => { notice.textContent = ''; }, 2500);
  };
  const ensureDialog = () => {
    if (dialog) return;
    dialog = document.createElement('dialog'); dialog.className = 'store-drawer';
    document.body.append(dialog);
    dialog.addEventListener('click', event => {
      if (event.target === dialog) { dialog.close(); return; }
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.storeClose !== undefined) dialog.close();
      if (button.dataset.storeRemove) {
        state.favorites = state.favorites.filter(x => x.id !== button.dataset.storeRemove);
        save();
      }
    });
  };
  function render() {
    ensureDialog();
    dialog.setAttribute('aria-label',tr('Mes favoris','My favorites'));
    const rows = state.favorites.map(saved => {
      const item = validItem(saved) || saved;
      const detail = '/product.html?id=' + encodeURIComponent(item.id);
      const url = validLink((item.checkouts?.[fr()?'fr':'en'] || item.checkout)?.url);
      const action = url
        ? `<a class="store-row-action" data-store-buy="${esc(JSON.stringify(item))}" href="${esc(url)}"${/^https:\/\/buy\.stripe\.com\//.test(url) ? '' : ' target="_blank" rel="noopener noreferrer"'}>${tr('Acheter maintenant','Buy now')}</a>`
        : `<a class="store-row-action" href="${detail}">${tr('Voir le produit','View product')} ↗</a>`;
      return `<li class="store-row">
        ${item.cover ? `<img src="${esc(item.cover)}" alt="" loading="lazy">` : ''}
        <div><a class="store-row-title" href="${detail}">${esc(item.title)}</a><p>${esc(money(item))}</p>${action}
        <button type="button" class="store-remove" data-store-remove="${esc(item.id)}">${tr('Retirer','Remove')}</button></div></li>`;
    }).join('');
    dialog.innerHTML = `<div class="store-drawer-inner">
      <header><h2>${tr('Mes favoris','My favorites')}</h2><button type="button" data-store-close aria-label="${tr('Fermer','Close')}">×</button></header>
      ${rows ? `<ul class="store-list">${rows}</ul>` : `<p class="store-empty">${tr('Aucun favori enregistré.','No saved favorites.')}</p>`}
    </div>`;
  }
  const open = () => {
    ensureDialog(); render();
    if (!dialog.open) dialog.showModal();
  };
  function init() {
    const nav = document.querySelector('.nav-menu');
    if (nav && !nav.querySelector('[data-store-open]')) {
      const navButton = document.createElement('button'); navButton.type = 'button'; navButton.className = 'store-nav-button';
      navButton.dataset.storeOpen = '';
      navButton.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 20s-7.5-4.6-9-9.2C1.9 7.3 4.2 4.5 7.2 4.5c2 0 3.7 1.1 4.8 2.9 1.1-1.8 2.8-2.9 4.8-2.9 3 0 5.3 2.8 4.2 6.3C19.5 15.4 12 20 12 20z"/></svg><span data-store-count>0</span>';
      nav.insertBefore(navButton, nav.querySelector('.nav-cta') || null);
      const toggle = document.querySelector('.menu-toggle');
      if (toggle) {
        const mobileButton = navButton.cloneNode(true);
        mobileButton.classList.add('store-mobile-nav');
        toggle.before(mobileButton);
      }
    }
    refresh();
    const results = document.querySelector('[data-catalog-grid]');
    if (results) new MutationObserver(records => {
      if (records.some(record => [...record.addedNodes].some(node => node.nodeType === 1 && (node.matches('[data-store-favorite]') || node.querySelector('[data-store-favorite]'))))) refresh();
    }).observe(results,{childList:true,subtree:true});
    const target = document.getElementById('product-detail-content');
    if (target) {
      let observer;
      const enhance = () => {
        observer?.disconnect();
        const buy = target.querySelector('.store-actions .product-detail-buy');
        const sticky = target.querySelector('.store-sticky');
        if (buy && sticky && 'IntersectionObserver' in window) {
          observer = new IntersectionObserver(([entry]) => { sticky.hidden = entry.isIntersecting; },{threshold:0});
          observer.observe(buy);
        }
        refresh();
      };
      new MutationObserver(enhance).observe(target,{childList:true});
      enhance();
    }
  }
  document.addEventListener('click', event => {
    const buy = event.target.closest('a[data-store-buy]');
    const favorite = event.target.closest('[data-store-favorite]');
    if (event.target.closest('[data-store-open]')) { open(); return; }
    if (buy) {
      const item = parse(buy);
      if (item) measure('begin_checkout',[item],{checkout_platform:platforms[buy.hostname.replace(/^www\./,'')]});
      buy.href = window.CDLMeasurement?.stripeUrl(buy.href) || buy.href;
      return;
    }
    if (favorite) {
      const item = parse(favorite); if (!item) return;
      const exists = state.favorites.some(x => x.id === item.id);
      if (exists) state.favorites = state.favorites.filter(x => x.id !== item.id);
      else { measure('add_to_wishlist',[item]); upsert(state.favorites,item); }
      save(); announce(exists ? tr('Retiré des favoris','Removed from favorites') : tr('Ajouté aux favoris','Saved to favorites'));
      if (!exists) open();
      return;
    }
    const zoom = event.target.closest('[data-store-zoom]');
    if (zoom) {
      const img = zoom.closest('.product-detail-media')?.querySelector('.product-gallery-image, .product-detail-cover');
      if (!img) return;
      const modal = document.createElement('dialog'); modal.className = 'store-zoom-dialog';
      modal.innerHTML = `<button type="button" aria-label="${tr('Fermer','Close')}">×</button><img src="${esc(img.currentSrc || img.src)}" alt="${esc(img.alt)}">`;
      document.body.append(modal);
      modal.querySelector('button').onclick = () => modal.close();
      modal.addEventListener('close',()=>modal.remove(),{once:true});
      modal.addEventListener('click',e=>{if(e.target===modal)modal.close();});
      modal.showModal(); return;
    }
    const restock = event.target.closest('[data-restock-id]');
    if (restock) openRestock(restock.dataset.restockId);
  });
  function openRestock(id) {
    const modal = document.createElement('dialog'); modal.className = 'store-restock-dialog';
    modal.innerHTML = `<form><h2>${tr('Alerte de disponibilité','Availability alert')}</h2>
      <p>${tr('Recevez un e-mail lorsque ce produit revient.','Get an email when this product returns.')}</p>
      <label>${tr('Adresse e-mail','Email address')}<input type="email" name="email" required autocomplete="email"></label>
      <label><input type="checkbox" required> ${tr('J’accepte de recevoir cette alerte par e-mail.','I agree to receive this email alert.')}</label>
      <p role="status" data-restock-status></p><button type="submit">${tr('Demander une alerte','Request an alert')}</button>
      <button type="button" data-close>${tr('Fermer','Close')}</button></form>`;
    document.body.append(modal);
    modal.querySelector('[data-close]').onclick = () => modal.close();
    modal.addEventListener('close',()=>modal.remove(),{once:true});
    modal.querySelector('form').onsubmit = async event => {
      event.preventDefault(); const form = event.currentTarget, button = form.querySelector('[type=submit]'), status = form.querySelector('[data-restock-status]');
      button.disabled = true;
      try {
        const response = await fetch('/api/restock-alert',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({productId:id,email:form.elements.email.value,locale:fr()?'fr':'en',consent:true})});
        if (!response.ok) throw Error();
        status.textContent = tr('Vérifiez votre boîte e-mail pour confirmer l’alerte.','Check your inbox to confirm the alert.');
      } catch { status.textContent = tr('Alerte indisponible. Réessayez plus tard.','Alert unavailable. Please try later.'); }
      finally { button.disabled = false; }
    };
    modal.showModal();
  }
  window.addEventListener('storage',e=>{if(e.key===key){state=read();refresh();}});
  document.addEventListener('cdl:languagechange',()=>{refresh();if(dialog?.open)render();});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
})();
