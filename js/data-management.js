'use strict';
// Gestion des données côté navigateur : menu « ⋯ », filtres Actifs / Archivés / Tous, confirmations
// avec dépendances, actions groupées et Corbeille. Les règles sont appliquées par le serveur
// (netlify/functions/_shared/data-management.mjs) : ce fichier ne fait que les présenter.
(g=>{
 const SCOPES=['Actifs','Archivés','Tous'],BULK=25
 const CLOSED=['Terminé','Perdu','Test'],ENGAGED=['Contrat envoyé','Signé','Terminé']
 const inScope=(x,scope)=>!x.deleted&&(scope==='Tous'||(scope==='Archivés'?!!x.archived:!x.archived))
 // Pipeline, relances, prévisions et calendrier : éléments actifs uniquement.
 const inPipeline=r=>!r.deleted&&!r.archived&&!CLOSED.includes(r.stage)
 // Statistiques historiques (gagné, taux de gain) : archivés inclus, supprimés exclus.
 const inHistory=r=>!r.deleted
 const leadProtected=r=>!!(r.sent?.length||Object.keys(r.payments||{}).length||ENGAGED.includes(r.stage))
 function leadActions(r){
  if(r.deleted)return ['restore','purge']
  const out=['open']
  if(!r.archived)out.push('edit')
  out.push('duplicate',r.archived?'unarchive':'archive')
  if(!leadProtected(r))out.push('trash')
  return out
 }
 const localOnly=x=>['prepared','discarded'].includes(x.phase)&&!x.remote&&!x.reservation
 function envelopeActions(x){
  if(['uncertain','uncertain-send','creating','sending'].includes(x.phase))return []
  return [x.archived?'unarchive':'archive',...(localOnly(x)?['trash']:[])]
 }
 const prospectActions=r=>['open',r.archived?'unarchive':'archive','trash']
 const chunk=(a,n)=>{const o=[];for(let i=0;i<a.length;i+=n)o.push(a.slice(i,i+n));return o}
 function keyOf(i){
  if(i.type==='lead'||i.type==='envelope')return i.type+':'+i.id
  if(i.type==='prospect')return 'prospect:'+i.kind+':'+i.id
  if(i.type==='doc')return 'doc:'+i.lead+':'+i.ref
  if(i.type==='report')return 'report:'+i.lead+':'+i.at
  return 'invalid'
 }
 const LABELS={open:'Consulter',edit:'Modifier',duplicate:'Dupliquer',archive:'Archiver',unarchive:'Désarchiver',trash:'Supprimer',restore:'Restaurer',purge:'Supprimer définitivement'}
 g.CDBData={SCOPES,BULK,inScope,inPipeline,inHistory,leadProtected,leadActions,envelopeActions,prospectActions,localOnly,chunk,keyOf,LABELS}
})(globalThis)

