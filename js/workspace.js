'use strict';
const $=id=>document.getElementById(id),say=(x,o)=>CDBUI.toast(x,o), date=x=>x?new Date(x).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'}):'Sans échéance'
let data=[],selected=location.hash.slice(1),draft,blobURL
const stages=['Nouveau','Contacté','Devis envoyé','Devis accepté','Contrat envoyé','Signé','Terminé','Perdu','Test']
const pending=new Map(),storageKey=id=>'cdb-edit:'+id
function readEdit(id){try{return JSON.parse(sessionStorage.getItem(storageKey(id))||'null')}catch{return null}}
function writeEdit(id,v){try{if(v)sessionStorage.setItem(storageKey(id),JSON.stringify(v));else sessionStorage.removeItem(storageKey(id))}catch{}}
function formValues(fields){return Object.fromEntries(Object.entries(fields).map(([k,e])=>[k,e.value]))}
function autoEdit(r,fields,status){
 let state=pending.get(r.id)
 if(!state){
 const cached=readEdit(r.id)
 state={r,changes:{},saved:{},running:null}
 if(cached){
 for(let k of Object.keys(fields))if(typeof cached.changes?.[k]==='string'&&cached.changes[k]!==fields[k].value){
 state.changes[k]=cached.changes[k];state.saved[k]=cached.saved[k]
 }
 }
 pending.set(r.id,state)
 }
 state.status=status
 for(let [k,e] of Object.entries(fields)){
 const initial=e.value
 if(k in state.changes)e.value=state.changes[k]
 const changed=()=>{
 if(e.customActive&&e.value==='')return
 if(!(k in state.changes))state.saved[k]=r[k]??null
 state.changes[k]=e.value
 writeEdit(r.id,{changes:state.changes,saved:state.saved})
 status.textContent='Enregistrement…'
 clearTimeout(state.timer);state.timer=setTimeout(()=>flushEdits(state).catch(()=>{}),350)
 }
 if(e.watch)e.watch(changed)
 else {e.oninput=changed;e.onchange=changed}
 }
 if(Object.keys(state.changes).length)flushEdits(state).catch(()=>{})
 else writeEdit(r.id,null)
}
async function flushEdits(state){
 if(!state)return
 clearTimeout(state.timer)
 if(state.running)return state.running
 const {r}=state
 if(!Object.keys(state.changes).length)return
 state.running=(async()=>{
 try{
 while(Object.keys(state.changes).length){
 const patch={...state.changes}
 for(let k of Object.keys(patch)){
 if((r[k]??null)!==state.saved[k]&&r[k]!==patch[k])throw Error('Conflit de modification. Vérifie la fiche avant de sauvegarder.')
 }
 const result=await api('quickEdit',{id:r.id,revision:r.revision||0,patch})
 r.revision=result.revision;r.priority=result.priority??r.priority;r.initialPriority=result.initialPriority??r.initialPriority
 if(selected===r.id&&$('detail').querySelector('.badge'))$('detail').querySelector('.badge').textContent=rank(r)
 for(let k of Object.keys(patch)){
 r[k]=patch[k].trim()
 if(state.changes[k]===patch[k]){delete state.changes[k];delete state.saved[k]}else state.saved[k]=r[k]
 }
 writeEdit(r.id,Object.keys(state.changes).length?{changes:state.changes,saved:state.saved}:null)
 }
 state.status.textContent='Coordonnées et choix enregistrés ✓'
 if(view===3)list()
 }catch(err){state.status.textContent='Non enregistré · '+err.message;say(state.status.textContent);throw err}
 })()
 try{await state.running}finally{state.running=null}
}
async function api(action,values={}){
 if(!['pdpFinance','superpdpCheck','sessionCheck','quickEdit','login','verify','logout'].includes(action)){
 for(let state of pending.values()){
 let own=state.r.id===values.id&&values.revision===(state.r.revision||0)
 await flushEdits(state)
 if(own)values.revision=state.r.revision||0
 }
 }
 let r,body
 try{r=await fetch('/.netlify/functions/cdb-sales',{method:'POST',headers:{'Content-Type':'application/json','X-CDB':'workspace'},body:JSON.stringify({action,...values})})}
 catch{throw Error('Connexion au serveur impossible. Vérifie ta connexion puis réessaie.')}
 if(r.status===401){document.querySelectorAll('dialog[open]').forEach(d=>d.close());$('auth').hidden=false;$('board').hidden=true;$('exit').hidden=true}
 try{body=await r.json()}catch{throw Error(r.ok?'Réponse du serveur illisible. Actualise la page.':'Le serveur ne répond pas pour le moment ('+r.status+'). Réessaie dans un instant.')}
 if(!r.ok){const e=Error(body.error||(r.status===401?'Session expirée. Reconnecte-toi.':'Action impossible ('+r.status+').'));e.status=r.status;e.body=body;throw e}
 return body
}
function bind(el,fn){el.onclick=async()=>{el.disabled=true;el.setAttribute('aria-busy','true');say('');try{await fn()}catch(err){say(err.message,'error')}finally{el.disabled=false;el.removeAttribute('aria-busy')}}}
function add(parent,tag,text,cls=''){let e=document.createElement(tag);e.className=cls;e.textContent=text;parent.append(e);return e}
bind($('login'),async()=>{await api('login');say('Code envoyé. Il reste valable dix minutes.')})
bind($('verify'),async()=>{await api('verify',{code:$('code').value,remember:$('remember').checked});$('code').value='';await load()})
$('code').onkeydown=e=>{if(e.key==='Enter')$('verify').click()}
bind($('exit'),async()=>{autoBrief=false;await api('logout');for(let k of Object.keys(sessionStorage))if(k.startsWith('cdb-edit:'))sessionStorage.removeItem(k);location.replace('/workspace')})
bind($('sync'),()=>load())
// Actif = hors clôture, hors archive et hors corbeille (pipeline, relances, prévisions, calendrier).
const active=r=>CDBData.inPipeline(r),late=r=>active(r)&&r.due&&r.due<=Date.now()
const criteria={
 qualification:['Qualification',['À préciser','À qualifier','Chaud','Prioritaire','À suivre','Non intéressé']],
 budgetFit:['Budget',['Compatible','À confirmer','Insuffisant']],
 horizon:['Démarrage',['Sous 2 semaines','Sous un mois','Dans 1 à 3 mois','Plus tard']],
 interest:['Intérêt',['Confirmé','En réflexion','Faible','Aucun']]
}
function evaluateLead(r){
 if(r.qualification)return r.qualification
 if(r.interest==='Aucun')return 'Non intéressé'
 if(r.interest==='Faible'||r.budgetFit==='Insuffisant'||r.horizon==='Plus tard')return 'À suivre'
 if(r.interest==='Confirmé'&&r.budgetFit==='Compatible'&&['Sous 2 semaines','Sous un mois'].includes(r.horizon))return 'Chaud'
 if(r.interest==='Confirmé'&&(r.budgetFit==='Compatible'||['Sous 2 semaines','Sous un mois'].includes(r.horizon)))return 'Prioritaire'
 if(r.interest||r.horizon||r.budgetFit)return 'À qualifier'
 return r.initialPriority||r.priority||'À qualifier'
}
const rank=r=>r.priority+(r.score==null?'':' · Fillout '+r.score+'/100')
function criterion(parent,key,val=''){
 const [label,choices]=criteria[key],el=ctrl(parent,label,'select')
 opt(el,key==='qualification'?'Automatique':'Non renseigné','')
 choices.forEach(x=>opt(el,x,x));el.value=val||''
 return el
}
function qualify(box,row,report=false){
 let r=row||{},fields={}
 const wrap=add(box,'details','','memo')
 add(wrap,'summary',report?'Actualiser la qualification':'Critères de qualification')
 let group=add(wrap,'div','','pair')
 for(const k of Object.keys(criteria))fields[k]=criterion(!report&&k==='qualification'?box:group,k,r[k])
 if(!report)box.insertBefore(fields.qualification.parentElement,wrap)
 const note=add(wrap,'small','')
 function preview(){
 const v={...r,initialPriority:r.initialPriority||r.priority,...formValues(fields)}
 note.textContent=(v.qualification?'Choix manuel · ':'Automatique · ')+evaluateLead(v)+(v.qualification?' — sélectionne Automatique pour utiliser les critères.':'')
 }
 group.addEventListener('change',preview);fields.qualification.addEventListener('change',preview)
 add(wrap,'p','Intérêt confirmé, budget compatible et démarrage sous un mois donnent « Chaud ». Sans critères, le classement initial est conservé. Les dates de relance restent inchangées.')
 preview()
 return {fields,reset(x){r=x||{};for(const k in fields)fields[k].value=r[k]||'';preview()},patch(){return Object.fromEntries(Object.entries(formValues(fields)).filter(([k,v])=>v!==(r[k]||'')))}}
}

