import { store } from './_shared/pipeline.mjs';
import { normalizeNetlifyInquiry } from './_shared/netlify-inquiry.mjs';

export default async function submissionCreated(request, context) {
  if (context?.deploy?.context !== 'production' || context.deploy.published !== true) {
    return new Response(null, { status: 204 });
  }
  const { payload } = await request.json();
  const row = normalizeNetlifyInquiry(payload);
  if (row) await store().setJSON('lead/' + row.id, row, { onlyIfNew: true });
  return new Response(null, { status: 204 });
}
