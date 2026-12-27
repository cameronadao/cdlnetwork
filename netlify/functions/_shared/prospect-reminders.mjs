// Rappel interne au propriétaire du CRM, jamais au prospect.
import {read,followActive} from './prospecting.mjs'
import {owner,base,mail} from './pipeline.mjs'
export async function prospectReminders({db,pdb,now=Date.now(),send=mail,limit=15}){
 const due=[]
 for(const kind of ['contacts','accounts']){
  const {list}=await read(pdb,kind)
  for(const r of list){
   const next=r.followup?.next
   if(!next||next.due>now)continue
   const lead=r.leadId?await db.get('lead/'+r.leadId,{type:'json'}):null
   if(followActive(r,lead))due.push({kind,r,next})
  }
 }
 due.sort((a,b)=>a.next.due-b.next.due)
 let sent=0,attempted=0
 for(const {kind,r,next} of due){
  if(attempted>=limit)break
  const key='prospect-due-'+kind+'-'+r.id+'-'+next.due
  if(await db.get('notice/'+key,{type:'json'}))continue
  // Relecture avant notification pour éviter une relance annulée, reportée ou bloquée.
  const current=(await read(pdb,kind)).list.find(x=>x.id===r.id)
  if(!current||current.followup?.next?.due!==next.due||current.followup.next.title!==next.title||current.followup.next.channel!==next.channel)continue
  const lead=current.leadId?await db.get('lead/'+current.leadId,{type:'json'}):null
  if(!followActive(current,lead))continue
  attempted++
  const name=kind==='accounts'?current.company||current.domain:[current.firstName,current.lastName].filter(Boolean).join(' ')||current.company||current.email
  const title='Relance interne · Prospection · '+(name||'Fiche sans nom')
  const date=new Date(next.due).toLocaleString('fr-FR',{timeZone:'Europe/Paris'})
  try{
   await send(owner,title,[name,current.company,next.title,next.channel,'Échéance (Paris) : '+date,'Ouvrir CDB Workspace → Relances de prospection : '+base].filter(Boolean).join('\n'),key)
   await db.setJSON('notice/'+key,{at:now})
   sent++
  }catch{console.warn('Rappel prospect à reprendre')}
 }
 return {sent,attempted}
}
