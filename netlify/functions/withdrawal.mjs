import { randomUUID } from 'node:crypto';
import { escapeHtml, jsonResponse } from './_shared/commerce.mjs';

const getEnv = (name) => {
  try {
    const value = globalThis.Netlify?.env?.get?.(name);
    if (value) return value;
  } catch {
    // Fall back to the Node environment for local development.
  }
  return process.env[name] || '';
};

function value(form, name, maxLength) {
  const raw = form.get(name);
  return typeof raw === 'string' ? raw.trim().slice(0, maxLength) : '';
}

async function sendEmail({ apiKey, from, to, subject, html, idempotencyKey }) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
      'idempotency-key': idempotencyKey
    },
    body: JSON.stringify({ from, to: [to], subject, html })
  });
  if (!response.ok) throw new Error(`Resend request failed (${response.status}).`);
}

export default async function withdrawal(request) {
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405);

  let form;
  try {
    form = await request.formData();
  } catch {
    return jsonResponse({ error: 'Invalid form submission.' }, 400);
  }

  // Quietly discard automated submissions caught by the hidden honeypot.
  if (value(form, 'website', 200)) return jsonResponse({ accepted: true, acknowledgementSent: true });

  const locale = value(form, 'locale', 2) === 'en' ? 'en' : 'fr';
  const name = value(form, 'name', 160);
  const contractDetails = value(form, 'contractDetails', 1200);
  const email = value(form, 'email', 254).toLowerCase();
  if (!name || !contractDetails || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse({ error: locale === 'fr' ? 'Veuillez renseigner tous les champs obligatoires.' : 'Please complete all required fields.' }, 400);
  }

  const apiKey = getEnv('RESEND_API_KEY');
  const from = getEnv('RESEND_FROM_EMAIL');
  if (!apiKey || !from) return jsonResponse({ error: 'The withdrawal form is temporarily unavailable.' }, 503);

  const submittedAt = new Date().toISOString();
  const requestId = randomUUID();
  const safeName = escapeHtml(name);
  const safeDetails = escapeHtml(contractDetails).replace(/\r?\n/g, '<br>');
  const safeEmail = escapeHtml(email);
  const french = locale === 'fr';
  const notificationSubject = `Demande de rétractation en ligne — ${requestId}`;
  const notificationHtml = `<h1>Nouvelle déclaration de rétractation</h1><p><strong>Reçue le (UTC) :</strong> ${escapeHtml(submittedAt)}</p><p><strong>Nom et prénom :</strong> ${safeName}</p><p><strong>Détails du contrat :</strong><br>${safeDetails}</p><p><strong>E-mail pour l’accusé de réception :</strong> ${safeEmail}</p><p><strong>Référence de traitement :</strong> ${escapeHtml(requestId)}</p>`;
  const acknowledgementSubject = french ? 'Accusé de réception de votre déclaration de rétractation' : 'Acknowledgement of your withdrawal declaration';
  const acknowledgementHtml = french
    ? `<p>Bonjour ${safeName},</p><p>Nous accusons réception de votre déclaration de rétractation en ligne.</p><h2>Contenu de votre déclaration</h2><p><strong>Nom et prénom :</strong> ${safeName}</p><p><strong>Détails du contrat :</strong><br>${safeDetails}</p><p><strong>Adresse e-mail indiquée :</strong> ${safeEmail}</p><p><strong>Date et heure d’envoi (UTC) :</strong> ${escapeHtml(submittedAt)}</p><p>Ce message confirme la réception de votre déclaration et ne préjuge pas de son traitement ni d’un éventuel remboursement.</p><p>CDB Projects<br><a href="mailto:contact@cdbprojects.com">contact@cdbprojects.com</a></p>`
    : `<p>Hello ${safeName},</p><p>We acknowledge receipt of your online withdrawal declaration.</p><h2>Contents of your declaration</h2><p><strong>First and last name:</strong> ${safeName}</p><p><strong>Contract details:</strong><br>${safeDetails}</p><p><strong>Email address provided:</strong> ${safeEmail}</p><p><strong>Submission date and time (UTC):</strong> ${escapeHtml(submittedAt)}</p><p>This message confirms receipt of your declaration and does not prejudge its processing or any refund.</p><p>CDB Projects<br><a href="mailto:contact@cdbprojects.com">contact@cdbprojects.com</a></p>`;

  try {
    await sendEmail({
      apiKey,
      from,
      to: 'contact@cdbprojects.com',
      subject: notificationSubject,
      html: notificationHtml,
      idempotencyKey: `withdrawal-notice-${requestId}`
    });
  } catch (error) {
    console.error('Withdrawal declaration could not be delivered to CDB Projects:', error);
    return jsonResponse({ error: french ? 'Votre déclaration n’a pas pu être transmise. Veuillez réessayer ou nous écrire par e-mail.' : 'Your declaration could not be sent. Please try again or email us.' }, 502);
  }

  try {
    await sendEmail({
      apiKey,
      from,
      to: email,
      subject: acknowledgementSubject,
      html: acknowledgementHtml,
      idempotencyKey: `withdrawal-ack-${requestId}`
    });
  } catch (error) {
    console.error('Withdrawal acknowledgement could not be sent:', error);
    return jsonResponse({ accepted: true, acknowledgementSent: false }, 202);
  }

  return jsonResponse({ accepted: true, acknowledgementSent: true });
}

export const config = {
  path: '/api/withdrawal',
  method: 'POST',
  rateLimit: { action: 'rate_limit', aggregateBy: 'ip', windowSize: 60, windowLimit: 10 }
};
