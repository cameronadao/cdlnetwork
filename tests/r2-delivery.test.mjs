import test from 'node:test';
import assert from 'node:assert/strict';
import { createSignedDownloads, getDeliveryAssets, requiredEnvironment } from '../netlify/functions/_shared/commerce.mjs';
import { presignR2, r2Settings } from '../netlify/functions/_shared/r2.mjs';

const R2 = { R2_ENDPOINT: 'https://00000000000000000000000000000000.eu.r2.cloudflarestorage.com', R2_BUCKET: 'cdb-digital-products', R2_ACCESS_KEY_ID: 'id', R2_SECRET_ACCESS_KEY: 'hidden-secret' };

function setup(t, answer, environment = {}) {
  const saved = { ...process.env }, realFetch = globalThis.fetch, realError = console.error;
  const calls = { r2: [], supabase: [] };
  t.after(() => { process.env = saved; globalThis.fetch = realFetch; console.error = realError; });
  console.error = () => {};
  Object.assign(process.env, { SUPABASE_URL: 'https://db.example.test', SUPABASE_BUCKET: 'old', SUPABASE_SECRET_KEY: 'test',
    STRIPE_SECRET_KEY: 'x', STRIPE_WEBHOOK_SECRET: 'x', RESEND_API_KEY: 'x', RESEND_FROM_EMAIL: 'x' }, R2, environment);
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    if (url.host === new URL(R2.R2_ENDPOINT).host) {
      assert.equal(options.method, 'HEAD');
      calls.r2.push(decodeURIComponent(url.pathname));
      const status = answer(decodeURIComponent(url.pathname));
      if (!status) throw new TypeError('fetch failed');
      return new Response(null, { status });
    }
    calls.supabase.push(url.pathname);
    return Response.json({ signedURL: '/object/sign/old/a.pdf?token=abc' });
  };
  return calls;
}

test('the signature matches the example published by AWS', () => {
  const url = presignR2('test.txt', { endpoint: 'https://examplebucket.s3.amazonaws.com', bucket: '', accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' },
    { region: 'us-east-1', now: new Date('2013-05-24T00:00:00Z') });
  assert.equal(new URL(url).searchParams.get('X-Amz-Signature'), 'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404');
});

test('every delivered file gets a 24-hour R2 link that keeps its exact name and never shows the secret', async (t) => {
  const calls = setup(t, () => 200);
  const manifest = await getDeliveryAssets();
  let count = 0;
  for (const [id, entries] of Object.entries(manifest)) {
    if (!Array.isArray(entries) || !entries.length) continue;
    const links = await createSignedDownloads(id);
    assert.deepEqual(links.map((link) => link.name), entries.map((entry) => entry.name));
    links.forEach((link, index) => {
      const url = new URL(link.url);
      assert.equal(decodeURIComponent(url.pathname), `/cdb-digital-products/${entries[index].path}`);
      assert.equal(url.searchParams.get('X-Amz-Expires'), '86400');
      assert.doesNotMatch(link.url, /hidden-secret/);
      assert.doesNotMatch(url.pathname, /[!'()*]/);
      count += 1;
    });
  }
  assert.ok(count >= 199, String(count));
  assert.equal(calls.supabase.length, 0);
});

test('a path without its extension is found with .epub', async (t) => {
  setup(t, (path) => path.endsWith('.epub') ? 200 : 404);
  const [link] = await createSignedDownloads('the-bible-explained-a-complete-guide-to-the-66-books');
  assert.match(new URL(link.url).pathname, /\.epub$/);
});

for (const [label, status] of [['missing', 404], ['refused', 403], ['down', 500], ['unreachable', 0]]) {
  test(`R2 ${label} blocks delivery even with legacy storage configured`, async (t) => {
    const calls = setup(t, () => status);
    await assert.rejects(createSignedDownloads('petit-utile-fini'), /R2 answered|fetch failed/);
    assert.ok(calls.r2.length);
    assert.equal(calls.supabase.length, 0);
  });
}

test('invalid R2 configuration fails before any network call', async (t) => {
  const calls = setup(t, () => 200);
  for (const [key, value] of [...Object.keys(R2).map(key => [key, ' ']),
    ['R2_BUCKET', 'cdb-public-assets'], ['R2_ENDPOINT', 'https://example.test']]) {
    process.env[key] = value;
    assert.equal(r2Settings(), null, key);
    assert.ok(requiredEnvironment().length);
    await assert.rejects(createSignedDownloads('petit-utile-fini'), /R2 EU delivery unavailable/);
    process.env[key] = R2[key];
  }
  assert.deepEqual(calls, { r2: [], supabase: [] });
  delete process.env.SUPABASE_BUCKET;
  assert.deepEqual(requiredEnvironment(), []);
});
