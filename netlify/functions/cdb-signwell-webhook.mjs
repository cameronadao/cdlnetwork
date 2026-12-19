// Réception des événements SignWell (aucun webhook n'est enregistré automatiquement chez SignWell).
// Vérification documentée (Event Hash Verification) : HMAC-SHA256 de « type@time » avec l'identifiant du
// webhook comme clé (SIGNWELL_WEBHOOK_ID). Cette empreinte ne couvre pas le contenu : l'événement est donc
// traité comme un simple signal. Le statut appliqué est toujours relu auprès de l'API SignWell.
import {createHmac,timingSafeEqual,createHash} from 'node:crypto'
import {store} from './_shared/pipeline.mjs'
import {applyRemote} from './_shared/signatures.mjs'
import {signwellApi,pickDocument} from './_shared/signwell.mjs'

export const EVENTS=['document_created','document_sent','document_viewed','document_in_progress','document_recipients_updated','document_signed','document_completed','document_expired','document_canceled','document_declined','document_bounced','document_error']
export const WINDOW=24*3600000
const answer=(status,error)=>Response.json(error?{error}:{ok:true},{status,headers:{'Cache-Control':'no-store'}})
export function verifyEvent(event,webhookId){
 if(!webhookId||!event||typeof event.type!=='string'||!Number.isSafeInteger(event.time)||typeof event.hash!=='string'||!/^[a-f0-9]{64}$/.test(event.hash))return false
 const expected=createHmac('sha256',webhookId).update(event.type+'@'+event.time).digest()
 return timingSafeEqual(expected,Buffer.from(event.hash,'hex'))
}
export async function handleEvent(body,{db,now,api=signwellApi,webhookId=process.env.SIGNWELL_WEBHOOK_ID}){
 if(!webhookId)return [503,'Webhook non configuré']
 const event=body?.event,object=body?.data?.object
 if(!verifyEvent(event,webhookId))return [401,'Signature invalide']
 if(Math.abs(now-event.time*1000)>WINDOW)return [401,'Événement expiré']
 if(!EVENTS.includes(event.type))return [200]
 const docId=String(object?.id||''),envId=String(object?.metadata?.cdb_envelope||'')
 if(!/^[A-Za-z0-9-]{6,64}$/.test(docId)||!/^[a-f0-9]{24}$/.test(envId))return [200]
 const x=await db.get('sw/env/'+envId,{type:'json'})
 if(!x||x.remote?.id!==docId)return [200]
 // Rejeu et doublons : chaque événement n'est traité qu'une fois.
 const seen='sw/hook/'+createHash('sha256').update(event.hash+':'+docId).digest('hex')
 if(!(await db.setJSON(seen,{at:now,type:event.type},{onlyIfNew:true})).modified)return [200]
 try{
  const doc=pickDocument(await api.get(docId))
  await applyRemote(db,envId,doc,now,{},'Webhook '+event.type)
  return [200]
 }catch{
  // Échec de relecture : l'événement pourra être retraité ; la synchronisation manuelle reste disponible.
  await db.delete(seen)
  console.warn('SignWell webhook : relecture impossible')
  return [503,'Relecture SignWell indisponible']
 }
}
export default async function(req,context){
 if(req.method!=='POST'||context?.deploy?.context!=='production')return answer(403,'Accès refusé')
 const len=Number(req.headers.get('content-length')||0)
 if(len>1000000)return answer(413,'Trop volumineux')
 let body
 try{const text=await req.text();if(text.length>1000000)return answer(413,'Trop volumineux');body=JSON.parse(text)}catch{return answer(400,'JSON invalide')}
 const [status,error]=await handleEvent(body,{db:store(),now:Date.now()})
 return answer(status,error)
}
