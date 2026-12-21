import { hash } from './pipeline.mjs';

const clean = (value, max = 500) => typeof value === 'string' ? value.trim().slice(0, max) : '';

// Netlify verifies the signature of platform events before invoking this function.
export function normalizeNetlifyInquiry(payload) {
  if (!payload || payload.form_name !== 'project-inquiry' || !payload.id || !payload.data) return null;
  const data = payload.data;
  const email = clean(data.email, 254).toLowerCase();
  if (data['bot-field'] || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  const source = ['home_contact', 'ecommerce_modal', 'services_page'].includes(data.lead_source)
    ? data.lead_source : 'website';
  const answers = ['service', 'budget', 'message'].map(key => [key, clean(data[key], 5000)]).filter(([,value]) => value);
  return {
    id: hash('netlify:' + String(payload.id)), form: 'Demande site', source: 'Netlify Forms',
    company: clean(data.company, 180), phone: '', service: clean(data.service, 180),
    name: clean(data.name, 180), email, answers, score: null, priority: 'À examiner',
    created: Date.now(), stage: 'Nouveau', due: null, notes: 'Origine : ' + source, sent: []
  };
}
