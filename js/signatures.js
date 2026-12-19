'use strict';
// CDB Workspace · Signatures (SignWell). Chargé avant workspace.js : utilise ses utilitaires (add, api, bind, ctrl,
// opt, say, date, data, show, money) au moment de l'appel. Le cœur CDBSign n'utilise pas le DOM (testé sous Node).
// Toute action chez SignWell passe par le serveur (clé jamais exposée) et demande une confirmation explicite.
(function(root){
 const PENDING=['Sent','Pending','Viewed','Bounced','Error','Blocked','Sending','Created']
 function category(x){
  const s=x.remote?.status
  if(x.phase==='discarded')return 'Abandonnée'
  if(['uncertain','uncertain-send','creating','sending'].includes(x.phase))return 'À réconcilier'
  if(s==='Completed'||s==='Manually completed')return 'Signé'
  if(s==='Declined')return 'Refusé'
  if(s==='Expired')return 'Expiré'
  if(s==='Canceled')return 'Annulé'
  if(x.phase==='prepared')return 'Préparé'
  if(x.phase==='draft'||s==='Draft')return 'Brouillon'
  if(PENDING.includes(s))return 'En attente'
  return 'En attente'
 }
 function counts(items){
  const c={prepared:0,drafts:0,sent:0,pending:0,signed:0,declined:0,expired:0,reconcile:0}
  for(const x of items){
   const k=category(x)
   if(k==='Préparé')c.prepared++
   if(k==='Brouillon')c.drafts++
   if(x.sentAt)c.sent++
   if(k==='En attente')c.pending++
   if(k==='Signé')c.signed++
   if(k==='Refusé')c.declined++
   if(k==='Expiré')c.expired++
   if(k==='À réconcilier')c.reconcile++
  }
  return c
 }
 // Préremplissage depuis un dossier commercial (aucune donnée inventée).
 function prefill(r){
  const [first,...rest]=String(r?.name||'').trim().split(/\s+/)
  const ref=r?.docs?.[0]?.ref||''
  return {signer:{name:String(r?.name||'').trim(),email:String(r?.email||'').trim().toLowerCase(),first:first||'',last:rest.join(' ')},company:r?.company||'',
   subject:'CDB Projects · Signature'+(ref?' · '+ref:'')+(r?.company?' · '+r.company:''),
   message:'Bonjour'+(first?' '+first:'')+',\n\nMerci de signer électroniquement les documents joints'+(ref?' (réf. '+ref+')':'')+'.\n\nCDB Projects'}
 }
 root.CDBSign={category,counts,prefill}
})(globalThis)