const tabs=['Ma journée','Opportunités','Contacts','Dossiers','Relances','Documents','Formulaires','Comptes rendus','Projets','Calendrier','Prospection','Signatures','Corbeille','Finance','Abonnements','Analyse commerciale','Mes prompts']
let view=selected?3:0
// Navigation regroupée par logique métier (barre latérale sur grand écran, menu « Plus » sur mobile).
const navGroups=[['Pilotage',[0,4,9,15]],['Commercial',[1,2,3,10]],['Suivi client',[7,8,14]],['Documents',[5,11,13]],['Studio',[16]],['Administration',[6,12]]]
const money=n=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(n)
const total=rs=>money(rs.reduce((s,r)=>s+(r.amount||0),0))
const company=r=>r.company??r.answers.find(([k])=>/^(entreprise|company|société)/i.test(k))?.[1]??''
const service=r=>r.service??r.answers.find(([k])=>/quelle prestation|what service/i.test(k))?.[1]??''
const phone=r=>r.phone??r.answers.find(([k])=>/téléphone|phone/i.test(k))?.[1]??''
const identity=r=>r.email?.trim().toLowerCase()||r.id
const won=r=>['Signé','Terminé'].includes(r.stage)
const openDeals=rs=>rs.filter(r=>active(r)&&!won(r)&&(['Devis FR','Devis EN','Saisie manuelle','Audit','Partenariat'].includes(r.form)||r.amount!=null||r.stage.includes('envoyé')||r.stage==='Devis accepté'))
const order=(a,b)=>(a.due||Infinity)-(b.due||Infinity)||b.created-a.created
function go(i){CDBUI.leave();if(i===3&&matchMedia('(max-width:750px)').matches){$('records').classList.remove('focused');if(selected){selected='';history.replaceState(null,'',location.pathname)}}view=i;render();window.scrollTo(0,0)}
function show(r){
 $('qualFilter').value=''
 $('filter').value=r.stage==='Test'?'Tests':'Toutes';$('scope').value=r.archived?'Archivés':'Actifs';$('search').value='';go(3);selected=r.id;history.replaceState(null,'','#'+r.id);list();detail(r)
}
function card(p,r,info){
 let b=add(p,'button',r.name||r.email||r.form,'card')
 add(b,'small',[company(r),service(r)||r.form,r.amount==null?'':money(r.amount)].filter(Boolean).join(' · '))
 add(b,'small',info||[r.stage,rank(r)].join(' · '))
 if(r.due&&active(r))add(b,'small',(r.next||'Relancer')+' · '+date(r.due),late(r)?'late':'')
 if(r.archived)add(b,'small','Archivé')
 b.onclick=()=>show(r)
}
const mobileTabs=[
 [0,'Accueil','M3 10 L12 3 21 10 V21 H15 V14 H9 V21 H3 Z'],
 [3,'Dossiers','M2 5 H9 L12 8 H22 V20 H2 Z M2 11 H22'],
 [4,'Relances','M5 17 H19 L18 14 V9 A6 6 0 0 0 6 9 V14 Z M10 20 Q12 23 14 20'],
 [9,'Calendrier','M3 5 H21 V21 H3 Z M3 10 H21 M8 3 V7 M16 3 V7'],
 [-1,'Plus','M4 12 H5 M11.5 12 H12.5 M19 12 H20']
]
function dock(){
 $('dock').replaceChildren();$('moreLinks').replaceChildren()
 for(let [i,label,path] of mobileTabs){
 const current=i===view||(i===-1&&!mobileTabs.some(([j])=>j===view))
 let button=add($('dock'),'button','',current?'current':'')
 if(current)button.setAttribute('aria-current','page')
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),line=document.createElementNS(svg.namespaceURI,'path')
 for(let [k,v] of Object.entries({width:21,height:21,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':i===-1?3:1.75,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v)
 line.setAttribute('d',path);svg.append(line);button.append(svg);add(button,'span',label)
 button.onclick=()=>i===-1?$('more').showModal():go(i)
 }
 for(const [name,ids] of navGroups){
  const rest=ids.filter(i=>!mobileTabs.some(([j])=>j===i));if(!rest.length)continue
  add($('moreLinks'),'p',name,'navLabel')
  for(const i of rest){const b=add($('moreLinks'),'button',tabs[i],i===view?'':'alt');if(i===view)b.setAttribute('aria-current','page');b.onclick=()=>{$('more').close();go(i)}}
 }
 $('dismiss').onclick=()=>$('more').close()
}
// Tableau de bord : ce qui demande une action aujourd'hui, calculé sur les données déjà chargées.
function draftEditor(r,initial,at){
 const modal=add(document.body,'dialog','','dayDraft')
 const bar=add(modal,'div','','spread')
 add(bar,'h2','Brouillon · '+(r.name||company(r)||r.email))
 add(bar,'button','Fermer','alt').onclick=()=>modal.close()
 modal.onclose=()=>modal.remove()
 const pair=add(modal,'div','','pair')
 const channel=ctrl(pair,'Canal','select'),lang=ctrl(pair,'Langue','select')
 for(const v of ['E-mail','LinkedIn','WhatsApp'])opt(channel,v,v)
 for(const v of ['EN','FR'])opt(lang,v,v)
 lang.value=r.docs?.find(d=>d.kind==='Devis')?.lang||(/\bEN\b/.test(r.form)?'EN':'FR')
 const kind=ctrl(modal,'Message','select')
 for(const [id,title] of [['meeting','Confirmation du rendez-vous'],['first','Premier contact'],['maintenance','Proposition de maintenance'],['dormant','Reprise de contact'],['follow','Relance'],['contract','Relance du contrat'],['quote','Relance du devis'],['delivery','Satisfaction client']]){
  if(id!=='meeting'||at)opt(kind,title,id)
 }
 kind.value=initial
 const body=ctrl(modal,'Texte à vérifier','textarea');body.rows=9
 const status=add(modal,'small','Aucun envoi automatique. Les modifications restent ici jusqu’à la fermeture.')
 let previous='',selection=[]
 const fields=[kind,lang,channel]
 function fill(){
  if(previous&&body.value!==previous&&!confirm('Remplacer le texte modifié par le nouveau modèle ?')){
   fields.forEach((f,i)=>f.value=selection[i]);return
  }
  selection=fields.map(f=>f.value)
  previous=body.value=CDBDay.draft({r,kind:kind.value,en:lang.value==='EN',channel:channel.value,at,service:service(r)})
 }
 fields.forEach(f=>f.onchange=fill);fill()
 bind(add(modal,'button','Copier le texte'),async()=>{
  try{await navigator.clipboard.writeText(body.value);status.textContent='Copié. Aucun message envoyé.'}
  catch{body.select();status.textContent='Texte sélectionné. Copie-le manuellement.'}
 })
 modal.showModal()
}
function messageKind(r){
 return ({'Nouveau':'first','Devis envoyé':'quote','Contrat envoyé':'contract','Terminé':'delivery'})[r.stage]||'follow'
}
// Après conversion, l'activité de prospection existe toujours : ne pas suggérer un
// second premier contact ou une seconde relance automatique lorsque le suivi est déjà planifié.
function crmDayTask(r,now){
 const t=CDBDay.task(r,now)
 if(!t||t.kind==='manual'||t.kind==='delivery')return t
 const linked=['contacts','accounts'].flatMap(kind=>prosState[kind].filter(x=>x.leadId===r.id))
 if(linked.some(x=>x.followup?.next&&prosFollowActive(x,data)))return null
 if(t.kind==='first'&&linked.some(x=>(x.followup?.entries||[]).some(e=>['Premier contact','Relance','Réponse reçue','Plaquette envoyée','Rendez-vous','Action effectuée'].includes(e.type))))return null
 return t
}
function dayTasks(p,rs,all=false){
 const now=Date.now(),today=CDBDay.day(now)
 const tasks=rs.map(r=>crmDayTask(r,now)).filter(t=>t&&(all?t.kind!=='manual':t.due<=today))
 tasks.sort((a,b)=>a.due.localeCompare(b.due)||(a.r.due||0)-(b.r.due||0))
 const root=add(p,'section','','dayList')
 add(root,'h2',all?'Suggestions de suivi':'Actions du jour')
 if(!tasks.length)add(root,'small',all?'Aucune suggestion supplémentaire.':'Aucune action commerciale à traiter aujourd’hui.')
 for(const t of tasks){
  const r=t.r,box=add(root,'div','','memo')
  const late=t.due<today||t.kind==='manual'&&r.due<now
  const title=add(box,'div','','spread')
  add(title,'strong',company(r)||r.name||r.email)
  add(title,'small',(late?'En retard · ':'')+(t.kind==='manual'?date(r.due):t.due.split('-').reverse().join('/')),late?'late':'')
  add(box,'p',[t.label,service(r),r.amount!=null?money(r.amount):''].filter(Boolean).join(' · '))
  const bar=add(box,'div','','flex')
  add(bar,'button','Dossier','alt').onclick=()=>show(r)
  add(bar,'button','Préparer un message','alt').onclick=()=>draftEditor(r,t.kind==='manual'?messageKind(r):t.kind)

  const action=(label,op)=>bind(add(bar,'button',label,'alt'),async()=>{
   if(!confirm(label+' pour '+(r.name||r.email||company(r))+' ? Aucun message ne sera envoyé.'))return
   await api('dayPlan',{id:r.id,revision:r.revision||0,op,step:t.step});await load()
  })
  if(t.kind==='manual'){
   add(bar,'button','Gérer la relance','alt').onclick=()=>go(4)
   if(r.stage==='Nouveau'&&CDBDay.prospect(r))action('Confirmer le premier contact et clôturer le rappel','first')
  }else if(t.kind==='first')action('Confirmer le premier contact','first')
  else if(t.kind==='delivery'){
   if(r.plan!=='Actif')add(bar,'button','Proposer la maintenance','alt').onclick=()=>draftEditor(r,'maintenance')
   action('Suivi effectué','close')
  }else{
   if(t.due<=today)action('Relance effectuée','done')
   action('Arrêter les relances','close')
  }
 }
}
function dayHome(p,rs){
 const now=Date.now(),today=CDBDay.day(now)
 const meet=add(p,'section','','dayList')
 const bar=add(meet,'div','','spread')
 add(bar,'h2','Rendez-vous du jour');add(bar,'button','Calendrier','alt').onclick=()=>go(9)
 const state=add(meet,'small',connections.Cal?'Actualisation…':'Cal.com à connecter')
 if(connections.Cal)api('calendar',{start:now-86400000,end:now+86400000}).then(v=>{
  if(!meet.isConnected)return
  const list=v.items.filter(x=>CDBDay.day(x.at)===today).sort((a,b)=>a.at-b.at)
  state.textContent=(list.length?'Heure de Paris':'Aucun rendez-vous aujourd’hui.')+(v.partial?' · Liste partielle':'')
  for(const x of list){
   const box=add(meet,'div','','memo'),ended=x.end&&x.end<=Date.now()
   const soon=x.at>=Date.now()&&x.at-Date.now()<=3600000
   add(box,'strong',new Date(x.at).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'})+' · '+x.title)
   add(box,'small',x.pending?'À confirmer':ended?'Terminé':soon?'Dans moins d’une heure':x.at<Date.now()?'En cours':'À venir')
   for(const r of rs.filter(r=>!r.archived&&r.email&&x.emails.some(e=>e?.toLowerCase()===r.email.toLowerCase()))){
    const actions=add(box,'div','','flex')
    add(actions,'button',r.name||r.email,'alt').onclick=()=>show(r)
    if(ended){
     if(!r.reports?.some(y=>y.when>=x.at&&y.subject===x.title))reportEditor(actions,r,x)
    }else{
     add(box,'p',[company(r),service(r),r.priority,r.amount!=null?money(r.amount):'',r.next||CDBCycle.phase(r).next].filter(Boolean).join(' · '))
     if(r.reports?.length)add(box,'small','Dernier échange · '+r.reports[0].subject)
     if(!x.pending&&x.at>now)add(actions,'button','Préparer la confirmation','alt').onclick=()=>draftEditor(r,'meeting',x.at)
    }
   }
  }
 }).catch(e=>state.textContent=e.message)
 dayTasks(p,rs)
 const docs=rs.filter(r=>!r.archived&&['Devis envoyé','Contrat envoyé'].includes(r.stage))
 if(docs.length){
  const group=add(p,'details','','memo');add(group,'summary','Devis et contrats en attente · '+docs.length)
  docs.forEach(r=>card(group,r))
 }
 const unpaid=rs.filter(r=>!r.archived&&billingStages.includes(r.stage)).flatMap(r=>Object.values(r.testBilling||{}).filter(b=>b.ref===r.docs?.find(d=>d.kind==='Devis')?.ref&&['open','expired'].includes(b.status)&&b.due<today))
 if(unpaid.length)add(p,'button','Échéances TEST à vérifier · '+unpaid.length,'alt').onclick=()=>go(13)
}

function focusStrip(p,rs,deals,due){
 const end=new Date();end.setHours(23,59,59,999)
 const prospectDue=prosFollowItems(),overdue=[...due.filter(late),...prospectDue.filter(x=>x.due<=Date.now())],today=[...due.filter(r=>!late(r)&&r.due<=end),...prospectDue.filter(x=>x.due>Date.now()&&x.due<=+end)],unpriced=deals.filter(r=>r.amount==null),fresh=rs.filter(r=>active(r)&&r.stage==='Nouveau')
 const box=add(p,'section','','focus');add(box,'h2','À traiter')
 const row=add(box,'div','','focusRow')
 for(const [n,label,tone,go_] of [[overdue.length,'relance'+(overdue.length>1?'s':'')+' en retard','danger',()=>go(4)],[today.length,'à faire aujourd’hui','info',()=>go(4)],[fresh.length,'nouveau'+(fresh.length>1?'x':'')+' dossier'+(fresh.length>1?'s':'')+' à qualifier','',()=>{$('filter').value='En cours';$('search').value='';go(3)}],[unpriced.length,'opportunité'+(unpriced.length>1?'s':'')+' à chiffrer','',()=>go(1)]]){
  const b=add(row,'button','','focusItem '+(n?tone:'done'));add(b,'strong',String(n));add(b,'span',label);b.onclick=go_
 }

}
// Relances : en retard, aujourd'hui, 7 jours, plus tard, sans échéance. Report et clôture en un geste.
function relancesPanel(p,due,deals){
 const end=new Date();end.setHours(23,59,59,999);const week=end.getTime()+6*864e5
 const groups=[['En retard',due.filter(late)],['Aujourd’hui',due.filter(r=>!late(r)&&r.due<=end)],['7 prochains jours',due.filter(r=>r.due>end&&r.due<=week)],['Plus tard',due.filter(r=>r.due>week)],['Sans échéance',deals.filter(r=>!r.due)]]
 const host=add(p,'div','','relances')
 if(!due.length&&!deals.some(r=>!r.due)){
  const e=add(host,'div','','gEmpty');add(e,'strong','Aucune relance manuelle prévue');add(e,'p','Programme la prochaine action depuis la fiche d’un dossier. Les relances de prospection sont affichées séparément ci-dessus.')
  add(e,'button','Voir les dossiers','alt').onclick=()=>go(3);return
 }
 add(host,'small','Glisser vers la droite pour marquer comme faite, vers la gauche pour reporter. Menu ⋯ ou clic droit pour toutes les actions.','gHint')
 const ctl=CDBUI.list({root:host,label:'Relance',open:id=>{const r=data.find(x=>x.id===id);if(r)show(r)},actions:id=>{
  const r=data.find(x=>x.id===id);if(!r)return {}
  const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);tomorrow.setHours(9,0,0,0)
  const next=new Date(Math.max(r.due||0,Date.now())+7*864e5)
  const later=[['Demain 9 h',()=>setDue(r,tomorrow.getTime(),'Relance reportée à demain 9 h.')],['+ 1 semaine',()=>setDue(r,next.getTime(),'Relance reportée au '+date(next)+'.')]]
  const doneA=r.due?[['Faite',()=>setDue(r,null,'Relance marquée comme faite.'),'primary']]:[]
  return {start:doneA,end:later,menu:[['Ouvrir le dossier',()=>show(r)],...doneA,...later]}
 }})
 for(const [name,arr] of groups){
  if(!arr.length)continue
  const g=add(host,'section','','relGroup'+(name==='En retard'?' late':''));const h=add(g,'h2',name);add(h,'span',String(arr.length),'navCount')
  for(const r of arr){
   const b=ctl.row(g,r.id,r.name||r.email||r.form)
   const top=add(b,'span','','gLine');add(top,'b',r.next||'Relance commerciale');add(top,'span',r.due?date(r.due):'À planifier',r.due&&late(r)?'late':'')
   add(b,'small',[r.name||r.email||r.form,company(r),r.stage].filter(Boolean).join(' · '))
  }
 }
 ctl.done()
}
// Report ou clôture d'une relance avec l'enregistrement existant (étape et notes inchangées). Annulable.
async function setDue(r,due,msg){
 const prev=r.due??null
 await api('save',{id:r.id,revision:r.revision||0,stage:r.stage,notes:r.notes||'',due})
 await load()
 say(msg,{tone:'success',undo:async()=>{const x=data.find(y=>y.id===r.id);if(!x)return;await api('save',{id:x.id,revision:x.revision||0,stage:x.stage,notes:x.notes||'',due:prev});await load();say('Relance rétablie.','success')}})
}
let agendaDate=new Date(),agendaOnlyDay=false
function calendarPanel(p,rs){
 const root=add(p,'section','','calendarBox')
 const bar=add(root,'div','','spread'),heading=add(bar,'h2',''),controls=add(bar,'div','','flex')
 const fmt=(d,options)=>new Date(d).toLocaleDateString('fr-FR',options)
 const hour=t=>new Date(t).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})
 const label=d=>fmt(d,{weekday:'long',day:'numeric',month:'long'})
 const items=rs.filter(r=>active(r)&&r.due).map(r=>({at:Number(r.due),title:r.next||'Relance commerciale',r}))
 for(const x of prosFollowItems())items.push({at:x.due,title:'Prospection · '+x.title+' / '+x.channel,prospect:x})
 for(const r of rs){
  const t=crmDayTask(r,Date.now())
  if(t&&t.kind!=='manual')items.push({at:Date.parse(t.due+'T12:00:00'),title:'Suggestion · '+t.label,r,internal:true})
 }
 for(const x of CDBProjects.projects(rs,CDBDay.day(Date.now()))){
  if(x.r.project==='En pause')continue
  for(const t of x.deadlines)items.push({at:Date.parse(t.date+'T12:00:00'),title:'Projet · '+t.title,r:x.r,projectDate:t.date})
 }
 for(const r of CDBRecurring.summary(rs,CDBDay.day(Date.now())).events){
  items.push({at:Date.parse(r.renewal+'T12:00:00'),title:'Renouvellement · '+money(r.monthly),r,projectDate:r.renewal})
 }
 const y=agendaDate.getFullYear(),m=agendaDate.getMonth(),first=new Date(y,m,1),end=new Date(y,m+1,1)
 heading.textContent=fmt(first,{month:'long',year:'numeric'})
 function change(d){agendaDate=d;agendaOnlyDay=false;root.remove();calendarPanel(p,rs)}
 for(const [txt,fn,access] of [['‹',()=>change(new Date(y,m-1,1)),'Mois précédent'],['Aujourd’hui',()=>change(new Date())],['›',()=>change(end),'Mois suivant'],['↻',()=>change(agendaDate),'Actualiser le calendrier']]){
 const b=add(controls,'button',txt,'alt');b.onclick=fn;if(access)b.setAttribute('aria-label',access)
 }
 const status=add(root,'p','Chargement de Cal.com…')
 const layout=add(root,'div','','calLayout'),left=add(layout,'div'),grid=add(left,'div','','calGrid'),list=add(layout,'div','','calList')
 add(left,'small','● Rendez-vous Cal.com   •   ◆ Relances CRM · '+Intl.DateTimeFormat().resolvedOptions().timeZone)
 function draw(){
 grid.replaceChildren();list.replaceChildren()
 const events=items.filter(x=>x.at>=+first&&x.at<+end).sort((a,b)=>a.at-b.at)
 for(const s of ['Lun','Mar','Mer','Jeu','Ven','Sam','Dim'])add(grid,'small',s)
 for(let i=0;i<(first.getDay()+6)%7;i++)add(grid,'span')
 for(let n=1;n<=new Date(y,m+1,0).getDate();n++){
 const d=new Date(y,m,n),daily=events.filter(x=>new Date(x.at).getDate()===n)
 const b=add(grid,'button',String(n),agendaOnlyDay&&n===agendaDate.getDate()?'current':'alt')
 if(d.toDateString()===new Date().toDateString())b.setAttribute('aria-current','date')
 b.setAttribute('aria-label',label(d)+' · '+daily.length+' événements')
 add(b,'span',(daily.some(x=>!x.r&&!x.prospect)?'●':'')+(daily.some(x=>x.r||x.prospect)?'◆':''))
 b.onclick=()=>{agendaDate=d;agendaOnlyDay=true;draw()}
 }
 const sub=add(list,'div','','spread')
 add(sub,'strong',agendaOnlyDay?label(agendaDate):'Tout le mois · '+events.length)
 if(agendaOnlyDay)add(sub,'button','Tout le mois','alt').onclick=()=>{agendaOnlyDay=false;draw()}
 const visible=events.filter(x=>!agendaOnlyDay||new Date(x.at).getDate()===agendaDate.getDate())
 if(!visible.length)add(list,'p','Aucun événement à afficher.')
 let next
 for(const x of visible){
 const contacts=x.prospect?[]:x.r?[x.r]:rs.filter(r=>r.email&&x.emails.some(e=>e?.toLowerCase()===r.email.toLowerCase()))
 const row=add(list,'div','','calRow')
 if(!next&&x.at>=Date.now())next=row
 add(row,'small',(x.r||x.prospect?'◆ ':'● ')+label(x.at)+(x.prospect?' · '+hour(x.at)+(x.at<Date.now()?' · En retard':''):x.r?((x.projectDate?x.projectDate<CDBDay.day(Date.now()):x.at<Date.now())?' · En retard':''):' · '+hour(x.at)+(x.end?' – '+hour(x.end):''))+(x.pending?' · À confirmer':''))
 add(row,'strong',x.title||'Rendez-vous')
 if(x.prospect)add(row,'button',prosName(x.prospect.kind,x.prospect.r),'alt').onclick=()=>prosOpen(x.prospect.kind,x.prospect.r.id)
 for(const r of contacts)add(row,'button',r.name||r.email||'Ouvrir le dossier','alt').onclick=()=>show(r)
 }
 if(next&&!agendaOnlyDay)list.scrollTop=Math.max(0,next.offsetTop-48)
 }
 draw()
 if(!connections.Cal){status.textContent='Cal.com à connecter · Relances uniquement';return}
 api('calendar',{start:+first,end:+end}).then(v=>{
 if(!root.isConnected)return
 items.push(...v.items);status.textContent=v.partial?'Liste Cal.com partielle':v.items.length+' rendez-vous Cal.com · '+items.filter(x=>(x.r||x.prospect)&&x.at>=+first&&x.at<+end).length+' relance(s)'
 draw()
 }).catch(e=>status.textContent=e.message)
}
function render(){
 $('mobileAlerts').hidden=view!==0
 dock()
 let p=$('panel');p.replaceChildren();$('tabs').replaceChildren()
 const overdue=data.filter(late).length+prosFollowItems().filter(x=>x.due<=Date.now()).length
 for(const [name,ids] of navGroups){
  const grp=add($('tabs'),'div','','navGroup');add(grp,'p',name,'navLabel')
  for(const i of ids){
   const b=add(grp,'button',tabs[i],i===view?'current':'');b.onclick=()=>go(i)
   if(i===view)b.setAttribute('aria-current','page')
   if(i===4&&overdue){add(b,'span',String(overdue),'navCount');b.setAttribute('aria-label',tabs[i]+' · '+overdue+' en retard')}
  }
 }
 $('heading').textContent=tabs[view];$('records').hidden=view!==3
 $('links').closest('section').hidden=view!==6
 if(view===6)$('links').closest('details').open=true
 let rs=data.filter(r=>r.stage!=='Test').sort((a,b)=>b.created-a.created),deals=openDeals(rs),due=rs.filter(r=>active(r)&&r.due).sort(order)
 $('summary').textContent=rs.filter(active).length+' en cours · '+rs.filter(late).length+' à relancer · '+rs.length+' dossiers hors tests'
 function group(parent,title,arr,empty='Aucun dossier'){
 let g=add(parent,'section','');add(g,'h2',title)
 if(!arr.length)add(g,'small',empty)
 arr.forEach(r=>card(g,r));return g
 }
 if(view===16)promptBrowser(p)
 if(view===6)filloutPanel(p,studioForms)
 if(view===0){studioLinks(p);add(p,'button','Mes prompts','alt').onclick=()=>go(16)}
 if(view===9)calendarPanel(p,rs)
 if(view===10)prospectionPanel(p)
 if(view===11)signaturesPanel(p)
 if(view===7)reportsPanel(p)
 if(view===8)projectPanel(p,rs)
 if(view===12)trashPanel(p)
 if(view===15)analyticsPanel(p,rs,deals)
 if(view===14)subscriptionPanel(p,rs)
 if(view===13){
 financePanel(p,rs)
 const test=add(p,'details','','memo');add(test,'summary','Simulations de facturation · TEST')
 billingPanel(test,rs)
 }
 if(view===0){
 focusStrip(p,rs,deals,due)
 prosFollowDashboard(p)
 dayHome(p,rs)
 projectDay(p,rs)
 const subscriptions=CDBRecurring.summary(rs,CDBDay.day(Date.now()))
 for(const {r,label} of subscriptions.alerts)add(p,'button',[company(r)||r.name||r.email,label].join(' · '),'card').onclick=()=>go(14)
 outlook(p,rs,deals)
 let tiles=add(p,'div','','tiles')
 for(let [name,num,i] of [['Potentiel estimé',total(deals),1],['Signé ou terminé',total(rs.filter(won)),3],['Contacts',new Set(rs.map(identity)).size,2],['Relances dues',rs.filter(late).length+prosFollowItems().filter(x=>x.due<=Date.now()).length,4]]){
 let b=add(tiles,'button',name);add(b,'strong',num);b.onclick=()=>{if(i===3){$('filter').value='Toutes';$('search').value=''}go(i)}
 }
 add(p,'small','Montants saisis par dossier, hors tests. Les montants signés ne représentent pas les encaissements.')
 let closed=rs.filter(r=>won(r)||r.stage==='Perdu'),signed=rs.filter(won)
 add(p,'p','Taux de gain sur dossiers clôturés · '+(closed.length?Math.round(signed.length*100/closed.length)+' %':'—')+'   /   Mensualités actives · '+money(subscriptions.mrr/100))
 let g=add(p,'div','','pair')
 group(g,'Prochaines relances',due.slice(0,6),'Aucune relance planifiée.')
 group(g,'Dernières demandes',rs.slice(0,6),'Crée un dossier ou attends une réponse Fillout.')
 }else if(view===1){
 add(p,'p',deals.length+' opportunités ouvertes · '+total(deals)+' · '+deals.filter(r=>r.amount==null).length+' à chiffrer')
 let lanes=add(p,'div','','lanes')
 for(let s of stages.slice(0,5)){
 let arr=deals.filter(r=>r.stage===s).sort(order),g=add(lanes,'div','','lane')
 add(g,'h3',s);add(g,'small',arr.length+' · '+total(arr));arr.forEach(r=>card(g,r))
 }
 }else if(view===2){
 let search=add(p,'input','');search.placeholder='Rechercher un contact, une société ou un téléphone';search.type='search'
 let list=add(p,'div','','pair'),contacts=new Map()
 for(let r of rs){let k=identity(r);if(!contacts.has(k))contacts.set(k,[]);contacts.get(k).push(r)}
 search.oninput=()=>{list.replaceChildren();for(let arr of contacts.values()){
 if(!arr.some(r=>[r.name,r.email,company(r),phone(r)].join(' ').toLowerCase().includes(search.value.toLowerCase())))continue
 let r=arr[0],g=add(list,'section','');add(g,'h2',r.name||company(r)||r.email||r.form);add(g,'p',[r.email,phone(r)].filter(Boolean).join(' · '))
 add(g,'small',arr.length+' dossier(s) · '+(arr.some(won)?'Client':'Contact'))
 arr.forEach(x=>card(g,x))
 }if(!list.children.length)add(list,'p','Aucun contact à afficher.')}
 search.oninput()
 }else if(view===3)list()
 else if(view===4){prosFollowDashboard(p,true);dayTasks(p,rs,true);relancesPanel(p,due,deals.filter(r=>!crmDayTask(r,Date.now())||r.due))}
 else if(view===5){
 let g=add(p,'div','','pair');group(g,'Devis à préparer',deals.filter(r=>stages.indexOf(r.stage)<2));group(g,'Contrats à préparer',deals.filter(r=>r.stage==='Devis accepté'))
 group(p,'Versions enregistrées',rs.filter(r=>r.docs?.length));if(data.some(r=>r.quoteBin?.length))group(p,'Corbeille des documents',data.filter(r=>r.quoteBin?.length))
 let sent=add(p,'section','');add(sent,'h2','Historique des envois')
 let entries=rs.flatMap(r=>r.sent.map(x=>({r,x}))).sort((a,b)=>b.x.at-a.x.at)
 if(!entries.length)add(sent,'small','Aucun document envoyé.')
 entries.forEach(({r,x})=>card(sent,r,x.kind+' · '+date(x.at)+' · '+x.to))
 }
}
const orderFR=new Intl.Collator('fr-FR',{sensitivity:'base',numeric:true})
const categories=['Conception web','Landing page','E-commerce','Refonte','Maintenance','Forfaits','Contenu IA','Business Development']
const presets={
 service:[...categories,'Audit digital','Identité visuelle','Produits numériques','Partenariat','Support','À définir ensemble'],
 source:['Site CDB Projects','Fillout','LinkedIn','Instagram','Facebook','TikTok','Pinterest','YouTube','Google','Newsletter Kit','E-mail','Téléphone','WhatsApp Business','Cal.com','Recommandation','Partenaire','Client existant','Prospection directe','Événement','Malt','Etsy','Payhip'],
 next:['Rappeler','Envoyer un e-mail','Planifier un rendez-vous','Qualifier le besoin','Demander des précisions','Préparer le devis','Envoyer le devis','Relancer le devis','Préparer le contrat','Relancer la signature','Vérifier l’acompte','Démarrer le projet','Présenter les livrables','Relancer le solde','Faire le point sur la maintenance'],
 subject:['Premier contact','Découverte du besoin','Présentation des prestations','Suivi du devis','Négociation','Signature du contrat','Démarrage du projet','Point d’avancement','Validation des livrables','Suivi du paiement','Support et maintenance','Bilan de mission'],
 task:['Brief validé','Arborescence','Maquette','Page d’accueil','Landing page','Site vitrine','Boutique en ligne','Intégration des contenus','Logo','Charte graphique','Visuels IA','Vidéo IA','Tests et corrections','Mise en ligne','Formation du client','Rapport de prospection','Bilan mensuel']
}
function menu(parent,label,key,initial=''){
 const wrap=add(parent,'div','','choice'),select=ctrl(wrap,label,'select')
 const other=add(wrap,'input','')
 other.maxLength=180;other.placeholder='Préciser…';other.setAttribute('aria-label',label+' personnalisé')
 opt(select,'Sélectionner…','')
 for(const v of presets[key])opt(select,v,v)
 opt(select,'Autre…','__custom__')
 function change(){other.hidden=select.value!=='__custom__'}
 select.onchange=()=>{change();if(!other.hidden)other.focus()}
 const apiField={get customActive(){return !other.hidden},watch(fn){select.addEventListener('change',fn);other.addEventListener('input',fn)},get value(){return other.hidden?select.value:other.value.trim()},set value(v){
 other.value='';if(v&&!presets[key].includes(v)&&![...select.options].some(o=>o.value===v))opt(select,v,v)
 select.value=v||'';change()
 }}
 apiField.value=initial
 return apiField
}
function shortcuts(parent,choices,fn){
 let box=add(parent,'div','','shortcuts')
 for(let [label,v] of choices)add(box,'button',label,'alt').onclick=()=>fn(v)
}
function quickDates(parent,input){
 shortcuts(parent,[['Demain',1],['J+3',3],['J+7',7],['J+14',14],['Effacer',0]],n=>{
 let dt=new Date();dt.setDate(dt.getDate()+n);dt.setHours(10,0,0,0)
 input.value=n?localDate(dt.getTime()).slice(0,input.type==='date'?10:16):''
 })
}
const existing=ctrl($('inputs'),'Reprendre un contact','select')
existing.onchange=()=>{
 const r=data.find(x=>x.id===existing.value)
 const values=r?{name:r.name,email:r.email,phone:phone(r),company:company(r),source:won(r)?'Client existant':r.source||r.form}:{}
 for(let k of ['name','email','phone','company','source'])inputs[k].value=values[k]||''
}
function contactsMenu(){
 const before=existing.value
 existing.replaceChildren();opt(existing,'Nouveau contact','')
 const unique=new Set()
 for(const r of data.filter(x=>x.stage!=='Test'&&x.email).sort((a,b)=>b.created-a.created)){
 if(unique.has(identity(r)))continue
 unique.add(identity(r));opt(existing,[r.name,company(r),r.email].filter(Boolean).join(' · '),r.id)
 }
 existing.value=data.some(x=>x.id===before)?before:''
}
let inputs={}
for(let [k,label] of Object.entries({name:'Nom complet *',email:'E-mail *',company:'Entreprise',phone:'Téléphone',service:'Prestation',source:'Origine du contact'})){
 if(presets[k]){inputs[k]=menu($('inputs'),label,k);continue}
 let l=add($('inputs'),'label',label);inputs[k]=add(l,'input','');inputs[k].type=({email:'email',phone:'tel'})[k]||'text';inputs[k].autocomplete=({name:'name',email:'email',phone:'tel',company:'organization'})[k];inputs[k].maxLength=k==='email'?254:180
}
inputs.qualification=criterion($('inputs'),'qualification')
function cacheNew(){writeEdit('new',formValues(inputs))}
$('inputs').addEventListener('input',cacheNew)
$('inputs').addEventListener('change',cacheNew)
$('create').onclick=()=>{contactsMenu();let saved=readEdit('new')
 if(saved)for(const [k,e] of Object.entries(inputs))e.value=saved[k]||''
 $('issue').textContent=saved?'Brouillon repris dans cet onglet.':'';$('new').showModal()}
