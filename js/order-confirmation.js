(() => {
  const message = document.querySelector('[data-order-message]');
  const downloads = document.querySelector('[data-order-downloads]');
  const email = document.querySelector('[data-order-email]');
  const t = (value) => window.CDL_I18N?.t(value) || value;
  // Stripe returns with a query, the delivery email uses the fragment. Remove the order
  // reference from the address before any measurement tool can read it.
  const url = new URL(window.location.href);
  const sessionId = url.searchParams.get('session_id') || new URLSearchParams(url.hash.slice(1)).get('session_id');
  if (sessionId) {
    url.searchParams.delete('session_id');
    url.hash = '';
    window.history.replaceState(null, '', url.pathname + url.search);
  }

  function setMessage(value) {
    if (message) message.textContent = t(value);
  }

  if (!sessionId) {
    setMessage('We could not verify this order. Check your email for the download link.');
    return;
  }

  fetch(`/api/order-download?session_id=${encodeURIComponent(sessionId)}`, { headers: { accept: 'application/json' } })
    .then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The download is not ready yet.');
      return result;
    })
    .then((result) => {
      setMessage('Your payment has been confirmed. Your secure downloads are ready:');
      (result.links || []).forEach((link) => {
        const anchor = document.createElement('a');
        anchor.className = 'order-download-link';
        anchor.href = link.url;
        const label = document.createElement('span');
        label.textContent = t('Download');
        const filename = document.createElement('span');
        filename.textContent = ` · ${link.name}`;
        anchor.append(label, filename);
        anchor.setAttribute('rel', 'nofollow');
        downloads.append(anchor);
      });
      if (email && result.email) {
        // Kept apart from the address, so it is translated even when the dictionary loads last.
        const label = document.createElement('span');
        label.textContent = t('A download link was also sent to');
        email.replaceChildren(label, ` ${result.email}.`);
      }
    })
    .catch((error) => {
      console.error('Order confirmation could not load downloads:', error);
      setMessage('Your payment may still be processing. Check your email for the download link, or contact us if it does not arrive.');
    });
})();