const signState={loaded:false,tab:0,v:null,loading:null}
const signTabs=['Vue d’ensemble','Documents','En attente de signature','Documents signés','Historique','Configuration et consommation']
async function signLoad(lead){const v=await api('sigOverview',lead?{lead}:{});if(!lead){signState.v=v;signState.loaded=true};return v}
function signaturesPanel(p){
 const box=add(p,'div','','signatures')
 if(!signState.loaded){
  add(box,'p','Chargement des signatures…')
  ;(signState.loading||=signLoad().finally(()=>signState.loading=null)).then(()=>{if(box.isConnected)signRender(box)}).catch(e=>{box.replaceChildren();add(box,'p',e.message)})
  return
 }
 signRender(box)
}
function signRedraw(){const box=document.querySelector('.signatures');if(box)signRender(box)}
async function signRefresh(){await signLoad();signRedraw()}
function signRender(box){
 box.replaceChildren()
 const v=signState.v,u=v.usage
 const bar=add(box,'section','','prSync')
 add(bar,'b',(v.configured?'SignWell configuré':'SignWell non configuré')+' · '+(v.connection?.ok?'connexion confirmée le '+date(v.connection.at):'connexion non vérifiée'))
 add(bar,'small','Mode test par défaut · envois réels '+(v.gate.open?'autorisés':'bloqués')+(v.gate.open?'':' : '+v.gate.reasons.join(' ')))
 add(bar,'small','Consommation estimée localement : '+u.used+'/'+u.quota+' · non certifiée par SignWell.')
 if(u.level!=='ok')add(bar,'p',u.level==='blocked'?'Quota estimé atteint : envois réels bloqués.':(u.level==='critical'?'Alerte critique':'Alerte préventive')+' · estimation locale '+u.used+'/'+u.quota+' documents.','prStatus')
 bind(add(add(bar,'div','','flex'),'button','Actualiser','alt'),signRefresh)
 const nav=add(box,'div','','prTabs');nav.setAttribute('role','tablist')
 signTabs.forEach((t,i)=>{const b=add(nav,'button',t,i===signState.tab?'':'alt');b.setAttribute('role','tab');b.setAttribute('aria-selected',String(i===signState.tab));b.onclick=()=>{signState.tab=i;signRender(box)}})
 dmScope(bar,signState.scope||'Actifs',x=>{signState.scope=x;signRender(box)},'Demandes affichées')
 const body=add(box,'div'),items=v.items.filter(x=>x.phase!=='discarded'&&CDBData.inScope(x,signState.scope||'Actifs'))
 const cat=CDBSign.category
 if(signState.tab===0)signOverview(body,v)
 else if(signState.tab===1){signPrepare(body,signState.lead,signState.ref);signState.lead=signState.ref=null;signList(body,items.filter(x=>['Préparé','Brouillon','À réconcilier'].includes(cat(x))),'Aucune demande en préparation.');signLegacy(body,v.legacy)}
 else if(signState.tab===2)signList(body,items.filter(x=>cat(x)==='En attente'),'Aucun document en attente de signature.')
 else if(signState.tab===3)signList(body,items.filter(x=>cat(x)==='Signé'),'Aucun document signé confirmé par SignWell.')
 else if(signState.tab===4)signHistory(body,v)
 else signConfig(body,v)
}
function signOverview(p,v){
 const c=CDBSign.counts(v.items),u=v.usage
 const tiles=add(p,'div','','tiles prTiles')
 for(const [k,n,tab] of [['Documents préparés',c.prepared,1],['Brouillons',c.drafts,1],['Documents envoyés',c.sent,2],['En attente',c.pending,2],['Signés',c.signed,3],['Refusés',c.declined,4],['Expirés',c.expired,4],['À réconcilier',c.reconcile,1]]){
  const b=add(tiles,'button',k);add(b,'strong',String(n));b.onclick=()=>{signState.tab=tab;signRedraw()}
 }
 const q=add(p,'section','','memo')
 add(q,'h3','Consommation du quota · estimation locale')
 add(q,'p',u.used+' / '+u.quota+' documents · '+u.remaining+' restant(s)'+(u.period?' · réinitialisation le '+new Date(u.period.end).toLocaleDateString('fr-FR',{timeZone:'UTC'}):' · date de réinitialisation à renseigner'))
 add(q,'small','Estimation locale, non certifiée par SignWell : réservations du CRM'+(u.externalChecked?' et relevé manuel du '+date(u.dashboard.at):' (consommation externe non relevée)')+'. SignWell ne documente aucun endpoint de consommation : aucun coût nul n’est garanti.')
 add(q,'small','Les statuts marqués « confirmé par SignWell » proviennent de l’API ; les autres sont locaux.')
}
function signHistory(p,v){
 const s=add(p,'section','','memo');add(s,'h3','Notifications internes')
 if(!v.notices.length)add(s,'small','Aucune notification.')
 for(const n of v.notices)add(s,'p',date(n.at)+' · '+(n.mode==='test'?'[test] ':'')+n.text)
 const h=add(p,'section','','memo');add(h,'h3','Journal des demandes')
 const lines=v.items.flatMap(x=>(x.history||[]).map(e=>({...e,title:x.title}))).sort((a,b)=>b.at-a.at).slice(0,120)
 if(!lines.length)add(h,'small','Aucun événement.')
 for(const e of lines)add(h,'p',date(e.at)+' · '+e.title+' · '+e.text)
}
function signConfig(p,v){
 const s=v.settings,u=v.usage
 const box=add(p,'section','','memo');add(box,'h3','Paramètres')
 const quota=ctrl(box,'Quota mensuel de documents API','input',String(s.quota));quota.type='number';quota.min=1;quota.max=1000
 const reset=ctrl(box,'Prochaine date de réinitialisation (affichée par SignWell)','input',s.resetAt?new Date(s.resetAt).toISOString().slice(0,10):'');reset.type='date'
 const lab=add(box,'label','',''),live=add(lab,'input','');live.type='checkbox';live.checked=s.live;lab.append(' Autoriser les envois réels (facturables au-delà du quota)')
 add(box,'small','Seuils : alerte à '+u.thresholds.warn+', critique à '+u.thresholds.critical+', blocage à '+u.thresholds.block+'. Verrou serveur SIGNWELL_LIVE_ENABLED : '+(s.serverLive?'activé':'désactivé')+'. Webhook : '+(s.webhook?'configuré':'non configuré (synchronisation manuelle)')+'.')
 bind(add(box,'button','Enregistrer les paramètres'),async()=>{
  if(live.checked&&!s.live&&!confirm('Autoriser les envois réels ? Chaque document au-delà du quota gratuit peut être facturé par SignWell. Le verrou serveur doit aussi être activé.'))return
  await api('sigSettings',{quota:Number(quota.value),resetAt:reset.value||null,live:live.checked,confirm:true,revision:s.revision});say('Paramètres enregistrés.');await signRefresh()
 })
 const m=add(p,'section','','memo');add(m,'h3','Relevé de consommation SignWell')
 add(m,'small','Indique le compteur affiché dans SignWell (ex. « 3/25 ») pour la période en cours. Il inclut les documents créés hors du CRM.')
 const count=ctrl(m,'Documents API utilisés selon SignWell','input',u.dashboard?String(u.dashboard.count):'');count.type='number';count.min=0
 bind(add(m,'button','Enregistrer le relevé','alt'),async()=>{await api('sigUsage',{count:Number(count.value),confirm:true});say('Relevé enregistré.');await signRefresh()})
 const c=add(p,'section','','memo');add(c,'h3','Connexion')
 bind(add(c,'button','Tester la connexion (lecture du compte, non facturée)','alt'),async()=>{const x=await api('sigPing');say('SignWell connecté'+(x.plan?' · offre '+x.plan:''));await signRefresh()})
}
function signPrepare(p,lead,ref){
 const box=add(p,'details','','memo');add(box,'summary','Préparer une demande de signature')
 const rs=(typeof data!=='undefined'?data:[]).filter(r=>r.docs?.length||r.email)
 const pick=add(add(box,'label','Dossier commercial'),'select','')
 opt(pick,'Sélectionner un dossier','');rs.forEach(r=>opt(pick,(r.name||r.email)+(r.company?' · '+r.company:'')+(r.stage==='Test'?' · test':''),r.id))
 const form=add(box,'div')
 const draw=()=>{
  form.replaceChildren()
  const r=rs.find(x=>x.id===pick.value);if(!r)return
  const pre=CDBSign.prefill(r),nonce=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('')
  add(form,'b','Documents du dossier')
  const checks=(r.docs||[]).map((d,i)=>{const l=add(form,'label','');const c=add(l,'input','');c.type='checkbox';c.checked=ref?d.ref===ref:i===0;l.append(' '+d.ref+' · '+d.kind);return [c,d]})
  if(!checks.length)add(form,'small','Aucun PDF généré dans ce dossier.')
  const file=add(add(form,'label','Ajouter des PDF (CGV, annexe, avenant… · 3 maximum)'),'input','');file.type='file';file.accept='application/pdf';file.multiple=true
  const kind=add(add(form,'label','Type des PDF ajoutés'),'select','');['CGV','Annexe','Avenant','Autre'].forEach(k=>opt(kind,k,k))
  add(form,'b','Signataires · '+[pre.signer.first,pre.signer.last,pre.company].filter(Boolean).join(' · '))
  const list=add(form,'div'),rows=[]
  const row=(n='',e='')=>{const d=add(list,'div','','flex');rows.push([ctrl(d,'Nom','input',n),ctrl(d,'E-mail','input',e)])}
  row(pre.signer.name,pre.signer.email)
  add(form,'button','＋ Signataire','alt').onclick=()=>{if(rows.length<5)row()}
  const ol=add(form,'label',''),order=add(ol,'input','');order.type='checkbox';ol.append(' Imposer l’ordre de signature')
  const subject=ctrl(form,'Objet','input',pre.subject),message=ctrl(form,'Message d’accompagnement','textarea',pre.message)
  const fields=add(add(form,'label','Champs de signature'),'select','');opt(fields,'Page de signature ajoutée par SignWell','page');opt(fields,'Balises texte présentes dans le PDF','tags')
  const mode=add(add(form,'label','Mode'),'select','');opt(mode,'Test (non facturé, sans valeur juridique)','test');if(r.stage!=='Test')opt(mode,'Réel (potentiellement facturé)','live');mode.value='test'
  add(form,'small','Étape 1 : préparation locale uniquement. Rien n’est transmis à SignWell à ce stade.')
  bind(add(form,'button','Préparer la demande'),async()=>{
   const extras=[]
   for(const f of [...file.files].slice(0,3)){if(f.type!=='application/pdf'||f.size>3e6)throw Error(f.name+' : PDF de 3 Mo maximum.');const b=new Uint8Array(await f.arrayBuffer());let s='';for(let i=0;i<b.length;i+=32768)s+=String.fromCharCode(...b.subarray(i,i+32768));extras.push({name:f.name,kind:kind.value,pdf:btoa(s)})}
   await api('sigPrepare',{lead:r.id,nonce,docs:checks.filter(([c])=>c.checked).map(([,d])=>d.ref),extras,signers:rows.map(([n,e])=>({name:n.value,email:e.value})),order:order.checked,subject:subject.value,message:message.value,fields:fields.value,mode:mode.value})
   say('Demande préparée localement.');await signRefresh()
  })
 }
 pick.onchange=draw
 if(lead){pick.value=lead;box.open=true;draw();if(ref)box.scrollIntoView?.({block:'start'})}
}
function signPdf(title,b64){
 const modal=add(document.body,'dialog','','docPreview');modal.setAttribute('aria-label',title)
 const top=add(modal,'div','','spread');add(top,'strong',title);add(top,'button','Fermer','alt').onclick=()=>modal.close()
 const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}))
 const a=add(add(modal,'p'),'a','Télécharger');a.href=url;a.download=title.replace(/[^\w .-]+/g,'_')+'.pdf'
 const f=add(modal,'iframe','');f.title=title;f.src=url+'#view=FitH'
 modal.onclose=()=>{modal.remove();URL.revokeObjectURL(url)};modal.showModal()
}
function signList(p,items,empty){
 if(!items.length){add(p,'p',empty);return}
 for(const x of items)signCard(p,x)
}
function signCard(p,x,after=signRefresh){
 const c=add(p,'section','','memo'),s=x.remote?.status,cat=CDBSign.category(x)
 const head=add(c,'div','','spread');add(head,'b',x.title);add(head,'span',(x.mode==='test'?'TEST · ':'RÉEL · ')+cat+(x.archived?' · Archivée':''),'badge')
 // Archivage et suppression locaux : aucun appel SignWell, quota et preuves inchangés.
 dmMenu(head,CDBData.envelopeActions(x).map(a=>[CDBData.LABELS[a],()=>dmAct(a,[{type:'envelope',id:x.id,revision:x.revision||0}],after),a==='trash'?'trash':'alt']))
 const lead=(typeof data!=='undefined'?data:[]).find(r=>r.id===x.lead)
 add(c,'small',[lead?'Dossier '+(lead.name||lead.email):'Dossier lié',x.client?.company].filter(Boolean).join(' · '))
 add(c,'small','Signataires : '+x.signers.map(s=>s.name+' <'+s.email+'>').join(x.order?' → ':', '))
 add(c,'small',['Créée '+date(x.created),x.sentAt?'envoyée '+date(x.sentAt):'',x.signedAt?'signée '+date(x.signedAt):'',x.lastReminder?'relance '+date(x.lastReminder):''].filter(Boolean).join(' · '))
 add(c,'small',x.remote?'SignWell '+x.remote.id+' · '+s+(x.remote.confirmed?' · confirmé par SignWell':' · non confirmé')+(x.remote.checkedAt?' le '+date(x.remote.checkedAt):''):'Pas encore transmise à SignWell (local)')
 if(x.archive)add(c,'small','PDF signé archivé · SHA-256 '+x.archive.sha256)
 if(x.error)add(c,'small','Dernière erreur : '+x.error)
 const bar=add(c,'div','','flex')
 for(const d of x.docs)bind(add(bar,'button','Aperçu '+d.ref,'alt'),async()=>{const v=await api('sigDownload',{id:x.id,file:d.key});if(!v.matches)say('Attention : '+d.ref+' a changé depuis la préparation.');signPdf(d.ref,v.pdf)})
 const act=(label,fn,cls='')=>bind(add(bar,'button',label,cls),async()=>{await fn();await after()})
 const env='mode '+(x.mode==='test'?'TEST (non facturé)':'RÉEL (potentiellement facturé)')
 if(x.phase==='prepared'){
  act('Créer le brouillon SignWell',async()=>{if(!confirm('Transmettre '+x.docs.length+' PDF et '+x.signers.length+' signataire(s) à SignWell en '+env+' ? Brouillon uniquement : aucun e-mail n’est envoyé.'))return;await api('sigCreate',{id:x.id,confirm:true})})
  act('Abandonner',async()=>{if(confirm('Abandonner cette demande locale ?'))await api('sigDiscard',{id:x.id,confirm:true})},'alt')
 }
 if(x.phase==='draft')act('Envoyer pour signature',async()=>{if(!confirm('ENVOI '+env+'\n\nDestinataires : '+x.signers.map(s=>s.email).join(', ')+'\nDocuments : '+x.docs.map(d=>d.ref).join(', ')+'\n\nSignWell enverra un e-mail à chaque signataire. Confirmer ?'))return;await api('sigSend',{id:x.id,confirm:true})})
 if(x.phase==='uncertain'){
  const id=ctrl(c,'Identifiant du document trouvé dans SignWell','input','')
  act('Lier ce document',async()=>{await api('sigReconcile',{id:x.id,remoteId:id.value.trim(),confirm:true})},'alt')
  act('Confirmer l’absence dans SignWell',async()=>{if(confirm('As-tu vérifié dans le tableau de bord SignWell qu’aucun document n’a été créé ? La réservation de quota sera libérée.'))await api('sigReconcile',{id:x.id,notCreated:true,confirm:true})},'alt')
 }
 if(x.phase==='uncertain-send')act('Vérifier l’envoi chez SignWell',()=>api('sigReconcile',{id:x.id,confirm:true}),'alt')
 if(x.remote&&!['uncertain'].includes(x.phase))act('Actualiser le statut',()=>api('sigSync',{id:x.id}),'alt')
 if(['Sent','Viewed','Pending'].includes(s))act('Relancer',async()=>{if(confirm('Envoyer une relance SignWell aux signataires qui n’ont pas signé ?'))await api('sigRemind',{id:x.id,confirm:true})},'alt')
 if(['Sent','Viewed','Pending','Bounced','Expired'].includes(s))act('Annuler la demande',async()=>{const reason=prompt('Motif d’annulation (facultatif, visible par les signataires) :');if(reason!==null)await api('sigCancel',{id:x.id,confirm:true,reason})},'alt')
 if(s==='Completed'||s==='Manually completed')bind(add(bar,'button','PDF signé et page d’audit'),async()=>{const v=await api('sigDownload',{id:x.id,file:'signed'});say('SHA-256 '+v.sha256);signPdf(x.title+' - signé',v.pdf)})
 if(x.history?.length){const h=add(c,'details');add(h,'summary','Historique');for(const e of x.history)add(h,'p',date(e.at)+' · '+e.text)}
}
// Section « Signature électronique » d'un dossier commercial.
function signatureSection(root,r){
 const box=add(root,'details','','enrich');add(box,'summary','Signature électronique')
 box.addEventListener('toggle',()=>{
  if(!box.open||box.dataset.loaded)return
  box.dataset.loaded='1'
  const list=add(box,'div');add(list,'small','Chargement…')
  const load=async()=>{
   const v=await signLoad(r.id);list.replaceChildren()
   if(!v.items.length&&!v.legacy?.length)add(list,'small','Aucune demande de signature pour ce dossier.')
   for(const x of v.items.filter(x=>x.phase!=='discarded'))signCard(list,x,load)
   signLegacy(list,v.legacy)
   add(list,'small','Le dossier n’est jamais marqué signé automatiquement : seul le statut confirmé par SignWell fait foi.')
  }
  load().catch(e=>{list.replaceChildren();add(list,'small',e.message)})
  add(box,'button','Ouvrir l’onglet Signatures','alt').onclick=()=>signOpen(r.id)
 })
}
// Ouvre l'onglet Signatures sur la préparation, dossier (et document) présélectionnés.
function signOpen(lead,ref){signState.tab=1;signState.lead=lead;signState.ref=ref||null;go(tabs.indexOf('Signatures'))}
// Anciennes références créées par le bouton historique : consultation seule, jamais recréées.
function signLegacy(p,list){
 if(!list?.length)return
 const s=add(p,'section','','memo');add(s,'h3','Anciennes références SignWell · lecture seule')
 add(s,'small','Brouillons créés avant l’onglet Signatures. Consultables ici, jamais recréés ni modifiés.')
 for(const x of list){
  const row=add(s,'div','','flex'),out=add(row,'small',x.ref+' · '+(x.client||'Dossier')+' · '+(x.id?'SignWell '+x.id:'création non confirmée, à vérifier dans SignWell'))
  if(x.id)bind(add(row,'button','Consulter le statut','alt'),async()=>{const v=await api('sigLegacy',{lead:x.lead,key:x.key});out.textContent=x.ref+' · SignWell '+v.id+' · '+v.status+' · confirmé par SignWell le '+date(v.checkedAt)})
 }
}