$('closeNew').onclick=()=>$('new').close()
bind($('saveNew'),async()=>{
 try{let {id}=await api('create',Object.fromEntries(Object.entries(inputs).map(([k,e])=>[k,e.value])))
 writeEdit('new',null);$('new').close();existing.value='';Object.values(inputs).forEach(e=>e.value='');await load();show(data.find(r=>r.id===id))}
 catch(e){$('issue').textContent=e.message;say(e.message)}
})

let checking=false
async function incoming(){
 if(!document.hidden&&document.querySelector('dialog[open]')&&!$('board').hidden){
 try{await api('sessionCheck')}catch(e){if($('board').hidden)say('Session expirée. Reconnecte-toi.')}
 return
 }
 if(checking||document.hidden||$('board').hidden||document.querySelector('dialog[open]'))return
 checking=true
 try{
 const res=await fetch('/.netlify/functions/cdb-sales',{method:'POST',headers:{'Content-Type':'application/json','X-CDB':'workspace'},body:JSON.stringify({action:'incoming',known:data.map(r=>r.id)})})
 if(!res.ok){if(res.status===401){document.querySelectorAll('dialog[open]').forEach(d=>d.close());$('auth').hidden=false;$('board').hidden=true;$('exit').hidden=true;say('Session expirée. Reconnecte-toi.')};return}
 let batch=(await res.json()).rows.filter(x=>!data.some(r=>r.id===x.id))
 if(!batch.length)return
 data.unshift(...batch)
 if(view===3)list()
 else if(![2,7,10,16].includes(view)&&!document.querySelector('dialog[open]'))render()
 say(batch.length===1?'Nouveau dossier reçu · '+batch[0].form:batch.length+' nouveaux dossiers reçus')
 }catch{}finally{checking=false}
}
setInterval(incoming,30000)
document.addEventListener('visibilitychange',incoming)
let studioForms=[]
let apolloReady=false
async function load(){
 let result=await api('list');testKeyReady=!!result.billingReady;connections=Object.fromEntries(connectionKeys.map(key=>[key,!!result.services?.[key]]));apolloReady=!!result.apolloReady;data=result.rows.filter(r=>!r.deleted);for(const [id,x] of pending)if(!Object.keys(x.changes).length)pending.delete(id)
 $('auth').hidden=true;$('board').hidden=false;$('exit').hidden=false
 $('summary').textContent=data.filter(active).length+' en cours · '+data.filter(late).length+' à relancer · '+data.length+' au total'
 $('links').replaceChildren()
 studioForms=result.forms
 result.forms.forEach(({name,slug},i)=>{
 let p=add($('links'),'p',''),a=add(p,'a',name+' ↗');a.href='/'+slug;a.target='_blank';a.rel='noopener'

 })
 try{await prosLoad()}catch(e){prosState.loaded=false;prosState.error='Suivi de prospection indisponible : '+e.message;prosState.contacts=[];prosState.accounts=[]}
 render();let row=data.find(r=>r.id===selected);if(row)detail(row)
}
const leadSel=new Set()
// Actions d'un dossier depuis la liste : menu ⋯ / clic droit, swipe gauche (gestion), swipe droite (rapide).
function leadActs(r){
 const one=a=>a==='open'?[CDBData.LABELS.open,()=>show(r)]
  :a==='edit'?[CDBData.LABELS.edit,()=>{show(r);requestAnimationFrame(()=>$('dmEditAnchor')?.scrollIntoView({behavior:'smooth',block:'start'}))}]
  :a==='duplicate'?[CDBData.LABELS.duplicate,()=>dmDuplicateLead(r),'primary']
  :[CDBData.LABELS[a],()=>dmAct(a,[dmLead(r)],()=>load()),a==='trash'||a==='purge'?'trash':'alt']
 const sw=CDBData.swipeActions('lead',r)
 return {menu:CDBData.leadActions(r).map(one),start:sw.start.map(one),end:sw.end.map(one)}
}
const leadList=CDBUI.list({root:$('items'),bar:$('bulk'),label:'Dossier',selection:leadSel,
 open:id=>{const r=data.find(x=>x.id===id);if(!r)return;selected=r.id;history.replaceState(null,'','#'+r.id);list();detail(r)},
 actions:id=>{const r=data.find(x=>x.id===id);return r?leadActs(r):{}},
 // Sélection explicite : uniquement la liste affichée, jamais d'autres filtres ou pages.
 bulk:(ids,ui)=>{
  const chosen=data.filter(r=>ids.includes(r.id)),run=op=>()=>dmAct(op,chosen.map(dmLead),()=>load())
  if(chosen.some(r=>!r.archived))ui.button('Archiver',run('archive'))
  if(chosen.some(r=>r.archived))ui.button('Désarchiver',run('unarchive'))
  ui.button('Supprimer',run('trash'),'trash')
 }})
function list(){
 const q=$('search').value.toLowerCase(),f=$('filter').value,scope=$('scope').value
 const rows=data.filter(r=>CDBData.inScope(r,scope)&&(!$('qualFilter').value||$('qualFilter').value===r.priority)&&(f==='Toutes'||(f==='Tests'?r.stage==='Test':f==='À relancer'?late(r):!['Terminé','Perdu','Test'].includes(r.stage)))&&[r.name,r.email,company(r),service(r),phone(r),r.source,r.notes,r.form,r.priority,r.stage,...r.answers.flat()].join(' ').toLowerCase().includes(q)).sort((a,b)=>(a.due||Infinity)-(b.due||Infinity)||b.created-a.created)
 $('items').replaceChildren();leadList.reset()
 add($('items'),'small',rows.length+' dossier'+(rows.length>1?'s':'')+' · appui long ou clic droit pour sélectionner','gHint')
 if(!rows.length){
  const e=add($('items'),'div','','gEmpty')
  const filtered=q||$('qualFilter').value||scope!=='Actifs'||f!=='En cours'
  add(e,'strong',filtered?'Aucun résultat':'Aucun dossier en cours')
  add(e,'p',filtered?'Aucun dossier ne correspond à cette recherche ou à ces filtres.':'Les demandes Fillout arrivent ici automatiquement. Tu peux aussi créer un dossier manuellement.')
  if(filtered)add(e,'button','Réinitialiser les filtres','alt').onclick=()=>{$('search').value='';$('qualFilter').value='';$('scope').value='Actifs';$('filter').value='En cours';list()}
  else add(e,'button','＋ Nouveau dossier').onclick=()=>$('create').click()
 }
 for(const r of rows){
  const b=leadList.row($('items'),r.id,r.name||r.email||r.form)
  if(selected===r.id)b.closest('.gRow').classList.add('current')
  const top=add(b,'span','','gLine');add(top,'b',r.name||r.email||r.form);add(top,'span',r.stage,'badge '+stageTone(r))
  add(b,'small',[company(r),service(r)||r.form,r.amount==null?'':money(r.amount)].filter(Boolean).join(' · ')||rank(r))
  add(b,'small',(r.due?(late(r)?'En retard · ':'')+(r.next||'Relance')+' · '+date(r.due):'Sans échéance')+(r.archived?' · Archivé':''),late(r)?'late':'')
 }
 leadList.done()
}
// Tonalité sémantique d'une étape : toujours accompagnée de son libellé (jamais la couleur seule).
function stageTone(r){return r.archived?'muted':won(r)?'ok':r.stage==='Perdu'?'danger':['Devis envoyé','Devis accepté','Contrat envoyé'].includes(r.stage)?'info':r.stage==='Test'?'muted':''}
$('qualFilter').onchange=list;criteria.qualification[1].forEach(v=>opt($('qualFilter'),v,v))
$('filter').onchange=list;$('search').oninput=list;$('scope').onchange=list
const connectionKeys=['Cal','Apollo','SignWell','OpenAI']
let connections={},autoBrief=false
const briefed=new Set()
function strategyGoalsPanel(p,today){
 const box=add(p,'section','','memo');add(box,'h2','Objectifs stratégiques · business plan')
 add(box,'p','Prévisions modifiables, distinctes des signatures du CRM. Ne compte que les activités CDB Projects, hors tests et revenus externes à CDB.')
 const status=add(box,'small','Chargement du plan…'),body=add(box,'div','')
 api('strategyGoals').then(initial=>{
  if(!box.isConnected)return
  let saved=initial,selected=String(Math.max(2027,Number(today.slice(0,4)))),dirty=false
  status.textContent='Référence : scénario central · objectifs hypothétiques, non acquis.'
  const periods=add(body,'div','','pair'),year=ctrl(periods,'Année','select'),span=ctrl(periods,'Période','select')
  const option=(el,name,value)=>{const o=add(el,'option',name);o.value=value}
  for(let y=2027;y<=2035;y++)option(year,String(y),String(y))
  if(![...year.options].some(o=>o.value===selected))selected='2027'
  year.value=selected
  option(span,'Année complète','');for(let q=1;q<=4;q++)option(span,'Trimestre '+q,'-Q'+q)
  for(let m=1;m<=12;m++){const name=new Intl.DateTimeFormat('fr-FR',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2027,m-1,1)));option(span,name,'-'+String(m).padStart(2,'0'))}
  const overview=add(body,'div',''),form=add(body,'div','')
  const labels=['Commandes numériques payantes','Projets clients','Chiffre d’affaires HT','Encaissements clients hors TVA']
  const format=(n,i)=>i<2?String(n):money(n/100)
  const empty=()=>[null,null,null,null]
  let chartMetric=2,chartScope='years'
  function chart(parent){
   const panel=add(parent,'div','','strategy-chart');add(panel,'h3','Évolution des objectifs et du réalisé')
   const controls=add(panel,'div','','pair'),metric=ctrl(controls,'Indicateur','select'),scope=ctrl(controls,'Vue graphique','select')
   labels.forEach((label,i)=>option(metric,label,String(i)));metric.value=String(chartMetric)
   option(scope,'Trimestres de l’année','quarters');option(scope,'Mois de l’année','months');option(scope,'Années du business plan','years');scope.value=chartScope
   const plot=add(panel,'div','','strategy-plot')
   function draw(){
    chartMetric=Number(metric.value);chartScope=scope.value;plot.replaceChildren()
    const i=chartMetric,y=year.value
    let keys=chartScope==='years'?Array.from({length:Math.max(4,Number(y)-2026)},(_,n)=>[String(2027+n),String(2027+n)]):chartScope==='months'?Array.from({length:12},(_,n)=>[y+'-'+String(n+1).padStart(2,'0'),new Intl.DateTimeFormat('fr-FR',{month:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2027,n,1)))]):Array.from({length:4},(_,n)=>[y+'-Q'+(n+1),'T'+(n+1)])
    const rows=keys.map(([key,label])=>({label,t:saved.periods[key]?.targets[i]??null,a:saved.periods[key]?.actual[i]??null}))
    const finite=v=>Number.isFinite(v),max=Math.max(1,...rows.flatMap(r=>[r.t,r.a]).filter(finite))
    if(!rows.some(r=>finite(r.t)||finite(r.a)))add(plot,'p','Aucune donnée enregistrée pour cette vue.')
    const legend=add(plot,'div','','strategy-legend');add(legend,'span','Objectif','strategy-key target');add(legend,'span','Réalisé vérifié','strategy-key actual')
    for(const row of rows){
     const group=add(plot,'div','','strategy-chart-row');add(group,'strong',row.label,'strategy-chart-label')
     const bars=add(group,'div','','strategy-chart-bars')
     for(const [kind,v,label] of [['target',row.t,'Objectif'],['actual',row.a,'Réalisé vérifié']]){
      const line=add(bars,'div','','strategy-chart-line'),track=add(line,'div','','strategy-chart-track');track.setAttribute('aria-hidden','true')
      const fill=add(track,'div','','strategy-chart-fill '+kind);fill.style.width=(finite(v)?Math.max(0,Math.min(100,v/max*100)):0)+'%'
      add(line,'span',finite(v)?format(v,i):'—','strategy-chart-value').setAttribute('aria-label',row.label+' · '+label+' : '+(finite(v)?format(v,i):'non renseigné'))
     }
    }
    if(rows.some(r=>r.a<0))add(plot,'small','Les réalisations négatives sont indiquées par leur montant ; elles ne génèrent pas de barre positive.')
    add(plot,'small','Graphique des valeurs enregistrées. Les tirets indiquent des valeurs non renseignées ; les périodes ne sont pas cumulées automatiquement.')
   }
   metric.onchange=scope.onchange=draw;draw()
  }
  function show(){
   dirty=false;overview.replaceChildren();form.replaceChildren()
   const annual=saved.periods[year.value]?.targets||empty()
   add(overview,'small',annual[2]===null?'Aucun objectif annuel renseigné.':'Repère annuel : '+format(annual[2],2)+' HT · moyenne indicative '+money(annual[2]/1200)+' HT/mois.')
   const data=saved.periods[selected]||{targets:empty(),actual:empty()},fields=[]
   add(form,'p','Réalisé : renseigne uniquement des totaux consolidés et vérifiés (site, marketplaces et prestations), sans doublons. Chaque période se renseigne séparément ; les totaux annuels ne sont pas additionnés automatiquement.')
   const cards=add(form,'div','','strategy-cards')
   for(let i=0;i<labels.length;i++){
    const card=add(cards,'div','','memo strategy-card');add(card,'h3',labels[i])
    const visual=add(card,'div','','strategy-visual'),ring=add(visual,'div','','strategy-ring');ring.setAttribute('aria-hidden','true')
    const center=add(ring,'strong','—','strategy-percent'),indicators=add(visual,'div','','strategy-values')
    const realized=add(indicators,'strong','—'),realizedLabel=add(indicators,'small','Réalisé vérifié'),targetValue=add(indicators,'span','Objectif : —','strategy-target')
    const grid=add(card,'div','','pair'),target=ctrl(grid,'Objectif'+(i>=2?' (€)':''),'input',data.targets[i]===null?'':data.targets[i]/(i>=2?100:1)),actual=ctrl(grid,'Réalisé vérifié'+(i>=2?' (€)':''),'input',data.actual[i]===null?'':data.actual[i]/(i>=2?100:1))
    for(const el of [target,actual]){el.type='number';el.step=i<2?'1':'0.01';el.max=i<2?'10000000':'100000000';el.min=el===actual&&i>=2?'-100000000':'0'}
    const summary=add(card,'p','','strategy-summary');fields.push({target,actual})
    const update=()=>{
     const t=target.value===''?null:Math.round(target.valueAsNumber*(i<2?1:100)),a=actual.value===''?null:Math.round(actual.valueAsNumber*(i<2?1:100))
     const known=Number.isFinite(t)&&Number.isFinite(a),ratio=known&&t>0?a/t*100:null
     center.textContent=ratio===null?'—':Math.round(ratio).toLocaleString('fr-FR')+' %'
     ring.style.setProperty('--progress',ratio===null?'0%':Math.max(0,Math.min(100,ratio))+'%')
     ring.classList.toggle('unknown',ratio===null)
     realized.textContent=Number.isFinite(a)?format(a,i):'—'
     realizedLabel.textContent=Number.isFinite(a)?'Réalisé vérifié':'Réalisé non renseigné'
     targetValue.textContent='Objectif : '+(Number.isFinite(t)?format(t,i):'—')
     summary.textContent=ratio!==null?Math.round(ratio).toLocaleString('fr-FR')+' % atteint · reste '+format(Math.max(0,t-a),i):!Number.isFinite(a)?'Progression non calculée : aucun réalisé vérifié.':!Number.isFinite(t)?'Progression non calculée : aucun objectif renseigné.':'Progression non calculée : objectif nul.'
    }
    target.oninput=actual.oninput=()=>{dirty=true;update()};update()
   }
   chart(form)
   add(form,'small','Encaissements : montants clients effectivement reçus, hors TVA et remboursements déduits, avant charges ; les objectifs peuvent différer du CA. Ils ne représentent ni le solde bancaire ni le bénéfice.')
   const actions=add(form,'div','','pair'),cancel=add(actions,'button','Annuler les modifications','alt'),save=add(actions,'button','Enregistrer la période')
   cancel.onclick=show
   bind(save,async()=>{
    const read=(k)=>fields.map((f,i)=>f[k].value===''?null:Math.round(f[k].valueAsNumber*(i<2?1:100)))
    if(!fields.every(f=>f.target.reportValidity()&&f.actual.reportValidity()))return
    const period=selected;year.disabled=span.disabled=cancel.disabled=true
    try{saved=await api('saveStrategyGoals',{period,targets:read('target'),actual:read('actual'),revision:saved.revision});if(box.isConnected){show();say('Objectifs et résultats enregistrés.')}}finally{year.disabled=span.disabled=cancel.disabled=false}
   })
  }
  function change(){
   if(dirty){year.value=selected.slice(0,4);span.value=selected.slice(4);say('Enregistre ou annule les modifications avant de changer de période.');return}
   selected=year.value+span.value;show()
  }
  year.onchange=span.onchange=change;show()
 }).catch(e=>{status.textContent=e.message})
}

