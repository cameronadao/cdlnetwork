/* Sends every project inquiry form and measures it only once Netlify confirms receipt. */
(() => {
  'use strict';
  const path = '/project-inquiry-confirmation';
  const copy = {
    en: { pending:'Sending your inquiry…', accepted:'Your inquiry was received. We’ll get back to you.', uncertain:'We couldn’t confirm receipt. Your details are still here. If in doubt, contact us before sending again.' },
    fr: { pending:'Envoi de votre demande…', accepted:'Votre demande a bien été reçue. Nous reviendrons vers vous.', uncertain:'Nous n’avons pas pu confirmer la réception. Vos informations sont toujours là. En cas de doute, contactez-nous avant de renvoyer votre demande.' }
  };
  document.querySelectorAll('form[name="project-inquiry"]').forEach(form => {
    const source = form.dataset.cdbConfirmedLead || 'site_form';
    const button = form.querySelector('button[type="submit"]');
    if (!button || typeof fetch !== 'function') return;
    let status = form.querySelector('[data-cdb-inquiry-status]');
    if (!status) {
      status = document.createElement('p');
      status.dataset.cdbInquiryStatus = '';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      status.tabIndex = -1;
      status.hidden = true;
      form.append(status);
    }
    let pending = false;
    form.addEventListener('submit', async event => {
      // cookie-consent.js holds the form briefly when the optional Google box is ticked, then submits it again.
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (pending) return;
      const fields = new FormData(form);
      if (fields.get('form-name') !== 'project-inquiry' || fields.get('bot-field')) return;
      const lang = String(window.CDL_I18N?.language || document.documentElement.lang).toLowerCase().startsWith('fr') ? 'fr' : 'en';
      const display = (state) => { status.hidden = false; status.textContent = copy[lang][state]; };
      pending = true;
      button.disabled = true;
      display('pending');
      let accepted = false;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12500);
      try {
        const response = await fetch(path, {
          method: 'POST', mode: 'same-origin', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: new URLSearchParams(fields).toString(), signal: controller.signal
        });
        const final = new URL(response.url);
        if (response.ok && final.origin === location.origin && final.pathname === path && !final.search) {
          const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
          // Netlify answers an accepted form with its own "Thank you!" page, not always with ours.
          accepted = doc.body.getAttribute('data-cdb-netlify-ack') === 'project-inquiry' || doc.title.trim() === 'Thank you!';
        }
      } catch { /* Do not retry an uncertain submission automatically. */ }
      finally { clearTimeout(timeout); }
      if (accepted) {
        form.reset();
        display('accepted');
        // Tag Manager already counted the inquiry when the optional Google box was ticked.
        if (!form.dataset.cdlUserDataSent) window.CDLMeasurement?.event('generate_lead', { lead_source: source });
        delete form.dataset.cdlUserDataSent;
      } else {
        display('uncertain');
      }
      pending = false;
      button.disabled = false;
      if (form.contains(document.activeElement) || document.activeElement === document.body) status.focus({preventScroll:true});
    });
  });
})();
