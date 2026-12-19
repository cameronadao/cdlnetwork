'use strict';
// CDB Workspace · Prospection (Apollo + import CSV).
// Chargé avant workspace.js : les fonctions d'interface utilisent ses utilitaires (add, api, bind, ctrl, opt, say, date, show, data, view)
// uniquement au moment de l'appel. Le cœur (CDBProspect) n'utilise pas le DOM et est testé sous Node.
(function(root){
 const STATUSES=['Nouveau','À qualifier','Qualifié','À contacter','Contacté','En discussion','Non intéressé','Converti']
 const FIELDS={
  contacts:['firstName','lastName','email','phone','title','company','industry','size','website','domain','linkedin','city','country'],
  accounts:['company','industry','size','website','domain','linkedin','phone','city','country']
 }
 const LABELS={firstName:'Prénom',lastName:'Nom',email:'E-mail professionnel',phone:'Téléphone professionnel',title:'Fonction',company:'Entreprise',industry:'Secteur',size:'Taille de l’entreprise',website:'Site internet',domain:'Domaine',linkedin:'LinkedIn',city:'Ville',country:'Pays',apolloId:'Identifiant Apollo',notes:'Notes internes'}
 const LIMITS={bytes:5*1024*1024,rows:5000,columns:200,batch:250}
 // ---- Normalisation : identique à netlify/functions/_shared/prospecting.mjs (vérifié par les tests) ----
 const str=(v,n=180)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n)
 function normEmail(v){
  const s=str(v,254).toLowerCase()
  return /^[^\s@,;<>"()]+@[^\s@,;<>"()]+\.[a-z]{2,63}$/.test(s)&&!/not_unlocked|@domain\.com$/.test(s)?s:''
 }
 function normDomain(v){
  let s=str(v,300).toLowerCase()
  if(!s)return ''
  s=s.replace(/^[a-z][a-z0-9+.-]*:\/\//,'').split(/[\/?#]/)[0].replace(/^[^@]*@/,'').replace(/:\d+$/,'').replace(/\.$/,'')
  try{s=new URL('http://'+s).hostname}catch{return ''}
  s=s.replace(/^www\./,'')
  return /^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(s)?s:''
 }
 function normLinkedin(v){
  let s=str(v,300).toLowerCase()
  if(!s)return ''
  s=s.replace(/^[a-z]+:\/\//,'').replace(/^([a-z]{2}|www|m|mobile)\./,'').split(/[?#]/)[0].replace(/\/+$/,'')
  const m=s.match(/^linkedin\.com\/(in|company|pub|school)\/([^\/\s]+)/)
  if(!m)return ''
  let slug=m[2]
  try{slug=decodeURIComponent(slug)}catch{}
  return 'linkedin.com/'+m[1]+'/'+slug
 }
 const normText=v=>str(v,300).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/\b(sas|sasu|sarl|eurl|sa|sci|scop|inc|ltd|llc|gmbh|corp|co|the|groupe|group)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim()
 const linkedinUrl=v=>{const n=normLinkedin(v);return n?'https://www.'+n:''}
 function webUrl(v){
  let s=str(v,300)
  if(!s)return ''
  if(!/^https?:\/\//i.test(s))s='https://'+s
  try{const u=new URL(s);return ['http:','https:'].includes(u.protocol)&&normDomain(u.hostname)?u.origin+(u.pathname==='/'?'':u.pathname):''}catch{return ''}
 }
 const phoneOf=v=>{const s=str(v,50);return /^[+\d\s().\-\/]{6,50}$/.test(s)&&/\d{6}/.test(s.replace(/\D/g,''))?s:''}
 const apolloOf=v=>{const s=str(v,64);return /^[A-Za-z0-9_-]{6,64}$/.test(s)?s:''}
 function cleanItem(kind,raw){
  const o={}
  for(const f of FIELDS[kind]){
   const v=raw?.[f]
   const c=f==='email'?normEmail(v):f==='domain'?normDomain(v):f==='linkedin'?linkedinUrl(v):f==='website'?webUrl(v):f==='phone'?phoneOf(v):f==='size'?str(v,40):str(v)
   if(c)o[f]=c
  }
  if(!o.domain&&o.website)o.domain=normDomain(o.website)
  const id=apolloOf(raw?.apolloId)
  if(id)o.apolloId=id
  const notes=str(raw?.notes,4000)
  if(notes)o.notes=notes
  return o
 }
 function invalid(kind,raw,item,strict){
  if(strict&&str(raw?.email)&&!item.email)return 'e-mail invalide'
  if(strict&&str(raw?.linkedin)&&!item.linkedin)return 'URL LinkedIn invalide'
  if(kind==='contacts')return item.apolloId||item.email||item.linkedin||((item.firstName||item.lastName)&&item.company)?'':'identifiant manquant (e-mail, LinkedIn, ou nom et entreprise)'
  return item.apolloId||item.company||item.domain?'':'nom d’entreprise ou domaine manquant'
 }
 const fullName=r=>[r.firstName,r.lastName].filter(Boolean).join(' ')
 const fuzzyKey=(kind,r)=>kind==='contacts'?(fullName(r)&&r.company?normText(fullName(r))+'|'+normText(r.company):''):normText(r.company)
 function buildIndex(kind,list){
  const ix={apollo:new Map(),email:new Map(),linkedin:new Map(),domain:new Map(),fuzzy:new Map()}
  for(const r of list)addToIndex(kind,ix,r)
  return ix
 }
 function addToIndex(kind,ix,r){
  for(const a of [r.apolloId,...(r.alias||[])])if(a&&!ix.apollo.has(a))ix.apollo.set(a,r)
  if(kind==='contacts'){
   if(r.email&&!ix.email.has(r.email))ix.email.set(r.email,r)
   const l=normLinkedin(r.linkedin);if(l&&!ix.linkedin.has(l))ix.linkedin.set(l,r)
  }else if(r.domain&&!ix.domain.has(r.domain))ix.domain.set(r.domain,r)
  const k=fuzzyKey(kind,r)
  if(k){if(!ix.fuzzy.has(k))ix.fuzzy.set(k,[]);if(!ix.fuzzy.get(k).includes(r))ix.fuzzy.get(k).push(r)}
 }
 function strongMatches(kind,ix,item){
  const out=[],push=(r,via)=>{if(r&&!out.some(x=>x.r===r))out.push({r,via})}
  if(item.apolloId)push(ix.apollo.get(item.apolloId),'apollo')
  if(kind==='contacts'){
   if(item.email)push(ix.email.get(item.email),'email')
   const l=normLinkedin(item.linkedin);if(l)push(ix.linkedin.get(l),'linkedin')
  }else if(item.domain)push(ix.domain.get(item.domain),'domain')
  return out
 }
 const fuzzyMatches=(kind,ix,item)=>{const k=fuzzyKey(kind,item);return k?(ix.fuzzy.get(k)||[]).filter(r=>r!==item):[]}
 // ---- CSV ----
 function decode(buffer){
  const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer)
  let text
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{text=new TextDecoder('windows-1252').decode(bytes)}
  return text.replace(/^\uFEFF/,'')
 }
 function detectSeparator(text){
  const counts={',':0,';':0,'\t':0}
  let quoted=false
  for(let i=0;i<text.length&&i<20000;i++){
   const ch=text[i]
   if(ch==='"'){if(quoted&&text[i+1]==='"')i++;else quoted=!quoted}
   else if(!quoted&&(ch==='\n'||ch==='\r'))break
   else if(!quoted&&ch in counts)counts[ch]++
  }
  const best=Object.entries(counts).sort((a,b)=>b[1]-a[1])
  if(!best[0][1])return ','
  return best[0][1]===best[1][1]&&counts[';']===best[0][1]?';':best[0][0]
 }
 // RFC 4180 : champs entre guillemets, guillemets doublés, retours à la ligne dans les champs, CRLF.
 function parseCSV(text,sep=detectSeparator(text),maxRows=Infinity){
  const rows=[];let row=[],field='',quoted=false,i=0
  const end=()=>{row.push(field);field='';if(row.some(c=>c.trim()!==''))rows.push(row);row=[]}
  for(;i<text.length;i++){
   const ch=text[i]
   if(quoted){
    if(ch==='"'){if(text[i+1]==='"'){field+='"';i++}else quoted=false}
    else field+=ch
   }else if(ch==='"'&&field.trim()==='')field='',quoted=true
   else if(ch===sep){row.push(field);field=''}
   else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;end();if(rows.length>maxRows)break}
   else field+=ch
  }
  if(field!==''||row.length)end()
  return {rows,separator:sep,unterminated:quoted}
 }
 const header=h=>String(h??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
 const SYNONYMS={
  contacts:{
   firstName:['first name','firstname','prenom','given name'],
   lastName:['last name','lastname','nom de famille','nom','surname','family name'],
   email:['email','e mail','work email','email address','adresse e mail','adresse email','email professionnel','e mail professionnel','courriel'],
   phone:['work direct phone','corporate phone','telephone professionnel','tel professionnel','phone','telephone','phone number','numero de telephone','tel','first phone'],
   title:['title','job title','fonction','poste','intitule de poste','position'],
   company:['company','company name','entreprise','societe','organisation','organization','account name','raison sociale','company name for emails'],
   industry:['industry','secteur','secteur d activite','industrie'],
   size:['employees','number of employees','nombre d employes','effectif','taille','taille de l entreprise','company size','headcount'],
   website:['website','company website','site internet','site web','site','url'],
   domain:['domain','company domain','primary domain','domaine'],
   linkedin:['person linkedin url','linkedin url','linkedin','profil linkedin','url linkedin','linkedin profile'],
   city:['city','ville','person city'],
   country:['country','pays','person country'],
   apolloId:['apollo contact id','apollo id','id apollo','identifiant apollo'],
   notes:['notes internes','notes','note','commentaires','commentaire','comments']
  },
  accounts:{
   company:['company','company name','account name','name','entreprise','societe','raison sociale','organisation','organization','nom'],
   industry:['industry','secteur','secteur d activite','industrie'],
   size:['employees','number of employees','nombre d employes','effectif','taille','taille de l entreprise','company size','headcount'],
   website:['website','company website','site internet','site web','site','url'],
   domain:['domain','company domain','primary domain','domaine'],
   linkedin:['company linkedin url','linkedin url','linkedin','linkedin entreprise','page linkedin'],
   phone:['company phone','corporate phone','phone','telephone','telephone standard','standard'],
   city:['company city','city','ville'],
   country:['company country','country','pays'],
   apolloId:['apollo account id','apollo id','account id','id apollo','identifiant apollo'],
   notes:['notes internes','notes','note','commentaires','commentaire','comments']
  }
 }
 const mappable=kind=>[...FIELDS[kind],'apolloId','notes']
 function guessMapping(headers,kind){
  const norm=headers.map(header),used=new Set(),map={}
  for(const f of mappable(kind)){
   for(const s of SYNONYMS[kind][f]){
    const i=norm.findIndex((h,j)=>h===s&&!used.has(j))
    if(i>=0){map[f]=i;used.add(i);break}
   }
  }
  return map
 }
 function buildRows(rows,mapping){
  return rows.map((cells,i)=>{
   const o={line:i+1}
   for(const [f,col] of Object.entries(mapping))if(Number.isInteger(col)&&col>=0&&cells[col]!=null)o[f]=cells[col]
   return o
  })
 }
 // Simulation locale de l'import (même logique que le serveur) pour l'aperçu.
 function classify(kind,list,raws,crm){
  const ix=buildIndex(kind,list),seen=new Set(),out=[]
  for(const raw of raws){
   const item=cleanItem(kind,raw),why=invalid(kind,raw,item,true)
   if(why){out.push({line:raw.line,item,state:'invalid',text:'Invalide · '+why});continue}
   const strong=strongMatches(kind,ix,item),inCRM=crm?crm(item):null
   let res
   if(strong.length&&strong[0].r.__new){res={state:'duplicate',text:'Doublon dans le fichier ('+strong[0].via+')'}}
   else if(strong.length&&!(strong[0].via!=='apollo'&&item.apolloId&&strong[0].r.apolloId&&strong[0].r.apolloId!==item.apolloId)){res={state:'update',text:'Déjà présent · correspondance '+({apollo:'Apollo',email:'e-mail',linkedin:'LinkedIn',domain:'domaine'})[strong[0].via]}}
   else{
    const fuzzy=fuzzyMatches(kind,ix,item)
    res=strong.length||fuzzy.length?{state:'review',text:'Nouveau · doublon possible à vérifier'}:{state:'new',text:'Nouveau'}
    const rec={...item,__new:true};addToIndex(kind,ix,rec);seen.add(rec)
   }
   if(inCRM)res.text+=' · déjà dans le CRM'
   out.push({line:raw.line,item,crm:!!inCRM,...res})
  }
  return out
 }
 root.CDBProspect={STATUSES,FIELDS,LABELS,LIMITS,str,normEmail,normDomain,normLinkedin,normText,cleanItem,invalid,fullName,buildIndex,strongMatches,fuzzyMatches,decode,detectSeparator,parseCSV,guessMapping,buildRows,classify,mappable}
})(globalThis)

// ======================= Interface =======================
const prosTabs=['Vue d’ensemble','Contacts','Entreprises','Import CSV','Historique']
const prosState={loaded:false,loading:null,contacts:[],accounts:[],history:[],apolloReady:false,tab:0,busy:false,message:'',limit:60,
 filters:{contacts:{q:'',status:'',source:'',flag:''},accounts:{q:'',status:'',source:'',flag:''}},scope:{contacts:'Actifs',accounts:'Actifs'},selected:{contacts:new Set(),accounts:new Set()},csv:null}
const freeMail=/^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|icloud|me|mac|aol|gmx|proton|protonmail|orange|wanadoo|free|sfr|laposte|bbox|neuf|numericable|yandex|mail)\./
async function prosLoad(){
 const v=await api('prospects')
 // Fiches dans la corbeille : visibles uniquement dans la Corbeille du CRM.
 Object.assign(prosState,{loaded:true,contacts:(v.contacts||[]).filter(r=>!r.deleted),accounts:(v.accounts||[]).filter(r=>!r.deleted),history:v.history||[],apolloReady:!!v.apolloReady})
 for(const k of ['contacts','accounts']){const ids=new Set(prosState[k].map(r=>r.id));for(const id of [...prosState.selected[k]])if(!ids.has(id))prosState.selected[k].delete(id)}
}
function prospectionPanel(p){
 const box=add(p,'div','','prospection')
 if(!prosState.loaded){
  add(box,'p','Chargement des prospects…')
  ;(prosState.loading||=prosLoad().finally(()=>prosState.loading=null))
   .then(()=>{if(box.isConnected)prosRender(box)}).catch(e=>{box.replaceChildren();add(box,'p',e.message)})
  return
 }
 prosRender(box)
}
function prosRedraw(){const box=document.querySelector('.prospection');if(box)prosRender(box)}
// Correspondances avec les dossiers commerciaux existants (calculées dans le navigateur, sans lecture serveur).
function prosCRMIndex(){
 const email=new Map(),linkedin=new Map(),domain=new Map(),byId=new Map()
 for(const r of (typeof data!=='undefined'?data:[])){
  byId.set(r.id,r)
  if(r.stage==='Test')continue
  const e=CDBProspect.normEmail(r.email)
  if(e&&!email.has(e))email.set(e,r)
  const l=CDBProspect.normLinkedin(r.apollo?.linkedin);if(l&&!linkedin.has(l))linkedin.set(l,r)
  for(const d of [CDBProspect.normDomain(r.apollo?.domain),e&&!freeMail.test(e.split('@')[1])?CDBProspect.normDomain(e.split('@')[1]):''])if(d&&!domain.has(d))domain.set(d,r)
 }
 return {byId,match(kind,x){
  if(x.leadId)return byId.get(x.leadId)||{id:x.leadId,name:'Dossier lié'}
  if(kind==='contacts')return email.get(CDBProspect.normEmail(x.email))||linkedin.get(CDBProspect.normLinkedin(x.linkedin))||null
  return domain.get(CDBProspect.normDomain(x.domain))||null
 }}
}
const prosName=(kind,r)=>kind==='contacts'?(CDBProspect.fullName(r)||r.email||r.linkedin||'Contact sans nom'):(r.company||r.domain||'Entreprise sans nom')
const prosRun=x=>x.type+' · '+x.state+' · '+(x.fetched||0)+' récupéré(s), '+(x.created||0)+' création(s), '+(x.updated||0)+' mise(s) à jour, '+(x.duplicates||0)+' doublon(s), '+(x.errors||0)+' erreur(s)'
function prosRender(box){
 box.replaceChildren()
 const crm=prosCRMIndex()
 prosSyncBar(box)
 const nav=add(box,'div','','prTabs')
 nav.setAttribute('role','tablist')
 prosTabs.forEach((t,i)=>{
  const n=i===1?' · '+prosState.contacts.length:i===2?' · '+prosState.accounts.length:''
  const b=add(nav,'button',t+n,i===prosState.tab?'':'alt');b.setAttribute('role','tab');b.setAttribute('aria-selected',String(i===prosState.tab))
  b.onclick=()=>{prosState.tab=i;prosState.limit=60;prosRender(box)}
 })
 const body=add(box,'div','','prBody')
 if(prosState.tab===0)prosOverview(body,crm)
 else if(prosState.tab===1)prosList(body,'contacts',crm)
 else if(prosState.tab===2)prosList(body,'accounts',crm)
 else if(prosState.tab===3)prosImport(body,crm)
 else prosHistory(body)
}
function prosSyncBar(box){
 const s=add(box,'section','','prSync')
 const top=add(s,'div','','spread');add(top,'strong','Apollo → CDB Workspace')
 const a=add(top,'a','Ouvrir Apollo ↗');a.href='https://app.apollo.io/';a.target='_blank';a.rel='noopener noreferrer'
 const bar=add(s,'div','','flex')
 for(const [txt,kinds] of [['Synchroniser les contacts',['contacts']],['Synchroniser les entreprises',['accounts']],['Tout synchroniser',['contacts','accounts']]]){
  const b=add(bar,'button',txt,kinds.length>1?'':'alt');b.disabled=!prosState.apolloReady||prosState.busy
  b.onclick=()=>prosSync(kinds,s)
 }
 const st=add(s,'p',prosState.message,'prStatus');st.setAttribute('role','status')
 add(s,'small',prosState.apolloReady?'Lecture seule des contacts et comptes enregistrés dans Apollo. Rien n’est supprimé localement, les statuts, notes et champs corrigés à la main sont conservés, aucun dossier commercial n’est créé.':'Apollo n’est pas encore configuré : la synchronisation est indisponible. L’import CSV reste utilisable. Configuration dans Vue d’ensemble › Connexions.')
}
async function prosSync(kinds,s){
 if(prosState.busy)return
 prosState.busy=true;s.querySelectorAll('button').forEach(b=>b.disabled=true)
 const st=s.querySelector('.prStatus'),parts=[]
 try{
  for(const kind of kinds){
   const label=kind==='contacts'?'Contacts':'Entreprises'
   let page=1,runId=null,run=null,stop=false
   while(page){
    st.textContent=label+' · page '+page+'…'
    try{const v=await api('prSync',{kind,page,runId});runId=v.runId;run=v.run;page=v.nextPage}
    catch(e){
     run=e.body?.run||null;page=null
     parts.push(label+' · '+e.message+(e.body?.retryAfter?' Nouvel essai possible dans '+e.body.retryAfter+' s.':''))
     if([401,429,503].includes(e.status))stop=true
    }
   }
   if(run)parts.push(prosRun(run))
   if(stop)break
  }
 }finally{
  prosState.busy=false;prosState.message=parts.join(' / ')
  try{await prosLoad()}catch(e){prosState.message+=' / '+e.message}
  prosRedraw();say(parts.at(-1)||'')
 }
}
function prosTile(p,label,value,fn,hint){
 const b=add(p,'button',label);add(b,'strong',String(value));if(hint)add(b,'small',hint);b.onclick=fn;return b
}
function prosOverview(p,crm){
 const contacts=prosState.contacts.filter(r=>!r.archived),accounts=prosState.accounts.filter(r=>!r.archived),history=prosState.history
 const inCRM=contacts.filter(r=>crm.match('contacts',r))
 const dupes=[...contacts,...accounts].filter(r=>r.review?.length)
 const crmOnly=contacts.filter(r=>!r.leadId&&crm.match('contacts',r))
 const lastSync=history.find(x=>x.source==='Apollo'&&['Terminée','Partielle'].includes(x.state))
 const tiles=add(p,'div','','tiles prTiles')
 const goList=(kind,f)=>{prosState.tab=kind==='contacts'?1:2;Object.assign(prosState.filters[kind],{q:'',status:'',source:'',flag:''},f);prosRedraw()}
 prosTile(tiles,'Prospects',contacts.length,()=>goList('contacts',{}))
 prosTile(tiles,'Entreprises',accounts.length,()=>goList('accounts',{}))
 prosTile(tiles,'À qualifier',contacts.filter(r=>['Nouveau','À qualifier'].includes(r.status)).length,()=>goList('contacts',{flag:'qualify'}),'Nouveaux et à qualifier')
 prosTile(tiles,'Intégrés au CRM',inCRM.length,()=>goList('contacts',{flag:'crm'}),'Convertis ou e-mail déjà présent')
 prosTile(tiles,'Dernière synchronisation',lastSync?date(lastSync.updatedAt||lastSync.at):'Jamais',()=>{prosState.tab=4;prosRedraw()},lastSync?lastSync.type.replace('Synchronisation des ',''):'')
 prosTile(tiles,'Doublons détectés',dupes.length+crmOnly.length,()=>goList('contacts',{flag:'dup'}),dupes.length+' à vérifier · '+crmOnly.length+' déjà dans le CRM')
 const g=add(p,'div','','pair')
 const st=add(g,'section');add(st,'h2','Contacts par statut')
 for(const s of CDBProspect.STATUSES){
  const n=contacts.filter(r=>(r.status||'Nouveau')===s).length
  const b=add(st,'button',s+' · '+n,'alt');b.style.margin='3px';b.onclick=()=>goList('contacts',{status:s})
 }
 const h=add(g,'section');add(h,'h2','Dernières opérations')
 if(!history.length)add(h,'small','Aucune synchronisation ni import pour le moment.')
 for(const x of history.slice(0,4))add(h,'p',date(x.at)+' · '+prosRun(x))
 add(p,'small','Les données Apollo ne sont jamais inventées : seuls les champs renvoyés par Apollo ou présents dans le fichier sont enregistrés. Les e-mails non débloqués dans Apollo restent vides.')
}
function prosMatches(kind,r,f,crm){
 if(f.status&&(r.status||'Nouveau')!==f.status)return false
 if(f.source&&!(r.sources||[r.source]).includes(f.source))return false
 if(f.flag==='dup'&&!(r.review?.length||(!r.leadId&&crm.match(kind,r))))return false
 if(f.flag==='crm'&&!crm.match(kind,r))return false
 if(f.flag==='nocrm'&&crm.match(kind,r))return false
 if(f.flag==='qualify'&&!['Nouveau','À qualifier'].includes(r.status||'Nouveau'))return false
 if(f.q){
  const hay=CDBProspect.normText([...CDBProspect.FIELDS[kind].map(k=>r[k]),r.notes,r.status].join(' '))
  if(!CDBProspect.normText(f.q).split(' ').every(w=>hay.includes(w)))return false
 }
 return true
}
function prosList(p,kind,crm){
 const f=prosState.filters[kind],sel=prosState.selected[kind]
 const filters=add(p,'div','','prFilters')
 const q=add(filters,'input','');q.type='search';q.placeholder=kind==='contacts'?'Nom, e-mail, entreprise, fonction, ville…':'Entreprise, domaine, secteur, ville…';q.value=f.q;q.setAttribute('aria-label','Rechercher')
 const mk=(label,choices,key)=>{const s=add(filters,'select','');s.setAttribute('aria-label',label);for(const [t,v] of choices){const o=add(s,'option',t);o.value=v}s.value=f[key];s.onchange=()=>{f[key]=s.value;prosState.limit=60;draw()};return s}
 mk('Statut',[['Tous les statuts',''],...CDBProspect.STATUSES.map(x=>[x,x])],'status')
 mk('Source',[['Toutes les sources',''],['Apollo','Apollo'],['Import CSV','CSV']],'source')
 mk('Filtre',[['Tous',''],['Doublons à vérifier','dup'],['Déjà dans le CRM','crm'],['Hors CRM','nocrm'],['À qualifier','qualify']],'flag')
 dmScope(filters,prosState.scope[kind],v=>{prosState.scope[kind]=v;prosState.limit=60;draw()})
 const bulk=add(p,'div','','prBulk'),results=add(p,'div','','prResults')
 const find=id=>prosState[kind].find(r=>r.id===id),pitem=r=>({type:'prospect',kind,id:r.id,revision:r.rev||0,label:prosName(kind,r)}),after=async()=>{await prosLoad();prosRedraw()}
 const ctl=CDBUI.list({root:results,bar:bulk,label:kind==='contacts'?'Prospect':'Entreprise',selection:sel,
  open:id=>prosOpen(kind,id),
  actions:id=>{
   const r=find(id);if(!r)return {}
   const one=a=>a==='open'?[CDBData.LABELS.open,()=>prosOpen(kind,r.id),'primary']:[CDBData.LABELS[a],()=>dmAct(a,[pitem(r)],after),a==='trash'?'trash':'alt']
   const sw=CDBData.swipeActions('prospect',r)
   return {menu:CDBData.prospectActions(r).map(one),start:sw.start.map(one),end:sw.end.map(one)}
  },
  bulk:(ids,ui)=>{
   const chosen=prosState[kind].filter(r=>ids.includes(r.id))
   const status=add(ui.el,'select','');status.setAttribute('aria-label','Nouveau statut')
   for(const s of ['',...CDBProspect.STATUSES.filter(x=>x!=='Converti')]){const o=add(status,'option',s||'Changer le statut…');o.value=s}
   ui.button('Appliquer',async()=>{
    if(!status.value)throw Error('Choisis un statut.')
    const items=chosen.map(r=>({id:r.id,revision:r.rev||0}))
    if(items.length>500)throw Error('500 fiches maximum par modification groupée.')
    if(!confirm('Passer '+items.length+' fiche(s) au statut « '+status.value+' » ? Les fiches converties gardent leur statut.'))return false
    const v=await api('prUpdate',{kind,items,status:status.value})
    await prosLoad();prosRedraw()
    say(v.updated+' fiche(s) mise(s) à jour'+(v.conflicts?' · '+v.conflicts+' ignorée(s) car modifiée(s) entre-temps':''),v.conflicts?'warn':'success')
    return {remaining:[]}
   })
   if(chosen.some(r=>!r.archived))ui.button('Archiver',()=>dmAct('archive',chosen.map(pitem),after))
   if(chosen.some(r=>r.archived))ui.button('Désarchiver',()=>dmAct('unarchive',chosen.map(pitem),after))
   ui.button('Supprimer',()=>dmAct('trash',chosen.map(pitem),after),'trash')
  }})
 let timer
 q.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{f.q=q.value;prosState.limit=60;draw()},150)}
 function draw(){
  const rows=prosState[kind].filter(r=>CDBData.inScope(r,prosState.scope[kind])&&prosMatches(kind,r,f,crm)).sort((a,b)=>(b.importedAt||0)-(a.importedAt||0))
  results.replaceChildren();ctl.reset()
  if(!rows.length){
   const e=add(results,'div','','gEmpty')
   add(e,'strong',prosState[kind].length?'Aucun résultat':kind==='contacts'?'Aucun prospect importé':'Aucune entreprise importée')
   add(e,'p',prosState[kind].length?'Aucune fiche ne correspond aux filtres.':'Lance une synchronisation Apollo ou importe un fichier CSV depuis l’onglet Import.')
   ctl.done();return
  }
  add(results,'small',rows.length+' fiche'+(rows.length>1?'s':'')+' · appui long ou clic droit pour sélectionner','gHint')
  for(const r of rows.slice(0,prosState.limit)){
   const info=ctl.row(results,r.id,prosName(kind,r))
   const line=add(info,'span','','gLine');add(line,'b',prosName(kind,r));add(line,'span',r.status||'Nouveau','badge')
   add(info,'small',(kind==='contacts'?[r.title,r.company,r.email,r.city]:[r.domain,r.industry,r.size&&r.size+' salariés',r.city]).filter(Boolean).join(' · ')||'Informations non renseignées')
   const flags=add(info,'span','','prFlags')
   add(flags,'span',(r.sources||[r.source]).map(x=>x==='CSV'?'CSV':x).join(' + '))
   const lead=crm.match(kind,r)
   if(lead)add(flags,'span',r.leadId?'Converti':'Déjà dans le CRM','warn')
   if(r.review?.length)add(flags,'span','Doublon possible','warn')
   if(r.notes)add(flags,'span','Notes')
   if(r.archived)add(flags,'span','Archivé')
  }
  ctl.done()
  if(rows.length>prosState.limit)add(results,'button','Afficher plus ('+(rows.length-prosState.limit)+' restants)','alt').onclick=()=>{prosState.limit+=100;draw()}
 }
 draw()
}
function prosOpen(kind,id){
 const r=prosState[kind].find(x=>x.id===id)
 if(!r)return say('Fiche introuvable. Actualise la liste.')
 const d=$('prospectDialog'),crm=prosCRMIndex(),lead=crm.match(kind,r)
 d.replaceChildren()
 const head=add(d,'div','','spread');add(head,'h2',prosName(kind,r))
 prosMenu(head,kind,r,true)
 add(head,'button','Fermer','alt').onclick=()=>d.close()
 const flags=add(d,'div','','prFlags')
 add(flags,'span',r.status||'Nouveau','badge');add(flags,'span',(r.sources||[r.source]).join(' + '))
 if(lead)add(flags,'span',r.leadId?'Converti en dossier':'Déjà dans le CRM','warn')
 if(r.review?.length)add(flags,'span',r.review.length+' doublon(s) possible(s)','warn')
 add(d,'small',['Importé le '+date(r.importedAt),r.syncedAt?'Synchronisé le '+date(r.syncedAt):'',r.apolloId?'Identifiant Apollo '+r.apolloId:''].filter(Boolean).join(' · '))
 const links=add(d,'p','','flex')
 const link=(t,u)=>{const a=add(links,'a',t);a.href=u;a.target='_blank';a.rel='noopener noreferrer'}
 if(/^https:\/\/www\.linkedin\.com\//.test(r.linkedin))link('LinkedIn ↗',r.linkedin)
 if(/^https?:\/\//.test(r.website))link('Site internet ↗',r.website)
 if(r.apolloId)link('Voir dans Apollo ↗','https://app.apollo.io/#/'+(kind==='contacts'?'contacts/':'accounts/')+encodeURIComponent(r.apolloId))
 if(lead&&data.some(x=>x.id===lead.id))add(links,'button','Ouvrir le dossier CRM','alt').onclick=()=>{d.close();show(data.find(x=>x.id===lead.id))}
 const status=ctrl(d,'Statut','select')
 for(const s of CDBProspect.STATUSES){const o=add(status,'option',s);o.value=s;if(s==='Converti'&&!r.leadId)o.disabled=true}
 status.value=r.status||'Nouveau';status.disabled=!!r.leadId
 const grid=add(d,'div','','pair'),inputs={}
 for(const f of CDBProspect.FIELDS[kind]){
  inputs[f]=ctrl(grid,CDBProspect.LABELS[f]+(r.edited?.[f]?' · modifié à la main':''),'input',r[f]||'')
  inputs[f].maxLength=300
  inputs[f].type=f==='email'?'email':f==='phone'?'tel':['website','linkedin'].includes(f)?'url':'text'
 }
 const notes=ctrl(d,'Notes internes','textarea',r.notes||'');notes.maxLength=4000
 add(d,'small','Les champs modifiés ici ne seront plus remplacés par Apollo. Les statuts et les notes ne sont jamais modifiés par une synchronisation.')
 const actions=add(d,'div','','flex')
 bind(add(actions,'button','Enregistrer'),async()=>{
  const fields=Object.fromEntries(Object.entries(inputs).filter(([k,e])=>e.value.trim()!==(r[k]||'')).map(([k,e])=>[k,e.value.trim()]))
  const params={kind,items:[{id:r.id,revision:r.rev||0}]}
  if(Object.keys(fields).length)params.fields=fields
  if(notes.value!==(r.notes||''))params.notes=notes.value
  if(!r.leadId&&status.value!==(r.status||'Nouveau'))params.status=status.value
  if(Object.keys(params).length===2)throw Error('Aucune modification.')
  await api('prUpdate',params)
  await prosLoad();prosRedraw();prosOpen(kind,r.id);say('Fiche enregistrée.')
 })
 if(kind==='contacts'&&!r.leadId){
  const conv=add(actions,'button','Convertir en dossier commercial','alt')
  const choice=add(d,'div','','memo');choice.hidden=true
  bind(conv,async()=>{
   if(!CDBProspect.fullName(r)||!CDBProspect.normEmail(r.email))throw Error('Le CRM exige un nom et une adresse e-mail valide. Complète et enregistre la fiche avant de convertir.')
   if(!confirm('Créer un dossier commercial pour '+CDBProspect.fullName(r)+' ('+r.email+') ? Le dossier démarre à l’étape « Nouveau », sans montant ni opportunité chiffrée.'))return
   await prosConvert(kind,r,{},choice)
  })
 }
 if(r.review?.length){
  const box=add(d,'div','','memo');add(box,'h3','Doublons possibles à valider')
  add(box,'small','Correspondance approximative (nom et entreprise) ou identifiants en conflit. Rien n’est fusionné sans ta décision.')
  for(const oid of r.review){
   const o=prosState[kind].find(x=>x.id===oid)
   if(!o)continue
   const line=add(box,'div','','firm')
   add(line,'strong',prosName(kind,o))
   add(line,'p',[o.title,o.company,o.email,o.domain,o.linkedin,o.city,(o.sources||[o.source]).join(' + '),o.status].filter(Boolean).join(' · '))
   const btns=add(line,'div','','flex')
   const resolve=(decision,src,dst,question)=>bind(add(btns,'button',question[0],'alt'),async()=>{
    if(!confirm(question[1]))return
    await api('prResolve',{kind,id:src.id,target:dst.id,revision:src.rev||0,decision})
    await prosLoad();prosRedraw()
    const keep=prosState[kind].find(x=>x.id===dst.id)?dst.id:src.id
    if(prosState[kind].some(x=>x.id===keep))prosOpen(kind,keep);else d.close()
    say(decision==='merge'?'Fiches fusionnées.':'Fiches marquées comme distinctes.')
   })
   resolve('merge',o,r,['Fusionner dans cette fiche','Fusionner « '+prosName(kind,o)+' » dans la fiche ouverte ? La fiche ouverte garde ses valeurs, ses champs vides sont complétés et les notes sont regroupées.'])
   resolve('merge',r,o,['Fusionner dans l’autre fiche','Fusionner la fiche ouverte dans « '+prosName(kind,o)+' » ? L’autre fiche garde ses valeurs et la fiche ouverte disparaît.'])
   resolve('distinct',r,o,['Fiches distinctes','Confirmer qu’il s’agit de deux '+(kind==='contacts'?'personnes':'entreprises')+' différentes ?'])
  }
 }
 if(!d.open)d.showModal()
}
// Menu « ⋯ » d'une fiche : suppressions locales uniquement, jamais dans Apollo.
function prosMenu(parent,kind,r,inDialog){
 const item={type:'prospect',kind,id:r.id,revision:r.rev||0},after=async()=>{if(inDialog)$('prospectDialog').close();await prosLoad();prosRedraw()}
 return dmMenu(parent,CDBData.prospectActions(r).map(a=>a==='open'?(inDialog?null:[CDBData.LABELS.open,()=>prosOpen(kind,r.id)]):[CDBData.LABELS[a],()=>dmAct(a,[item],after),a==='trash'?'trash':'alt']))
}
async function prosConvert(kind,r,extra,choice){
 try{
  const v=await api('prConvert',{id:r.id,revision:r.rev||0,confirm:true,...extra})
  await load()
  await prosLoad();prosRedraw()
  $('prospectDialog').close()
  say('Dossier commercial '+(extra.mode==='link'?'associé':'créé')+'.')
  const lead=data.find(x=>x.id===v.leadId)
  if(lead&&confirm('Ouvrir le dossier commercial maintenant ?'))show(lead)
 }catch(e){
  if(e.status!==409||!e.body?.duplicate)throw e
  choice.hidden=false;choice.replaceChildren()
  add(choice,'strong','Un dossier existe déjà : '+(e.body.leadName||'dossier sans nom'))
  add(choice,'p','Choisis comment poursuivre. Aucun dossier n’a été créé.')
  const row=add(choice,'div','','flex')
  bind(add(row,'button','Associer au dossier existant'),()=>prosConvert(kind,r,{mode:'link',leadId:e.body.leadId},choice))
  bind(add(row,'button','Créer un second dossier','alt'),async()=>{if(confirm('Créer quand même un second dossier avec la même adresse e-mail ?'))await prosConvert(kind,r,{allowDuplicate:true},choice)})
  add(row,'button','Annuler','alt').onclick=()=>{choice.hidden=true}
  const lead=data.find(x=>x.id===e.body.leadId)
  if(lead)add(row,'button','Voir le dossier','alt').onclick=()=>{$('prospectDialog').close();show(lead)}
 }
}
function prosImport(p,crm){
 const s=add(p,'section','','prImport')
 add(s,'h2','Importer un fichier CSV')
 add(s,'p','Exports Apollo, Excel ou Google Sheets en français ou en anglais. Séparateur virgule, point-virgule ou tabulation, champs entre guillemets et accents pris en charge. Limites : 5 Mo et '+CDBProspect.LIMITS.rows+' lignes par fichier.')
 const st=prosState.csv||(prosState.csv={kind:'contacts',sep:'auto'})
 const top=add(s,'div','','pair')
 const kind=ctrl(top,'Type de données','select');for(const [t,v] of [['Contacts','contacts'],['Entreprises','accounts']]){const o=add(kind,'option',t);o.value=v}kind.value=st.kind
 const sep=ctrl(top,'Séparateur','select');for(const [t,v] of [['Détection automatique','auto'],['Virgule',','],['Point-virgule',';'],['Tabulation','\t']]){const o=add(sep,'option',t);o.value=v}sep.value=st.sep
 const file=ctrl(s,'Fichier CSV','input');file.type='file';file.accept='.csv,.tsv,.txt,text/csv,text/plain'
 const info=add(s,'p','','prStatus'),mapBox=add(s,'div'),preview=add(s,'div'),act=add(s,'div','','flex'),report=add(s,'div')
 if(st.report)prosReport(report,st.report)
 function parse(){
  if(!st.text)return
  const sepValue=st.sep==='auto'?CDBProspect.detectSeparator(st.text):st.sep
  const res=CDBProspect.parseCSV(st.text,sepValue,CDBProspect.LIMITS.rows+1)
  if(res.rows.length<2){st.rows=null;info.textContent='Fichier vide ou sans ligne de données.';mapBox.replaceChildren();preview.replaceChildren();act.replaceChildren();return}
  if(res.rows.length-1>CDBProspect.LIMITS.rows){st.rows=null;info.textContent='Fichier trop long : '+CDBProspect.LIMITS.rows+' lignes maximum. Découpe-le en plusieurs fichiers.';mapBox.replaceChildren();preview.replaceChildren();act.replaceChildren();return}
  if(res.rows[0].length>CDBProspect.LIMITS.columns){st.rows=null;info.textContent='Trop de colonnes ('+CDBProspect.LIMITS.columns+' maximum).';return}
  st.headers=res.rows[0].map((h,i)=>CDBProspect.str(h,80)||'Colonne '+(i+1));st.rows=res.rows.slice(1);st.detected=sepValue
  st.mapping=CDBProspect.guessMapping(st.headers,st.kind)
  info.textContent=st.name+' · '+st.rows.length+' ligne(s) · séparateur '+({',':'virgule',';':'point-virgule','\t':'tabulation'})[sepValue]+(res.unterminated?' · guillemet non fermé en fin de fichier':'')
  drawMap()
 }
 function drawMap(){
  mapBox.replaceChildren();if(!st.rows)return
  add(mapBox,'h3','Correspondance des colonnes')
  const grid=add(mapBox,'div','','prMap')
  for(const f of CDBProspect.mappable(st.kind)){
   const sel=ctrl(grid,CDBProspect.LABELS[f],'select')
   const none=add(sel,'option','— Ignorer —');none.value=''
   st.headers.forEach((h,i)=>{const o=add(sel,'option',h);o.value=String(i)})
   sel.value=Number.isInteger(st.mapping[f])?String(st.mapping[f]):''
   sel.onchange=()=>{if(sel.value==='')delete st.mapping[f];else st.mapping[f]=Number(sel.value);drawPreview()}
  }
  drawPreview()
 }
 function drawPreview(){
  preview.replaceChildren();act.replaceChildren();if(!st.rows)return
  const raws=CDBProspect.buildRows(st.rows,st.mapping)
  const out=CDBProspect.classify(st.kind,prosState[st.kind],raws,item=>crm.match(st.kind,item))
  const n=k=>out.filter(x=>x.state===k).length
  add(preview,'h3','Aperçu et validation')
  add(preview,'p',[n('new')+' nouveau(x)',n('update')+' déjà présent(s) (mise à jour des champs non modifiés)',n('duplicate')+' doublon(s) dans le fichier',n('review')+' doublon(s) possible(s) à vérifier',out.filter(x=>x.crm).length+' déjà dans le CRM',n('invalid')+' ligne(s) invalide(s)'].join(' · '))
  const wrap=add(preview,'div','','prTable'),table=add(wrap,'table'),hr=add(add(table,'thead'),'tr'),tb=add(table,'tbody')
  for(const h of ['N°',st.kind==='contacts'?'Nom':'Entreprise',st.kind==='contacts'?'E-mail':'Domaine',st.kind==='contacts'?'Entreprise':'Secteur','Résultat'])add(hr,'th',h)
  const shown=[...out.filter(x=>x.state==='invalid').slice(0,10),...out.filter(x=>x.state!=='invalid')].slice(0,25).sort((a,b)=>a.line-b.line)
  for(const x of shown){
   const tr=add(tb,'tr')
   add(tr,'td',String(x.line))
   add(tr,'td',st.kind==='contacts'?CDBProspect.fullName(x.item)||'—':x.item.company||'—')
   add(tr,'td',(st.kind==='contacts'?x.item.email:x.item.domain)||'—')
   add(tr,'td',(st.kind==='contacts'?x.item.company:x.item.industry)||'—')
   add(tr,'td',x.text,x.state==='invalid'||x.state==='review'?'late':'')
  }
  add(preview,'small','Aperçu de '+shown.length+' ligne(s) sur '+out.length+'. Le serveur refait toutes les vérifications au moment de l’import.')
  const valid=out.length-n('invalid')
  const go=add(act,'button','Importer '+valid+' ligne(s)'+(n('invalid')?' · '+n('invalid')+' invalide(s) ignorée(s)':''))
  go.disabled=!valid
  bind(go,async()=>{
   if(!confirm('Importer '+valid+' ligne(s) dans les '+(st.kind==='contacts'?'contacts':'entreprises')+' de Prospection ? Les statuts, notes et champs modifiés à la main ne seront pas écrasés. Aucun dossier commercial ne sera créé.'))return
   let runId=null,run
   for(let i=0;i<raws.length;i+=CDBProspect.LIMITS.batch){
    info.textContent='Import en cours · '+Math.min(i+CDBProspect.LIMITS.batch,raws.length)+' / '+raws.length
    const v=await api('prImport',{kind:st.kind,rows:raws.slice(i,i+CDBProspect.LIMITS.batch),runId,final:i+CDBProspect.LIMITS.batch>=raws.length})
    runId=v.runId;run=v.run
   }
   Object.assign(st,{text:null,rows:null,report:run})
   await prosLoad();prosRedraw();say(prosRun(run))
  })
  add(act,'button','Annuler','alt').onclick=()=>{Object.assign(st,{text:null,rows:null});prosRedraw()}
 }
 kind.onchange=()=>{st.kind=kind.value;if(st.rows){st.mapping=CDBProspect.guessMapping(st.headers,st.kind);drawMap()}}
 sep.onchange=()=>{st.sep=sep.value;parse()}
 file.onchange=async()=>{
  const fl=file.files[0];st.report=null;report.replaceChildren()
  if(!fl)return
  if(fl.size>CDBProspect.LIMITS.bytes){info.textContent='Fichier trop volumineux (5 Mo maximum).';file.value='';return}
  try{st.text=CDBProspect.decode(await fl.arrayBuffer());st.name=CDBProspect.str(fl.name,120);parse()}
  catch{info.textContent='Lecture du fichier impossible.'}
 }
 if(st.rows){info.textContent=st.name+' · '+st.rows.length+' ligne(s)';drawMap()}
}
function prosReport(p,run){
 const m=add(p,'div','','memo');add(m,'h3','Rapport d’import')
 add(m,'p',prosRun(run))
 if(run.unchanged)add(m,'small',run.unchanged+' ligne(s) identique(s) aux données existantes.')
 for(const x of run.messages||[])add(m,'small',x)
}
function prosHistory(p){
 const s=add(p,'section');add(s,'h2','Historique des synchronisations et imports')
 add(s,'small','100 dernières opérations. Aucune clé API ni réponse brute n’est enregistrée.')
 if(!prosState.history.length)add(s,'p','Aucune opération enregistrée.')
 for(const x of prosState.history){
  const m=add(s,'details','','memo')
  add(m,'summary',date(x.at)+' · '+x.type+' · '+x.state)
  add(m,'p','Source · '+x.source+(x.totalEntries!=null?' · '+x.totalEntries+' élément(s) annoncé(s) par Apollo':''))
  add(m,'p',['Récupérés '+(x.fetched||0),'Créations '+(x.created||0),'Mises à jour '+(x.updated||0),'Inchangés '+(x.unchanged||0),'Doublons '+(x.duplicates||0),'Erreurs '+(x.errors||0)].join(' · '))
  if(x.updatedAt)add(m,'small','Dernière étape · '+date(x.updatedAt))
  for(const t of x.messages||[])add(m,'small',t)
 }
}