function analyticsPanel(p,rs,deals){
 const today=CDBDay.day(Date.now()),month=today.slice(0,7),year=today.slice(0,4)
 const ids=new Set(deals.map(r=>r.id))
 const rows=rs.map(r=>({...r,deal:ids.has(r.id),origin:r.source||r.form,offer:service(r)}))
 strategyGoalsPanel(p,today)
 const filter=add(p,'div','','pair'),from=ctrl(filter,'Du','input',month+'-01'),to=ctrl(filter,'Au','input',today)
 from.type=to.type='date'
 shortcuts(p,[['Mois en cours',month+'-01'],['Année en cours',year+'-01-01'],['Tout l’historique','']],start=>{from.value=start;to.value=today;draw()})
 const result=add(p,'section','','analytics')
 function draw(){
  result.replaceChildren()
  const a=from.value||'0001-01-01',b=to.value||today
  if(a>b){add(result,'p','La date de début doit précéder la fin.');return}
  const x=CDBAnalytics.analyze(rows,a,b,today)
  const amount=n=>money(n/100)
  const rate=(w,n)=>n?Math.round(w*100/n)+' %':'—'
  function drill(box,label,list){
   const el=add(box,'details','','memo')
   add(el,'summary',label)
   for(const r of list)card(el,rs.find(y=>y.id===r.id),r.stage)
   if(!list.length)add(el,'small','Aucun dossier.')
  }
  add(result,'h2','Résultats sur la période')
  const grid=add(result,'div','','pair')
  for(const [name,value,hint] of [
   ['Signé HT',amount(x.total),x.priced.length+' montants connus sur '+x.signed.length+' ventes'],
   ['Encaissements datés',x.paid.length?amount(x.received):'—',x.paid.length+' mouvements confirmés, remboursements déduits'],
   ['Taux de gain',rate(x.signed.length,x.closed.length),x.signed.length+' gagnés sur '+x.closed.length+' dossiers clos'],
   ['Panier moyen HT',x.average==null?'—':amount(x.average),'Ventes avec montant connu'],
   ['Cycle moyen',x.cycle==null?'—':x.cycle.toLocaleString('fr-FR',{maximumFractionDigits:1})+' j',x.cycles+' ventes datées depuis la création']
  ]){
   const cell=add(grid,'div','','memo')
   add(cell,'small',name);add(cell,'h2',value);add(cell,'small',hint)
  }
  add(result,'small','Clôtures selon le statut actuel et la date enregistrée. Montants ponctuels actuels, hors récurrence future. Tests exclus. Les dossiers archivés comptent dans les résultats historiques.')
  if(x.unknown.length)drill(result,x.unknown.length+' clôtures sans date, exclues des résultats',x.unknown)
  if(x.undated.length)add(result,'p','Hors période · '+amount(x.undated.reduce((n,t)=>n+t.cents,0))+' de règlements sans date, non inclus ci-dessus.')
  function chart(title,groups,loss=false){
   const g=add(result,'section','');add(g,'h3',title)
   const n=groups.reduce((s,v)=>s+v.items.length,0)
   if(!n)add(g,'small','Aucun dossier pour cette période.')
   for(const {label,items,wins} of groups){
    const value=loss?items.length:wins,max=loss?n:items.length
    const details=add(g,'details','','statBar'),summary=add(details,'summary','')
    add(summary,'span',label+' · '+value+'/'+max+' · '+rate(value,max))
    const bar=add(summary,'progress','');bar.max=max;bar.value=value;bar.setAttribute('aria-label',label)
    details.ontoggle=()=>{
     if(details.open&&details.children.length===1)for(const r of items)card(details,rs.find(y=>y.id===r.id),r.stage)
    }
   }
  }
  chart('Taux de gain par prestation',x.groups('offer'))
  chart('Taux de gain par origine',x.groups('origin'))
  chart('Motifs de perte',x.groups('lossReason',x.closed.filter(r=>r.stage==='Perdu')),true)
 }
 from.onchange=to.onchange=draw;draw()
 const current=CDBAnalytics.analyze(rows,year+'-01-01',today,today)
 add(p,'h2','Opportunités ouvertes aujourd’hui')
 add(p,'strong',money(current.potential/100)+' HT de potentiel · '+current.open.length+' dossiers')
 add(p,'p','Prévisions cumulées à partir d’aujourd’hui, selon la signature prévue et les probabilités indicatives du CRM.')
 add(p,'small',Object.entries(CDBAnalytics.weights).map(([k,v])=>k+' '+v+' %').join(' · '))
 for(const f of current.forecast){
  const box=add(p,'details','','memo')
  add(box,'summary',f.days+' jours · '+money(f.weighted/100)+' pondérés sur '+money(f.raw/100)+' HT')
  for(const r of f.list)card(box,rs.find(y=>y.id===r.id),targetLabel(r.expectedClose)+' · '+r.stage)
  if(!f.list.length)add(box,'small','Aucune signature chiffrée prévue sur cet horizon.')
 }
 const missing=current.open.filter(r=>!r.expectedClose||r.expectedClose<today||r.amount==null)
 if(missing.length){
  const el=add(p,'details','','memo')
  add(el,'summary',missing.length+' opportunités à dater, actualiser ou chiffrer')
  for(const r of missing)card(el,rs.find(y=>y.id===r.id),r.stage)
 }
 const box=add(p,'section','');add(box,'h2','Objectifs de signatures HT')
 const state=add(box,'small','Chargement des objectifs…')
 api('salesGoals').then(({goals,revision})=>{
  if(!box.isConnected)return
  state.textContent='Mois et année en cours · efface un montant pour retirer son objectif.'
  const inputs={}
  for(const [key,label,actual] of [[month,'Mensuel',CDBAnalytics.analyze(rows,month+'-01',today,today).total],[year,'Annuel',current.total]]){
   const el=inputs[key]=ctrl(box,label+' (€)','input',goals[key]?goals[key]/100:'')
   el.type='number';el.step='0.01';el.min='0.01'
   const hint=add(box,'p',''),bar=add(box,'progress','');bar.setAttribute('aria-label',label)
   el.oninput=()=>{
    const target=Math.round(el.valueAsNumber*100)
    bar.hidden=!(target>0);bar.max=target>0?target:1;bar.value=actual
    hint.textContent=money(actual/100)+' signés'+(target>0?' · '+Math.round(actual*100/target)+' % · reste '+money(Math.max(0,target-actual)/100):'')
   };el.oninput()
  }
  bind(add(box,'button','Enregistrer les objectifs'),async()=>{
   const next={...goals}
   for(const [k,v] of Object.entries(inputs)){
    if(!v.reportValidity())return
    if(v.value)next[k]=Math.round(v.valueAsNumber*100);else delete next[k]
   }
   await api('saveGoals',{goals:next,revision})
   if(box.isConnected){render();say('Objectifs enregistrés.')}
  })
 }).catch(e=>state.textContent=e.message)
}