// ---------- Interface (utilise add, api, bind, say et date définis dans workspace.js) ----------
const dmOps={archive:'dmArchive',unarchive:'dmUnarchive',trash:'dmTrash',restore:'dmRestore',purge:'dmPurge'}
const dmTitles={archive:'Archiver',unarchive:'Désarchiver',trash:'Placer dans la corbeille',restore:'Restaurer',purge:'Supprimer définitivement'}
// Menu contextuel « ⋯ » : entries = [[libellé, fonction, classe?], …]. N'affiche que les actions autorisées.
function dmMenu(parent,entries){
 const list=entries.filter(Boolean)
 if(!list.length)return null
 const d=add(parent,'details','','dmMenu'),s=add(d,'summary','⋯')
 s.setAttribute('aria-label','Actions');s.title='Actions'
 const box=add(d,'div','','dmItems')
 for(const [label,fn,cls] of list){
  const b=add(box,'button',label,cls||'alt')
  bind(b,async()=>{d.open=false;await fn()})
 }
 d.addEventListener('toggle',()=>{if(d.open)document.querySelectorAll('details.dmMenu[open]').forEach(x=>{if(x!==d)x.open=false})})
 return d
}
function dmScope(parent,value,onchange,label='Affichage'){
 const s=add(parent,'select','','dmScope');s.setAttribute('aria-label',label)
 for(const v of CDBData.SCOPES){const o=add(s,'option',v);o.value=v}
 s.value=value;s.onchange=()=>onchange(s.value)
 return s
}
function dmDialog(){
 let d=document.getElementById('dmDialog')
 if(!d){d=document.createElement('dialog');d.id='dmDialog';d.setAttribute('aria-labelledby','dmTitle');document.body.append(d)}
 d.replaceChildren();return d
}
// Affiche ce qui sera fait, ce qui est bloqué et pourquoi, puis attend la confirmation (renforcée pour la purge).
function dmConfirm(op,allowed,blocked,skipped){
 return new Promise(resolve=>{
  const d=dmDialog()
  const h=add(d,'h2',dmTitles[op]);h.id='dmTitle'
  if(op==='purge')add(d,'p','Action irréversible. Les données sont effacées du CRM. Aucune donnée n’est supprimée chez Apollo, SignWell, Stripe, Cal.com, Zoho, Fillout ou Kit.','dmWarn')
  else if(op==='trash')add(d,'p','Suppression réversible : les éléments restent restaurables depuis la Corbeille. Aucune donnée externe n’est supprimée.')
  const section=(title,arr,render)=>{if(!arr.length)return;const box=add(d,'details','','dmList');box.open=arr.length<=8;add(box,'summary',title+' · '+arr.length);for(const x of arr)render(add(box,'div','','memo'),x)}
  section('Éléments concernés',allowed,(b,x)=>{add(b,'b',x.label);add(b,'small',x.ref);for(const t of x.relations||[])add(b,'small','• '+t)})
  section('Bloqués',blocked,(b,x)=>{add(b,'b',x.label||x.key);add(b,'small',x.error,'late')})
  section('Déjà dans cet état',skipped,(b,x)=>add(b,'small',x.label))
  let word=null
  if(allowed.length&&op==='purge'){word=ctrl(d,'Saisis SUPPRIMER pour confirmer');word.autocomplete='off'}
  const bar=add(d,'div','','flex')
  const no=add(bar,'button','Annuler','alt'),yes=add(bar,'button',allowed.length?dmTitles[op]+' ('+allowed.length+')':'Rien à faire',op==='purge'||op==='trash'?'trash':'')
  yes.disabled=!allowed.length||!!word
  if(word)word.oninput=()=>{yes.disabled=word.value.trim()!=='SUPPRIMER'}
  const end=v=>{d.close();resolve(v)}
  no.onclick=()=>end(false);yes.onclick=()=>end(true);d.oncancel=e=>{e.preventDefault();end(false)}
  d.showModal()
 })
}
// Exécute une action (unitaire ou groupée) : aperçu des dépendances, confirmation, lots, bilan des échecs partiels.
async function dmAct(op,items,after){
 if(!items.length)throw Error('Aucun élément sélectionné.')
 // Les libellés restent dans le navigateur : seuls type, identifiant et révision sont transmis.
 const names=new Map(items.map(i=>[CDBData.keyOf(i),i.label]))
 items=items.map(({label,...i})=>i)
 const preview=[]
 for(const part of CDBData.chunk(items,CDBData.BULK))preview.push(...(await api('dmDeps',{op,items:part})).results.map(x=>({...x,label:x.label||names.get(x.key)||x.key})))
 const allowed=preview.filter(x=>x.ok&&!x.already),blocked=preview.filter(x=>!x.ok),skipped=preview.filter(x=>x.ok&&x.already)
 if(!await dmConfirm(op,allowed,blocked,skipped))return false
 const keys=new Set(allowed.map(x=>x.key)),todo=items.filter(i=>keys.has(CDBData.keyOf(i)))
 let done=0
 const failed=[]
 for(const part of CDBData.chunk(todo,CDBData.BULK)){
  try{const v=await api(dmOps[op],{items:part,...(op==='purge'?{confirm:'SUPPRIMER'}:{})});done+=v.done;failed.push(...v.results.filter(x=>!x.ok))}
  catch(e){failed.push(...part.map(i=>({key:CDBData.keyOf(i),error:e.message})))}
 }
 if(after)await after()
 say(dmTitles[op]+' · '+done+' réussi(s)'+(failed.length?' · '+failed.length+' échec(s) : '+[...new Set(failed.map(x=>x.error))].slice(0,2).join(' / '):'')+(blocked.length?' · '+blocked.length+' bloqué(s)':''))
 return true
}
const dmLead=r=>({type:'lead',id:r.id,revision:r.revision||0,label:r.name||r.email||r.form})
// Menu « ⋯ » d'un dossier commercial (fiche et liste).
function dmLeadMenu(parent,r,{onEdit,onOpen}={}){
 const acts=CDBData.leadActions(r),refresh=()=>load()
 return dmMenu(parent,acts.map(a=>{
  if(a==='open')return onOpen?[CDBData.LABELS.open,onOpen]:null
  if(a==='edit')return onEdit?[CDBData.LABELS.edit,onEdit]:null
  if(a==='duplicate')return [CDBData.LABELS.duplicate,()=>dmDuplicateLead(r)]
  return [CDBData.LABELS[a],()=>dmAct(a,[dmLead(r)],refresh),a==='trash'||a==='purge'?'trash':'alt']
 }))
}
async function dmDuplicateLead(r){
 if(!confirm('Dupliquer « '+(r.name||r.email)+' » ? Un nouveau dossier « Nouveau » est créé avec les coordonnées, la qualification et les livrables (non datés). Documents, envois, signatures, paiements, données Apollo et comptes rendus ne sont pas copiés.'))return
 const nonce=[...crypto.getRandomValues(new Uint8Array(12))].map(b=>b.toString(16).padStart(2,'0')).join('')
 const v=await api('dmDuplicate',{id:r.id,nonce})
 await load()
 const copy=data.find(x=>x.id===v.id)
 if(copy)show(copy)
 say('Dossier dupliqué. Vérifie les informations avant toute relance.')
}
// Modification d'un compte rendu existant (date, qualification et relance d'origine inchangées).
function dmEditReport(r,x){
 const d=dmDialog(),h=add(d,'h2','Modifier le compte rendu');h.id='dmTitle'
 add(d,'small',date(x.when)+' · la date, la qualification et la relance d’origine ne changent pas.')
 const f={channel:ctrl(d,'Canal','input',x.channel||''),subject:ctrl(d,'Objet *','input',x.subject||''),people:ctrl(d,'Participants','input',x.people||''),body:ctrl(d,'Compte rendu *','textarea',x.body||''),decisions:ctrl(d,'Décisions et engagements','textarea',x.decisions||''),next:ctrl(d,'Prochaine action','input',x.next||'')}
 f.body.rows=8;f.body.maxLength=12000;f.decisions.maxLength=3000;f.people.maxLength=500
 const msg=add(d,'p','');msg.setAttribute('role','alert')
 const bar=add(d,'div','','flex')
 add(bar,'button','Annuler','alt').onclick=()=>d.close()
 bind(add(bar,'button','Enregistrer'),async()=>{
  try{
   await api('dmEdit',{type:'report',lead:r.id,at:x.created??x.when,revision:r.revision||0,fields:Object.fromEntries(Object.entries(f).map(([k,e])=>[k,e.value]))})
   d.close();await load();say('Compte rendu modifié.')
  }catch(e){msg.textContent=e.message}
 })
 d.showModal()
}
function dmReportMenu(parent,r,x){
 if(r.deleted)return
 const item={type:'report',lead:r.id,at:x.created??x.when,revision:r.revision||0}
 dmMenu(parent,[[CDBData.LABELS.edit,()=>dmEditReport(r,x)],[CDBData.LABELS.trash,()=>dmAct('trash',[item],()=>load()),'trash']])
}

