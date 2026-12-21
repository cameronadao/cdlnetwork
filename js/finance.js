;(()=>{
const labels={advance:'Acompte',balance:'Solde',full:'Facture intégrale',delivery:'Bon de livraison',accept:'PV de recette',credit:'Avoir',confirmed:'Paiement confirmé',failed:'Paiement échoué',refund:'Remboursement',dispute:'Contestation',resolved:'Contestation levée'}
const sum=(list,f)=>list.reduce((s,x)=>s+f(x),0)
const signed=t=>t.type==='confirmed'?t.cents:t.type==='refund'?-t.cents:0
function report(b,f){
 const within=date=>(!f.from||date>=f.from)&&(!f.to||date<=f.to)
 const jobs=Object.entries(b.jobs).filter(([,j])=>(!f.client||j.client===f.client)&&(!f.service||j.service===f.service))
 const ids=new Set(jobs.map(([id])=>id))
 const selected=b.docs.filter(d=>ids.has(d.job)&&(!f.status||d.status===f.status))
 const docs=selected.filter(d=>within(d.date||d.created))
 const flows=b.flows.filter(t=>within(t.date)&&selected.some(d=>d.ref===t.invoice))
 const issued=docs.filter(d=>d.ref&&['full','advance','balance','credit'].includes(d.kind))
 const by=(list,key,value)=>{
  const groups=new Map()
  for(const item of list)groups.set(key(item),(groups.get(key(item))||0)+value(item))
  return [...groups].sort(([x],[y])=>x.localeCompare(y,'fr'))
 }
 const value=d=>d.kind==='credit'?-d.cents:d.cents
 const contracts=jobs.filter(([id,j])=>within(j.signed)&&(!f.status||selected.some(d=>d.job===id)))
 const total=sum(contracts,([,j])=>j.total)
 return {docs,flows,issued,total,average:contracts.length?Math.round(total/contracts.length):null,billed:sum(issued,value),received:sum(flows,signed),fees:sum(flows,t=>t.fee),net:sum(flows,t=>t.net),refunds:sum(flows,t=>t.type==='refund'?t.cents:0),
 due:sum(issued,d=>Math.max(0,d.due)),over:sum(issued,d=>Math.max(0,-d.due)),
 pending:kind=>sum(issued,d=>d.kind===kind?Math.max(0,d.due):0),
 clients:by(issued,d=>b.jobs[d.job].client,value),services:by(issued,d=>b.jobs[d.job].service,value),methods:by(flows.filter(t=>signed(t)),t=>t.method,signed)}
}
function rows(b,x){
 const table=[['Date','Code','Nature','Dossier','Client','Prestation','Contrat','Document','Référence liée','Statut','Devise','Facturé','Encaissement brut signé','Frais','Net','Moyen','Référence bancaire','ID transaction','Justificatif']]
 for(const d of x.issued){
  const j=b.jobs[d.job]
  table.push([d.date,d.kind,labels[d.kind],d.job,j.client,j.service,j.contract,d.ref,d.parent,d.status,'EUR',(d.kind==='credit'?-d.cents:d.cents)/100,'','','','','','',''])
 }
 for(const t of x.flows){
  const j=b.jobs[t.job]
  table.push([t.date,t.type,labels[t.type],t.job,j.client,j.service,j.contract,t.invoice,t.parent,labels[t.type],t.currency,'',signed(t)/100,t.fee/100,t.net/100,t.method,t.bank,t.id,t.proof])
 }
 return table
}
// Inventaire des métadonnées déjà chargées, sans mutation ni appel au serveur.
function inventory(records,b){
 const items=[],refCounts=new Map(),seen=new Set()
 const candidates=records.filter(r=>!r.deleted&&r.stage!=='Test')
 for(const r of candidates)for(const d of r.docs||[])if(d.ref)refCounts.set(d.ref,(refCounts.get(d.ref)||0)+1)
 for(const r of candidates){
  seen.add(r.id)
  const linked=b.jobs[r.id],paid=Object.keys(r.payments||{}).length
  if(!linked&&!r.financeLocked&&!paid&&!['Signé','Terminé'].includes(r.stage)&&!['En production','En validation','Corrections','Livré'].includes(r.project)&&r.plan!=='Actif')continue
  const issues=[],docs=r.docs||[],q=docs.find(d=>d.kind==='Devis'),c=docs.find(d=>d.kind==='Contrat')
  if(r.financeLocked&&!r.finance||!!linked!==!!r.financeLocked)issues.push('Liaison au registre à contrôler')
  if(paid)issues.push('Paiement historique à vérifier sur relevé')
  if(!q?.ref||!c?.ref)issues.push('Devis ou contrat manquant')
  if(docs.some(d=>refCounts.get(d.ref)>1))issues.push('Référence en double')
  if(q&&c){
   if(q.net!==c.net||q.advance!==c.advance||q.balance!==c.balance)issues.push('Montants du devis et du contrat différents')
   if(!Number.isSafeInteger(q.net)||q.net<2||![q.net,Math.round(q.net/2)].includes(q.advance)||q.balance!==q.net-q.advance)issues.push('Échéancier à vérifier')
   if(linked&&(linked.quote!==q.ref||linked.contract!==c.ref))issues.push('Version différente du registre')
  }
  if(r.monthly||q?.monthly||r.plan==='Actif')issues.push('Abonnement à traiter séparément')
  if(!linked)issues.push('Double signature et preuve de règlement à rapprocher')
  if(issues.length)items.push({client:r.company||r.name||r.id,stage:r.archived?'Archivé':r.stage,quote:q?.ref||'',contract:c?.ref||'',issues})
 }
 for(const [id,j] of Object.entries(b.jobs))if(!seen.has(id))items.push({client:j.client,stage:'Introuvable',quote:j.quote,contract:j.contract,issues:['Dossier absent de la liste du CRM']})
 return items
}
globalThis.CDBFinance={report,rows,inventory}
function sandboxPanel(p){
 const template=document.createElement('template')
 template.innerHTML=`
<header><strong>CDB Workspace　/　Finance</strong><b>Bac à sable</b></header>
<h1>Facturation électronique</h1><p>SUPER PDP · Burger Queen · Données fictives, hors comptabilité</p>
<section><article>Ventes<output>—</output></article><article>Achats<output>—</output></article><article>Événements<output>—</output></article></section>
<main><header><strong>Journal des factures</strong><button>Actualiser</button></header><p role="status">Synchronisation…</p><table><thead><tr><th>Document</th><th>Flux</th><th>Traitement</th><th>Dernier code FR</th></tr></thead><tbody></tbody></table></main>
<small>Les codes correspondent aux événements transmis par SUPER PDP. Ils ne confirment aucun paiement réel.</small>
`
 p.replaceChildren(template.content.cloneNode(true))

const $=s=>p.querySelector(s)
async function sync(){
 if($('button').disabled)return
 $('button').disabled=true
 try{
 let r,live=true
 try{
 r=await fetch('/.netlify/functions/pdp-preview',{cache:'no-store',headers:{'x-cdb':'pdp-preview'}})
 if(!r.ok)throw Error()
 }catch{live=false;r=await fetch('/status.json',{cache:'no-store'})}
 if(!r.ok)throw Error()
 const d=await r.json()
 const values=['out','in'].map(k=>d.rows.filter(x=>x.direction===k).length).concat(d.events)
 p.querySelectorAll('output').forEach((el,i)=>el.textContent=values[i])
 $('tbody').replaceChildren()
 for(const x of d.rows.slice().reverse()){
 const row=$('tbody').insertRow()
 for(const val of ['Test '+x.index,({out:'Vente',in:'Achat'})[x.direction]||'À classer',({'200':'Dépôt validé','201':'Émise','202':'Reçue par la plateforme','203':'Mise à disposition'})[String(x.status).replace(/^fr:/,'')]||(x.processed?'Analysé':'Statut à vérifier'),x.status||'—'])row.insertCell().textContent=val
 }
 $('p[role]').textContent=(d.rows.length?'':'Aucune facture. ')+(live?'Synchronisé le ':'Dernier relevé au déploiement du ')+new Date(d.at).toLocaleString('fr-FR')
 }catch{$('p[role]').textContent='Synchronisation indisponible. Les données affichées peuvent être anciennes.'}
 finally{$('button').disabled=false}
}
$('button').onclick=sync
sync()
const timer=setInterval(()=>{if(!p.isConnected)clearInterval(timer);else if(!document.hidden)sync()},60000)

}
globalThis.financePanel=async function(p,rs){
 if(globalThis.location?.hostname==='deploy-preview-69--cdbprojects.netlify.app')return sandboxPanel(p)

 const root=add(p,'section','','analytics')
 const state=add(root,'p','Chargement du registre…')
 const call=(op,values={})=>api('finance',{op,...values})
 let b
 try{b=await call('list')}catch(e){state.textContent=e.message;return}
 if(!root.isConnected)return
 state.textContent='Prestations ponctuelles · EUR · Hors boutique et simulations. '+(b.ready?'Rapprochement manuel sur justificatif.':'Émission désactivée. Paramètres et reprise des numéros à valider.')
 const eur=n=>n==null?'—':money(n/100)
 const section=(parent,name)=>{const el=add(parent,'details','','memo');add(el,'summary',name);return el}
 const choice=(parent,name,options,empty=true)=>{
  const el=ctrl(parent,name,'select')
  if(empty)opt(el,'Tous','')
  for(const v of [...new Set(options)].sort((a,b)=>a.localeCompare(b,'fr')))opt(el,v,v)
  return el
 }
 const button=(el,label,fn)=>bind(add(el,'button',label,'alt'),fn)
 const production=globalThis.location?.origin==='https://cdbprojects.com'
 const exchange=async values=>{
  const response=await api('pdpFinance',values)
  const messages={validation:'Validation UBL non confirmée. Aucun envoi.',profile:'Vérifie le profil professionnel français, l’adresse et le routage.',disabled:'Émission désactivée ou registre modifié. Actualise la page.',review:'Confirmation expirée ou dossier modifié. Recommence le contrôle.',uncertain:'Envoi à vérifier dans SUPER PDP. Ne pas renvoyer.'}
  if(response.error)throw Error(messages[response.error]||'Synchronisation indisponible.')
  return response
 }
 if(production){
  const journal=add(root,'section','','memo')
  add(journal,'h2','SUPER PDP · Journal électronique')
  const syncStatus=add(journal,'p','Chargement…')
  syncStatus.setAttribute('role','status')
  const rows=add(journal,'div','')
  let pending=false
  async function refresh(){
   if(pending||!journal.isConnected)return
   pending=true
   try{
    const snapshot=await exchange({op:'sync'})
    if(!journal.isConnected)return
    const purchases=snapshot.rows.filter(x=>x.direction==='in').length
    syncStatus.textContent='Achats : '+purchases+' · Ventes : '+(snapshot.rows.length-purchases)+' · '+snapshot.events+' événements · '+new Date(snapshot.at).toLocaleString('fr-FR')
    rows.replaceChildren()
    const table=add(rows,'table',''),head=add(table,'tr','')
    for(const text of ['Référence','Flux','Statut SUPER PDP'])add(head,'th',text)
    for(const item of snapshot.rows.slice().reverse()){
     const tr=add(table,'tr','')
     const local=b.docs.find(d=>d.pdp?.id===item.id)
     for(const text of [local?.ref||item.number||'#'+item.id,item.direction==='in'?'Achat':'Vente',item.status||'En attente'])add(tr,'td',text)
    }
   }catch{syncStatus.textContent='Synchronisation indisponible. Les données affichées peuvent être anciennes.'}
   finally{pending=false}
  }
  button(journal,'Actualiser les factures',refresh)
  add(journal,'small','Les statuts de transmission ne confirment aucun paiement. Actualisation toutes les cinq minutes pendant la consultation.')
  refresh()
  const timer=setInterval(()=>{if(!journal.isConnected)clearInterval(timer);else if(!document.hidden)refresh()},300000)
 }
 const config=section(root,'Paramètres de facturation')
 add(config,'p',[b.seller.name,b.seller.brand,'SIREN '+b.seller.siren,'SIRET '+b.seller.siret,b.seller.address].join(' · '))
 if(globalThis.location?.origin==='https://cdbprojects.com'){
  const status=add(config,'p','Ce contrôle consulte uniquement le compte SUPER PDP. Aucune facture ne sera envoyée.')
  status.setAttribute('role','status')
  const check=add(config,'button','Vérifier la connexion SUPER PDP','alt')
  check.type='button'
  check.onclick=async()=>{
   check.disabled=true
   status.textContent='Vérification en cours…'
   const messages={verified:'Connexion confirmée pour Adao Cameron · Production.',blocked:'Contrôle réservé au site publié.',missing:'Identifiants de production manquants.',application:'Identifiant d’application inattendu.',oauth:'Authentification non confirmée.',company:'Entreprise inattendue. Vérifie le compte SUPER PDP.'}
   const failure='Connexion non vérifiée. Réessaie plus tard.'
   try{const result=await api('superpdpCheck',{});status.textContent=messages[result.status]||failure}
   catch{status.textContent=failure}
   finally{check.disabled=false}
  }
 }
 if(b.seller.ownerConfirmedOn)add(config,'small','Identité, adresse et SIRET confirmés par le titulaire le '+targetLabel(b.seller.ownerConfirmedOn)+'.')
 for(const [name,ok] of b.checks)add(config,'p',name+' · '+(ok?'Confirmé':'À vérifier'))
 add(config,'small','Pénalités et indemnité de 40 € réservées aux clients professionnels.')
 for(const text of Object.values(b.terms))add(config,'p',text)
 const options=section(root,'Filtres et dates')
 const filters=add(options,'div','','pair')
 const from=ctrl(filters,'Du'),to=ctrl(filters,'Au')
 from.type=to.type='date'
 const list=Object.values(b.jobs)
 const client=choice(filters,'Client',list.map(j=>j.client)),serviceFilter=choice(filters,'Prestation',list.map(j=>j.service)),status=choice(filters,'Statut de facture',b.docs.map(d=>d.status))
 choice(filters,'Devise',['EUR'],false)
 const year=b.today.slice(0,4),month=b.today.slice(0,7),quarter=year+'-'+String(1+3*Math.floor((Number(month.slice(5))-1)/3)).padStart(2,'0')
 shortcuts(root,[['Mois',month+'-01'],['Trimestre',quarter+'-01'],['Année',year+'-01-01'],['Tout','']],v=>{from.value=v;to.value=v?b.today:'';draw()})
 const period=add(root,'small','','financePeriod')
 const result=add(root,'section','')
 root.append(config)
 const issues=inventory(rs,b)
 const auditBox=section(root,'Contrôle de reprise · '+issues.length+' dossier(s) à vérifier')
 add(auditBox,'small','Lecture seule · Données chargées dans le CRM, archives incluses. Aucun paiement repris. Vérifier séparément les documents signés et les relevés.')
 for(const item of issues){
  const line=section(auditBox,[item.client,item.stage,item.contract||item.quote].filter(Boolean).join(' · '))
  for(const reason of item.issues)add(line,'p',reason)
 }
 if(issues.length)button(auditBox,'Exporter les vérifications CSV',()=>CDBExport.save(CDBExport.csv([['Client','Étape','Devis','Contrat','Contrôles'],...issues.map(i=>[i.client,i.stage,i.quote,i.contract,i.issues.join(' / ')])]),'Reprise-'+b.today+'.csv'))
 for(const e of [from,to,client,serviceFilter,status])e.onchange=draw
 const fetchPDF=async d=>(await call('pdf',{doc:d.id})).pdf
 function action(box,label,id,op,values=()=>({})){
  if(!b.ready)return
  button(box,label,async()=>{
   const r=rs.find(x=>x.id===id)
   if(!r)throw Error('Actualise les dossiers.')
   const data=values()
   if(!confirm(label+' · '+(b.jobs[id]?.client||r.name)+' ? Cette opération sera journalisée.'))return
   await call(op,{id,version:b.version,revision:r.revision||0,confirm:true,...data})
   await load()
  })
 }
 function cents(input){
  if(!/^\d{1,10}([.,]\d{1,2})?$/.test(input.value.trim()))throw Error('Montant en euros avec deux décimales maximum.')
  return Math.round(Number(input.value.replace(',','.'))*100)
 }
 const audit=section(root,'Rapprocher un relevé Stripe ou Revolut')
 add(audit,'small','CSV local · 2 000 lignes maximum. Utilise les montants bruts en euros, les frais positifs et les dates AAAA-MM-JJ. Vérifie le relevé réel avant toute confirmation.')
 const channel=choice(audit,'Source du fichier',['Stripe','Virement Revolut','Lien Revolut'],false)
 channel.selectedIndex=-1
 const file=ctrl(audit,'Relevé CSV');file.type='file';file.accept='.csv,text/csv'
 button(audit,'Modèle CSV',()=>CDBExport.save(CDBExport.csv([CDBMatch.template]),'Releve-CDB.csv'))
 const suggestions=add(audit,'div','')
 let generation=0
 file.onchange=channel.onchange=()=>{generation++;suggestions.replaceChildren()}
 button(audit,'Comparer sans enregistrer',async()=>{
  const selected=file.files[0],source=channel.value,version=++generation
  suggestions.replaceChildren()
  if(!selected||!source||selected.size>2000000)throw Error('Choisis la source et un fichier CSV de 2 Mo maximum.')
  const matches=CDBMatch.match(await selected.text(),b,source)
  if(generation!==version)return
  const proposed=matches.filter(t=>!t.reason)
  add(suggestions,'p',proposed.length+' proposition(s) sur '+matches.length+' mouvements. Aucun encaissement enregistré.')
  for(const t of matches){
   if(t.reason){add(suggestions,'small','Mouvement '+t.line+' · '+t.invoice+' · '+t.reason);continue}
   const item=section(suggestions,t.invoice+' · '+b.jobs[t.job].client+' · '+eur(t.cents))
   add(item,'p',[t.date,t.method,t.bank,'Frais '+eur(t.fee),'Net '+eur(t.cents-t.fee)].join(' · '))
   action(item,'Confirmer sur relevé réel · '+t.invoice+' · '+eur(t.cents),t.job,'confirmed',()=>({doc:t.doc,cents:t.cents,fee:t.fee,method:t.method,date:t.date,bank:t.bank,currency:'EUR',proof:'Rapprochement manuel CSV'}))
  }
 })
 function detail(d){
  const j=b.jobs[d.job],el=section(result,(d.ref||labels[d.kind])+' · '+j.client+' · '+d.status+' · '+eur(d.cents))
  add(el,'p',labels[d.kind]+' · '+j.contract+' · '+(d.date||d.created)+(d.sent?' · Envoyée':'')+(d.late?' · En retard':''))
  button(el,'Aperçu PDF',()=>pdfModal(d.ref||'Brouillon',()=>fetchPDF(d)))
  if(!b.ready)return
  const run=(label,op,values=()=>({}))=>action(el,label,d.job,op,()=>({doc:d.id,...values()}))
  if(!d.ref){run(d.review?'Émettre définitivement sans envoi':'Soumettre à validation',d.review?'issue':'review');return}
  if(d.pdp)add(el,'p',d.pdp.state==='pending'?'Envoi à vérifier directement dans SUPER PDP. Toute nouvelle tentative est bloquée.':'Dépôt SUPER PDP nº '+d.pdp.id)
  if(production&&!d.sent&&!d.pdp&&j.customerType==='Pro'&&['advance','full','balance','credit'].includes(d.kind)){
   const box=section(el,'Transmission électronique · France')
   add(box,'p',j.client+' · SIREN '+j.siren+' · '+(j.billingAddress||'Vérifie l’adresse du PDF.'))
   const endpoint=ctrl(box,'Adresse électronique vérifiée dans l’annuaire (0225)')
   const street=ctrl(box,'Rue de facturation'),zip=ctrl(box,'Code postal'),city=ctrl(box,'Ville')
   const info=add(box,'p','La validation transmet les données à SUPER PDP pour contrôle uniquement.')
   const approval=add(box,'div','')
   const values=()=>({doc:d.id,version:b.version,endpoint:endpoint.value.trim(),street:street.value.trim(),zip:zip.value.trim(),city:city.value.trim()})
   for(const input of [endpoint,street,zip,city])input.oninput=()=>approval.replaceChildren()
   button(box,'Contrôler le fichier UBL sans envoyer',async()=>{
    approval.replaceChildren()
    const payload=values()
    const v=await exchange({...payload,op:'prepare'})
    if(JSON.stringify(payload)!==JSON.stringify(values()))return
    const summary=[labels[d.kind],v.ref,v.client,v.endpoint,eur(v.cents),payload.street,payload.zip,payload.city].join(' · ')
    info.textContent='Fichier validé · '+summary
    const typed=ctrl(approval,'Recopie la référence '+v.ref+' pour autoriser cet envoi réel')
    button(approval,'Envoyer réellement via SUPER PDP',async()=>{
     if(typed.value!==v.ref)throw Error('Référence incorrecte.')
     if(!confirm('Transmettre définitivement ce document ?\n'+summary))return
     approval.replaceChildren()
     info.textContent='Transmission en cours. En cas d’interruption, vérifie SUPER PDP avant toute autre action.'
     const receipt=await exchange({...payload,op:'send',ticket:v.ticket,confirm:typed.value})
     info.textContent='Dépôt enregistré nº '+receipt.submitted
     await load()
    })
   })
  }
  if(!d.sent&&!d.pdp){
   const proof=ctrl(el,'Référence de l’envoi externe')
   run('Confirmer l’envoi déjà effectué','sent',()=>({proof:proof.value}))
  }
  if(!['advance','full','balance'].includes(d.kind))return
  add(el,'p','Réglé '+eur(d.paid)+' · Avoirs '+eur(d.credit)+' · Reste '+eur(d.due))
  const amount=ctrl(el,'Montant (€)','input',(Math.max(0,d.due)/100).toFixed(2))
  const note=ctrl(el,'Motif de correction')
  run('Préparer un avoir','credit',()=>({cents:cents(amount),reason:note.value}))
  const method=choice(el,'Moyen',['Autre autorisé','Lien Revolut','Stripe','Virement Revolut'],false)
  const date=ctrl(el,'Date constatée','input',b.today);date.type='date'
  const fee=ctrl(el,'Frais (€)','input','0'),bank=ctrl(el,'Référence bancaire unique'),proof=ctrl(el,'Référence du justificatif')
  const parent=ctrl(el,'Transaction concernée','select');opt(parent,'Sans objet','')
  for(const t of b.flows.filter(t=>t.invoice===d.ref&&['confirmed','dispute'].includes(t.type)))opt(parent,labels[t.type]+' · '+t.bank+' · '+eur(t.cents),t.id)
  add(el,'small','Vérifie le relevé bancaire. Un lien de paiement ne prouve aucun encaissement.')
  for(const op of ['confirmed','failed','refund','dispute','resolved'])run('Enregistrer · '+labels[op],op,()=>({method:method.value,date:date.value,fee:cents(fee),cents:cents(amount),bank:bank.value,proof:proof.value,parent:parent.value,currency:'EUR'}))
 }
 function draw(){
  result.replaceChildren()
  period.textContent=[from.value||to.value?(from.value?targetLabel(from.value):'Début')+' – '+(to.value?targetLabel(to.value):'Aujourd’hui'):'Tout l’historique',client.value,serviceFilter.value,status.value].filter(Boolean).join(' · ')
  if(from.value&&to.value&&from.value>to.value){add(result,'p','Période invalide.');return}
  const x=report(b,{from:from.value,to:to.value,client:client.value,service:serviceFilter.value,status:status.value})
  const grid=add(result,'div','','financeMetrics')
  for(const [name,n] of [['Signé',x.total],['Facturé après avoirs',x.billed],['Encaissé après remboursements',x.received],['Restant à encaisser',x.due],['Acomptes attendus',x.pending('advance')],['Soldes attendus',x.pending('balance')],['Frais',x.fees],['Net reçu',x.net],['Remboursé',x.refunds],['À régulariser',x.over],['Panier moyen signé',x.average]]){
   const cell=add(grid,'div','','memo');add(cell,'small',name);add(cell,'h2',eur(n))
  }
  add(result,'small','Contrats rapprochés uniquement. Période selon la date de chaque signature, émission ou transaction. Restes actuels des factures émises sur la période.')
  for(const [name,items] of [['Facturé par prestation',x.services],['Facturé par client',x.clients],['Encaissements par moyen',x.methods]]){
   const area=section(result,name)
   for(const [label,n] of items)add(area,'p',label+' · '+eur(n))
  }
  const out=section(result,'Exports comptables · période sélectionnée')
  for(const fmt of ['csv','xlsx'])button(out,fmt.toUpperCase(),()=>CDBExport.save(CDBExport[fmt](rows(b,x)),'Finance-'+b.today+'.'+fmt))
  if(x.issued.length)button(out,'Factures et avoirs PDF · ZIP',async()=>{
   const files=[]
   for(const d of x.issued)files.push([d.ref+'.pdf',Uint8Array.from(atob(await fetchPDF(d)),c=>c.charCodeAt(0))])
   CDBExport.save(CDBExport.zip(files),'Factures-'+b.today+'.zip')
  })
  add(result,'h3','Factures, avoirs et documents · '+x.docs.length)
  for(const d of [...x.docs].reverse())detail(d)
  const flows=section(result,'Encaissements, frais et incidents · '+x.flows.length)
  for(const t of [...x.flows].reverse())add(flows,'p',[t.date,t.client,t.invoice,labels[t.type],t.method,t.bank,eur(t.cents),'Frais '+eur(t.fee),'Net '+eur(t.net)].join(' · '))
 }
 draw()
 const jobs=section(root,'Suivi des contrats · toutes périodes')
 for(const r of rs.filter(r=>!r.archived&&['Signé','Terminé'].includes(r.stage))){
  const j=b.jobs[r.id]
  if(j&&(!r.finance||j.deliver!==r.finance.deliver||j.start!==r.finance.start||j.paid!==r.finance.paid)||!j&&r.financeLocked){
   add(jobs,'p',(r.company||r.name||r.email)+' · Registre à contrôler. Actualise le CRM avant de poursuivre.')
   continue
  }
  const el=section(jobs,(r.company||r.name||r.email)+' · '+(j?j.deliver?'Livraison autorisée':j.start?'Démarrage autorisé':'Bloqué':'À rapprocher'))
  if(!j){
   const contract=r.docs?.find(d=>d.kind==='Contrat')?.ref,quote=r.docs?.find(d=>d.kind==='Devis')?.ref
   if(!contract||!quote){add(el,'small','Contrat et devis CRM requis.');continue}
   add(el,'p',quote+' · '+contract)
   const date=ctrl(el,'Date des deux signatures');date.type='date'
   const proof=ctrl(el,'Référence du justificatif de double signature')
   const clientType=choice(el,'Type de client',['Particulier','Pro'],false),siren=ctrl(el,'SIREN pour un professionnel','input',r.registry?.siren||''),order=ctrl(el,'Bon de commande éventuel')
   const billingAddress=ctrl(el,'Adresse de facturation si différente')
   clientType.selectedIndex=-1
   clientType.onchange=()=>{siren.parentElement.hidden=clientType.value!=='Pro'}
   clientType.onchange()
   const values=()=>({date:date.value,proof:proof.value,contract,quote,customerType:clientType.value,siren:siren.value,order:order.value,billingAddress:billingAddress.value})
   add(el,'small','Si SignWell confirme les deux références dans une enveloppe réelle, la preuve et la date sont récupérées automatiquement. Sinon, indique le justificatif externe.')
   button(el,'Aperçu sans enregistrement',()=>pdfModal('Simulation',async()=>(await call('preview',{id:r.id,revision:r.revision||0,version:b.version,confirm:true,...values()})).pdf))
   action(el,'Attester les signatures et créer le brouillon',r.id,'bind',values)
  }else{
   add(el,'p',j.contract+' · '+eur(j.paid)+' sur '+eur(j.total))
   if(j.start&&!j.finished)action(el,'Confirmer la finalisation',r.id,'finish')
   if(j.deliver){
    const reason=ctrl(el,'Livrables et réserves éventuelles','textarea',(r.tasks||[]).filter(t=>t.state!=='Annulé').map(t=>t.title).join(', '))
    for(const op of ['delivery','accept'])action(el,'Préparer · '+labels[op],r.id,op,()=>({reason:reason.value}))
   }
  }
 }
 const log=section(root,'Notifications internes et journal')
 for(const e of [...b.audit].reverse())add(log,'p',[new Date(e.at).toLocaleString('fr-FR'),b.jobs[e.job].client,e.messages.join(' · ')||e.op].join(' · '))
}
})()
