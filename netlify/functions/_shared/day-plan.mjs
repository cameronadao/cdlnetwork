// Ne modifie jamais les rappels de documents ni les échéances manuelles.
export function updatePlan(r,a,now){
 if(r.archived||r.deleted||a.revision!==(r.revision||0)||r.interest==='Aucun'||[r.priority,r.qualification].includes('Non intéressé'))return
 const delivery=r.stage==='Terminé'||(r.stage==='Signé'&&r.project==='Livré')
 if(!delivery&&r.form&&!['Devis FR','Devis EN','Audit','Partenariat','Saisie manuelle'].includes(r.form))return
 if(a.op==='first'&&r.stage==='Nouveau'&&!r.cadence){
  r.due=null
  r.stage='Contacté';r.dayPlan={start:now}
  return 'Premier contact confirmé'
 }
 if(r.due&&r.stage!=='Terminé'||!delivery&&r.stage!=='Contacté')return
 if(a.op==='close'){
  r.dayPlan={...r.dayPlan,closed:true}
  return delivery?'Suivi après livraison traité':'Séquence de prise de contact arrêtée'
 }
 if(!delivery&&a.op==='done'&&[2,5,10,30,60,90].includes(a.step)&&a.step>(r.dayPlan?.step||0)&&!r.dayPlan?.closed){
  const start=r.dayPlan?.start||r.history?.find(h=>h.text?.includes('→ Contacté'))?.at
  if(!start||r.docs?.some(d=>d.kind==='Devis')||r.reports?.some(x=>x.when>=start))return
  const day=ms=>Date.parse(new Date(ms).toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}))
  if(day(now)-day(start)<a.step*86400000)return
  r.dayPlan={start,step:a.step}
  return 'Relance confirmée · J+'+a.step
 }
}
