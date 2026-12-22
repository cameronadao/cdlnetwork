import { notify, rows, store } from './_shared/pipeline.mjs';
import { knownContact, normalizeNetlifyInquiry } from './_shared/netlify-inquiry.mjs';

export default async function submissionCreated(request, context) {
  if (context?.deploy?.context !== 'production' || context.deploy.published !== true) {
    return new Response(null, { status: 204 });
  }
  const { payload } = await request.json();
  const row = normalizeNetlifyInquiry(payload);
  if (row) {
    const db = store();
    const known = await rows(db).then(all => knownContact(row, all)).catch(() => []);
    if (known.length) row.notes += `\nContact déjà connu : ${known.length} dossier(s) existant(s) avec cet e-mail ou cette entreprise.`;
    const saved = await db.setJSON('lead/' + row.id, row, { onlyIfNew: true });
    if (saved?.modified) await notify(db, row).catch(() => console.warn('Alerte différée'));
  }
  return new Response(null, { status: 204 });
}
