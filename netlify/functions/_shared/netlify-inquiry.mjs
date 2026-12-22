import { hash } from './pipeline.mjs';

const clean = (value, max = 500) => typeof value === 'string' ? value.trim().slice(0, max) : '';

// Netlify verifies the signature of platform events before invoking this function.
export function normalizeNetlifyInquiry(payload) {
  if (!payload || payload.form_name !== 'project-inquiry' || !payload.id || !payload.data) return null;
  const data = payload.data;
  const email = clean(data.email, 254).toLowerCase();
  if (data['bot-field'] || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const source = ['home_contact', 'ecommerce_modal', 'services_page', 'site_form'].includes(data.lead_source)
    ? data.lead_source : 'website';
  const answers = ['service', 'budget', 'message'].map(key => [key, clean(data[key], 5000)]).filter(([,value]) => value);
  const created = Date.now();
  return {
    id: hash('netlify:' + String(payload.id)), form: 'Demande site', source: 'Netlify Forms',
    company: clean(data.company, 180), phone: '', service: clean(data.service, 180),
    name: clean(data.name, 180), email, answers, score: null, priority: 'À examiner',
    // Same first deadline as an unscored Fillout request: the reminder is sent if nobody replied.
    created, stage: 'Nouveau', due: created + 24 * 3600000, notes: 'Origine : ' + source, sent: []
  };
}

// The same person can have several projects: nothing is merged, the new file points to the earlier ones.
export function knownContact(row, existing) {
  const company = row.company.toLowerCase();
  return existing.filter(item => item && item.id !== row.id && !item.deleted && item.stage !== 'Test' &&
    (String(item.email || '').trim().toLowerCase() === row.email || (company && String(item.company || '').trim().toLowerCase() === company)));
}
