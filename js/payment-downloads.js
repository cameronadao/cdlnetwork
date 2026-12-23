(() => {
  'use strict';
  // Runs before payment-return.js, which removes the order reference from the address.
  const id = new URLSearchParams(location.hash.slice(1)).get('session_id');
  if (!/^cs_live_[A-Za-z0-9]{6,160}$/.test(id ?? '')) return;
  fetch('/api/order-download?session_id=' + encodeURIComponent(id), { headers: { accept: 'application/json' }, cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : null))
    .then((result) => {
      if (!result?.links?.length) return;
      document.querySelectorAll('[data-downloads]').forEach((box) => {
        result.links.forEach((link) => {
          const anchor = document.createElement('a');
          anchor.className = 'download';
          anchor.href = link.url;
          anchor.rel = 'nofollow';
          anchor.textContent = `${box.dataset.downloads} · ${link.name}`;
          box.append(anchor);
        });
      });
      document.querySelectorAll('[data-pending]').forEach((node) => { node.hidden = true; });
      document.querySelectorAll('[data-ready]').forEach((node) => { node.hidden = false; });
    })
    .catch(() => { /* The page already tells the buyer to check their email. */ });
})();