function outlook(p,rs,deals){
 const d=add(p,'details','','enrich')
 const weights=CDBAnalytics.weights
 const forecast=deals.reduce((s,r)=>s+(Number(r.amount)||0)*(weights[r.stage]||0)/100,0)
 const closed=rs.filter(r=>won(r)||r.stage==='Perdu'),signed=closed.filter(won)
 add(d,'summary','Prévision pondérée · '+money(forecast)+' HT')
 add(d,'p','Opportunités ouvertes uniquement, sans échéance de vente. Pondérations indicatives par étape, hors récurrence future. Les montants manquants comptent pour zéro.')
 for(const [stage,w] of Object.entries(weights)){
 const group=deals.filter(r=>r.stage===stage)
 add(d,'p',stage+' · '+group.length+' dossiers · '+total(group)+' × '+w+' % = '+money(group.reduce((s,r)=>s+Number(r.amount||0),0)*w/100))
 }
 add(d,'strong',closed.length?'Taux de gain sur dossiers clos · '+Math.round(100*signed.length/closed.length)+' % ('+signed.length+'/'+closed.length+')':'Aucun dossier clos')
 add(d,'p','Signé ou terminé · '+total(signed)+' HT. Les encaissements sont suivis séparément.')
 const box=add(p,'details','','enrich');add(box,'summary','Connexions · '+connectionKeys.filter(key=>connections[key]).length+' sur '+connectionKeys.length+' configurées')
 const setup={Cal:'CAL_API_KEY · lecture des réservations',SignWell:'SIGNWELL_API_KEY',OpenAI:'OPENAI_API_KEY',Apollo:'APOLLO_API_KEY'}
 // Cartes d'intégration : « Configuré » = accès renseignés sur le serveur, sans prétendre à une connexion vérifiée.
 const about={Cal:'Lecture des rendez-vous réservés.',SignWell:'Signature électronique des devis et contrats.',OpenAI:'Préparation des rendez-vous, uniquement sur demande (facturable).',Apollo:'Synchronisation en lecture seule des prospects et entreprises.'}
 const grid=add(box,'div','','integrations')
 for(const key of [...connectionKeys].sort()){
  const card=add(grid,'div','','integration'),head=add(card,'span','','gLine');add(head,'b',key);add(head,'span',connections[key]?'Configuré':'À configurer','badge '+(connections[key]?'ok':'muted'))
  add(card,'small',about[key]||'')
  if(!connections[key]){const t=add(card,'details','');add(t,'summary','Configuration technique');add(t,'small','Variables d’environnement Netlify : '+setup[key])}
 }
 add(box,'small','« Configuré » indique que les accès sont renseignés sur le serveur. La connexion est vérifiée à la première utilisation.')
 if(connections.OpenAI&&connections.Cal){
 const opt=ctrl(box,'Préparer automatiquement les rendez-vous à l’ouverture des échanges dans cet onglet')
 opt.type='checkbox';opt.checked=autoBrief
 opt.onchange=()=>{autoBrief=opt.checked&&confirm('Pour chaque rendez-vous à venir consulté dans cet onglet, transmettre à OpenAI la prestation, le montant, l’étape, la prochaine action et des extraits des trois derniers comptes rendus potentiellement identifiants ? Un appel facturable par dossier et créneau jusqu’au rechargement.');opt.checked=autoBrief}
 }
}
function meeting(root,r){
 const box=add(root,'details','','enrich')
 add(box,'summary','Échanges et préparation du rendez-vous')
 const ask=(action,params)=>api(action,{id:r.id,revision:r.revision||0,...params})
 const ok=r.stage!=='Test'&&r.email
 let prepare=null

 const section=add(box,'div','','firm')
 add(section,'strong','Cal.com · rendez-vous à venir, passés et annulés')
 if(!connections.Cal||!ok){
  add(section,'p',!connections.Cal?'Connexion à configurer':'Dossier réel avec e-mail requis')
 }else{
  const button=add(section,'button','Actualiser','alt'),output=add(section,'div')
  bind(button,async()=>{
   const {items}=await ask('channel',{channel:'Cal'})
   output.replaceChildren()
   const next=items.filter(x=>x.status==='À venir'&&x.at>Date.now()).sort((a,b)=>a.at-b.at)[0]
   if(next&&prepare&&autoBrief&&box.isConnected&&!briefed.has(r.id+next.at)){briefed.add(r.id+next.at);await prepare()}
   add(output,'small',date(Date.now())+' · '+items.length+' résultat(s) pour cet e-mail')
   for(const x of items){const line=add(output,'details');add(line,'summary',date(x.at)+' · '+x.status+' · '+x.subject);if(x.summary)add(line,'p',x.summary)}
  })
  box.addEventListener('toggle',()=>{if(box.open)button.click()},{once:true})
 }
 add(box,'h3','E-mails · suivi manuel')
 add(box,'p','La messagerie professionnelle est gérée dans Apple Mail (iCloud+), sans accès à la boîte personnelle depuis le CRM. Pour consigner un échange, choisis E-mail dans Type d’activité, ajoute le résumé au journal et enregistre le suivi.')
 add(box,'h3','Préparation du rendez-vous')
 add(box,'p',[service(r)||r.form,r.stage,r.amount!=null?money(r.amount)+' HT':'Budget à préciser'].join(' · '))
 const last=r.reports?.[0]
 if(last)add(box,'p','Dernier échange · '+date(last.when)+' · '+last.subject+' — '+(last.decisions||last.body||'').slice(0,420))
 add(box,'p','Prochaine action · '+(r.next||last?.next||'Confirmer le besoin, le budget et la date cible.'))
 if(connections.OpenAI&&ok){
 const result=add(box,'pre')
 prepare=async()=>{result.textContent=(await ask('briefAI',{confirm:true})).brief}
 bind(add(box,'button','Préparer avec l’IA'),async()=>{
 if(!confirm('Transmettre à OpenAI la prestation, le montant, l’étape, la prochaine action et des extraits des trois derniers comptes rendus ? Les notes peuvent identifier le client. Appel API potentiellement facturé.'))return
 await prepare()
 })
 }else add(box,'small',connections.OpenAI?'IA réservée aux dossiers réels avec e-mail':'Synthèse locale · OpenAI à configurer pour les suggestions IA')
}
function signatureUI(block,d,r){
 if(!connections.SignWell){add(block,'small','Signature électronique · SignWell à configurer');return}
 // Circuit unique : préparation, quota et suivi dans l'onglet Signatures (dossier et document présélectionnés).
 if(r.stage==='Devis accepté')add(block,'button','Préparer la signature','alt').onclick=()=>signOpen(r.id,d.ref)
 add(block,'button','Suivi dans l’onglet Signatures','alt').onclick=()=>signOpen(r.id)
}
function enrichPanel(root,r){
 const box=add(root,'details','','enrich'),title=add(box,'summary','Enrichissement professionnel'+(r.registry?' · '+r.registry.name:r.suggestions?.length?' · À vérifier':''))
 function link(p,label,url){const a=add(p,'a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer'}
 const q=ctrl(box,'Entreprise française ou SIREN','input',company(r))
 const bar=add(box,'div','','flex'),results=add(box,'div'),saved=add(box,'div')
 function card(p,x,source,linked=false){
 const d=add(p,'div','','firm')
 add(d,'strong',x.name||x.employer||'Profil')
 add(d,'p',[x.title,x.employer,x.industry,x.domain,x.headcount&&x.headcount+' salariés estimés',x.city,x.country,x.address,x.siren&&'SIREN '+x.siren,x.siret&&'SIRET '+x.siret,x.activity&&'APE '+x.activity].filter(Boolean).join(' · '))
 if(source==='registry')prosRegistryBadge(d,x,r.company)
 if(x.siren)link(d,'Annuaire des entreprises ↗','https://annuaire-entreprises.data.gouv.fr/entreprise/'+encodeURIComponent(x.siren))
 if(/^https:\/\/([a-z]+\.)?linkedin\.com\/in\//i.test(x.linkedin))link(d,'Profil LinkedIn ↗',x.linkedin)
 add(d,'small',(source==='registry'?'Annuaire':'Apollo')+' · '+date(x.at))
 bind(add(d,'button',linked?'Dissocier':r[source]?'Remplacer les informations associées':'Associer au dossier','alt'),async()=>{
 if((linked||r[source])&&!confirm(linked?'Dissocier ces données du dossier ?':'Remplacer les données de cette source ?'))return
 await api('saveEnrichment',{id:r.id,revision:r.revision||0,source,item:linked?null:x})
 await load();const panel=document.querySelector('#detail .enrich');if(panel)panel.open=true;say('Dossier mis à jour.')
 })
 }
 function show(items,source){results.replaceChildren();if(!items.length)add(results,'p','Aucun résultat.');for(const x of items)card(results,x,source)}
 bind(add(bar,'button','Rechercher en France'),async()=>show((await api('lookupCompany',{q:q.value.trim(),id:r.id})).items,'registry'))
 const li=add(bar,'a','Recherche LinkedIn ↗');li.target='_blank';li.rel='noopener noreferrer'
 q.oninput=()=>{li.href='https://www.linkedin.com/search/results/people/?keywords='+encodeURIComponent([r.name,q.value].filter(Boolean).join(' '))};q.oninput()
 if(apolloReady&&r.email&&r.stage!=='Test'&&prosRegistryState(r.registry,r.company)!=='blocked')bind(add(bar,'button','Consulter Apollo','alt'),async()=>{
 if(confirm('Transmettre '+r.email+' à Apollo pour cette recherche ? Des crédits peuvent être débités selon ton forfait.'))show((await api('apolloPreview',{id:r.id,revision:r.revision||0,confirm:true})).items,'apollo')
 })
 else add(box,'small',prosRegistryState(r.registry,r.company)==='blocked'?'Apollo désactivé : ne pas contacter.':apolloReady?'Apollo nécessite un dossier réel avec e-mail.':'Apollo non configuré sur le serveur.')
 if(r.suggestions?.length&&!r.registry)show(r.suggestions,'registry')
 for(const k of ['registry','apollo'])if(r[k])card(saved,r[k],k,true)
}
function cycleBox(root,r){
 const c=globalThis.CDBCycle?.phase(r);if(!c)return
 const box=add(root,'section','','cycle'),head=add(box,'div','','spread')
 add(head,'strong',c.label);add(head,'span',c.index<0?'Hors cycle':'Étape '+(c.index+1)+' / '+CDBCycle.STEPS.length,'badge')
 if(c.index>=0){
  const bar=add(box,'ol','','cycleSteps');bar.setAttribute('aria-label','Cycle commercial')
  CDBCycle.STEPS.forEach((s,i)=>{const li=add(bar,'li','',i<c.index?'done':i===c.index?'current':'');li.title=s;if(i===c.index)li.setAttribute('aria-current','step');add(li,'span',s,'srOnly')})
 }
 const next=add(box,'p','','cycleNext');add(next,'b','Prochaine action recommandée · ');next.append(c.next)
 if(c.note||r.due){const n=add(box,'p','','cycleNext');add(n,'b','Ta note · ');n.append([c.note||'Échéance',r.due?date(r.due):''].filter(Boolean).join(' · '))}
 if(r.signature)add(box,'small','SignWell · '+r.signature.status+(r.signature.mode==='test'?' (test)':'')+(r.signature.archived?' · PDF signé archivé, disponible dans l’onglet Signatures':''))
 const events=CDBCycle.timeline(r)
 if(events.length){const t=add(box,'details','');add(t,'summary','Chronologie commerciale · '+events.length);const ul=add(t,'ul','','cycleTimeline');for(const e of events){const li=add(ul,'li');add(li,'small',date(e.at));add(li,'span',' '+e.text)}}
}
function pdfModal(title,load){
 const modal=add(document.body,'dialog','','docPreview')
 modal.setAttribute('aria-label','Aperçu '+title)
 const top=add(modal,'div','','spread')
 add(top,'strong',title)
 add(top,'button','Fermer','alt').onclick=()=>modal.close()
 const state=add(modal,'p','Chargement du PDF…')
 state.setAttribute('role','status')
 let url
 modal.onclose=()=>{modal.remove();if(url)URL.revokeObjectURL(url)}
 modal.showModal()
 ;(async()=>{try{
  const pdf=await load()
  if(!modal.open)return
  const bytes=Uint8Array.from(atob(pdf),c=>c.charCodeAt(0))
  if(String.fromCharCode(...bytes.slice(0,5))!=='%PDF-')throw Error('Document PDF indisponible.')
  url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}))
  state.textContent=''
  const full=add(state,'a','Ouvrir en plein écran ↗')
  full.href=url;full.target='_blank';full.rel='noopener noreferrer'
  const frame=add(modal,'iframe','')
  frame.title='Aperçu '+title;frame.src=url+'#view=FitH'
 }catch(err){state.textContent=err.message||'Aperçu indisponible.'}})()
}
function detail(r){
 const root=$('detail');root.replaceChildren()
 $('records').classList.add('focused')
 add(root,'button','← Tous les dossiers','alt backList').onclick=()=>{selected='';history.replaceState(null,'',location.pathname);go(3)}
 if(view===3&&matchMedia('(max-width:750px)').matches)window.scrollTo(0,0)
 const top=add(root,'div','','spread');add(top,'span',rank(r),'badge')
 dmLeadMenu(top,r,{onEdit:()=>$('dmEditAnchor')?.scrollIntoView({behavior:'smooth',block:'start'})})
 if(r.archived)add(root,'p','Dossier archivé le '+date(r.archived.at)+' · consultable, exclu des vues actives, des prévisions et des relances automatiques.','dmWarn')
 add(root,'h2',r.name||r.form);add(root,'p',r.email);add(root,'small',r.form+' · '+date(r.created))
 const contactLinks={...r,phone:phone(r),website:r.answers.find(([k])=>k==='Site internet')?.[1]||r.apollo?.website,linkedin:r.answers.find(([k])=>k==='LinkedIn')?.[1]||r.apollo?.linkedin}
 for(const f of CDBProspect.SOCIAL_FIELDS)contactLinks[f]=r.answers.find(([k])=>k===CDBProspect.LABELS[f])?.[1]
 // Les profils liés restent la source de vérité si le prospect a été modifié après conversion.
 const linkedContact=prosState.contacts.find(p=>p.leadId===r.id)
 if(linkedContact)for(const f of ['website','linkedin',...CDBProspect.SOCIAL_FIELDS])contactLinks[f]=linkedContact[f]
 prosQuickLinks(root,contactLinks,{blocked:r.stage==='Test'||r.interest==='Aucun'||prosRegistryState(linkedContact?.registry,linkedContact?.company)==='blocked'})

 cycleBox(root,r)
 prosFollowInDossier(root,r)
 if(CDBDay.allowed(r)&&(CDBDay.prospect(r)||won(r)))add(root,'button','Préparer un message','alt').onclick=()=>draftEditor(r,messageKind(r))
 enrichPanel(root,r)
 signatureSection(root,r)
 meeting(root,r)
 let memo=add(root,'div','','memo');reportEditor(memo,r)
 let historyBox=add(memo,'details','');add(historyBox,'summary','Comptes rendus · '+(r.reports?.length||0))
 for(let x of r.reports||[])reportCard(historyBox,r,x,false)
 let d=add(root,'details','');add(d,'summary','Réponses complètes');for(const [k,v] of r.answers){add(d,'b',k);add(d,'pre',v)}
 const field=(tag,label)=>{let l=add(root,'label',label),input=add(root,tag,'');input.setAttribute('aria-label',label);return input}
 const extra={}
 add(root,'span','').id='dmEditAnchor'
 for(let [key,label,value] of [['company','Entreprise',company(r)],['phone','Téléphone',phone(r)],['source','Origine du contact',r.source??(r.form==='Saisie manuelle'?r.form:'Fillout')],['service','Prestation',service(r)],['next','Prochaine action',r.next]]){
 if(presets[key]){extra[key]=menu(root,label,key,value);continue}
 let e=extra[key]=field('input',label);e.value=value||'';e.maxLength=180
 }
 Object.assign(extra,qualify(root,r).fields)
 const status=add(root,'small','Enregistrement automatique des coordonnées et des choix','saveState')
 status.setAttribute('role','status')
 autoEdit(r,extra,status)
 const amount=field('input','Montant du dossier (€ hors taxes, hors récurrence future)');amount.type='number';amount.min='0';amount.step='0.01';amount.value=r.amount??''
 let stage=field('select','Étape');stages.forEach(x=>opt(stage,x,x));stage.value=r.stage
 const expected=field('input','Signature prévue');expected.type='date';expected.value=r.expectedClose||''
 const reason=field('select','Motif de perte')
 opt(reason,'Non renseigné','');for(const v of CDBAnalytics.reasons)opt(reason,v,v)
 reason.value=r.lossReason||''
 stage.onchange=()=>{reason.parentElement.hidden=stage.value!=='Perdu';expected.parentElement.hidden=!Object.hasOwn(CDBAnalytics.weights,stage.value)}
 stage.onchange()
 let due=field('input','Prochaine relance interne');due.type='datetime-local'
 if(r.due)due.value=new Date(r.due-new Date(r.due).getTimezoneOffset()*60000).toISOString().slice(0,16)
 quickDates(root,due)
 let notes=CDBNotes.editor(root,r.notes||'',r.notesRich,6000)
 let channel=field('select','Type d’activité');for(let c of ['Note','Appel','E-mail','Rendez-vous','Visio','LinkedIn','WhatsApp'])opt(channel,c,c)
 let log=field('textarea','Ajouter au journal');log.maxLength=1200
 bind(add(root,'button','Enregistrer le suivi'),async()=>{
 if(!amount.checkValidity())throw Error('Vérifie le montant.')
 await api('save',{id:r.id,revision:r.revision||0,lossReason:reason.value,expectedClose:expected.value,amount:amount.value===''?null:Number(amount.value),channel:channel.value,log:log.value,...Object.fromEntries(Object.entries(extra).map(([k,e])=>[k,e.value])),stage:stage.value,due:due.value?Date.parse(due.value):null,notes:notes.value,notesRich:notes.rich});await load();say('Suivi enregistré.')})
 projectEdit(root,r)
 let journal=add(root,'details','');add(journal,'summary','Journal du dossier')
 for(let x of r.history||[]){add(journal,'small',date(x.at));add(journal,'pre',x.text)}
 add(journal,'small',date(r.created)+' · Création du dossier')
 let related=data.filter(x=>x.id!==r.id&&identity(x)===identity(r)&&x.stage!=='Test')
 if(related.length){let d=add(root,'details','');add(d,'summary','Autres dossiers du contact');related.forEach(x=>card(d,x))}
 add(root,'hr','');add(root,'h3','Documents');documents(root,r)
 for(let x of r.sent)add(root,'p',x.kind+' · transmis au service d’envoi le '+date(x.at)+' · '+x.to)
 if(!r.email||r.stage==='Test')return
 add(root,'h3','Joindre un PDF externe');let kind=field('select','Document à transmettre');opt(kind,'Devis','Devis')
 if(r.stage==='Devis accepté'){opt(kind,'Contrat','Contrat');kind.value='Contrat'}else add(root,'small','Pour préparer un contrat, enregistre d’abord l’étape « Devis accepté ».')
 let file=field('input','PDF final · 3 Mo maximum');file.type='file';file.accept='application/pdf'
 let message=field('textarea','Message au client')
 kind.onchange=()=>{message.value=r.form==='Devis EN'?'Hello,\n\nPlease find your '+(kind.value==='Devis'?'quote':'contract')+' attached. Let us know if you have any questions.\n\nCDB Projects':'Bonjour,\n\nVous trouverez votre '+kind.value.toLowerCase()+' en pièce jointe. Je reste à votre disposition pour toute question.\n\nCDB Projects'}
 kind.onchange()
 bind(add(root,'button','Vérifier avant envoi'),async()=>{
 let pdf=file.files[0];if(!pdf||pdf.size>3000000||await pdf.slice(0,5).text()!=='%PDF-'||!message.value.trim())throw Error('Ajoute un PDF valide et un message.')
 let encoded=await new Promise((ok,no)=>{let reader=new FileReader();reader.onload=()=>ok(reader.result.split(',')[1]);reader.onerror=no;reader.readAsDataURL(pdf)})
 draft={id:r.id,revision:r.revision||0,to:r.email,text:message.value,kind:kind.value,pdf:encoded}
 $('reviewTitle').textContent=kind.value+' pour '+r.email
 $('preview').textContent=pdf.name+' · '+pdf.size+' octets\n\n'+draft.text
 $('pdf').src=blobURL=URL.createObjectURL(pdf);$('approve').textContent='Valider et envoyer le '+kind.value.toLowerCase();$('error').textContent='';$('review').showModal()
 })
}
$('cancel').onclick=()=>$('review').close()
$('review').onclose=()=>{URL.revokeObjectURL(blobURL);draft=null;$('pdf').removeAttribute('src')}
$('approve').onclick=async()=>{if(!draft)return;$('approve').disabled=true;$('cancel').disabled=true
 try{await api('approve',{...draft,confirm:true});$('review').close();say('Document transmis au service d’envoi.');await load()}catch(e){$('error').textContent=e.message;say(e.message)}finally{$('approve').disabled=false;$('cancel').disabled=false}}
