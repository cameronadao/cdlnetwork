(() => {
  const params = new URLSearchParams(location.hash.slice(1));
  const token = params.get('token'), action = params.get('action'), fr = params.get('lang') !== 'en';
  document.documentElement.lang = fr ? 'fr' : 'en';
  const button = document.getElementById('confirm'), status = document.getElementById('status');
  document.getElementById('title').textContent = action === 'unsubscribe' ? (fr ? 'Annuler votre alerte' : 'Cancel your alert') : (fr ? 'Confirmer votre alerte' : 'Confirm your alert');
  document.getElementById('description').textContent = action === 'unsubscribe'
    ? (fr ? 'Confirmez l’annulation de cette notification.' : 'Confirm cancellation of this notification.')
    : (fr ? 'Validez votre demande de notification de disponibilité.' : 'Confirm your availability notification request.');
  button.textContent = fr ? 'Confirmer' : 'Confirm';
  const back = document.getElementById('cancel');
  back.textContent = fr ? 'Retour à la boutique' : 'Back to shop'; back.href = '/shop?lang='+(fr?'fr':'en');
  if (!/^[a-f0-9]{64}$/.test(token || '') || !['confirm','unsubscribe'].includes(action)) {
    button.disabled = true; status.textContent = fr ? 'Lien invalide ou expiré.' : 'Invalid or expired link.'; return;
  }
  button.onclick = async () => {
    button.disabled = true;
    try {
      const response = await fetch('/api/restock-alert',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action})});
      if (!response.ok) throw Error();
      status.textContent = fr ? 'Votre demande a été enregistrée.' : 'Your request has been saved.';
      history.replaceState(null,'',location.pathname);
    } catch { status.textContent = fr ? 'Lien expiré ou service indisponible.' : 'Link expired or service unavailable.'; button.disabled = false; }
  };
})();
