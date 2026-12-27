import { createSignedDownloads, isNonProduction } from './_shared/commerce.mjs';
import { readDownloadToken } from './_shared/download-links.mjs';

const headers = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' };
const page = (status, fr, en) => new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CDB Projects</title></head>
<body style="font:17px/1.6 Arial,sans-serif;max-width:560px;margin:48px auto;padding:0 20px;"><p>${fr}</p><p lang="en">${en}</p><p><a href="mailto:contact@cdbprojects.com">contact@cdbprojects.com</a></p></body></html>`,
{ status, headers: { ...headers, 'content-type': 'text/html; charset=utf-8' } });

export default async function fileDownload(request) {
  if (!/^deploy-preview-\d+--cdbprojects\.netlify\.app$/.test(new URL(request.url).hostname) || process.env.CONTEXT === 'production') return page(503, 'Le téléchargement est désactivé ici.', 'Downloads are disabled here.');
  const file = readDownloadToken(new URL(request.url).searchParams.get('t'), {secret:process.env.STRIPE_WEBHOOK_SECRET_PREVIEW});
  if (!file || file.productId !== "the-bible-explained-a-complete-guide-to-the-66-books") return page(400, 'Ce lien est incomplet. Copiez-le en entier depuis votre e-mail, ou écrivez-nous.', 'This link is incomplete. Copy all of it from your email, or write to us.');
  if (file.expired) return page(410, 'Ce lien a expiré. Répondez à votre e-mail de livraison : nous vous en enverrons un nouveau.', 'This link has expired. Reply to your delivery email and we will send you a new one.');
  try {
    const link = (await createSignedDownloads(file.productId))[file.index];
    if (!link) throw new Error(`File ${file.index} of ${file.productId} was not found.`);
    return new Response(null, { status: 302, headers: { ...headers, location: link.url } });
  } catch (error) {
    console.error('File download failed:', error);
    return page(500, 'Le fichier est momentanément indisponible. Réessayez dans quelques minutes, ou écrivez-nous.', 'The file is temporarily unavailable. Try again in a few minutes, or write to us.');
  }
}

export const config = { path: '/api/file', method: ['GET', 'HEAD'] };
