import { createHash, createHmac } from 'node:crypto';

const hmac = (key, value) => createHmac('sha256', key).update(value).digest();
const encode = (value) => encodeURIComponent(value).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);

// Paid files must stay in the private EU product bucket.
export function r2Settings(environment = process.env) {
  const { R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = environment;
  if (!/^https:\/\/[a-f0-9]{32}\.eu\.r2\.cloudflarestorage\.com\/?$/i.test(R2_ENDPOINT?.trim() || '') ||
      R2_BUCKET?.trim() !== 'cdb-digital-products' || !R2_ACCESS_KEY_ID?.trim() || !R2_SECRET_ACCESS_KEY?.trim()) return null;
  return { endpoint: R2_ENDPOINT.trim(), bucket: R2_BUCKET.trim(), accessKeyId: R2_ACCESS_KEY_ID.trim(), secretAccessKey: R2_SECRET_ACCESS_KEY.trim() };
}

// Temporary private link (AWS Signature Version 4, in the query string).
export function presignR2(path, settings, { method = 'GET', expiresIn = 86400, region = 'auto', now = new Date() } = {}) {
  const endpoint = new URL(settings.endpoint);
  if (endpoint.protocol !== 'https:') throw new Error('R2_ENDPOINT must use HTTPS.');
  const date = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const day = date.slice(0, 8);
  const scope = `${day}/${region}/s3/aws4_request`;
  const objectPath = [settings.bucket, ...path.split('/')].filter((part, index) => index || part).map(encode).join('/');
  const query = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'], ['X-Amz-Credential', `${settings.accessKeyId}/${scope}`],
    ['X-Amz-Date', date], ['X-Amz-Expires', String(expiresIn)], ['X-Amz-SignedHeaders', 'host']
  ].map(([key, value]) => `${key}=${encode(value)}`).join('&');
  const canonical = [method, `/${objectPath}`, query, `host:${endpoint.host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const key = hmac(hmac(hmac(hmac(`AWS4${settings.secretAccessKey}`, day), region), 's3'), 'aws4_request');
  const signature = createHmac('sha256', key)
    .update(['AWS4-HMAC-SHA256', date, scope, createHash('sha256').update(canonical).digest('hex')].join('\n')).digest('hex');
  return `${endpoint.origin}/${objectPath}?${query}&X-Amz-Signature=${signature}`;
}

// Signing never contacts R2, so each file is checked first: a customer must not receive a dead link.
export async function signR2Download(candidates, settings) {
  let status = 0;
  for (const path of candidates) {
    const response = await fetch(presignR2(path, settings, { method: 'HEAD', expiresIn: 60 }), {
      method: 'HEAD', signal: AbortSignal.timeout(4000)
    });
    if (response.ok) return presignR2(path, settings);
    status = response.status;
    if (status !== 404) break;
  }
  throw new Error(`R2 answered ${status}`);
}