const cdbRates=[[0,"Site vitrine Essentiel","Essential website",990,"","",0],[0,"Site vitrine Signature","Signature website",1290,"","",0],[0,"Configuration et intégration de la réservation en ligne","Online booking setup",350,"","min",0],[0,"Création graphique","Graphic design",150,"","",0],[0,"Logo Essentiel","Essential logo",290,"","",0],[0,"Identité visuelle","Visual identity",690,"","",0],[0,"Page supplémentaire sur un modèle existant","Extra page using existing layout",120,"","",0],[0,"Page supplémentaire avec une nouvelle mise en page","Extra page with new layout",190,"","",0],[0,"Rédaction d’une page courte","Short page copywriting",90,"","",0],[0,"Configuration des acomptes en ligne","Online deposit setup",0,"","custom",0],[1,"Landing Express","Express landing page",350,"","",0],[1,"Landing Campagne","Campaign landing page",590,"","",0],[1,"Configuration et intégration de la réservation en ligne","Online booking setup",350,"","min",0],[1,"Rédaction d’une page courte","Short page copywriting",90,"","",0],[1,"Configuration des acomptes en ligne","Online deposit setup",0,"","custom",0],[2,"Vente de fichiers numériques","Digital file sales setup",390,"","",0],[2,"Boutique Essentielle","Essential store",1690,"","min",0],[2,"Boutique Développement","Growth store",2290,"","min",0],[2,"Template numérique personnalisé","Custom digital template",290,"","",0],[2,"Guide numérique","Digital guide",490,"","",0],[2,"Tableau de bord","Dashboard",590,"","min",0],[2,"Ajout de 10 fiches produits","10 additional product listings",190,"","",0],[3,"Refonte ciblée","Targeted redesign",890,"","",0],[3,"Refonte avec changement de plateforme","Redesign with platform migration",1490,"","",0],[3,"Page supplémentaire sur un modèle existant","Extra page using existing layout",120,"","",0],[3,"Page supplémentaire avec une nouvelle mise en page","Extra page with new layout",190,"","",0],[3,"Rédaction d’une page courte","Short page copywriting",90,"","",0],[4,"Maintenance site simple","Basic site maintenance",49,"m","",0],[4,"Maintenance site avec espace d’administration","CMS website maintenance",89,"m","",0],[4,"Maintenance boutique","Store maintenance",149,"m","",0],[4,"Intervention ponctuelle","One-off support (2 h minimum)",70,"h","",0],[4,"Vérification avant reprise en maintenance","Pre-maintenance review",150,"","",0],[5,"Présence Express","Express presence",350,"","",0],[5,"Lancement Campagne","Campaign launch",590,"","",0],[5,"Vitrine Professionnelle","Professional website",1290,"","",0],[5,"Lancement Clé en Main","Turnkey launch",0,"","custom",0],[5,"Commerce & Marque · Projet sur mesure","Bespoke commerce and branding",0,"","custom",0],[6,"Visuel IA professionnel","Professional AI visual",39,"","min",0],[6,"Pack de 5 visuels IA","5 AI visuals",149,"","",0],[6,"Photographie produit IA","AI product photography",79,"","min",0],[6,"Vidéo courte IA","Short AI video",119,"","min",0],[6,"Vidéo publicitaire IA","AI ad video",249,"","min",0],[6,"Vidéo avec avatar IA","AI avatar video",149,"","min",0],[6,"Vidéo produit IA","AI product video",199,"","min",0],[6,"Vidéo explicative IA","AI explainer video",349,"","min",0],[6,"Campagne créative IA","Creative AI campaign",590,"","min",0],[6,"AI Starter","AI Starter",199,"m","",0],[6,"AI Growth","AI Growth",449,"m","",0],[6,"AI Business","AI Business",899,"m","",0],[6,"AI Studio Premium","AI Studio Premium",1790,"m","min",0],[7,"Lancement · 20 prospects","Launch · 20 prospects",199,"m","",15],[7,"Développement · 30 prospects","Development · 30 prospects",350,"m","",12],[7,"Croissance · 50 prospects","Growth · 50 prospects",590,"m","",10],[7,"Renfort · 80 prospects","Reinforcement · 80 prospects",990,"m","",8],[7,"Prospection · jour","Outreach · day",225,"","",-75],[7,"Prospection · 5 jours","Outreach · 5 days",1000,"","",-75],[7,"Prospection · 20 jours","Outreach · 20 days",3800,"","",-75],[7,"Closing · jour","Closing · day",250,"","",5],[7,"Closing · 5 jours","Closing · 5 days",1150,"","",5],[7,"Closing · 20 jours","Closing · 20 days",4400,"","",5],[7,"Cycle complet · jour","Full cycle · day",275,"","",8],[7,"Cycle complet · 5 jours","Full cycle · 5 days",1250,"","",8],[7,"Cycle complet · 20 jours","Full cycle · 20 days",4800,"","",8],[7,"Relance de devis · 10 jours","Quote follow-up · 10 days",149,"","",5],[7,"Premiers contacts · 2 semaines","First contacts · 2 weeks",249,"","",-75],[7,"Multicanal · 3 semaines","Multichannel · 3 weeks",590,"","",-75],[7,"Closing · 30 jours","Closing · 30 days",790,"","",5],[7,"Cycle complet · 30 jours","Full cycle · 30 days",1490,"","",8]]
function syncTerms(text,net,en){
 const amount=(net/100).toLocaleString(en?'en-GB':'fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €'
 // Only migrate explicit fixed-total wording. Leave hourly rates, penalties and expenses alone.
 const template=text.replace(/((?:le montant forfaitaire de la prestation est fixé à|total ponctuel HT|montant total HT|the total fixed fee is|one-off total excluding tax)\s*[:·]?\s*)[\d][\d \u00a0\u202f.,]*\s*€/gi,'$1{{total}}')
 const value=template.includes('{{total}}')?template.replaceAll('{{total}}',amount):(en?'One-off total excluding tax · ':'Total ponctuel HT · ')+amount+'\n'+template
 return {template,value}
}
function cdbCalc(input){
 const pct=n=>Number.isFinite(n)&&n>=0&&n<=100
 const mode=input.discountMode??'percent'
 if(!['percent','fixed'].includes(mode)||!Number.isFinite(input.discount)||input.discount<0||Math.abs(input.discount*100-Math.round(input.discount*100))>1e-6||mode==='percent'&&!pct(input.discount)||!pct(input.deposit)||!Array.isArray(input.lines)||!input.lines.length||input.lines.length>30)throw Error('Vérifie les pourcentages et les lignes du devis.')
 let fixed=0,monthly=0,variable=0
 const lines=input.lines.map(({index,qty,price,label=''})=>{
 const rate=cdbRates[index]
 if(!Number.isInteger(index)||!rate||!Number.isInteger(qty)||qty<(rate[4]==='h'?2:1)||qty>999||!Number.isFinite(price)||price<=0||price>1000000||price<rate[3])throw Error('Vérifie le prix minimum, la quantité et les tarifs sur mesure.')
 const cents=Math.round(price*100),sub=cents*qty
 if(rate[4]==='m')monthly+=sub
 else fixed+=sub
 if(rate[6])variable++
 if(typeof label!=='string'||label.length>120)throw Error('Désignation limitée à 120 caractères.')
 return {index,qty,price:cents/100,sub,label:label.trim()}
 })
 if(variable>1)throw Error('Une seule formule à commission par devis.')
 const rebate=mode==='fixed'?Math.round(input.discount*100):Math.round(fixed*Math.round(input.discount*100)/10000)
 if(rebate>fixed)throw Error('La remise dépasse le total ponctuel.')
 const net=fixed-rebate,advance=Math.round(net*input.deposit/100)
 const discountLabel=String(input.discountLabel??'').trim()
 if(discountLabel.length>70)throw Error('Libellé de remise limité à 70 caractères.')
 return {lines,discountMode:mode,discountLabel,discount:input.discount,deposit:input.deposit,fixed,monthly,rebate,net,advance,balance:net-advance}
}
function ctrl(p,title,tag='input',v=''){
 const label=add(p,'label',title),e=add(label,tag,'')
 e.setAttribute('aria-label',title);e.value=v;return e
}
function opt(el,name,val){
 const o=document.createElement('option')
 o.textContent=name;o.value=val
 const selected=el.selectedOptions[0]
 const rank=x=>x.value===''||x.value==='-1'?0:x.value==='__custom__'||x.textContent==='Autre'?2:1
 let left=0,right=el.options.length
 while(left<right){
 const mid=(left+right)>>1,other=el.options[mid]
 const delta=rank(o)-rank(other)||orderFR.compare(o.textContent,other.textContent)
 if(delta<0)right=mid;else left=mid+1
 }
 el.insertBefore(o,el.options[left]||null)
 if(selected)selected.selected=true
}
function localDate(ms){return new Date(ms-new Date(ms).getTimezoneOffset()*60000).toISOString().slice(0,16)}
function openProject(r){
 show(r)
 const editor=$('detail').querySelector('.projectEditor')
 if(editor){editor.open=true;editor.scrollIntoView({block:'start'})}
}
const targetLabel=s=>s.split('-').reverse().join('/')
function projectDay(p,rs){
 const today=CDBDay.day(Date.now())
 const rows=CDBProjects.projects(rs,today).filter(x=>x.r.project!=='En pause'&&(x.fixes||x.waiting||x.deadlines[0]?.date<=today))
 if(!rows.length)return
 const box=add(p,'section','','dayList')
 add(box,'h2','Livrables à suivre')
 for(const x of rows){
  const b=add(box,'button',company(x.r)||x.r.name||x.r.email,'card')
  for(const t of x.deadlines.filter(t=>t.date<=today))add(b,'small',targetLabel(t.date)+' · '+t.title,t.date<today?'late':'')
  if(x.waiting||x.fixes)add(b,'small',x.waiting+' en attente de validation · '+x.fixes+' à corriger')
  b.onclick=()=>openProject(x.r)
 }
}
function projectPanel(p,rs){
 const today=CDBDay.day(Date.now()),rows=CDBProjects.projects(rs,today)
 if(!rows.length){add(p,'p','Les dossiers signés et les projets avec livrables apparaîtront ici.');return}
 const filters=add(p,'div','','pair'),search=ctrl(filters,'Rechercher un client ou un livrable'),filter=ctrl(filters,'Afficher','select')
 search.type='search'
 const modes={'Tous les projets':()=>true,'En retard':x=>x.late,'À valider':x=>x.waiting,'Corrections':x=>x.fixes,'Livrés':x=>x.r.project==='Livré','En cours':x=>!['Livré','En pause'].includes(x.r.project),'En pause':x=>x.r.project==='En pause'}
 for(const name of Object.keys(modes))opt(filter,name,name)
 filter.value='Tous les projets'
 const info=add(p,'p',''),grid=add(p,'div','','pair')
 function draw(){
  grid.replaceChildren()
  const list=rows.filter(x=>modes[filter.value](x)&&[x.r.name,company(x.r),service(x.r),...(x.r.tasks||[]).map(t=>t.title)].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()))
  info.textContent=list.length+' projet(s) · '+list.filter(x=>x.late).length+' en retard · '+list.reduce((n,x)=>n+x.waiting,0)+' livrable(s) à valider'
  for(const x of list){
   const r=x.r,box=add(grid,'section','','projectCard')
   add(box,'small',r.project||'À planifier')
   add(box,'h2',company(r)||r.name||r.email)
   add(box,'small',[r.name,service(r)].filter(Boolean).join(' · '))
   if(x.active){
    add(box,'p',x.done+' / '+x.active+' livrés · '+x.percent+' %')
    const meter=add(box,'progress','');meter.max=x.active;meter.value=x.done;meter.setAttribute('aria-label','Livrables livrés')
   }else add(box,'p','Aucun livrable actif')
   if(r.targetDate)add(box,'small','Livraison prévue le '+targetLabel(r.targetDate))
   if(x.late)add(box,'p',x.late+' échéance(s) dépassée(s)','late')
   if(x.waiting||x.fixes)add(box,'p',x.waiting+' à valider · '+x.fixes+' à corriger')
   for(const t of r.tasks||[]){
    const line=add(box,'div','','projectLine')
    add(line,'strong',t.title)
    const active=!['Livré','Annulé'].includes(t.state)
    add(line,'small',[t.state,t.date&&targetLabel(t.date)].filter(Boolean).join(' · '),active&&t.date&&t.date<today?'late':'')
    if(t.url&&/^https:\/\//i.test(t.url)){
     const a=add(line,'a','Ouvrir ↗');a.href=t.url;a.target='_blank';a.rel='noopener noreferrer'
    }
   }
   if(r.monthly)add(box,'p',money(r.monthly)+' / mois · '+(r.plan||'À confirmer'))
   add(box,'button','Gérer le projet','alt').onclick=()=>openProject(r)
  }
 }
 search.oninput=filter.onchange=draw;draw()
}
function projectEdit(root,r){
 if(r.stage!=='Test'){
  const f=r.finance
  add(root,'p',f?.deliver?'Livraison autorisée · totalité reçue':f?.start?'Démarrage autorisé · livraison verrouillée':'Démarrage et livraison verrouillés · vérifier les signatures et le règlement dans Finance.','memo')
  if(f)add(root,'small','Montant reçu après remboursements '+money(f.paid/100)+' sur '+money(f.total/100))
 }
 const d=add(root,'details','','projectEditor');add(d,'summary','Projet, livrables et maintenance')
 const fields=add(d,'div','','pair'),phase=ctrl(fields,'Avancement','select'),target=ctrl(fields,'Livraison du projet','input',r.targetDate||'');target.type='date'
 for(const s of ['À planifier','En production','En validation','Corrections','Livré','En pause'])opt(phase,s,s)
 phase.value=r.project||'À planifier'
 const plan=ctrl(fields,'Suivi de l’abonnement','select')
 for(const s of ['À confirmer','Actif','Suspendu','Résilié'])opt(plan,s,s)
 plan.value=r.plan||'À confirmer'
 const renewal=ctrl(fields,'Prochaine échéance mensuelle','input',r.renewal||'');renewal.type='date'
 add(d,'small','Suivi interne. Aucun envoi au client ni modification dans Stripe.')
 const templates=CDBProjects.templates,model=ctrl(d,'Modèle de livrables','select')
 opt(model,'Sélectionner un modèle','')
 for(const k of Object.keys(templates))opt(model,k,k)
 model.value=Object.keys(templates).find(k=>service(r).toLowerCase().includes(k.toLowerCase()))||''
 const insert=add(d,'button','Ajouter les livrables du modèle','alt')
 const tasks=[],box=add(d,'div','')
 function task(x={},index){
  const row=add(box,'div','','memo')
  const title=menu(row,'Livrable','task',x.title||''),pair=add(row,'div','','pair')
  const dateInput=ctrl(pair,'Date cible','input',x.date||'');dateInput.type='date'
  const state=ctrl(pair,'Statut du livrable','select')
  for(const s of ['Prévu','En cours','À valider','Corrections','Validé','Livré','Annulé'])opt(state,s,s)
  state.value=x.state||'Prévu';quickDates(row,dateInput)
  const url=ctrl(row,'Lien du livrable','input',x.url||'');url.type='url';url.placeholder='https://…';url.maxLength=1500
  const note=ctrl(row,'Note interne','textarea',x.note||'');note.maxLength=1500
  const decision=add(row,'div','')
  add(decision,'small','Consigne uniquement un retour reçu du client. L’enregistrement est horodaté.')
  const channel=ctrl(decision,'Canal du retour client','select')
  opt(channel,'Sélectionner…','')
  for(const v of ['E-mail','Appel','WhatsApp','Réunion','Malt','Autre'])opt(channel,v,v)
  const feedback=ctrl(decision,'Retour du client','textarea');feedback.maxLength=800
  state.onchange=()=>decision.hidden=!['Validé','Corrections'].includes(state.value);state.onchange()
  if(x.trail?.length){
   const trail=add(row,'details','');add(trail,'summary','Historique · '+x.trail.length)
   for(const e of x.trail){add(trail,'small',[date(e.at),e.state,e.channel,e.title].filter(Boolean).join(' · '));if(e.feedback)add(trail,'pre',e.feedback)}
  }
  const entry={title,read:()=>({id:x.id||(index!=null?'legacy-'+index:undefined),title:title.value,date:dateInput.value,state:state.value,url:url.value,note:note.value,channel:decision.hidden?'':channel.value,feedback:decision.hidden?'':feedback.value})}
  tasks.push(entry)
  const tb=add(row,'div','','flex')
  add(tb,'button','Dupliquer','alt').onclick=()=>task({title:title.value})
  add(tb,'button','Retirer','trash').onclick=()=>{if(!confirm('Retirer ce livrable et son historique à l’enregistrement ? Choisis Annulé pour conserver la trace.'))return;row.remove();tasks.splice(tasks.indexOf(entry),1)}
 }
 for(const [i,t] of (r.tasks||[]).entries())task(t,i)
 insert.onclick=()=>{
  const existing=new Set(tasks.map(x=>x.title.value.trim().toLowerCase()))
  const fresh=(templates[model.value]||[]).filter(t=>!existing.has(t.toLowerCase()))
  if(!fresh.length)return say(model.value?'Ces livrables sont déjà présents.':'Sélectionne un modèle.')
  fresh.forEach(title=>task({title}))
 }
 add(d,'button','Ajouter un livrable','alt').onclick=()=>task()
 bind(add(d,'button','Enregistrer le projet'),async()=>{
  await api('project',{id:r.id,revision:r.revision||0,project:phase.value,plan:plan.value,renewal:renewal.value,targetDate:target.value,tasks:tasks.map(t=>t.read())})
  await load();say('Projet enregistré.')
 })
}
function reportCard(p,r,x,link){
 const box=add(p,'div','','memo')
 const top=add(box,'div','','spread');add(top,'small',date(x.when)+' · '+x.channel+' · '+(r.name||r.email||r.form)+(x.edited?' · modifié le '+date(x.edited):''));dmReportMenu(top,r,x)
 add(box,'h3',x.subject);if(x.people)add(box,'small',x.people)
 add(box,'pre',x.body)
 if(x.priority)add(box,'small',[x.priority,...Object.entries(x.assessment||{}).filter(([k,v])=>k!=='qualification'&&v).map(([k,v])=>criteria[k][0]+' · '+v)].join(' / '))
 for(let [k,v] of [['Décisions',x.decisions],['Suite',x.next],['Échéance prévue',x.due?date(x.due):'']])if(v){add(box,'b',k);add(box,'pre',v)}
 if(link)add(box,'button','Ouvrir le dossier','alt').onclick=()=>show(r)
}
function reportEditor(parent,r,event){
 const modal=$('memoDialog')
 let b=add(parent,'button','＋ Rédiger un compte rendu')
 b.onclick=()=>{
 modal.replaceChildren()
 const bar=add(modal,'div','','spread');add(bar,'h2','Compte rendu interne')
 add(bar,'button','Fermer','alt').onclick=()=>modal.close()
 let pick=ctrl(modal,'Dossier','select')
 let choices=r?[r]:data.filter(v=>v.stage!=='Test')
 for(let x of choices)opt(pick,[x.name||x.email,company(x),service(x)||x.form,date(x.created)].filter(Boolean).join(' · '),x.id)
 if(!r)opt(pick,'Sélectionner un dossier','');if(!r)pick.value='';if(!choices.length){add(modal,'p','Crée d’abord un dossier ou ouvre une fiche de test.');modal.showModal();return}
 let pair=add(modal,'div','','pair'),channel=ctrl(pair,'Canal','select')
 for(let c of ['Appel','Visio','Rendez-vous','E-mail','LinkedIn','WhatsApp','Autre'])opt(channel,c,c)
 let when=ctrl(pair,'Date et heure','input',localDate(Date.now()));when.type='datetime-local'
 let people=ctrl(modal,'Participants','input',r?.name||'')
 pick.onchange=()=>people.value=choices.find(x=>x.id===pick.value)?.name||''
 let subject=menu(modal,'Objet *','subject'),body=ctrl(modal,'Compte rendu *','textarea'),decisions=ctrl(modal,'Décisions et engagements','textarea')
 if(event){channel.value='Rendez-vous';when.value=localDate(event.at);subject.value=event.title}
 body.rows=7;body.maxLength=12000;people.maxLength=500;decisions.maxLength=3000
 body.placeholder='Besoins, objections, budget, questions à éclaircir…'
 let next=menu(modal,'Prochaine action','next'),due=ctrl(modal,'Programmer une relance interne');due.type='datetime-local';quickDates(modal,due)
 add(modal,'small','Une date renseignée remplace la relance du dossier. Les notes restent internes.')
 const assessment=qualify(modal,r,true)
 pick.addEventListener('change',()=>assessment.reset(choices.find(x=>x.id===pick.value)))
 let msg=add(modal,'p','')
 bind(add(modal,'button','Enregistrer le compte rendu'),async()=>{
 try{
 let x=choices.find(x=>x.id===pick.value)
 if(!x)throw Error('Sélectionne le dossier lié à cet échange.')
 await api('report',{assessment:assessment.patch(),id:x.id,revision:x.revision||0,channel:channel.value,when:Date.parse(when.value),subject:subject.value,people:people.value,body:body.value,decisions:decisions.value,next:next.value,due:Date.parse(due.value)})
 modal.close();await load();say('Compte rendu enregistré.')
 }catch(e){msg.textContent=e.message}
 })
 modal.showModal()
 }
}
function reportsPanel(p){
 let bar=add(p,'div','','spread');reportEditor(bar)
 let search=ctrl(p,'Rechercher dans les comptes rendus'),list=add(p,'div','')
 let entries=data.filter(r=>r.stage!=='Test').flatMap(r=>(r.reports||[]).map(x=>({r,x}))).sort((a,b)=>b.x.when-a.x.when)
 search.oninput=()=>{list.replaceChildren()
 for(let {r,x} of entries)if([r.name,r.email,company(r),date(x.when),...Object.values(x)].join(' ').toLowerCase().includes(search.value.toLowerCase()))reportCard(list,r,x,true)
 if(!list.children.length)add(list,'p','Aucun compte rendu hors tests dans cette vue.')}
 search.oninput()
}
const ratesFiles=["pricing/CDL-01-Conception-web-FR.pdf","pricing/CDL-02-Landing-page-FR.pdf","pricing/CDL-03-E-commerce-FR.pdf","pricing/CDL-04-Refonte-web-FR.pdf","pricing/CDL-05-Maintenance-FR.pdf","pricing/CDL-06-Forfaits-FR.pdf","pricing/CDL-07-Creation-contenu-IA-FR.pdf","pricing/CDB-08-Tarifs-Commerciaux-FR.pdf"]
function suggest(r){
 const s=service(r).toLowerCase(),q=r.answers.find(([k])=>/combien de pages|how many pages/i.test(k))?.[1]?.trim()
 let group=[/conception|website design/,/landing/,/e-commerce/,/refonte|redesign/,/maintenance/,/forfaits?|packages?/,/contenu ia|ai content/,/business development/].findIndex(x=>x.test(s))
 return {group,index:group===0&&/^[35]( pages?)?$/i.test(q||'')?(q[0]==='3'?0:1):-1}
}
function buildEditor(r,prev){
 const m=$('quoteDialog');m.replaceChildren()
 const bar=add(m,'div','','spread');add(bar,'h2','Préparer un devis');add(bar,'button','Fermer','alt').onclick=()=>m.close()
 let pick=suggest(r),pair=add(m,'div','','pair'),lang=ctrl(pair,'Langue','select')
 for(let l of ['FR','EN'])opt(lang,l,l)
 lang.value=prev?.lang||(r.form==='Devis EN'?'EN':'FR')
 let until=ctrl(pair,'Valide jusqu’au','input',localDate(Date.now()+30*86400000).slice(0,10));until.type='date'
 let client=ctrl(m,'Client','input',prev?.client||[company(r),r.name].filter(Boolean).join(' · ')),address=ctrl(m,'Adresse du client','input',prev?.address||r.answers.find(([k])=>/adresse postale|postal address/i.test(k))?.[1]||'')
 let request=r.answers.find(([k])=>/résultat|outcome/i.test(k))?.[1]||''
 if(request)add(m,'pre','Demande reçue · '+request)
 add(m,'small','Vérifie le périmètre et les prix suggérés. Le budget déclaré ne fixe pas le prix. Les montants mensuels et commissions restent séparés.')
 let rows=add(m,'div',''),lines=[]
 let more=add(m,'button','＋ Ajouter une prestation','alt')
 pair=add(m,'div','','pair')
 const mode=ctrl(pair,'Type de remise','select')
 opt(mode,'Montant fixe (€)','fixed');opt(mode,'Pourcentage (%)','percent')
 mode.value=prev?.discountMode||'percent'
 const discountLabel=ctrl(pair,'Libellé de remise (facultatif)','input',prev?.discountLabel||'')
 discountLabel.maxLength=70
 shortcuts(pair,[['Première collaboration',1]],()=>{discountLabel.value=lang.value==='EN'?'Commercial discount – First collaboration':'Remise commerciale – Première collaboration'})
 let discount=ctrl(pair,'Remise sur le ponctuel','input',prev?.discount??0),deposit=ctrl(pair,'Règlement à la double signature','select')
 opt(deposit,'100 % à la signature','100');opt(deposit,'50 % puis 50 % à la finalisation','50')
 deposit.value=prev?.deposit===100?'100':'50'
 for(let e of [discount]){e.type='number';e.min=0;e.max=100;e.step='0.01'}
 let summary=add(m,'div','','memo')
 for(const [input,ns] of [[discount,[0,5,10,15,20]]]){
 const group=add(pair,'div','')
 group.append(input.parentElement)
 shortcuts(group,ns.map(n=>[n+' %',n]),n=>{input.value=n;calc()})
 }
 const discountButtons=discount.parentElement.parentElement.querySelector('.shortcuts')
 function updateMode(){
  discountButtons.hidden=mode.value==='fixed'
  discountButtons.style.display=discountButtons.hidden?'none':''
  if(discountButtons.hidden)discount.removeAttribute('max');else discount.max=100
  discount.setAttribute('aria-label',discountButtons.hidden?'Remise en euros':'Remise en pourcentage')
 }
 mode.onchange=()=>{discount.value=0;updateMode();calc()};updateMode()
 function values(){return {discountMode:mode.value,discountLabel:discountLabel.value,discount:discount.valueAsNumber,deposit:Number(deposit.value),lines:lines.map(({item,qty,price,label})=>({label:label.value,index:Number(item.value),qty:qty.valueAsNumber,price:price.valueAsNumber}))}}
 let previewTermsReady=false
 function calc(){try{const x=cdbCalc(values());if(previewTermsReady)refreshTerms(x);summary.textContent='Ponctuel net '+money(x.net/100)+' · Remise '+money(x.rebate/100)+' · À la signature '+money(x.advance/100)+' · Solde '+money(x.balance/100)+' · Mensuel '+money(x.monthly/100)}catch(e){if(previewTermsReady)previewTerms.textContent='';summary.textContent=e.message}}
 function line(index=-1,group=-1,saved){
 let wrap=add(rows,'div','','memo'),p=add(wrap,'div','','pair')
 let cat=ctrl(p,'Grille','select'),item=ctrl(p,'Prestation','select')
 opt(cat,'Choisir une grille',-1);categories.forEach((v,i)=>opt(cat,v,i));cat.value=String(cdbRates[index]?.[0]??group)
 let src=add(wrap,'a','Voir la grille ↗');src.target='_blank';src.rel='noopener'
 p=add(wrap,'div','','pair')
 let qty=ctrl(p,'Quantité'),price=ctrl(p,'Prix unitaire HT (€)')
 qty.type=price.type='number';price.step='0.01'
 const label=ctrl(wrap,'Désignation personnalisée (facultatif)','input')
 label.maxLength=120
 let info=add(wrap,'p',''),row={item,qty,price,label};lines.push(row)
 function change(){
 let a=cdbRates[+item.value];label.value='';label.placeholder=a?.[lang.value==='EN'?2:1]||'';qty.min=a?.[4]==='h'?2:1;qty.value=qty.min;price.min=a?.[3]||0;price.value=a?.[3]||''
 info.textContent=a?[(a[5]==='min'?'À partir de '+money(a[3]):a[5]==='custom'?'Prix à définir':'Tarif '+money(a[3])),a[4]==='m'?'par mois':a[4]==='h'?'par heure, minimum 2 h':'',a[6]>0?'+ '+a[6]+' % sur encaissements attribués':a[6]<0?'+ 75 € par RDV qualifié tenu':''].filter(Boolean).join(' · '):'Choisis une prestation.'
 calc()
 }
 function options(idx){
 item.replaceChildren();opt(item,'À préciser',-1)
 const k=lang.value==='EN'?2:1
 cdbRates.map((a,i)=>[a,i]).filter(([a])=>a[0]===+cat.value).sort(([a],[b])=>a[k].localeCompare(b[k],lang.value==='EN'?'en':'fr',{sensitivity:'base'})).forEach(([a,i])=>opt(item,a[k]+' · '+(a[3]?money(a[3]):'sur devis'),i))
 src.hidden=+cat.value<0;if(!src.hidden)src.href='/'+ratesFiles[+cat.value]
 item.value=String(idx)
 }
 row.translate=()=>options(+item.value);cat.onchange=()=>{options(-1);change()};item.onchange=change
 options(index);change()
 if(saved){label.value=saved.label||'';qty.value=saved.qty;price.value=saved.price}
 add(wrap,'button','Retirer','alt').onclick=()=>{lines=lines.filter(x=>x!==row);wrap.remove();calc()};calc()
 }
 if(prev)prev.lines.forEach(l=>line(l.index,-1,l));else line(pick.index,pick.group)
 more.onclick=()=>line();m.oninput=calc;lang.onchange=()=>lines.forEach(x=>x.translate())
 const malt=/\bmalt\b/i.test(r.source||'')
 const defaultTerms=()=>lang.value==='EN'?(malt?'Payment via Malt under the agreed terms.':'Payment according to the agreed schedule.'):(malt?'Paiement via Malt selon les modalités convenues.':'Règlement selon l’échéancier convenu.')
 const scope=ctrl(m,'Mission, livrables et calendrier','textarea',prev?.scope||request)
 const templates=[
 ['Créer le site et intégrer les pages validées','Build the site and integrate approved pages'],
 ['Créer la page de destination et vérifier le formulaire','Build the landing page and test the form'],
 ['Configurer la boutique et tester le parcours de commande','Configure the store and test checkout'],
 ['Analyser le site et reprendre les pages convenues','Review the site and update agreed pages'],
 ['Vérifier le site et réaliser les interventions convenues','Check the site and perform agreed maintenance'],
 ['Réaliser les prestations du forfait choisi','Deliver the selected package'],
 ['Créer et réviser les contenus prévus au brief','Create and review content against the brief'],
 ['Cadrer les cibles et les actions commerciales','Define target accounts and sales activities']]
 shortcuts(m,[['Insérer le modèle de mission',1]],()=>{
  const text=[...new Set(lines.map(l=>templates[cdbRates[+l.item.value]?.[0]]?.[lang.value==='EN'?1:0]).filter(Boolean))]
  if(!text.length)return say('Sélectionne une prestation.','error')
  scope.value+=(scope.value?'\n':'')+'Mission\n'+text.map(v=>'• '+v).join('\n')+(lang.value==='EN'?'\nDeliverables\n• \nSchedule\n':'\nLivrables\n• \nCalendrier prévisionnel\n')
 })
 const terms=ctrl(m,'Conditions de paiement, durée et frais éventuels','textarea',prev?.termsTemplate||prev?.terms||defaultTerms())
 const previewTerms=add(m,'pre','');previewTermsReady=true
 add(m,'small','Le montant ponctuel est calculé automatiquement. Utilise {{total}} pour le placer dans une phrase. Vérifie les conditions proposées.')
 shortcuts(m,[['Insérer le montant',1],['Conditions '+(malt?'Malt':'directes'),2]],n=>{
  if(n===1)terms.setRangeText('{{total}}',terms.selectionStart,terms.selectionEnd,'end')
  else if(!terms.value||confirm('Remplacer les conditions actuelles ?'))terms.value=defaultTerms()
  calc()
 })
 const translate=lang.onchange
 lang.onchange=()=>{translate();if(!prev&&[defaultTerms(),'Payment via Malt under the agreed terms.','Payment according to the agreed schedule.','Paiement via Malt selon les modalités convenues.','Règlement selon l’échéancier convenu.'].includes(terms.value))terms.value=defaultTerms();calc()}
 function refreshTerms(x){
  previewTerms.textContent=syncTerms(terms.value,x.net,lang.value==='EN').value
 }
 calc()
 add(m,'small','Les textes libres doivent être rédigés dans la langue retenue. La création met à jour le montant du dossier sans envoyer de message.')
 let issue=add(m,'p','')
 const fields=()=>{let x=values();cdbCalc(x);return {...x,lang:lang.value,client:client.value,address:address.value,scope:scope.value,terms:terms.value,until:until.value,kind:'Devis'}}
 const actions=add(m,'div','','flex')
 bind(add(actions,'button','Aperçu sans enregistrer','alt'),async()=>{try{const x=fields();issue.textContent='';pdfModal('Devis · aperçu',async()=>(await api('generate',{id:r.id,revision:r.revision||0,...x,preview:true})).pdf)}catch(e){issue.textContent=e.message}})
 bind(add(actions,'button','Créer la version PDF'),async()=>{
 try{await generate(r,fields());m.close()}catch(e){issue.textContent=e.message}
 })
 m.showModal()
}
async function generate(r,details){
 const res=await api('generate',{id:r.id,revision:r.revision||0,...details});await load();say('PDF enregistré dans Documents sur la fiche. Aucun envoi effectué.')
 return res?.ref
}
function documents(root,r){
 const docs=r.docs||[],q=docs.find(d=>d.kind==='Devis')
 const locked=['Devis accepté','Contrat envoyé','Signé','Terminé'].includes(r.stage)||docs.some(v=>v.kind==='Contrat')||Object.keys(r.payments||{}).length
 function moveButton(p,d,restore){
 const action=restore?'Restaurer':d.kind==='Contrat'?'Supprimer le contrat':'Supprimer le devis'
 bind(add(p,'button',action,restore?'alt':'trash'),async()=>{
 if(!restore&&!confirm('Déplacer '+d.ref+' dans la corbeille ? Le dossier et ses comptes rendus seront conservés.'))return
 await api(restore?'restoreQuote':'trashQuote',{id:r.id,revision:r.revision||0,ref:d.ref})
 await load();say(restore?'Devis restauré.':'Devis retiré. Tu peux le restaurer dans la corbeille de cette fiche.')
 })
 }
 if(r.quoteBin?.length){
 let bin=add(root,'details','');add(bin,'summary','Corbeille des documents · '+r.quoteBin.length)
 for(const d of r.quoteBin){let line=add(bin,'div','','memo');add(line,'b',d.ref+' · '+money(d.net/100));if(d.kind==='Contrat'?r.stage==='Devis accepté'&&!Object.keys(r.payments||{}).length:!locked)moveButton(line,d,true);else add(line,'small','Restauration verrouillée sur ce dossier engagé.')}
 }
 const getDoc=d=>api('version',{id:r.id,ref:d.ref})
 if(!['Devis accepté','Contrat envoyé','Signé','Terminé'].includes(r.stage)){
 bind(add(root,'button',q?'Réviser le dernier devis':'Préparer un devis'),async()=>buildEditor(r,q?(await getDoc(q)).doc:null))
 }
 if(q&&r.stage==='Devis accepté'){
 let d=add(root,'details','');add(d,'summary','Transformer '+q.ref+' en contrat')
 add(d,'p','Confirme que cette version a été acceptée. Son prix et ses conditions seront repris. Ajoute les clauses vérifiées avant signature.')
 let pair=add(d,'div','','pair'),type=ctrl(pair,'Type de contrat','select'),start=ctrl(pair,'Date de début','input')
 opt(type,'Ponctuel','oneoff');if(q.monthly)opt(type,'Récurrent (mensualités du devis)','recurring');type.value=q.monthly?'recurring':'oneoff'
 start.type='date';start.min=localDate(Date.now()).slice(0,10)
 let clauses=ctrl(d,'Clauses complémentaires du contrat ('+q.lang+')','textarea')
 add(d,'small','Les clauses restent à rédiger ou vérifier par toi : rien n’est ajouté automatiquement.')
 const details=()=>({kind:'Contrat',parent:q.ref,clauses:clauses.value,recurring:type.value==='recurring',start:start.value})
 const bar=add(d,'div','','flex')
 bind(add(bar,'button','Aperçu sans enregistrer','alt'),async()=>pdfModal('Contrat · aperçu',async()=>(await api('generate',{id:r.id,revision:r.revision||0,...details(),preview:true})).pdf))
 bind(add(bar,'button','Créer le contrat PDF'),async()=>{
  const ref=await generate(r,details())
  // Préparation SignWell préremplie : la création du brouillon reste confirmée par toi dans l'onglet Signatures.
  if(ref&&connections.SignWell&&confirm('Contrat '+ref+' créé. Préparer maintenant la demande de signature SignWell ?'))signOpen(r.id,ref)
 })
 }
 for(let d of docs){
 let block=add(root,'div','','memo')
 add(block,'b',d.ref+' · '+d.lang)
 add(block,'small',date(d.at)+' · '+money(d.net/100)+(d.monthly?' + '+money(d.monthly/100)+'/mois':''))
 let bar=add(block,'div','','flex')
 if(d.kind==='Contrat'&&d===docs.find(x=>x.kind==='Contrat'))signatureUI(block,d,r)
 bind(add(bar,'button','Aperçu'),async()=>pdfModal(d.ref+' · '+d.lang,async()=>(await getDoc(d)).pdf))
 bind(add(bar,'button','Télécharger','alt'),async()=>{let {pdf}=await getDoc(d),link=document.createElement('a');link.download=d.ref+'.pdf';link.href='data:application/pdf;base64,'+pdf;link.click()})
 if(!locked&&d.kind==='Devis'&&!r.sent.some(v=>v.ref===d.ref)&&!(d===docs[0]&&r.stage==='Devis envoyé'))moveButton(bar,d,false)
 if(d.kind==='Contrat'&&r.stage==='Devis accepté'&&!r.sent.some(v=>v.ref===d.ref)&&!Object.keys(r.payments||{}).length)moveButton(bar,d,false)
 // Duplication : nouveau brouillon prérempli, nouvelle référence attribuée à la génération.
 if(d.kind==='Devis'&&!['Devis accepté','Contrat envoyé','Signé','Terminé'].includes(r.stage))bind(add(bar,'button','Dupliquer en brouillon','alt'),async()=>buildEditor(r,(await getDoc(d)).doc))
 if(d===docs[0]&&r.stage!=='Test'&&r.email&&(d.kind!=='Contrat'||r.stage==='Devis accepté')){
 let msg=ctrl(block,'Message au client','textarea',d.lang==='EN'?'Hello,\n\nPlease find attached our '+(d.kind==='Devis'?'quote':'agreement')+' '+d.ref+'.\n\nCDB Projects':'Bonjour,\n\nVous trouverez en pièce jointe notre '+d.kind.toLowerCase()+' '+d.ref+'.\n\nCDB Projects')
 bind(add(block,'button','Vérifier avant envoi'),async()=>{
 let {pdf}=await getDoc(d)
 draft={id:r.id,revision:r.revision||0,to:r.email,text:msg.value,kind:d.kind,pdf,ref:d.ref}
 $('reviewTitle').textContent=d.ref+' · '+r.email
 $('preview').textContent=msg.value
 $('pdf').src=blobURL=URL.createObjectURL(new Blob([Uint8Array.from(atob(pdf),c=>c.charCodeAt(0))],{type:'application/pdf'}))
 $('approve').textContent='Valider et envoyer le '+d.kind.toLowerCase();$('error').textContent='';$('review').showModal()
 })
 }
 }
 if(Object.keys(r.payments||{}).length){
  add(root,'h3','Paiements réels · historique')
  add(root,'small','Dernier état enregistré, sans actualisation en mode test.')
  for(const [ref,payment] of Object.entries(r.payments)){
   const state=({paid:'Payé',open:'En attente',expired:'Expiré',complete:'En traitement'})[payment.status]||'À vérifier'
   add(root,'p',ref+' · '+money(payment.cents/100)+' · '+state)
  }
 }
 if(q&&q.net>0&&billingStages.includes(r.stage)&&!r.archived)billingDetail(root,r,q)
}
const billingStages=['Devis accepté','Contrat envoyé','Signé','Terminé']
const billingDay=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'})
let testKeyReady=false,syncingBills=false,lastBillCheck=0
function billingDetail(root,r,q){
 add(root,'h3','Facturation ponctuelle · TEST')
 add(root,'small','Simulation sans valeur comptable. Mensualités et commissions exclues. Aucun envoi.')
 if(!testKeyReady)add(root,'p','Aperçus disponibles. Liens désactivés tant que la clé Stripe TEST dédiée est absente.')
 for(const part of ['advance','balance']){
  if(!q[part])continue
  const bill=r.testBilling?.[q.ref+'-'+part], box=add(root,'div','','memo')
  const args={id:r.id,revision:r.revision||0,part,ref:q.ref}
  const label=part==='advance'?'Acompte':q.advance?'Solde':'Total'
  add(box,'b',label+' · '+money(q[part]/100))
  if(!bill){
   const due=ctrl(box,'Échéance TEST');due.type='date';due.min=billingDay();due.required=true
   bind(add(box,'button','Préparer la facture TEST'),async()=>{
    if(!due.reportValidity())return
    await api('testInvoice',{...args,due:due.value});await load()
   })
   continue
  }
  add(box,'p',bill.number+' · '+billLabel(bill)+' · Échéance '+bill.due)
  const bar=add(box,'div','','flex')
  bind(add(bar,'button','Aperçu PDF','alt'),async()=>pdfModal(bill.number,async()=>(await api('testPdf',args)).pdf))
  if(bill.status==='paid'||!testKeyReady)continue
  if(!['Signé','Terminé'].includes(r.stage)){add(box,'small','Lien disponible après signature.');continue}
  if(part==='balance'&&q.advance&&r.testBilling[q.ref+'-advance']?.status!=='paid'){add(box,'small','Acompte TEST à régler en premier.');continue}
  if(bill.url)bind(add(bar,'button','Copier le lien TEST','alt'),async()=>{await navigator.clipboard.writeText(bill.url);say('Lien TEST copié.')})
  const create=['draft','expired'].includes(bill.status)
  bind(add(bar,'button',create?'Créer le lien TEST':'Vérifier sur Stripe'),async()=>{
   if(create&&!confirm('Créer un lien Stripe TEST de '+money(bill.cents/100)+' sans envoi ?'))return
   await api('testCheckout',{...args,create});await load()
  })
 }
}
function billLabel(b){
 return ({draft:'Préparée',open:'En attente',paid:'Réglée en test',expired:'Lien expiré',complete:'Traitement en cours'})[b.status]
}
function subscriptionPanel(p,rs){
 const today=CDBDay.day(Date.now()),s=CDBRecurring.summary(rs,today)
 const tiles=add(p,'div','','tiles')
 for(const [label,value] of [['Mensuel actif · MRR',money(s.mrr/100)],['Annualisé · ARR',money(s.arr/100)],['Contrats actifs',s.live.length],['Alertes',s.alerts.length]]){
  const cell=add(tiles,'div','','memo');add(cell,'small',label);add(cell,'h2',String(value))
 }
 add(p,'p','Montants HT du CRM, hors commissions et simulations Stripe. L’ARR correspond à 12 fois le MRR actuel. Ce ne sont pas des encaissements.')
 const forecast=add(p,'details','','memo')
 add(forecast,'summary','Prévisions · '+money(s.forecast.reduce((n,f)=>n+f.amount,0)/100)+' sur les 12 mois affichés')
 add(forecast,'small','Échéances à venir, mois courant inclus, si les abonnements actifs continuent. Les dates absentes et les échéances déjà passées sont exclues.')
 for(const f of s.forecast){
  const line=add(forecast,'div','','projectLine')
  add(line,'span',new Date(f.month+'-01T12:00Z').toLocaleDateString('fr-FR',{month:'long',year:'numeric'}))
  add(line,'strong',money(f.amount/100))
 }
 if(!s.rows.length)add(p,'p','Les dossiers signés ou terminés avec une mensualité apparaîtront ici.')
 const filter=ctrl(p,'Statut du suivi','select');opt(filter,'Tous les abonnements','')
 for(const k of CDBRecurring.states)opt(filter,k,k)
 const grid=add(p,'div','','pair')
 function draw(){
  grid.replaceChildren()
  for(const r of s.rows.filter(r=>!filter.value||(r.plan||'À confirmer')===filter.value)){
   const box=add(grid,'section','','projectCard')
   add(box,'h2',company(r)||r.name||r.email)
   add(box,'p',[service(r),money(CDBRecurring.cents(r)/100)+' HT / mois'].filter(Boolean).join(' · '))
   for(const a of s.alerts.filter(x=>x.r===r))add(box,'p',a.label,a.late?'late':'')
   const plan=ctrl(box,'Statut interne','select')
   for(const k of CDBRecurring.states)opt(plan,k,k)
   plan.value=r.plan||'À confirmer'
   const renewal=ctrl(box,'Prochaine échéance','input',r.renewal||'');renewal.type='date'
   const end=ctrl(box,'Fin du contrat (facultatif)','input',r.planEnd||'');end.type='date'
   const request={id:r.id,revision:r.revision||0}
   const actions=add(box,'div','','flex')
   add(actions,'button','Dossier','alt').onclick=()=>show(r)
   bind(add(actions,'button','Enregistrer'),async()=>{
    if(['Résilié','Suspendu'].includes(plan.value)&&plan.value!==r.plan&&!confirm('Confirmer le statut « '+plan.value+' » dans le CRM uniquement ?'))return
    await api('subscription',{...request,plan:plan.value,renewal:renewal.value,planEnd:end.value});await load()
   })
   if(s.events.includes(r))bind(add(box,'button','Confirmer le renouvellement','alt'),async()=>{
    if(plan.value!==r.plan||renewal.value!==r.renewal||end.value!==(r.planEnd||''))throw Error('Enregistre tes modifications avant de renouveler.')
    if(!confirm('Décaler l’échéance enregistrée du '+targetLabel(r.renewal)+' d’un mois ? Aucun paiement ne sera enregistré.'))return
    await api('subscription',{...request,advance:true});await load()
   })
   const test=add(box,'details','','memo')
   add(test,'summary','Stripe TEST · lecture seule')
   const x=r.stripeSubscriptionTest
   if(x)add(test,'p',x.status+(x.cancel?' · résiliation prévue':'')+(x.end?' · fin de période '+date(x.end):'')+' · vérifié le '+date(x.checked))
   if(testKeyReady){
    const ref=ctrl(test,'Référence Stripe TEST','input',x?.id||'');ref.placeholder='sub_…'
    bind(add(test,'button','Synchroniser le statut TEST','alt'),async()=>{
     await api('subscriptionTest',{...request,subscription:ref.value.trim()});await load();say('Statut TEST mis à jour. Aucun changement de revenu.')
    })
   }else add(test,'small','Clé Stripe TEST dédiée à configurer.')
  }
 }
 filter.onchange=draw;draw()
}

