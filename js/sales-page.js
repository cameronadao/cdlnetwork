// Sales pages: follow-up of the visit (only after consent) and the buy bar on phones.
(() => {
  const page = document.body.dataset;
  const item = {id: page.productId, title: page.productTitle, price: Number(page.price), currency: 'EUR'};
  window.CDLMeasurement?.event('view_item', {items: [item]});
  document.addEventListener('click', event => {
    const buy = event.target.closest('a[data-buy]');
    if (!buy) return;
    window.CDLMeasurement?.event('begin_checkout', {items: [item], checkout_platform: 'stripe'});
    // The Meta pixel only exists after the visitor accepted marketing cookies.
    window.fbq?.('track', 'InitiateCheckout', {content_ids: [item.id], content_type: 'product', value: item.price, currency: 'EUR'});
    buy.href = window.CDLMeasurement?.stripeUrl(buy.href) || buy.href;
  });
  const bar = document.querySelector('.bar');
  if (bar && 'IntersectionObserver' in window) {
    const visible = new Set();
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => visible[entry.isIntersecting ? 'add' : 'delete'](entry.target));
      bar.classList.toggle('on', !visible.size);
    });
    document.querySelectorAll('main a[data-buy]').forEach(link => observer.observe(link));
  }
})();
