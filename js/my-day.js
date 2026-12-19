// Plan de travail interne. Aucun accès réseau, envoi ou écriture.
(()=>{
 const zone='Europe/Paris'
 const day=ms=>new Date(ms).toLocaleDateString('sv-SE',{timeZone:zone})
 const plus=(iso,n)=>new Date(Date.parse(iso)+n*86400000).toISOString().slice(0,10)
 const allowed=r=>!r.deleted&&!r.archived&&!['Perdu','Test'].includes(r.stage)&&r.interest!=='Aucun'&&![r.priority,r.qualification].includes('Non intéressé')
 const prospect=r=>!r.form||['Devis FR','Devis EN','Audit','Partenariat','Saisie manuelle'].includes(r.form)
 function task(r,now){
  if(!allowed(r))return null
  const today=day(now),f=r.dayPlan||{}
  const item=(kind,label,due)=>({kind,label,due,r})
  if(r.due&&r.stage!=='Terminé')return item('manual',r.cadence?.stage===r.stage?'Relance · '+r.stage:r.next||'Relance programmée',day(r.due))
  if(r.stage==='Nouveau')return prospect(r)?item('first','Premier contact',day(r.created)):null
  if(r.stage==='Terminé'||(r.stage==='Signé'&&r.project==='Livré')){
   if(f.closed)return null
   const at=f.delivery||r.history?.find(h=>/→ Terminé|Projet · Livré/.test(h.text))?.at
   return item('delivery','Demander un retour après livraison',(at?day(at):today))
  }
  if(!prospect(r)||r.stage!=='Contacté'||f.closed||r.docs?.some(d=>d.kind==='Devis'))return null
  const start=f.start||r.history?.find(h=>h.text?.includes('→ Contacté'))?.at
  if(!start||r.reports?.some(x=>x.when>=start))return null
  const days=[2,5,10,30,60,90].filter(n=>n>(f.step||0))
  if(!days.length)return null
  // Une seule suggestion même après une longue absence.
  const step=days.filter(n=>plus(day(start),n)<=today).pop()||days[0]
  return {...item(step>=30?'dormant':'follow',(step>=30?'Reprendre contact':'Relancer')+' · J+'+step,plus(day(start),step)),step}
 }
 const messages={
  first:['Merci pour votre demande{service}. Qu’aimeriez-vous obtenir en priorité ? Je vous propose un court échange pour préciser le périmètre et le calendrier.','Thank you for your enquiry{service}. What is your top priority? Could we schedule a short call to discuss scope and timing?'],
  follow:['Je reviens vers vous au sujet de votre projet{service}. Avez-vous pu avancer sur votre décision ? Je peux préciser les prochaines étapes si besoin.','I’m following up on your project{service}. Have you had a chance to consider the next steps? I’m happy to answer any questions.'],
  dormant:['Votre projet{service} est-il toujours d’actualité ? Si vos priorités ont changé, je peux adapter ma proposition.','Is your project{service} still on your agenda? I can adapt my proposal if your priorities have changed.'],
  quote:['Avez-vous pu consulter le devis{ref} ? Je reste disponible pour revoir le périmètre ou le calendrier avec vous.','Have you had a chance to review the quote{ref}? I’m happy to discuss the scope or timeline.'],
  contract:['Avez-vous des questions sur le contrat{ref} avant signature ?','Do you have any questions about the agreement{ref} before signing?'],
  meeting:['Je vous confirme notre rendez-vous du {date}. Y a-t-il un point que vous aimeriez aborder en priorité ?','I’m confirming our meeting on {date}. Is there anything you’d like to cover first?'],
  delivery:['Quel est votre retour sur la livraison{service} ? Un point à améliorer en particulier ?','How did the delivery go{service}? Is there anything you’d like us to improve?'],
  maintenance:['Souhaitez-vous que nous étudiions une formule de maintenance pour assurer le suivi de votre site ?','Would you like to discuss a maintenance plan for your website?']
 }
 function draft({r,kind,en,channel,at,service}){
  const name=(r.name||'').trim().split(/\s+/)[0]
  const hello=(en?'Hello':'Bonjour')+(name?' '+name:'')+','
  const doc=r.sent?.find(x=>x.kind===(kind==='quote'?'Devis':'Contrat'))
  const vars={service:service?' ('+service+')':'',ref:doc?.ref?' '+doc.ref:'',date:at?new Date(at).toLocaleString(en?'en-GB':'fr-FR',{dateStyle:'long',timeStyle:'short',timeZone:zone})+' ('+(en?'Paris time':'heure de Paris')+')':''}
  const text=messages[kind][+en].replace(/\{(\w+)\}/g,(_,k)=>vars[k])
  return channel==='E-mail'?hello+'\n\n'+text+'\n\n'+(en?'Best regards,':'Bien cordialement,')+'\nCameron Adao\nCDB Projects':hello+' '+text+(channel==='WhatsApp'?' — Cameron, CDB Projects':'')
 }
 globalThis.CDBDay={task,day,plus,allowed,prospect,draft}
})()
