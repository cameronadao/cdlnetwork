/* Only the two explicitly marked project inquiry forms use confirmed measurement. */
(() => {
  'use strict';
  const allowed = new Set(['home_contact', 'ecommerce_modal']);
  const path = '/project-inquiry-confirmation';
  const liveHost = new Set(['cdbprojects.com', 'www.cdbprojects.com']);
  const copy = {
    en: { pending:'Sending your inquiry…', accepted:'Your inquiry was received. We’ll get back to you.', uncertain:'We couldn’t confirm receipt. Your details are still here. If in doubt, contact us before sending again.' },
    fr: { pending:'Envoi de votre demande…', accepted:'Votre demande a bien été reçue. Nous reviendrons vers vous.', uncertain:'Nous n’avons pas pu confirmer la réception. Vos informations sont toujours là. En cas de doute, contactez-nous avant de renvoyer votre demande.' }
  };
  document.querySelectorAll('form[name="project-inquiry"][data-cdb-confirmed-lead]').forEach(form => {
    const source = form.dataset.cdbConfirmedLead;
    const status = form.querySelector('[data-cdb-inquiry-status]');
    const button = form.querySelector('button[type="submit"]');
    if (!allowed.has(source) || !status || !button || typeof fetch !== 'function') return;
    let pending = false;
    form.addEventListener('submit', async event => {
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
          accepted = doc.body.getAttribute('data-cdb-netlify-ack') === 'project-inquiry';
        }
      } catch { /* Do not retry an uncertain submission automatically. */ }
      finally { clearTimeout(timeout); }
      if (accepted) {
        form.reset();
        display('accepted');
        try {
          if (liveHost.has(location.hostname) && window.CDLConsent?.getChoice()?.analytics === true) {
            window.dataLayer = window.dataLayer || [];
            window.dataLayer.push({event:'cdl_project_inquiry_accepted', form_name:'project-inquiry', lead_source:source});
            window.CDLMeasurement?.event('cdb_generate_lead', {lead_source:source});
          }
        } catch { /* Analytics cannot interfere with confirmation. */ }
      } else {
        display('uncertain');
      }
      pending = false;
      button.disabled = false;
      if (form.contains(document.activeElement) || document.activeElement === document.body) status.focus({preventScroll:true});
    });
  });
})();
