import { getProducts } from './_shared/commerce.mjs';
import { restockStore,digest,makeToken,validToken,validEmail,reply,readEntry,restockUrl,sendRestockMail } from './_shared/restock.mjs';

export default async function restockAlert(request,context) {
  if (request.method !== 'POST') return reply({error:'Method not allowed'},405);
  const origin = request.headers.get('origin');
  if (!origin || !['https://cdbprojects.com','https://www.cdbprojects.com',new URL(request.url).origin].includes(origin)) return reply({error:'Forbidden'},403);
  if (context?.deploy?.context && context.deploy.context !== 'production') return reply({error:'Unavailable'},503);
  if (Number(request.headers.get('content-length') || 0) > 2048) return reply({error:'Invalid request'},413);
  try {
    const raw = await request.text();
    if (raw.length > 2048) return reply({error:'Invalid request'},413);
    const body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply({error:'Invalid request'},400);
    if (body.action) {
      if (!validToken(body.token) || !['confirm','unsubscribe'].includes(body.action)) return reply({error:'Invalid link'},400);
      const db = restockStore();
      const tokenKey = 'token/'+digest(body.token), pointer = await readEntry(db,tokenKey);
      const row = pointer && await readEntry(db,pointer.key);
      if (!row || row.tokenHash !== digest(body.token) || Date.now()-row.created > 180*86400000) return reply({error:'Expired link'},410);
      if (body.action === 'unsubscribe') {
        await db.delete(pointer.key); await db.delete(tokenKey);
      } else {
        if (row.status === 'pending' && Date.now()-row.created > 86400000) return reply({error:'Expired link'},410);
        await db.setJSON(pointer.key,{...row,status:'confirmed',confirmed:Date.now()});
      }
      return reply({ok:true});
    }
    const email = String(body.email || '').trim().toLowerCase(), id = body.productId;
    if (!validEmail(email) || typeof id !== 'string' || !/^[a-z0-9-]{1,160}$/i.test(id) || body.consent !== true) return reply({error:'Invalid request'},400);
    const product = (await getProducts()).find(p => p.id === id && p.status === 'published' && p.availability === 'out_of_stock');
    if (!product) return reply({error:'Product unavailable for alerts'},404);
    const db = restockStore();
    const key = 'request/'+id+'/'+digest(email), old = await readEntry(db,key);
    if (old && (old.status === 'confirmed' || Date.now()-old.created < 86400000)) return reply({ok:true});
    const ip = context?.ip;
    if (ip) {
      const rateKey = 'rate/'+digest(ip)+'/'+Math.floor(Date.now()/900000), count = (await readEntry(db,rateKey)) || 0;
      if (count >= 10) return reply({error:'Too many requests'},429);
      await db.setJSON(rateKey,count+1);
    }
    const token = makeToken(), tokenHash = digest(token), locale = body.locale === 'fr' ? 'fr' : 'en';
    const row = {email,productId:id,locale,tokenHash,status:'pending',created:Date.now()};
    await db.setJSON('token/'+tokenHash,{key});
    await db.setJSON(key,row);
    try {
      await sendRestockMail(email,locale === 'fr' ? 'Confirmez votre alerte CDB Projects' : 'Confirm your CDB Projects alert',
        (locale === 'fr' ? 'Confirmez votre demande d’alerte de disponibilité.' : 'Confirm your availability alert.')+'\n'+restockUrl(token,'confirm',locale)+'\n\n'+
        (locale === 'fr' ? 'Annuler cette alerte' : 'Cancel this alert')+'\n'+restockUrl(token,'unsubscribe',locale),
        'restock-confirm-'+tokenHash);
    } catch (error) {
      await db.delete(key); await db.delete('token/'+tokenHash); throw error;
    }
    if (old?.tokenHash) await db.delete('token/'+old.tokenHash);
    return reply({ok:true});
  } catch {
    return reply({error:'Alert unavailable'},503);
  }
}
export const config = {path:'/api/restock-alert',method:'POST'};
