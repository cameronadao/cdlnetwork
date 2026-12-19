import {createHash} from 'node:crypto'
export const ready=key=>/^(sk|rk)_test_[A-Za-z0-9]+$/.test(key||'')
const day=now=>new Date(now).toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'})
export function invoice(r,a,now){
 const q=r.docs?.find(d=>d.kind==='Devis'), part=a.part
 if(!q||r.deleted||r.archived||!['Devis accepté','Contrat envoyé','Signé','Terminé'].includes(r.stage)||
  a.ref!==q.ref||!['advance','balance'].includes(part)||!q[part]||
  ![q.advance,q.balance,q.net].every(x=>Number.isSafeInteger(x)&&x>=0)||q.advance+q.balance!==q.net)
  throw Error('Vérifie le devis accepté et ses montants ponctuels.')
 const k=q.ref+'-'+part,old=r.testBilling?.[k]
 if(old)return old
 if(!/^\d{4}-\d\d-\d\d$/.test(a.due)||!Number.isFinite(Date.parse(a.due))||new Date(a.due).toISOString().slice(0,10)!==a.due||a.due<day(now))throw Error('Échéance incorrecte.')
 return {number:'T-'+q.ref+(part==='advance'?'-A':'-S'),ref:q.ref,part,date:day(now),due:a.due,cents:q[part],status:'draft'}
}
export async function checkout(r,a,now,key,request=fetch){
 const x=invoice(r,a,now),k=x.ref+'-'+x.part
 if(!r.testBilling?.[k]||!['Signé','Terminé'].includes(r.stage))throw Error('Prépare la facture et vérifie la signature.')
 if(!ready(key))throw Error('Clé Stripe TEST dédiée absente.')
 const q=r.docs.find(d=>d.kind==='Devis')
 if(x.part==='balance'&&q.advance&&r.testBilling[x.ref+'-advance']?.status!=='paid')throw Error('Acompte TEST à confirmer.')
 if(x.status==='paid')return x
 const create=!x.id||x.status==='expired'
 if(create&&a.create!==true)throw Error('Création du lien à confirmer.')
 const token=createHash('sha256').update(r.id+'|'+k).digest('hex')
 const headers={Authorization:'Bearer '+key}
 const options={headers,redirect:'error',signal:AbortSignal.timeout(7000)}
 if(create){
  options.method='POST'
  headers['Idempotency-Key']=token+'-'+(x.id||'initial')
  options.body=new URLSearchParams({mode:'payment',success_url:'https://cdbprojects.com/',cancel_url:'https://cdbprojects.com/',
   'metadata[cdb_test_invoice]':token,'line_items[0][price_data][currency]':'eur','line_items[0][quantity]':'1',
   'line_items[0][price_data][unit_amount]':String(x.cents),'line_items[0][price_data][product_data][name]':'CDB Projects TEST · '+x.number})
 }
 let s
 try{
  const result=await request('https://api.stripe.com/v1/checkout/sessions'+(create?'':'/'+encodeURIComponent(x.id)),options)
  if(result.ok)s=await result.json()
 }catch{}
 if(!s||s.livemode!==false||!/^cs_test_[a-zA-Z0-9]+$/.test(s.id)||(!create&&s.id!==x.id)||
  s.amount_total!==x.cents||s.currency!=='eur'||s.metadata?.cdb_test_invoice!==token||
  !['open','expired','complete'].includes(s.status)||!['paid','unpaid'].includes(s.payment_status)||
  (s.payment_status==='paid'&&s.status!=='complete')||(s.status==='open'&&!s.url?.startsWith('https://checkout.stripe.com/')))
  throw Error('Session Stripe TEST non confirmée. Vérifie le suivi avant de réessayer.')
 const status=s.payment_status==='paid'?'paid':s.status
 return {...x,id:s.id,status,url:status==='open'?s.url:null,checked:now}
}
