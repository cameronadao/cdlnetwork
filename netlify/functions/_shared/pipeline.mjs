import {getStore} from '@netlify/blobs'
import {createHash,randomBytes} from 'node:crypto'
export const forms=[["devis","eipRPNyo7Rus","Devis FR"],["quote","3qKqLSQug8us","Devis EN"],["audit","gGwqrzzL5wus","Audit"],["partenariat","pRb9SqydHtus","Partenariat"],["support","psxH4UYLkMus","Support"],["demarrage","8qExgrQ96aus","Démarrage"],["brief/web","hHa68mTcbKus","Brief site"],["brief/landing","xfpQxtSx56us","Brief landing page"],["brief/identite","9HKB5Wb6ZAus","Brief identité"],["brief/ia","iFvNiYt5k7us","Brief IA"],["brief/business","urUCcsmy6Yus","Brief commercial"],["modification","5H8gXdNmwXus","Modification"],["satisfaction","pvhgHr1B1mus","Satisfaction"]]
export const store=()=>getStore({name:'cdb-sales-v1',consistency:'strong'})
export const prospectStore=()=>getStore({name:'cdb-prospects-v1',consistency:'strong'})
export const owner='contact@cdbprojects.com', base='https://cdbprojects.com/workspace'
export const hash=s=>createHash('sha256').update(s).digest('hex'), random=()=>randomBytes(32).toString('hex')
export const get=(db,k)=>db.get(k,{type:'json'})
export const label=s=>s==null?'À examiner':s>=80?'Chaud':s>=60?'Prioritaire':s>=40?'À qualifier':'À préciser'
export function normalize(form,body){
 const s=body.submission||body, q=s.questions
 if(!Array.isArray(q)||!s.submissionId||q.length>120||body.formId&&body.formId!==form[1])return null
 const answers=q.filter(x=>x.value!=null&&x.value!=='').map(x=>[String(x.name||x.id).slice(0,200),(typeof x.value==='object'?JSON.stringify(x.value):String(x.value)).slice(0,5000)])
 const find=re=>answers.find(([a])=>re.test(a))?.[1]||''
 const company=find(/^(?:nom de (?:votre |l’|l')?|votre )?(?:entreprise|société|organisation|marque|company|business name|organization|raison sociale)(?=\s|$|[?*:])/i).trim().slice(0,180)
 const phone=find(/^(?:numéro de |votre |your )?(?:téléphone|telephone|phone|mobile|whatsapp)/i).trim().slice(0,180)
 const chosen=find(/quelle prestation|what service|^prestation (?:souhaitée|concernée)|^service (?:demandé|concerné)/i).trim()
 const service=({__proto__:null,'Website design':'Conception web','Website redesign':'Refonte','Refonte de site':'Refonte','Web packages':'Forfaits','AI content':'Contenu IA','Help me decide':'À définir ensemble'})[chosen]||chosen||({'audit':'Audit digital','partenariat':'Partenariat','support':'Support','brief/web':'Conception web','brief/landing':'Landing page','brief/identite':'Identité visuelle','brief/ia':'Contenu IA','brief/business':'Business Development'})[form[0]]||''
 const name=find(/^(nom complet|full name|nom\b|name\b|prénom)/i),email=find(/e-?mail|courriel/i).trim()
 const val=s.calculations?.find(c=>/score commercial|lead score/i.test(c.name))?.value
 const quote=['devis','quote'].includes(form[0])
 const score=quote&&val!=null&&val!==''&&Number.isFinite(+val)&&+val>=0&&+val<=100?+val:null
 const priority=quote?label(score):form[2],created=Date.now(),test=/^TEST CDB\b/i.test(name)&&email===owner
 const hours=score>=80?2:score>=60?24:score>=40?48:score==null?24:72
 return {id:hash(form[1]+':'+s.submissionId),form:form[2],source:"Fillout",company,phone,service:String(service).slice(0,180),name,email,answers,score,priority,created,stage:test?'Test':'Nouveau',due:!test&&(quote||['audit','partenariat'].includes(form[0]))?created+hours*3600000:null,notes:'',sent:[]}
}
export async function mail(to,subject,text,key,attachments){
 const res=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({from:process.env.RESEND_FROM_EMAIL||'CDB Projects <downloads@transactional.cdbprojects.com>',reply_to:owner,to:[to],subject,text,attachments}),signal:AbortSignal.timeout(9000)})
 if(!res.ok)throw Error('mail '+res.status)
 return (await res.json()).id
}
export async function notify(db,row,remind=false){
 const key=(remind?'due-'+row.due:'new')+'-'+row.id
 if(await get(db,'notice/'+key))return
 const subject=[remind?'Relance interne':'Nouvelle demande',row.form,row.priority,row.score==null?'':row.score+'/100'].filter(Boolean).join(' · ')
 const date=row.due?new Date(row.due).toLocaleString('fr-FR',{timeZone:'Europe/Paris'}):'Non planifiée'
 await mail(owner,subject,[row.name,row.email,subject,'Échéance (Paris) : '+date,base+'#'+row.id].join('\n'),key)
 await db.setJSON('notice/'+key,{at:Date.now()})
}
export async function rows(db){
 const {blobs}=await db.list({prefix:'lead/'})
 const result=[]
 for(let i=0;i<blobs.length;i+=15)result.push(...await Promise.all(blobs.slice(i,i+15).map(x=>get(db,x.key))))
 return result.filter(Boolean).sort((a,b)=>b.created-a.created)
}
