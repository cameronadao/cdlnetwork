(()=>{
 const templates={
 'Conception web':['Brief validé','Arborescence','Maquettes','Intégration des contenus','Tests et corrections','Mise en ligne'],
 'Landing page':['Brief validé','Maquettes','Landing page','Test du formulaire','Mise en ligne'],
 'E-commerce':['Brief validé','Catalogue','Boutique en ligne','Tests de commande','Mise en ligne'],
 'Refonte':['Audit du site','Maquettes','Intégration des contenus','Tests et corrections','Mise en ligne'],
 'Maintenance':['Diagnostic','Interventions','Vérifications','Bilan mensuel'],
 'Forfaits':['Brief validé','Première version','Tests et corrections','Livraison finale'],
 'Contenu IA':['Brief validé','Direction artistique','Première version','Contenus finaux'],
 'Business Development':['Ciblage','Liste de prospects','Messages de prospection','Rapport de prospection','Bilan de mission'],
 'Identité visuelle':['Brief validé','Direction artistique','Logo','Charte graphique','Fichiers finaux']
 }
 function stats(r,today){
  const active=(r.tasks||[]).filter(t=>t.state!=='Annulé')
  const done=active.filter(t=>t.state==='Livré').length
  const pending=active.filter(t=>t.state!=='Livré')
  const deadlines=pending.filter(t=>t.date).map(t=>({title:t.title,date:t.date}))
  if(r.targetDate&&r.project!=='Livré')deadlines.push({title:'Livraison du projet',date:r.targetDate})
  deadlines.sort((a,b)=>a.date.localeCompare(b.date))
  const waiting=pending.filter(t=>t.state==='À valider').length
  const fixes=pending.filter(t=>t.state==='Corrections').length
  return {active:active.length,done,percent:active.length?Math.round(done*100/active.length):0,
   deadlines,waiting,fixes,late:deadlines.filter(t=>t.date<today).length}
 }
 function projects(rs,today){
  return rs.filter(r=>!r.archived&&!r.deleted&&!['Perdu','Test'].includes(r.stage)&&(r.stage==='Signé'||r.project||r.tasks?.length))
   .map(r=>({r,...stats(r,today)})).sort((a,b)=>(a.deadlines[0]?.date||'z').localeCompare(b.deadlines[0]?.date||'z'))
 }
 globalThis.CDBProjects={templates,stats,projects}
})()
