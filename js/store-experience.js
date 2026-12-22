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
    const clean = {id:item.id,title:item.title.slice(0,250),price:item.price,regularPrice,currency:item.currency,cover,checkout,checkouts};
    return window.CDB_STORE_LINKS?.refreshItem(clean) || clean;
  };
  const key = 'cdb-digital-store-v1';
  const read = () => {
    try {
      const data = JSON.parse(localStorage.getItem(key) || '{}');
      const list = a => Array.isArray(a) ? [...new Map(a.map(validItem).filter(Boolean).map(x => [x.id,x])).values()] : [];
      return {cart:list(data.cart), favorites:list(data.favorites), giftDismissed:!!data.giftDismissed};
    } catch { return {cart:[],favorites:[],giftDismissed:false}; }
  };
  let state = read(), tab = 'cart', dialog, navButton, notice;
  const save = () => { try { localStorage.setItem(key, JSON.stringify(state)); } catch {} refresh(); };
  const parse = el => { try { return validItem(JSON.parse(el.dataset.storeAdd || el.dataset.storeFavorite)); } catch { return null; } };
  const measure = (name, items, fields) => { if (items.length) window.CDLMeasurement?.event(name, {...fields, items}); };
  const platforms = {'buy.stripe.com':'stripe','etsy.com':'etsy','cdbproject.etsy.com':'etsy','payhip.com':'payhip','books.apple.com':'apple_books','itunes.apple.com':'apple_books'};
  const upsert = (list,item) => {
    const old = list.find(x => x.id === item.id);
    if (old) Object.assign(old, item, {checkout:item.checkout || old.checkout});
    else list.push(item);
  };
  const refresh = () => {
    document.querySelectorAll('[data-store-open]').forEach(button => {
      button.querySelector('[data-store-count]').textContent = state.cart.length;
      button.setAttribute('aria-label', tr('Panier et favoris','Cart and favorites') + ' · ' + state.cart.length);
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
    dialog.setAttribute('aria-label',tr('Panier et favoris','Cart and favorites'));
    document.body.append(dialog);
    dialog.addEventListener('click', event => {
      if (event.target === dialog) { dialog.close(); return; }
      const checkout = event.target.closest('a[data-store-checkout]');
      if (checkout) {
        checkout.href = window.CDLMeasurement?.stripeUrl(checkout.href) || checkout.href;
        measure('begin_checkout', state.cart.filter(x => x.id === checkout.dataset.storeCheckout), {checkout_platform:platforms[checkout.hostname.replace(/^www\./,'')]});
      }
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.storeClose !== undefined) dialog.close();
      if (button.dataset.storeTab) { tab = button.dataset.storeTab; render(); }
      if (button.dataset.storeRemove) {
        if (tab === 'cart') measure('remove_from_cart', state.cart.filter(x => x.id === button.dataset.storeRemove));
        state[tab] = state[tab].filter(x => x.id !== button.dataset.storeRemove);
        if (!state.cart.length) state.giftDismissed = false;
        save();
      }
      if (button.dataset.storeMove) {
        const item = state.favorites.find(x => x.id === button.dataset.storeMove);
        if (item?.checkout) { measure('add_to_cart',[item]); upsert(state.cart,item); state.favorites = state.favorites.filter(x => x.id !== item.id); tab = 'cart'; save(); }
      }
      if (button.dataset.storeGiftRemove !== undefined) { state.giftDismissed = true; save(); }
      if (button.dataset.storeStripe) checkoutStripe(button);
    });
    dialog.addEventListener('dragstart', event => {
      const row = event.target.closest('[data-store-row]');
      if (row) event.dataTransfer.setData('text/plain', JSON.stringify({id:row.dataset.storeRow,from:tab}));
    });
    dialog.addEventListener('dragover', event => { if (event.target.closest('[data-store-tab]')) event.preventDefault(); });
    dialog.addEventListener('drop', event => {
      const dest = event.target.closest('[data-store-tab]')?.dataset.storeTab;
      if (!dest) return;
      event.preventDefault(); moveDropped(event, dest);
    });
  };
  function moveDropped(event, dest) {
    try {
      const {id,from} = JSON.parse(event.dataTransfer.getData('text/plain'));
      if (!['cart','favorites'].includes(from) || from === dest) return;
      const item = state[from].find(x => x.id === id);
      if (!item || (dest === 'cart' && !item.checkout)) return;
      upsert(state[dest],item); state[from] = state[from].filter(x => x.id !== id);
      if (!state.cart.length) state.giftDismissed = false;
      tab = dest; save();
    } catch {}
  }
  function render() {
    ensureDialog();
    const list = state[tab];
    const rows = list.map(item => {
      const detail = '/product.html?id=' + encodeURIComponent(item.id);
      let action = '';
      if (tab === 'cart') {
        const checkout = item.checkouts?.[fr()?'fr':'en'] || item.checkout;
        const url = validLink(checkout?.url);
        action = checkout?.type === 'stripe'
          ? `<button type="button" class="store-row-action" data-store-stripe="${esc(item.id)}">${tr('Payer ce produit','Pay for this item')}</button>`
          : url ? `<a class="store-row-action" data-store-checkout="${esc(item.id)}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${tr('Continuer sur la plateforme','Continue to platform')} ↗</a>` : '';
      } else {
        action = item.checkout
          ? `<button type="button" class="store-row-action" data-store-move="${esc(item.id)}">${tr('Vers le panier','Move to cart')}</button>`
          : `<a class="store-row-action" href="${detail}">${tr('Voir le produit','View product')} ↗</a>`;
      }
      return `<li class="store-row" draggable="true" data-store-row="${esc(item.id)}">
        ${item.cover ? `<img src="${esc(item.cover)}" alt="" loading="lazy">` : ''}
        <div><a class="store-row-title" href="${detail}">${esc(item.title)}</a><p>${esc(money(item))}</p>${action}
        <button type="button" class="store-remove" data-store-remove="${esc(item.id)}">${tr('Retirer','Remove')}</button></div></li>`;
    }).join('');
    const totals = new Map();
    state.cart.forEach(x => totals.set(x.currency,(totals.get(x.currency) || 0) + x.price));
    const total = [...totals].map(([currency,price]) => esc(money({currency,price}))).join(' + ');
    dialog.innerHTML = `<div class="store-drawer-inner">
      <header><h2>${tr('Votre sélection','Your selection')}</h2><button type="button" data-store-close aria-label="${tr('Fermer','Close')}">×</button></header>
      <div class="store-tabs" role="group" aria-label="${tr('Sélection','Selection')}">
        <button type="button" data-store-tab="cart" aria-pressed="${tab === 'cart'}">${tr('Panier','Cart')} (${state.cart.length})</button>
        <button type="button" data-store-tab="favorites" aria-pressed="${tab === 'favorites'}">${tr('Favoris','Favorites')} (${state.favorites.length})</button>
      </div>
      ${rows ? `<ul class="store-list">${rows}</ul>` : `<p class="store-empty">${tab === 'cart' ? tr('Votre panier est vide.','Your cart is empty.') : tr('Aucun favori enregistré.','No saved favorites.')}</p>`}
      ${tab === 'cart' && list.length ? `<div class="store-cart-summary"><p><strong>${tr('Total indicatif','Estimated total')} · ${total}</strong></p>
        <p>${tr('Livraison numérique sans frais physiques. Chaque produit est payé sur sa plateforme. Le prix final est confirmé au paiement.','Digital delivery has no physical shipping fees. Each item is paid for on its platform. The final price is confirmed at checkout.')}</p>
        ${!state.giftDismissed ? `<div class="store-gift"><strong>🎁 ${tr('Bonus offert','Free bonus')}</strong><p>${tr('Checklist de projet numérique','Digital project checklist')}</p><a href="/assets/downloads/cdb-project-checklist.html?lang=${fr() ? 'fr' : 'en'}" download="CDB-Project-Checklist.html">${tr('Télécharger le bonus','Download bonus')} ↧</a> <button type="button" class="store-remove" data-store-gift-remove>${tr('Retirer','Remove')}</button></div>` : ''}</div>` : ''}
    </div>`;
  }
  const open = which => {
    tab = which; ensureDialog(); render();
    if (dialog.open) return;
    dialog.showModal();
    if (which === 'cart') measure('view_cart', state.cart);
  };
  async function checkoutStripe(button) {
    button.disabled = true;
    try {
      const response = await fetch('/api/checkout',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({productId:button.dataset.storeStripe,locale:fr() ? 'fr' : 'en'})});
      const result = await response.json();
      if (!response.ok || !result.url) throw Error();
      measure('begin_checkout', state.cart.filter(x => x.id === button.dataset.storeStripe), {checkout_platform:'stripe'});
      location.assign(result.url);
    } catch { button.disabled = false; announce(tr('Paiement indisponible. Réessayez.','Checkout unavailable. Please try again.')); }
  }
  function fly(button) {
    if (!navButton || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const img = document.querySelector('.product-gallery-image, .product-detail-cover');
    if (!img) return;
    const destination = document.querySelector('.store-mobile-nav')?.getBoundingClientRect().width
      ? document.querySelector('.store-mobile-nav') : navButton;
    const a = img.getBoundingClientRect(), b = destination.getBoundingClientRect();
    const clone = img.cloneNode(); clone.className = 'store-flying'; clone.removeAttribute('id');
    Object.assign(clone.style,{left:(a.left+a.width/2-24)+'px',top:(a.top+a.height/2-30)+'px'});
    document.body.append(clone);
    const animation = clone.animate([{transform:'translate(0,0) scale(1)',opacity:1},{transform:`translate(${b.left+b.width/2-a.left-a.width/2}px,${b.top+b.height/2-a.top-a.height/2}px) scale(.25)`,opacity:.2}],{duration:550,easing:'ease-in-out'});
    return animation.finished.catch(()=>{}).finally(()=>clone.remove());
  }
  function init() {
    const nav = document.querySelector('.nav-menu');
    if (nav && !nav.querySelector('[data-store-open]')) {
      navButton = document.createElement('button'); navButton.type = 'button'; navButton.className = 'store-nav-button';
      navButton.dataset.storeOpen = '';
      navButton.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 4h2l2 11h12l2-8H6"/><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/></svg><span data-store-count>0</span>';
      nav.insertBefore(navButton, nav.querySelector('.nav-cta') || null);
      navButton.addEventListener('dragover', e => e.preventDefault());
      navButton.addEventListener('drop', e => { e.preventDefault(); moveDropped(e,'cart'); open('cart'); });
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
        const add = target.querySelector('.store-actions [data-store-add]');
        const sticky = target.querySelector('.store-sticky');
        if (add && sticky && 'IntersectionObserver' in window) {
          observer = new IntersectionObserver(([entry]) => { sticky.hidden = entry.isIntersecting; },{threshold:0});
          observer.observe(add);
        }
        refresh();
      };
      new MutationObserver(enhance).observe(target,{childList:true});
      enhance();
    }
  }
  document.addEventListener('click', event => {
    const add = event.target.closest('[data-store-add]');
    const favorite = event.target.closest('[data-store-favorite]');
    if (event.target.closest('[data-store-open]')) { open('cart'); return; }
    if (add) {
      const item = parse(add); if (!item?.checkout) return;
      measure('add_to_cart',[item]);
      upsert(state.cart,item); save();
      const animation = fly(add);
      if (animation) animation.then(()=>open('cart')); else open('cart');
      return;
    }
    if (favorite) {
      const item = parse(favorite); if (!item) return;
      const exists = state.favorites.some(x => x.id === item.id);
      if (exists) state.favorites = state.favorites.filter(x => x.id !== item.id);
      else { measure('add_to_wishlist',[item]); upsert(state.favorites,item); }
      save(); announce(exists ? tr('Retiré des favoris','Removed from favorites') : tr('Ajouté aux favoris','Saved to favorites'));
      if (!exists) { open('favorites'); }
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
