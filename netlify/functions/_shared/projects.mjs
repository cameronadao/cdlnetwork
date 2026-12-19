import {randomUUID} from 'node:crypto'

const phases=['À planifier','En production','En validation','Corrections','Livré','En pause']
const states=['Prévu','En cours','À valider','Corrections','Validé','Livré','Annulé']
const text=(value,n)=>{
 const s=String(value??'').trim()
 if(s.length>n)throw Error('Champ trop long (maximum '+n+' caractères).')
 return s
}
function date(value){
 if(!value)return ''
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)throw Error('Date invalide.')
 return value
}
export function projectUpdate(r,a,now){
 if(r.archived||r.deleted||a.revision!==(r.revision||0))throw Error('Dossier indisponible ou modifié. Actualise la fiche.')
 if(!phases.includes(a.project)||!['À confirmer','Actif','Suspendu','Résilié'].includes(a.plan))throw Error('Vérifie la phase et l’abonnement.')
 if(!Array.isArray(a.tasks)||a.tasks.length>100)throw Error('100 livrables maximum.')
 if(!Object.hasOwn(a,'targetDate'))throw Error('Actualise le CRM pour utiliser la nouvelle version du suivi de projet.')
 const previous=new Map((r.tasks||[]).map((t,i)=>[t.id||'legacy-'+i,t]))
 const changes=[]
 const tasks=a.tasks.map(t=>{
  const old=previous.get(t.id)
  if(t.id&&!old)throw Error('Livrable inconnu ou dupliqué. Actualise la fiche.')
  previous.delete(t.id)
  const title=text(t.title,180),url=text(t.url,1500),note=text(t.note,1500)
  if(!title||!states.includes(t.state))throw Error('Vérifie le nom et le statut de chaque livrable.')
  if(url){
   let u
   try{u=new URL(url)}catch{}
   if(!u||u.protocol!=='https:'||u.username||u.password)throw Error('Utilise un lien HTTPS sans identifiants.')
  }
  const decision=['Validé','Corrections'].includes(t.state)
  const changed=old?.state!==t.state||old?.title!==title||(old?.url||'')!==url
  const trail=old?.trail||[]
  let event
  if(decision&&(changed||t.channel||t.feedback)){
   if(!['E-mail','Appel','WhatsApp','Réunion','Malt','Autre'].includes(t.channel))throw Error('Précise le canal du retour client pour « '+title+' ».')
   const feedback=text(t.feedback,800)
   if(t.state==='Corrections'&&!feedback)throw Error('Indique les corrections demandées.')
   event={at:now,state:t.state,channel:t.channel,feedback,title}
  }else if(changed)event={at:now,state:t.state,title}
  if(event)changes.push(title+' · '+t.state)
  return {id:old?.id||randomUUID(),title,state:t.state,date:date(t.date),url,note,trail:event?[event,...trail].slice(0,30):trail}
 })
 for(const t of previous.values())changes.push('Retrait · '+t.title)
 const active=tasks.filter(t=>t.state!=='Annulé')
 if(a.project==='Livré'&&active.some(t=>t.state!=='Livré')&&(r.project!=='Livré'||changes.length))throw Error('Marque chaque livrable actif comme livré avant de clôturer le projet.')
 const patch={tasks,project:a.project,plan:a.plan,renewal:date(a.renewal),targetDate:date(a.targetDate)}
 if(r.project!=='Livré'&&a.project==='Livré'&&r.stage!=='Terminé')patch.dayPlan={delivery:now}
 return {patch,log:['Projet · '+a.project,...changes].join(' · ').slice(0,1200)}
}