// ---------- Corbeille ----------
const binState={v:null,q:'',type:'',sort:'desc',sel:new Set(),limit:50}
async function binLoad(){binState.v=await api('dmBin');const keys=new Set(binState.v.items.map(binKey));for(const k of [...binState.sel])if(!keys.has(k))binState.sel.delete(k)}
const binKey=x=>CDBData.keyOf(x)
const binItem=x=>({type:x.type,id:x.id,kind:x.type==='prospect'?x.kind:undefined,lead:x.lead,ref:x.type==='doc'?x.ref:undefined,at:x.at,revision:x.revision,label:x.label})
async function binAfter(){await binLoad();await load();if(typeof prosState!=='undefined'&&prosState.loaded)await prosLoad().catch(()=>{})}
function trashPanel(p){
 const box=add(p,'div','','trashBox')
 if(!binState.v){add(box,'p','Chargement de la corbeille…');binLoad().then(()=>binRender(box)).catch(e=>{box.replaceChildren();add(box,'p',e.message)});return}
 binRender(box)
 binLoad().then(()=>{if(box.isConnected)binRender(box)}).catch(()=>{})
}
function binRender(box){
 box.replaceChildren()
 const v=binState.v,s=v.settings,day=86400000
 add(box,'p','Éléments supprimés du CRM, restaurables. La suppression définitive ne concerne que les données locales : aucune intégration externe n’est modifiée.')
 const filters=add(box,'div','','prFilters')
 const q=add(filters,'input','');q.type='search';q.placeholder='Nom, référence, type…';q.value=binState.q;q.setAttribute('aria-label','Rechercher dans la corbeille')
 const types=[...new Set(v.items.map(x=>x.kind))].sort()
 const t=add(filters,'select','');t.setAttribute('aria-label','Type');for(const [l,val] of [['Tous les types',''],...types.map(x=>[x,x])]){const o=add(t,'option',l);o.value=val}t.value=binState.type
 const so=add(filters,'select','');so.setAttribute('aria-label','Tri');for(const [l,val] of [['Plus récents','desc'],['Plus anciens','asc']]){const o=add(so,'option',l);o.value=val}so.value=binState.sort
 const bulk=add(box,'div','','prBulk flex'),list=add(box,'div','','prResults')
 let timer
 q.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{binState.q=q.value;binState.limit=50;draw()},150)}
 t.onchange=()=>{binState.type=t.value;binState.limit=50;draw()}
 so.onchange=()=>{binState.sort=so.value;draw()}
 function draw(){
  const words=binState.q.toLowerCase().split(/\s+/).filter(Boolean)
  const rows=v.items.filter(x=>(!binState.type||x.kind===binState.type)&&words.every(w=>[x.label,x.ref,x.kind,x.previous].join(' ').toLowerCase().includes(w)))
   .sort((a,b)=>((a.deletedAt||0)-(b.deletedAt||0))*(binState.sort==='asc'?1:-1))
  const page=rows.slice(0,binState.limit)
  bulk.replaceChildren();list.replaceChildren()
  const all=add(bulk,'label','','prCheck'),c=add(all,'input','');c.type='checkbox'
  c.checked=page.length>0&&page.every(x=>binState.sel.has(binKey(x)));all.append(' Sélectionner la page ('+page.length+')')
  c.onchange=()=>{for(const x of page)c.checked?binState.sel.add(binKey(x)):binState.sel.delete(binKey(x));draw()}
  const chosen=v.items.filter(x=>binState.sel.has(binKey(x)))
  add(bulk,'small',chosen.length+' sélectionné(s)')
  const run=(label,op,cls)=>{const b=add(bulk,'button',label,cls);b.disabled=!chosen.length;bind(b,async()=>{if(await dmAct(op,chosen.map(binItem),binAfter)){binState.sel.clear();binRender(box)}})}
  run('Restaurer','restore','alt');run('Supprimer définitivement','purge','trash')
  if(chosen.length)add(bulk,'button','Désélectionner','alt').onclick=()=>{binState.sel.clear();draw()}
  if(!rows.length){add(list,'p',v.items.length?'Aucun élément ne correspond aux filtres.':'La corbeille est vide.');return}
  for(const x of page){
   const row=add(list,'div','','prRow'),cb=add(row,'input','');cb.type='checkbox';cb.checked=binState.sel.has(binKey(x));cb.setAttribute('aria-label','Sélectionner '+x.label)
   cb.onchange=()=>{cb.checked?binState.sel.add(binKey(x)):binState.sel.delete(binKey(x));draw()}
   const info=add(row,'div')
   const head=add(info,'div','','spread');add(head,'b',x.label)
   dmMenu(head,[['Restaurer',()=>dmAct('restore',[binItem(x)],binAfter).then(ok=>ok&&binRender(box))],x.protected?null:['Supprimer définitivement',()=>dmAct('purge',[binItem(x)],binAfter).then(ok=>ok&&binRender(box)),'trash']])
   const flags=add(info,'div','','prFlags')
   add(flags,'span',x.kind,'badge');add(flags,'span',x.ref)
   if(x.protected)add(flags,'span','Protégé · '+x.protection,'warn')
   add(info,'small',['Supprimé '+(x.deletedAt?date(x.deletedAt):'avant la Corbeille centralisée'),x.previous?'état précédent : '+x.previous:''].filter(Boolean).join(' · '))
   if(x.relations?.length)add(info,'small','Relations : '+x.relations.join(' · '))
   add(info,'small',x.protected?'Exclu de toute purge':s.autoPurge&&x.expires?'Suppression définitive automatique prévue le '+date(x.expires):x.expires?'Fin de conservation le '+date(x.expires)+' · purge automatique désactivée':'Conservé jusqu’à suppression manuelle')
  }
  if(rows.length>binState.limit)add(list,'button','Afficher plus ('+(rows.length-binState.limit)+' restants)','alt').onclick=()=>{binState.limit+=50;draw()}
 }
 draw()
 const purge=add(box,'div','','flex')
 const empty=add(purge,'button','Vider la corbeille','trash');empty.disabled=!v.items.some(x=>!x.protected)
 bind(empty,async()=>{
  const n=v.items.filter(x=>!x.protected).length
  const typed=prompt('Suppression définitive de '+n+' élément(s) non protégé(s). Les éléments protégés sont conservés.\nSaisis VIDER LA CORBEILLE pour confirmer :')
  if(typed===null)return
  let total=0,more=true,failed=0
  while(more){const r=await api('dmEmpty',{confirm:typed.trim()});total+=r.purged;failed+=r.failed.length;more=r.more&&r.purged>0}
  await binAfter();binRender(box);say('Corbeille vidée · '+total+' élément(s) supprimé(s)'+(failed?' · '+failed+' échec(s)':''))
 })
 // Politique de conservation
 const pol=add(box,'details','','enrich');add(pol,'summary','Conservation · '+s.retentionDays+' jours · purge automatique '+(s.autoPurge?'activée':'désactivée'))
 add(pol,'p','La purge automatique ne concerne que les éléments non protégés dont la durée de conservation est échue. Les contrats signés, documents envoyés, paiements, preuves de signature, demandes transmises à SignWell et l’historique d’administration ne sont jamais purgés automatiquement : leur durée de conservation légale (comptable, contractuelle) dépend de règles qui ne sont pas uniformes.')
 const days=ctrl(pol,'Durée de conservation (jours)','input',String(s.retentionDays));days.type='number';days.min=7;days.max=365
 const auto=ctrl(pol,'Activer la purge automatique (tâche planifiée)');auto.type='checkbox';auto.checked=s.autoPurge
 bind(add(pol,'button','Enregistrer la politique'),async()=>{
  const params={revision:s.revision,retentionDays:Number(days.value)}
  if(auto.checked!==s.autoPurge){
   if(auto.checked&&!confirm('Activer la purge automatique ? Les éléments non protégés dans la corbeille depuis plus de '+days.value+' jours seront supprimés définitivement sans autre confirmation.'))return
   params.autoPurge=auto.checked;params.confirm=true
  }
  await api('dmSettings',params);await binLoad();binRender(box);say('Politique de conservation enregistrée.')
 })
 // Marqueurs Apollo
 const tomb=v.tombstones||{}
 if(tomb.contacts||tomb.accounts){
  const tb=add(box,'details','','enrich');add(tb,'summary','Marqueurs de suppression Apollo · '+((tomb.contacts||0)+(tomb.accounts||0)))
  add(tb,'p','Les fiches supprimées définitivement ne sont pas recréées par la synchronisation Apollo. Lever les marqueurs autorise leur réimportation à la prochaine synchronisation.')
  for(const [kind,label] of [['contacts','prospects'],['accounts','entreprises']])if(tomb[kind])bind(add(tb,'button','Autoriser le réimport des '+label+' ('+tomb[kind]+')','alt'),async()=>{
   if(!confirm('Les '+label+' supprimés définitivement pourront être réimportés par la prochaine synchronisation Apollo. Continuer ?'))return
   await api('dmUntomb',{kind,confirm:true});await binLoad();binRender(box);say('Réimport autorisé.')
  })
 }
 // Historique d'administration (protégé, non supprimable)
 const au=add(box,'details','','enrich');add(au,'summary','Historique d’administration · '+v.audit.length+' dernières opérations')
 add(au,'small','Historique protégé : il ne peut être ni modifié ni supprimé depuis le CRM.')
 if(!v.audit.length)add(au,'p','Aucune opération.')
 for(const e of v.audit)add(au,'p',date(e.at)+' · '+e.op+' · '+e.ref+(e.detail?' · '+e.detail:''))
}
