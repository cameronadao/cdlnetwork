;(function(){
 const states=['À confirmer','Actif','Résilié','Suspendu']
 const valid=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
 const eligible=r=>!r.archived&&!r.deleted&&['Signé','Terminé'].includes(r.stage)
 const cents=r=>Number.isFinite(r.monthly)&&r.monthly>0?Math.round(r.monthly*100):0
 function shift(iso,n,anchor){
  const d=new Date(iso+'T00:00:00Z')
  const target=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+n+1,0))
  target.setUTCDate(Math.min(anchor||d.getUTCDate(),target.getUTCDate()))
  return target.toISOString().slice(0,10)
 }
 const active=(r,today)=>eligible(r)&&r.plan==='Actif'&&(!r.planEnd||r.planEnd>=today)
 function summary(data,today){
  const rows=data.filter(r=>eligible(r)&&(cents(r)||r.renewal||r.plan&&r.plan!=='À confirmer'))
   .sort((a,b)=>(a.renewal||'z').localeCompare(b.renewal||'z'))
  const live=rows.filter(r=>active(r,today))
  const mrr=live.reduce((n,r)=>n+cents(r),0)
  const forecast=Array.from({length:12},(_,i)=>({month:shift(today,i,1).slice(0,7),amount:0}))
  const alerts=[],events=[]
  for(const r of rows){
   if(r.plan!=='Actif')continue
   if(!active(r,today)){alerts.push({r,label:'Fin de contrat dépassée',late:true});continue}
   if(!cents(r)||!valid(r.renewal))alerts.push({r,label:'Mensualité ou date à compléter'})
   if(r.planEnd&&Date.parse(r.planEnd)-Date.parse(today)<=7*86400000)alerts.push({r,label:'Fin du contrat · '+r.planEnd})
   if(!valid(r.renewal)||r.planEnd&&r.renewal>r.planEnd)continue
   const days=(Date.parse(r.renewal)-Date.parse(today))/86400000
   if(days<=7)alerts.push({r,label:days<0?'Échéance à vérifier · '+r.renewal:days===0?'Renouvellement aujourd’hui':'Renouvellement dans '+days+' j',late:days<0})
   events.push(r)
   for(const f of forecast){
    const due=shift(f.month+'-01',0,r.planAnchor||Number(r.renewal.slice(-2)))
    if(due>=today&&due>=r.renewal&&(!r.planEnd||due<=r.planEnd))f.amount+=cents(r)
   }
  }
  return {rows,live,mrr,arr:mrr*12,forecast,alerts,events}
 }
 function update(r,a,today){
  if(!eligible(r)||a.revision!==(r.revision||0))throw Error('Actualise le dossier signé ou terminé.')
  if(a.advance===true){
   if(!active(r,today)||!valid(r.renewal)||!cents(r))throw Error('Échéance invalide.')
   const planAnchor=r.planAnchor||Number(r.renewal.slice(-2))
   const renewal=shift(r.renewal,1,planAnchor)
   if(r.planEnd&&renewal>r.planEnd)throw Error('La prochaine échéance dépasse la fin du contrat.')
   return {renewal,planAnchor}
  }
  if(!states.includes(a.plan)||a.renewal!==''&&!valid(a.renewal)||a.planEnd!==''&&!valid(a.planEnd))throw Error('Vérifie le statut et les dates.')
  if(a.plan==='Actif'&&(!a.renewal||!cents(r)||a.planEnd&&a.planEnd<a.renewal))throw Error('Vérifie la mensualité du devis et les dates du contrat.')
  return {plan:a.plan,renewal:a.renewal,planEnd:a.planEnd,planAnchor:r.renewal===a.renewal?r.planAnchor||null:null}
 }
 const api={summary,update,states,eligible,cents}
 if(typeof module!=='undefined'&&module.exports)module.exports=api
 else globalThis.CDBRecurring=api
})()
