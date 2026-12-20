// Cycle commercial CDB : étape déduite uniquement de faits enregistrés (étape du dossier, PDF créés,
// envois confirmés, statut SignWell relu, paiement Stripe vérifié, livrables). Aucune écriture ici.
(()=>{
const STEPS=['Nouveau prospect','Qualifié','Rendez-vous planifié','Devis préparé','Devis envoyé','Devis accepté','Contrat préparé','En attente de signature','Contrat signé','Acompte en attente','Projet en cours','Projet livré','Client fidélisé']
const NEXT=[
 'Qualifier la demande dans un compte rendu',
 'Planifier un rendez-vous de découverte',
 'Préparer le devis après le rendez-vous',
 'Vérifier le devis puis l’envoyer (validation requise)',
 'Attendre la réponse · relances internes J+3, J+7, J+14',
 'Transformer le devis accepté en contrat',
 'Vérifier le contrat puis préparer la signature SignWell',
 'Suivre la signature · relances internes J+2, J+5',
 'Planifier les livrables du projet',
 'Demander l’acompte (validation requise)',
 'Suivre les livrables jusqu’à la livraison',
 'Proposer maintenance ou suivi',
 'Entretenir la relation et suivre le renouvellement'
]
const MEETING=/rendez-vous|\brdv\b|visio|réunion|meeting/i
function phase(r){
 if(!r)return null
 if(r.stage==='Test')return {index:-1,label:'Dossier de test',next:'Aucune action commerciale réelle',test:true}
 if(r.stage==='Perdu')return {index:-1,label:'Perdu',next:'Archiver ou recontacter plus tard',lost:true}
 const docs=r.docs||[],quote=docs.find(d=>d.kind==='Devis'),contract=docs.find(d=>d.kind==='Contrat')
 const advance=quote?.advance>0,paid=r.finance?r.finance.start:r.payments?.[quote?.ref+'-advance']?.status==='paid'
 const reports=r.reports||[]
 let i
 if(r.stage==='Terminé')i=r.monthly>0||r.plan||r.renewal?12:11
 else if(r.stage==='Signé')i=advance&&!paid?9:r.tasks?.length?10:8
 else if(r.stage==='Contrat envoyé')i=7
 else if(r.stage==='Devis accepté')i=contract?6:5
 else if(r.stage==='Devis envoyé')i=4
 else if(quote)i=3
 else if(reports.some(x=>MEETING.test(x.channel||''))||(r.due>Date.now()&&MEETING.test(r.next||'')))i=2
 else if(r.stage==='Contacté'||reports.some(x=>x.assessment))i=1
 else i=0
 if(i===9&&quote?.advance===quote?.net)return {index:i,label:'Paiement intégral en attente',next:'Vérifier le règlement dans Finance',note:r.next||''}
 return {index:i,label:STEPS[i],next:NEXT[i],note:r.next||''}
}
const COMMERCIAL=/→|PDF|devis|contrat|signature|signé|SignWell|Stripe|acompte|solde|envoy|projet|livr/i
function timeline(r,limit=40){
 const out=(r?.history||[]).filter(h=>Number.isFinite(h.at)&&COMMERCIAL.test(h.text||'')).map(h=>({at:h.at,text:h.text}))
 for(const x of r?.reports||[])if(Number.isFinite(x.when))out.push({at:x.when,text:[x.channel,x.subject].filter(Boolean).join(' · ')})
 const seen=new Set()
 return out.sort((a,b)=>b.at-a.at).filter(e=>{const k=e.at+'|'+e.text;if(seen.has(k))return false;seen.add(k);return true}).slice(0,limit)
}
globalThis.CDBCycle={STEPS,NEXT,phase,timeline}
})()