function billingPanel(p,rs){
 const entries=rs.filter(r=>!r.archived&&billingStages.includes(r.stage)).flatMap(r=>{
  const q=r.docs?.find(d=>d.kind==='Devis')
  return Object.values(r.testBilling||{}).filter(b=>b.ref===q?.ref).map(b=>({r,b}))
 }).sort((a,b)=>a.b.due.localeCompare(b.b.due))
 const today=billingDay(),paid=b=>b.status==='paid',lateBill=b=>['open','expired'].includes(b.status)&&b.due<today
 add(p,'p','TEST · Simulations uniquement, sans envoi ni effet sur les encaissements réels.')
 const grid=add(p,'div','','tiles')
 for(const [name,match] of [['Réglé en test',paid],['Reste à payer',b=>!paid(b)&&b.status!=='draft'],['Dont en retard',lateBill],['À préparer pour paiement',b=>b.status==='draft']]){
  const cell=add(grid,'div','','memo')
  add(cell,'small',name);add(cell,'h2',money(entries.reduce((s,{b})=>s+(match(b)?b.cents:0),0)/100))
 }
 add(p,'h2','Échéances et relances internes')
 if(!entries.length)add(p,'p','Prépare une facture depuis les documents d’un dossier avec devis accepté.')
 for(const {r,b} of entries){
  const row=add(p,'button',company(r)||r.name||r.email,'card')
  add(row,'small',b.number+' · '+money(b.cents/100)+' · '+billLabel(b))
  add(row,'small',(lateBill(b)?'À relancer depuis le ':'Échéance ')+b.due,lateBill(b)?'late':'')
  row.onclick=()=>show(r)
 }
 const ready=rs.filter(r=>!r.archived&&billingStages.includes(r.stage)&&r.docs?.find(d=>d.kind==='Devis')?.net>0)
 if(ready.length){add(p,'h2','Dossiers facturables');for(const r of ready)card(p,r)}
 const pending=entries.filter(({b,r})=>['open','complete'].includes(b.status)&&['Signé','Terminé'].includes(r.stage))
 if(!pending.length||!testKeyReady||syncingBills||Date.now()-lastBillCheck<60000)return
 syncingBills=true;lastBillCheck=Date.now()
 const info=add(p,'p','Vérification des règlements TEST…')
 ;(async()=>{
  let failed=0
  try{
   for(const {r,b} of pending){
    if(view!==13)break
    try{await api('testCheckout',{id:r.id,revision:r.revision||0,ref:b.ref,part:b.part,create:false})}catch{failed++}
   }
   if(view===13)await load()
   if(failed)say('Certaines sessions TEST restent à vérifier.','error')
  }catch{info.textContent='Actualisation impossible.'}finally{syncingBills=false}
 })()
}
let pushReg,deviceSub
function pushState(text,active=false,canStart=false){
 $('alertState').textContent=text
 $('enableAlerts').hidden=!canStart
 $('testAlerts').hidden=!active
 $('disableAlerts').hidden=!active&&!deviceSub
}
async function inspectAlerts(){
 const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
 if(ios&&!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches)return pushState('Sur iPhone, ajoute ce CRM à l’écran d’accueil depuis Safari, puis ouvre son icône CDB CRM.')
 if(!('serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window))return pushState('Notifications indisponibles ici. Sur iPhone, utilise l’app installée avec iOS 16.4 ou plus récent.')
 if(Notification.permission==='denied')return pushState('Autorise les notifications dans les réglages de cet appareil, puis rouvre le CRM.')
 pushState('Vérification de cet appareil…')
 try{
 pushReg=await navigator.serviceWorker.register('/crm-notifications.js',{scope:'/workspace'})
 await navigator.serviceWorker.ready
 deviceSub=await pushReg.pushManager.getSubscription()
 const active=deviceSub&&(await api('pushStatus',{subscription:deviceSub.toJSON()})).active
 pushState(active?'Actives sur cet appareil':'Inactives sur cet appareil',!!active,!active)
 }catch(e){pushState('Vérification impossible. Ferme et rouvre ce panneau pour réessayer.')}
}
$('mobileAlerts').ontoggle=()=>{if($('mobileAlerts').open)inspectAlerts()}
bind($('enableAlerts'),async()=>{
 const permission=await Notification.requestPermission()
 if(permission!=='granted')return pushState('Autorisation non accordée. Vérifie les réglages de notifications.',false,permission==='default')
 const {publicKey}=await api('pushKey')
 const raw=publicKey.replace(/-/g,'+').replace(/_/g,'/')
 const key=Uint8Array.from(atob(raw.padEnd(Math.ceil(raw.length/4)*4,'=')),x=>x.charCodeAt(0))
 deviceSub=await pushReg.pushManager.getSubscription()||await pushReg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
 await api('pushOn',{subscription:deviceSub.toJSON()})
 pushState('Actives sur cet appareil. Tu peux envoyer un test.',true)
})
bind($('testAlerts'),async()=>{
 const {sent}=await api('pushTest',{subscription:deviceSub.toJSON()})
 if(!sent)await inspectAlerts()
 $('alertState').textContent=sent?'Test transmis. Vérifie les notifications de cet appareil.':'Test non transmis. Vérifie les autorisations et réessaie.'
})
bind($('disableAlerts'),async()=>{
 await api('pushOff',{subscription:deviceSub.toJSON()})
 await deviceSub.unsubscribe()
 deviceSub=null
 pushState('Désactivées sur cet appareil',false,true)
})

load().catch(e=>{if(e.message!=='Connexion requise')say(e.message)})


// Outils privés du Workspace
function studioLinks(parent){
 const links=add(parent,'nav','','studioLinks')
 links.setAttribute('aria-label','Accès rapides')
 for(const [name,url] of [
  ['Instagram','https://www.instagram.com/cdbprojects'],
  ['Facebook','https://www.facebook.com/cdlnetwork'],
  ['Pinterest','https://www.pinterest.com/cdbproject'],
  ['TikTok','https://www.tiktok.com/@cdbprojects'],
  ['LinkedIn','https://www.linkedin.com/company/cdbprojects'],
  ['YouTube','https://www.youtube.com/@CDBProject'],
  ['Apple Books','https://itunesconnect.apple.com/'],['Etsy','https://www.etsy.com/your/shops/me/dashboard'],
  ['X / Twitter','https://x.com/CDBProjects'],['Cal.com','https://app.cal.com/bookings'],
  ['Notion','https://www.notion.so/'],['Claude','https://claude.ai/new'],
  ['ChatGPT','https://chatgpt.com/'],['Gemini','https://gemini.google.com/app']
 ].sort(([a],[b])=>a.localeCompare(b,'fr'))){
  const link=add(links,'a',name+' ↗')
  link.href=url;link.target='_blank';link.rel='noopener noreferrer'
  link.title=name+' · Nouvel onglet'
 }
}
function filloutPanel(parent,forms){
 const section=add(parent,'section','','studioForms')
 add(section,'h2','Réponses Fillout')
 add(section,'p','Chaque réponse reçue crée un dossier. Vérifie le webhook dans Fillout si aucune réponse ne remonte.')
 for(const [i,{name}] of forms.entries()){
  const records=data.filter(r=>r.form===name&&r.source==='Fillout'&&r.stage!=='Test').sort((a,b)=>b.created-a.created)
  const row=add(section,'div','','studioRow')
  const title=add(row,'div')
  add(title,'strong',name)
  add(title,'small',records.length?records.length+' · Dernière réception le '+new Date(records[0].created).toLocaleString('fr-FR'):'Aucune réponse hors tests')
  if(records.length)add(row,'button','Voir le dernier','alt').onclick=()=>show(records[0])
  bind(add(row,'button','Copier le webhook','alt'),async()=>{
   const result=api('hook',{i})
   if(window.ClipboardItem&&navigator.clipboard?.write){
    await navigator.clipboard.write([new ClipboardItem({'text/plain':result.then(({url})=>new Blob([url],{type:'text/plain'}))})])
   }else await navigator.clipboard.writeText((await result).url)
   say('Adresse confidentielle copiée · '+name)
  })
 }
}
function promptBrowser(parent){
 const box=add(parent,'section','','studioLibrary')
 const header=add(box,'div','','studioRow')
 const search=add(header,'input')
 search.type='search';search.placeholder='Rechercher un titre ou une catégorie';search.setAttribute('aria-label',search.placeholder)
 const refresh=add(header,'button','Actualiser Notion','alt')
 const status=add(box,'p');status.setAttribute('role','status')
 const result=add(box,'div','','studioResults')
 let pages=[],version=0
 const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 function list(){
  version++;result.replaceChildren()
  const matches=pages.filter(x=>norm(x.category+' '+x.title).includes(norm(search.value.trim())))
  status.textContent=matches.length+' / '+pages.length+' prompts'
  let category
  for(const item of matches){
   if(category!==item.category)add(result,'h3',category=item.category)
   add(result,'button',item.title,'alt').onclick=()=>openPrompt(item)
  }
 }
 async function openPrompt(item){
  const run=++version
  result.replaceChildren();status.textContent='Lecture dans Notion…'
  add(result,'button','← Résultats','alt').onclick=list
  add(result,'h2',item.title)
  box.scrollIntoView({block:'start'})
  try{
   const {text}=await api('promptLibrary',{page:item.page,key:item.key})
   if(run!==version||!box.isConnected)return
   status.textContent=item.category
   if(!text){add(result,'p','Cette page ne contient aucun texte lisible.');return}
   const copy=add(result,'button','Copier le prompt')
   const content=add(result,'pre',text)
   copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(text);copy.textContent='Copié ✓'}
    catch{window.getSelection().selectAllChildren(content);status.textContent='Texte sélectionné. Choisis Copier.'}
   }
  }catch{if(run===version)status.textContent='Lecture impossible. Actualise la bibliothèque et réessaie.'}
 }
 async function sync(){
  version++;result.replaceChildren();search.disabled=refresh.disabled=true;status.textContent='Chargement depuis Notion…'
  try{pages=(await api('promptLibrary')).pages;list();search.disabled=false}
  catch{status.textContent='Notion inaccessible. Vérifie le partage de la page Prompts avec la connexion du CRM, puis réessaie.'}
  finally{refresh.disabled=false}
 }
 search.oninput=list;refresh.onclick=sync;sync()
}
