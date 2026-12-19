import { getStore } from '@netlify/blobs';
import { createHash, randomBytes } from 'node:crypto';
export const restockStore = () => getStore({name:'cdb-restock-v1', consistency:'strong'});
export const digest = value => createHash('sha256').update(value).digest('hex');
export const makeToken = () => randomBytes(32).toString('hex');
export const validToken = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const validEmail = value => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
export const reply = (data,status=200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export const readEntry = (db,key) => db.get(key,{type:'json'});
export const restockUrl = (token,action,locale) => 'https://cdbprojects.com/restock-confirmation.html#'+new URLSearchParams({token,action,lang:locale});
export async function sendRestockMail(email,subject,text,key) {
  if (!process.env.RESEND_API_KEY) throw Error('Email service not configured');
  const res = await fetch('https://api.resend.com/emails',{
    method:'POST', headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':key},
    body:JSON.stringify({from:process.env.RESEND_FROM_EMAIL || 'CDB Projects <downloads@transactional.cdbprojects.com>',to:[email],subject,text}),
    signal:AbortSignal.timeout(9000)
  });
  if (!res.ok) throw Error('Email service '+res.status);
}
