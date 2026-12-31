'use strict';
// CDB Workspace · Prospection (Apollo + import CSV).
// Chargé avant workspace.js : les fonctions d'interface utilisent ses utilitaires (add, api, bind, ctrl, opt, say, date, show, data, view)
// uniquement au moment de l'appel. Le cœur (CDBProspect) n'utilise pas le DOM et est testé sous Node.
(function(root){
 const STATUSES=['Nouveau','À qualifier','Qualifié','À contacter','Contacté','En discussion','Non intéressé','Converti']
 const SOCIAL_FIELDS=['instagram','facebook','tiktok','youtube','x','threads','pinterest','whatsapp']
 const SOCIAL_PLATFORMS={
  instagram:['instagram.com','https://www.instagram.com/'],
  facebook:['facebook.com','https://www.facebook.com/'],
  tiktok:['tiktok.com','https://www.tiktok.com/@'],
  youtube:['youtube.com','https://www.youtube.com/@'],
  x:['x.com','https://x.com/'],
  threads:['threads.net','https://www.threads.net/@'],
  pinterest:['pinterest.com','https://www.pinterest.com/']
 }
 function socialUrl(field,v){
  const s=String(v??'').trim()
  if(!s||s.length>300||/[\u0000-\u001f\u007f]/.test(s))return ''
  if(field==='whatsapp'){
   const n=(s.startsWith('+')?s.replace(/[ .()-]/g,''):s).replace(/^https:\/\/wa\.me\//i,'').replace(/^\+/,'').replace(/\/$/,'')
   return /^[1-9]\d{6,14}$/.test(n)?'https://wa.me/'+n:''
  }
  const platform=SOCIAL_PLATFORMS[field];if(!platform||/\s/.test(s)||s.includes('\\'))return ''
  const [host,prefix]=platform
  if(s.startsWith('@')&&/^@[A-Za-z0-9._-]{1,100}$/.test(s))return prefix+s.slice(1)
  try{
   const u=new URL(/^https?:\/\//i.test(s)?s:'https://'+s)
   const h=u.hostname.toLowerCase().replace(/^www\./,'')
   const allowed=h===host||(field==='x'&&h==='twitter.com')||(field==='threads'&&h==='threads.com')||(field==='facebook'&&h==='m.facebook.com')
   if(!allowed||u.username||u.password||u.port||!['https:','http:'].includes(u.protocol)||u.pathname==='/')return ''
   const p=u.pathname.replace(/\/+$/,'')
   if(!p||p.includes('\\'))return ''
   // Facebook utilise parfois une URL de profil avec un identifiant numérique.
   const id=field==='facebook'&&p==='/profile.php'?u.searchParams.get('id'):null
   if(field==='facebook'&&p==='/profile.php'&&!/^\d+$/.test(id||''))return ''
   // Un lien d'application / de redirection n'est pas un profil.
   if(/^\/(?:l\.php|flx\/warn|login|redirect|share|sharer|intent|oauth|account|settings)(?:[/.]|$)/i.test(p))return ''
   return 'https://'+u.hostname+p+(id?'?id='+id:'')
  }catch{return ''}
 }
 // Pays et territoires ISO 3166-1, noms français (CLDR), France en accès rapide.
 const COUNTRIES=Object.freeze(["France",
  "Afghanistan","Afrique du Sud","Albanie","Algérie","Allemagne","Andorre","Angola","Anguilla",
  "Antarctique","Antigua-et-Barbuda","Arabie saoudite","Argentine","Arménie","Aruba","Australie","Autriche",
  "Azerbaïdjan","Bahamas","Bahreïn","Bangladesh","Barbade","Belgique","Belize","Bénin",
  "Bermudes","Bhoutan","Biélorussie","Bolivie","Bosnie-Herzégovine","Botswana","Brésil","Brunei",
  "Bulgarie","Burkina Faso","Burundi","Cambodge","Cameroun","Canada","Cap-Vert","Chili",
  "Chine","Chypre","Colombie","Comores","Congo-Brazzaville","Congo-Kinshasa","Corée du Nord","Corée du Sud",
  "Costa Rica","Côte d’Ivoire","Croatie","Cuba","Curaçao","Danemark","Djibouti","Dominique",
  "Égypte","Émirats arabes unis","Équateur","Érythrée","Espagne","Estonie","Eswatini","État de la Cité du Vatican",
  "États-Unis","Éthiopie","Fidji","Finlande","Gabon","Gambie","Géorgie","Géorgie du Sud-et-les Îles Sandwich du Sud",
  "Ghana","Gibraltar","Grèce","Grenade","Groenland","Guadeloupe","Guam","Guatemala",
  "Guernesey","Guinée","Guinée équatoriale","Guinée-Bissau","Guyana","Guyane française","Haïti","Honduras",
  "Hongrie","Île Bouvet","Île Christmas","Île de Man","Île Norfolk","Îles Åland","Îles Caïmans","Îles Cocos",
  "Îles Cook","Îles Féroé","Îles Heard-et-MacDonald","Îles Malouines","Îles Mariannes du Nord","Îles Marshall","Îles mineures éloignées des États-Unis","Îles Pitcairn",
  "Îles Salomon","Îles Turques-et-Caïques","Îles Vierges britanniques","Îles Vierges des États-Unis","Inde","Indonésie","Irak","Iran",
  "Irlande","Islande","Israël","Italie","Jamaïque","Japon","Jersey","Jordanie",
  "Kazakhstan","Kenya","Kirghizstan","Kiribati","Koweït","La Réunion","Laos","Lesotho",
  "Lettonie","Liban","Liberia","Libye","Liechtenstein","Lituanie","Luxembourg","Macédoine du Nord",
  "Madagascar","Malaisie","Malawi","Maldives","Mali","Malte","Maroc","Martinique",
  "Maurice","Mauritanie","Mayotte","Mexique","Micronésie","Moldavie","Monaco","Mongolie",
  "Monténégro","Montserrat","Mozambique","Myanmar (Birmanie)","Namibie","Nauru","Népal","Nicaragua",
  "Niger","Nigeria","Niue","Norvège","Nouvelle-Calédonie","Nouvelle-Zélande","Oman","Ouganda",
  "Ouzbékistan","Pakistan","Palaos","Panama","Papouasie-Nouvelle-Guinée","Paraguay","Pays-Bas","Pays-Bas caribéens",
  "Pérou","Philippines","Pologne","Polynésie française","Porto Rico","Portugal","Qatar","R.A.S. chinoise de Hong Kong",
  "R.A.S. chinoise de Macao","République centrafricaine","République dominicaine","Roumanie","Royaume-Uni","Russie","Rwanda","Sahara occidental",
  "Saint-Barthélemy","Saint-Christophe-et-Niévès","Saint-Marin","Saint-Martin","Saint-Martin (partie néerlandaise)","Saint-Pierre-et-Miquelon","Saint-Vincent-et-les Grenadines","Sainte-Hélène",
  "Sainte-Lucie","Salvador","Samoa","Samoa américaines","Sao Tomé-et-Principe","Sénégal","Serbie","Seychelles",
  "Sierra Leone","Singapour","Slovaquie","Slovénie","Somalie","Soudan","Soudan du Sud","Sri Lanka",
  "Suède","Suisse","Suriname","Svalbard et Jan Mayen","Syrie","Tadjikistan","Taïwan","Tanzanie",
  "Tchad","Tchéquie","Terres australes françaises","Territoire britannique de l’océan Indien","Territoires palestiniens","Thaïlande","Timor oriental","Togo",
  "Tokelau","Tonga","Trinité-et-Tobago","Tunisie","Turkménistan","Turquie","Tuvalu","Ukraine",
  "Uruguay","Vanuatu","Venezuela","Viêt Nam","Wallis-et-Futuna","Yémen","Zambie","Zimbabwe"
 ])
 // Les valeurs historiques/importées (y compris les noms anglais) restent sélectionnables sans aucune réécriture automatique.
 const countryOptions=current=>[["","Non renseigné"],...(current&&!COUNTRIES.includes(current)?[[current,current+" (valeur existante)"]]:[]),...COUNTRIES.map(name=>[name,name])]
 const FIELDS={
  contacts:['firstName','lastName','email','phone','title','company','industry','size','website','domain','linkedin','city','country',...SOCIAL_FIELDS],
  accounts:['company','email','industry','size','website','domain','linkedin','phone','city','country',...SOCIAL_FIELDS]
 }
 const LABELS={firstName:'Prénom',lastName:'Nom',email:'E-mail professionnel',phone:'Téléphone professionnel',title:'Fonction',company:'Entreprise',industry:'Secteur',size:'Taille de l’entreprise',website:'Site internet',domain:'Domaine',linkedin:'LinkedIn',city:'Ville',country:'Pays',apolloId:'Identifiant Apollo',notes:'Notes internes',instagram:'Instagram',facebook:'Facebook',tiktok:'TikTok',youtube:'YouTube',x:'X (Twitter)',threads:'Threads',pinterest:'Pinterest',whatsapp:'WhatsApp'}
 const fieldLabel=(kind,f)=>kind==='accounts'&&f==='email'?'E-mail':LABELS[f]
 const LIMITS={bytes:5*1024*1024,rows:5000,columns:200,batch:250}
 // ---- Normalisation : identique à netlify/functions/_shared/prospecting.mjs (vérifié par les tests) ----
 const str=(v,n=180)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n)
 function noteText(v,n=4000){
  const s=String(v??'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,' ').slice(0,n)
  return s.trim()?s:''
 }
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
   const c=f==='email'?normEmail(v):f==='domain'?normDomain(v):f==='linkedin'?linkedinUrl(v):f==='website'?webUrl(v):f==='phone'?phoneOf(v):SOCIAL_FIELDS.includes(f)?socialUrl(f,v):f==='size'?str(v,40):str(v)
   if(c)o[f]=c
  }
  if(!o.domain&&o.website)o.domain=normDomain(o.website)
  const id=apolloOf(raw?.apolloId)
  if(id)o.apolloId=id
  const notes=noteText(raw?.notes,4000)
  if(notes)o.notes=notes
  return o
 }
 function invalid(kind,raw,item,strict){
  if(strict&&str(raw?.email)&&!item.email)return 'e-mail invalide'
  if(strict&&str(raw?.linkedin)&&!item.linkedin)return 'URL LinkedIn invalide'
  for(const f of SOCIAL_FIELDS)if(strict&&String(raw?.[f]??'').trim()&&!item[f])return 'Lien invalide : '+f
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
   email:['email','e mail','email address','company email','account email','corporate email','adresse e mail','adresse email','courriel','email generique','e mail generique','email entreprise','e mail entreprise','email professionnel','e mail professionnel'],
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
   for(const s of (SYNONYMS[kind][f]||[f,f+' url','url '+f,'lien '+f,'profil '+f,'page '+f,...(f==='x'?['twitter','twitter url','x twitter']:[])])){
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
 // Same normalization for the generated GeoNames index and user input.
 const cityKey=value=>normText(value).replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/[^\p{L}\p{N}]/gu,'')
 const cityBucket=key=>key.codePointAt(0)%64
 const cityCache=new Map()
 async function cityLookup(key){
  const n=cityBucket(key)
  if(!cityCache.has(n))cityCache.set(n,fetch('/js/city-country/'+n+'.json').then(res=>{
   if(!res.ok)throw Error('city index')
   return res.json()
  }).catch(err=>{cityCache.delete(n);throw err}))
  const data=await cityCache.get(n)
  return Object.hasOwn(data,key)?data[key]:[]
 }
 function linkCity(city,country,render,lookup=cityLookup){
  let auto='',generation=0,timer,pending,start
  function update(){
   clearTimeout(timer);start=pending=null
   const id=++generation,key=cityKey(city.value)
   if(auto&&country.value===auto)country.value=''
   auto=''
   render('')
   if(!key)return
   const run=async()=>{
    const current=()=>id===generation&&cityKey(city.value)===key
    try{
     const names=await lookup(key)
     if(!current())return
     const choices=names.filter(name=>COUNTRIES.includes(name))
     if(!choices.length){render('Ville non reconnue. Choisis le pays manuellement.');return}
     if(!country.value&&choices.length===1&&names.length===1){
      country.value=auto=choices[0]
      render('Pays proposé · '+auto+' — modifiable.')
     }else if(!choices.includes(country.value)){
      render(country.value?'Pays actuel conservé. Autres possibilités':'Plusieurs pays possibles',choices,name=>{
       if(current()){country.value=name;country.dispatchEvent(new Event('change',{bubbles:true}))}
      })
     }
    }catch{if(current())render('Recherche indisponible. Choisis le pays manuellement.')}
   }
   start=()=>{start=null;pending=run()}
   timer=setTimeout(start,300)
  }
  city.addEventListener('input',update)
  country.addEventListener('change',()=>{
   clearTimeout(timer);start=pending=null;generation++;auto='';render('')
  })
  return async()=>{
   clearTimeout(timer)
   start?.()
   if(!pending)return
   let timeout
   try{await Promise.race([pending,new Promise(resolve=>{timeout=setTimeout(resolve,2000)})])}
   finally{clearTimeout(timeout)}
  }
 }
 root.CDBProspect={cityKey,cityBucket,linkCity,STATUSES,COUNTRIES,countryOptions,FIELDS,SOCIAL_FIELDS, socialUrl,webUrl,linkedinUrl,phoneOf,LABELS,fieldLabel,LIMITS,str,noteText,normEmail,normDomain,normLinkedin,normText,cleanItem,invalid,fullName,buildIndex,strongMatches,fuzzyMatches,decode,detectSeparator,parseCSV,guessMapping,buildRows,classify,mappable}
})(globalThis)

// ======================= Interface =======================
const prosTabs=['Vue d’ensemble','Contacts','Entreprises','Import CSV','Historique']
const prosState={loaded:false,loading:null,contacts:[],accounts:[],history:[],apolloReady:false,tab:0,busy:false,message:'',limit:60,
 filters:{contacts:{q:'',status:'',source:'',flag:'',registry:''},accounts:{q:'',status:'',source:'',flag:'',registry:''}},scope:{contacts:'Actifs',accounts:'Actifs'},selected:{contacts:new Set(),accounts:new Set()},csv:null}
const freeMail=/^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|icloud|me|mac|aol|gmx|proton|protonmail|orange|wanadoo|free|sfr|laposte|bbox|neuf|numericable|yandex|mail)\./
async function prosLoad(){
 const v=await api('prospects')
 // Fiches dans la corbeille : visibles uniquement dans la Corbeille du CRM.
 Object.assign(prosState,{loaded:true,error:'',loadedAt:Date.now(),contacts:(v.contacts||[]).filter(r=>!r.deleted),accounts:(v.accounts||[]).filter(r=>!r.deleted),history:v.history||[],apolloReady:!!v.apolloReady})
 for(const k of ['contacts','accounts']){const ids=new Set(prosState[k].map(r=>r.id));for(const id of [...prosState.selected[k]])if(!ids.has(id))prosState.selected[k].delete(id)}
}
// Le journal est conservé sur la fiche. Une association au dossier le rend visible
// dans le dossier sans recopier les entrées, ni dupliquer les actions planifiées.
const prosFollowChannels=['E-mail','Appel','LinkedIn','Facebook','Instagram','TikTok','WhatsApp','Rendez-vous','Visio','Note','Autre']
const prosFollowTypes=['Premier contact','Relance','Réponse reçue','Plaquette envoyée','Rendez-vous','Note','Autre']
function prosFollowActive(r,leads){
 if(r.deleted||r.archived||r.status==='Non intéressé'||prosRegistryState(r.registry,r.company)==='blocked')return false
 if(!r.leadId)return true
 const lead=leads.find(x=>x.id===r.leadId)
 return !!lead&&!lead.deleted&&!lead.archived&&!['Test','Perdu','Terminé'].includes(lead.stage)&&lead.interest!=='Aucun'&&prosRegistryState(lead.registry,lead.company)!=='blocked'
}
function prosFollowItems(state=prosState,leads=data){
 return ['contacts','accounts'].flatMap(kind=>state[kind].filter(r=>r.followup?.next&&prosFollowActive(r,leads)).map(r=>({kind,r,...r.followup.next}))).sort((a,b)=>a.due-b.due)
}
function prosFollowHistory(parent,r){
 const entries=r.followup?.entries||[],h=add(parent,'details','','memo')
 add(h,'summary','Historique commercial · '+entries.length+' activité(s)')
 if(!entries.length)add(h,'p','Aucune activité enregistrée.')
 for(const e of entries){
  add(h,'small',date(e.at)+' · '+e.channel+' · '+e.type)
  add(h,'pre',e.text)
 }
}
const prosLocalPC=ms=>{const d=new Date(ms);return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
async function prosFollowChange(kind,r,params,{reopen=false}={}){
 await api('prFollowup',{kind,id:r.id,revision:r.rev||0,...params})
 await prosLoad()
 render()
 if(view===3){const row=data.find(x=>x.id===selected);if(row)detail(row)}
 if(reopen){prosOpen(kind,r.id);$('prosFollowAnchor')?.scrollIntoView({block:'start'})}
 say('Suivi commercial enregistré.','success')
}
function prosFollowPanel(parent,kind,r){
 const box=add(parent,'section','','memo'),head=add(box,'div','','spread')
 box.id='prosFollowAnchor'
 add(head,'h3','Suivi commercial')
 add(head,'small','Interne · aucun message envoyé automatiquement')
 const f=r.followup||{},paused=!prosFollowActive(r,data)
 if(paused)add(box,'p','Relances suspendues (opposition, refus, archive ou dossier clôturé). L’historique reste consultable.','dmWarn')
 if(f.next)add(box,'p',f.next.title+' · '+f.next.channel+' · '+date(f.next.due),!paused&&f.next.due<=Date.now()?'late':'')
 else add(box,'small','Aucune prochaine action planifiée.')
 if(!r.archived){
  const plan=add(box,'details','');add(plan,'summary','Programmer la prochaine action')
  const title=ctrl(plan,'Action à réaliser','input',f.next?.title||'');title.maxLength=180;title.placeholder='Ex. Relancer après envoi de la plaquette'
  const channel=ctrl(plan,'Canal de la prochaine action','select')
  for(const x of prosFollowChannels)opt(channel,x,x)
  channel.value=f.next?.channel||'E-mail'
  const due=ctrl(plan,'Échéance de prospection','input');due.type='datetime-local';due.value=f.next?prosLocalPC(f.next.due):''
  quickDates(plan,due)
  const save=add(plan,'button','Programmer la relance');save.disabled=paused
  bind(save,async()=>{if(!title.value.trim()||!due.value)throw Error('Indique l’action et son échéance.');await prosFollowChange(kind,r,{op:'plan',title:title.value.trim(),channel:channel.value,due:Date.parse(due.value)},{reopen:true})})
  save.disabled=paused
  if(f.next){
   const bar=add(box,'div','','flex')
   bind(add(bar,'button','Action effectuée','alt'),()=>prosFollowChange(kind,r,{op:'done'},{reopen:true}))
   bind(add(bar,'button','Annuler la relance','alt'),()=>prosFollowChange(kind,r,{op:'cancel'},{reopen:true}))
  }
  const log=add(box,'details','');add(log,'summary','Enregistrer une activité réalisée')
  const when=ctrl(log,'Date de l’activité','input');when.type='datetime-local';when.value=prosLocalPC(Date.now())
  const type=ctrl(log,'Type d’activité','select');for(const x of prosFollowTypes)opt(type,x,x);type.value='Premier contact'
  const via=ctrl(log,'Canal de l’activité','select');for(const x of prosFollowChannels)opt(via,x,x);via.value='E-mail'
  const msg=ctrl(log,'Compte rendu / document envoyé','textarea');msg.maxLength=1200;msg.placeholder='Ex. Plaquette CDB_Entreprise.pdf envoyée par e-mail ; réponse attendue.'
  bind(add(log,'button','Ajouter au journal'),async()=>{if(!when.value||!msg.value.trim())throw Error('Indique la date et le détail de l’activité.');await prosFollowChange(kind,r,{op:'log',type:type.value,channel:via.value,text:msg.value.trim(),at:Date.parse(when.value)},{reopen:true})})
  add(box,'small','Enregistre les coordonnées et le statut avant de modifier le suivi.')
 }
 prosFollowHistory(box,r)
}
function prosFollowDashboard(parent,all=false){
 const box=add(parent,'section','','relances')
 const h=add(box,'h2','Relances de prospection')
 if(!prosState.loaded){add(box,'p',prosState.error||'Chargement du suivi de prospection…');return}
 const items=prosFollowItems(),end=new Date();end.setHours(23,59,59,999)
 const now=Date.now(),week=end.getTime()+6*864e5
 const groups=[['En retard',items.filter(x=>x.due<=now)],['Aujourd’hui',items.filter(x=>x.due>now&&x.due<=+end)],['7 prochains jours',items.filter(x=>x.due>+end&&x.due<=week)],['Plus tard',items.filter(x=>x.due>week)]]
 add(h,'span',String(items.length),'navCount')
 if(!items.length)add(box,'p','Aucune relance prospect planifiée. Programme une action depuis une fiche Prospect ou Entreprise.')
 for(const [label,arr] of groups){
  if(!arr.length||(!all&&label==='Plus tard'))continue
  const group=add(box,'div','','relGroup'+(label==='En retard'?' late':''))
  add(group,'h3',label+' · '+arr.length)
  for(const x of (all?arr:arr.slice(0,5))){
   const row=add(group,'div','','memo')
   add(row,'strong',x.title+' · '+x.channel)
   add(row,'small',prosName(x.kind,x.r)+' · '+(x.kind==='contacts'?'Prospect':'Entreprise')+' · '+date(x.due)+(x.r.leadId?' · Dossier associé':''))
   const bar=add(row,'div','','flex')
   add(bar,'button','Ouvrir la fiche','alt').onclick=()=>prosOpen(x.kind,x.r.id)
   bind(add(bar,'button','Faite','alt'),()=>prosFollowChange(x.kind,x.r,{op:'done'}))
   const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);tomorrow.setHours(9,0,0,0)
   bind(add(bar,'button','Reporter à demain','alt'),()=>prosFollowChange(x.kind,x.r,{op:'plan',title:x.title,channel:x.channel,due:+tomorrow}))
  }
 }
 if(!all)add(box,'button','Toutes les relances de prospection','alt').onclick=()=>go(4)
}
function prosFollowInDossier(parent,lead){
 const linked=['contacts','accounts'].flatMap(kind=>prosState[kind].filter(r=>r.leadId===lead.id).map(r=>({kind,r})))
 if(!linked.length)return
 const box=add(parent,'section','','memo');add(box,'h3','Historique de prospection associé')
 for(const {kind,r} of linked){
  add(box,'strong',prosName(kind,r))
  prosQuickLinks(box,r,{blocked:prosRegistryState(lead.registry,lead.company)==='blocked'})
  if(r.followup?.next)add(box,'p',r.followup.next.title+' · '+r.followup.next.channel+' · '+date(r.followup.next.due)+(prosFollowActive(r,data)?'':' · Suspendu'))
  add(box,'button','Ouvrir le suivi de prospection','alt').onclick=()=>prosOpen(kind,r.id)
  prosFollowHistory(box,r)
 }
}
function prospectionPanel(p){
 const box=add(p,'div','','prospection')
 if(!prosState.loaded||Date.now()-(prosState.loadedAt||0)>60000){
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
 const quick=add(box,'div','','flex')
 add(quick,'button','＋ Nouveau prospect').onclick=()=>prosNew('contacts')
 add(quick,'button','＋ Nouvelle entreprise','alt').onclick=()=>prosNew('accounts')
 add(quick,'button','Rechercher via Apollo','alt').onclick=prosDiscover
 const inbound=prosInbound(prosState.contacts,data)
 prosSyncBar(box)
 const nav=add(box,'div','','prTabs')
 nav.setAttribute('role','tablist')
 prosTabs.forEach((t,i)=>{
  const n=i===1?' · '+inbound.contacts.length:i===2?' · '+prosState.accounts.length:''
  const b=add(nav,'button',t+n,i===prosState.tab?'':'alt');b.setAttribute('role','tab');b.setAttribute('aria-selected',String(i===prosState.tab))
  b.onclick=()=>{prosState.tab=i;prosState.limit=60;prosRender(box)}
 })
 const body=add(box,'div','','prBody')
 if(prosState.tab===0)prosOverview(body,crm,inbound)
 else if(prosState.tab===1)prosList(body,'contacts',crm,inbound.contacts)
 else if(prosState.tab===2)prosList(body,'accounts',crm)
 else if(prosState.tab===3)prosImport(body,crm)
 else prosHistory(body)
}
function prosSyncBar(box){
 const s=add(box,'section','','prSync')
 const top=add(s,'div','','spread');add(top,'strong','Apollo → CDB Workspace · toutes les heures')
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
function prosOverview(p,crm,inbound){
 const contacts=inbound.contacts.filter(r=>!r.archived),accounts=prosState.accounts.filter(r=>!r.archived),history=prosState.history
 const inCRM=contacts.filter(r=>crm.match('contacts',r))
 const dupes=[...contacts,...accounts].filter(r=>r.review?.length)
 const crmOnly=contacts.filter(r=>!r.leadId&&crm.match('contacts',r))
 const lastSync=history.find(x=>x.source==='Apollo'&&['Terminée','Partielle'].includes(x.state))
 const tiles=add(p,'div','','tiles prTiles')
 const goList=(kind,f)=>{prosState.tab=kind==='contacts'?1:2;prosState.scope[kind]='Actifs';Object.assign(prosState.filters[kind],{q:'',status:'',source:'',flag:''},f);prosRedraw()}
 prosTile(tiles,'Prospects',contacts.length,()=>goList('contacts',{}))
 prosTile(tiles,'Demandes Fillout',inbound.count,()=>goList('contacts',{source:'Fillout'}),inbound.unique+' contacts distincts · hors tests et archives')
 prosTile(tiles,'Entreprises',accounts.length,()=>goList('accounts',{}))
 prosTile(tiles,'À qualifier',contacts.filter(r=>['Nouveau','À qualifier'].includes(r.status)).length,()=>goList('contacts',{flag:'qualify'}),'Nouveaux et à qualifier')
 prosTile(tiles,'Intégrés au CRM',inCRM.length,()=>goList('contacts',{flag:'crm'}),'Dossier associé ou contact reconnu')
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
// Statut de prospection séparé du statut commercial ; ne jamais déduire un accord du retour false.
function prosRegistryState(reg,company){
 if(reg?.opposition===true||reg?.administrative==='C')return 'blocked'
 if(reg&&reg.verifiedFor!==undefined&&reg.verifiedFor!==(company||''))return 'unknown'
 if(reg?.opposition===false&&reg?.diffusion!=='P'&&reg?.administrative==='A')return 'clear'
 return 'unknown'
}
function prosRegistryLabel(reg,company){
 if(reg?.opposition===true)return 'Opposition déclarée · Ne pas contacter'
 if(reg?.administrative==='C')return 'Entreprise cessée · Ne pas contacter'
 const state=prosRegistryState(reg,company)
 if(state==='clear')return 'Aucune opposition déclarée'
 return reg?'Statut à vérifier':'Annuaire non vérifié'
}
function prosRegistryBadge(parent,reg,company){
 const state=prosRegistryState(reg,company)
 return add(parent,'span',prosRegistryLabel(reg,company),'registryBadge registry-'+state)
}
function prosRegistryPanel(d,kind,r){
 const box=add(d,'details','','enrich')
 add(box,'summary','Annuaire des entreprises')
 prosRegistryBadge(box,r.registry,r.company)
 add(box,'small','Vérifie l’identité juridique et l’opposition à la prospection. L’absence d’opposition ne vaut pas consentement. Enregistre tes modifications de fiche avant de vérifier ou d’associer une entreprise.')
 const q=ctrl(box,'Entreprise française ou SIREN','input',r.registry?.siren||r.company||'')
 q.maxLength=100
 const results=add(box,'div'),feedback=add(box,'p');feedback.setAttribute('role','status')
 const controls=add(box,'div','','flex')
 function card(p,x,saved=false){
  const c=add(p,'div','','firm')
  add(c,'strong',x.name||'Entreprise')
  add(c,'p',[x.siren&&'SIREN '+x.siren,x.siret&&'SIRET '+x.siret,x.activity&&'APE '+x.activity,x.address].filter(Boolean).join(' · '))
  prosRegistryBadge(c,x,saved?r.company:undefined)
  if(x.diffusion==='P')add(c,'small','Diffusion partielle · ne pas réutiliser les données protégées.')
  if(x.at)add(c,'small','Vérifié le '+date(x.at))
  if(/^\d{9}$/.test(x.siren)){
   const a=add(c,'a','Fiche officielle ↗');a.href='https://annuaire-entreprises.data.gouv.fr/entreprise/'+encodeURIComponent(x.siren);a.target='_blank';a.rel='noopener noreferrer'
   if(!saved)bind(add(c,'button','Associer et vérifier','alt'),async()=>{
    if(!confirm('Associer le SIREN '+x.siren+' ('+(x.name||'Entreprise')+') à cette fiche ? Les données commerciales existantes sont conservées.'))return
    try{
     await api('prRegistrySave',{kind,id:r.id,revision:r.rev||0,siren:x.siren,confirm:true})
     await prosLoad();prosRedraw();prosOpen(kind,r.id)
     const panel=$('prospectDialog').querySelector('.enrich');if(panel)panel.open=true
     say('Annuaire vérifié et associé.')
    }catch(e){feedback.textContent=e.message}
   })
  }
 }
 bind(add(controls,'button','Rechercher en France','alt'),async()=>{
  feedback.textContent='Recherche en cours…';results.replaceChildren()
  try{
   const v=await api('prRegistryLookup',{kind,id:r.id,revision:r.rev||0,q:q.value.trim()})
   feedback.textContent=(v.items||[]).length?'Choisis la bonne entreprise (nom, adresse, SIREN).':'Aucun résultat. Vérifie le nom ou le SIREN ; le statut reste inconnu.'
   for(const x of v.items||[])card(results,x)
  }catch(e){feedback.textContent=e.message}
 })
 if(r.registry?.siren){
  bind(add(controls,'button','Actualiser la vérification','alt'),async()=>{
   if(r.registry.verifiedFor!==undefined&&r.registry.verifiedFor!==(r.company||'')&&!confirm('Le nom de l’entreprise a changé. Confirmer que le SIREN '+r.registry.siren+' correspond toujours à cette fiche ?'))return
   feedback.textContent='Vérification en cours…'
   try{
    await api('prRegistrySave',{kind,id:r.id,revision:r.rev||0,siren:r.registry.siren,confirm:true})
    await prosLoad();prosRedraw();prosOpen(kind,r.id)
    const panel=$('prospectDialog').querySelector('.enrich');if(panel)panel.open=true
    say('Vérification actualisée.')
   }catch(e){feedback.textContent=e.message}
  })
  card(box,r.registry,true)
 }
}
function prosMatches(kind,r,f,crm){
 if(f.status&&(r.status||'Nouveau')!==f.status)return false
 if(f.registry&&prosRegistryState(r.registry,r.company)!==f.registry)return false
 if(f.source&&!(r.sources||[r.source]).includes(f.source))return false
 if(f.flag==='dup'&&!(r.review?.length||(!r.leadId&&crm.match(kind,r))))return false
 if(f.flag==='crm'&&!crm.match(kind,r))return false
 if(f.flag==='nocrm'&&crm.match(kind,r))return false
 if(f.flag==='qualify'&&!['Nouveau','À qualifier'].includes(r.status||'Nouveau'))return false
 if(f.flag==='follow'&&!(r.followup?.next&&prosFollowActive(r,data)))return false
 if(f.flag==='late'&&!(r.followup?.next&&r.followup.next.due<=Date.now()&&prosFollowActive(r,data)))return false
 if(f.q){
  const hay=CDBProspect.normText([...CDBProspect.FIELDS[kind].map(k=>r[k]),r.notes,r.status,r.followup?.next?.title].join(' '))
  if(!CDBProspect.normText(f.q).split(' ').every(w=>hay.includes(w)))return false
 }
 return true
}
// Raccourcis en dehors du bouton d'ouverture de la fiche : accessibles au clavier, au clic et au toucher.
function prosQuickLinks(parent,r,{blocked=false,notes=null}={}){
 const links=[]
 const email=CDBProspect.normEmail(r.email)
 // Un numéro complet unique seulement ; ne pas concaténer deux numéros séparés par '/ '.
 const tel=CDBProspect.phoneOf(r.phone)
 const normalizedTel=tel.replace(/(\+\d{1,3})[ .-]*\(0\)/,'$1').replace(/[ .()-]/g,'')
 blocked=blocked||r.archived||r.status==='Non intéressé'||prosRegistryState(r.registry,r.company)==='blocked'
 if(!blocked&&/^\+?\d{6,15}$/.test(normalizedTel))links.push(['Appeler','tel:'+normalizedTel,tel])
 if(!blocked&&email)links.push(['E-mail','mailto:'+encodeURIComponent(email).replace(/%40/g,'@'),email])
 const website=CDBProspect.webUrl(r.website)
 if(website)links.push(['Site internet',website,website])
 const li=CDBProspect.linkedinUrl(r.linkedin)
 if(li)links.push(['LinkedIn',li,li])
 for(const f of CDBProspect.SOCIAL_FIELDS){
  if(f==='whatsapp'&&blocked)continue
  const u=CDBProspect.socialUrl(f,r[f]);if(u)links.push([CDBProspect.LABELS[f],u,u])
 }
 if(!links.length&&!notes)return
 const box=add(parent,'div','','prQuickLinks');box.setAttribute('role','group');box.setAttribute('aria-label','Accès rapides')
 if(notes){
  const btn=add(box,'button',notes.has?'Notes internes':'Ajouter une note','prNotesShortcut'+(notes.has?' hasNotes':''))
  btn.type='button';btn.dataset.prNotes=notes.key;btn.setAttribute('aria-label',(notes.has?'Notes internes':'Ajouter une note')+' · '+notes.name)
  btn.onclick=notes.open
 }
 for(const [label,url,tip] of links){
  const a=add(box,'a',label);a.href=url;a.title=tip
  if(url.startsWith('https:')||url.startsWith('http:')){a.target='_blank';a.rel='noopener noreferrer'}
 }
 return box
}
function prosCoordinateFields(parent,kind,r,editing=false){
 const inputs={},socials=['linkedin',...CDBProspect.SOCIAL_FIELDS]
 const grid=add(parent,'div','','pair')
 const field=(where,f)=>{
  const label=CDBProspect.fieldLabel(kind,f)+(editing&&r.edited?.[f]&&!socials.includes(f)&&!(kind==='accounts'&&f==='email')?' · modifié à la main':'')
  if(f==='country'){
   const el=inputs[f]=ctrl(where,label,'select')
   for(const [value,name] of CDBProspect.countryOptions(r[f]||'')){const o=add(el,'option',name);o.value=value}
   el.value=r[f]||'';el.autocomplete='country-name'
   if(r.edited?.[f])el.title='Modifié à la main'
   return
  }
  const el=inputs[f]=ctrl(where,label,'input',r[f]||'')
  el.maxLength=f==='email'?254:300
  if(r.edited?.[f])el.title='Modifié à la main'
  el.type=f==='email'?'email':f==='phone'?'tel':['website','linkedin'].includes(f)?'url':'text'
  if(f==='whatsapp'){el.placeholder='https://wa.me/… ou +336…';el.inputMode='text'}
  else if(CDBProspect.SOCIAL_FIELDS.includes(f))el.placeholder='https://… ou @identifiant'
 }
 for(const f of CDBProspect.FIELDS[kind])if(!socials.includes(f))field(grid,f)
 const hint=add(parent,'div','','flex')
 hint.setAttribute('aria-live','polite')
 hint.hidden=true
 inputs.city.finishLookup=CDBProspect.linkCity(inputs.city,inputs.country,(message,names=[],choose)=>{
  hint.replaceChildren()
  hint.hidden=!message
  if(!message)return
  add(hint,'small',message)
  for(const name of names){
   const b=add(hint,'button',name,'alt');b.type='button';b.onclick=()=>choose(name)
  }
  const credit=add(hint,'a','GeoNames · CC BY 4.0')
  credit.href='https://www.geonames.org/about.html';credit.target='_blank';credit.rel='noopener noreferrer'
  credit.style.fontSize='0.75rem'
 })
 const social=add(parent,'section','','memo prSocialFields');add(social,'h3','Réseaux sociaux')
 add(social,'small','Renseigne uniquement les profils utilisés par cette fiche. Les liens apparaissent dans la liste et en haut de la fiche après enregistrement.')
 const socialGrid=add(social,'div','','pair')
 for(const f of socials)field(socialGrid,f)
 return inputs
}
function prosList(p,kind,crm,records=prosState[kind]){
 const f=prosState.filters[kind],sel=prosState.selected[kind]
 const filters=add(p,'div','','prFilters')
 const q=add(filters,'input','');q.type='search';q.placeholder=kind==='contacts'?'Nom, e-mail, entreprise, fonction, ville…':'Entreprise, e-mail, domaine, secteur, ville…';q.value=f.q;q.setAttribute('aria-label','Rechercher')
 const mk=(label,choices,key)=>{const s=add(filters,'select','');s.setAttribute('aria-label',label);for(const [t,v] of choices){const o=add(s,'option',t);o.value=v}s.value=f[key];s.onchange=()=>{f[key]=s.value;prosState.limit=60;draw()};return s}
 mk('Statut',[['Tous les statuts',''],...CDBProspect.STATUSES.map(x=>[x,x])],'status')
 mk('Source',[['Toutes les sources',''],['Apollo','Apollo'],['Import CSV','CSV'],['Saisie manuelle','Saisie manuelle'],...(kind==='contacts'?[['Fillout','Fillout']]:[])],'source')
 mk('Annuaire',[['Tous · Annuaire',''],['Aucune opposition déclarée','clear'],['Ne pas contacter','blocked'],['À vérifier','unknown']],'registry')
 mk('Filtre',[['Tous',''],['Doublons à vérifier','dup'],['Déjà dans le CRM','crm'],['Hors CRM','nocrm'],['À qualifier','qualify'],['Relance planifiée','follow'],['Relance en retard','late']],'flag')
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
    say(v.updated+' fiche(s) mise(s) à jour'+(v.blocked?' · '+v.blocked+' exclue(s) de la prospection':'')+(v.conflicts?' · '+v.conflicts+' ignorée(s) car modifiée(s) entre-temps':''),(v.conflicts||v.blocked)?'warn':'success')
    return {remaining:[]}
   })
   if(chosen.some(r=>!r.archived))ui.button('Archiver',()=>dmAct('archive',chosen.map(pitem),after))
   if(chosen.some(r=>r.archived))ui.button('Désarchiver',()=>dmAct('unarchive',chosen.map(pitem),after))
   ui.button('Supprimer',()=>dmAct('trash',chosen.map(pitem),after),'trash')
  }})
 let timer
 q.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{f.q=q.value;prosState.limit=60;draw()},150)}
 function draw(){
  const rows=records.filter(r=>CDBData.inScope(r,prosState.scope[kind])&&prosMatches(kind,r,f,crm)).sort((a,b)=>(b.importedAt||0)-(a.importedAt||0))
  results.replaceChildren();ctl.reset()
  if(!rows.length){
   const e=add(results,'div','','gEmpty')
   add(e,'strong',prosState[kind].length?'Aucun résultat':kind==='contacts'?'Aucun prospect importé':'Aucune entreprise importée')
   add(e,'p',prosState[kind].length?'Aucune fiche ne correspond aux filtres.':'Crée une fiche en haut de page, synchronise Apollo ou importe un fichier CSV.')
   ctl.done();return
  }
  add(results,'small',rows.length+' fiche'+(rows.length>1?'s':'')+' · appui long ou clic droit pour sélectionner','gHint')
  for(const r of rows.slice(0,prosState.limit)){
   if(r.inbound){
    const entry=add(results,'button',prosName(kind,r),'card')
    add(entry,'small',[r.company,r.email,'Fillout · Ouvrir le dossier'].filter(Boolean).join(' · '))
    entry.onclick=()=>show(r.inbound)
    prosQuickLinks(results,r,{blocked:prosRegistryState(r.inbound.registry,r.inbound.company)==='blocked',notes:{has:!!r.inbound.notes,key:r.id,name:prosName(kind,r),open:()=>prosOpenNotes(kind,r.id,r.inbound.id)}})
    continue
   }
   const info=ctl.row(results,r.id,prosName(kind,r))
   const line=add(info,'span','','gLine');add(line,'b',prosName(kind,r));add(line,'span',r.status||'Nouveau','badge')
   add(info,'small',(kind==='contacts'?[r.title,r.company,r.email,r.city]:[r.email,r.domain,r.industry,r.size&&r.size+' salariés',r.city]).filter(Boolean).join(' · ')||'Informations non renseignées')
   const flags=add(info,'span','','prFlags')
   add(flags,'span',(r.sources||[r.source]).map(x=>x==='CSV'?'CSV':x).join(' + '))
   const lead=crm.match(kind,r)
   if(lead)add(flags,'span',r.leadId?'Associé':'Déjà dans le CRM','warn')
   if(r.review?.length)add(flags,'span','Doublon possible','warn')
   prosRegistryBadge(flags,r.registry,r.company)
   if(r.followup?.next)add(info,'small',r.followup.next.title+' · '+date(r.followup.next.due)+(prosFollowActive(r,data)?'':' · Suspendu'),prosFollowActive(r,data)&&r.followup.next.due<=Date.now()?'late':'')
   if(r.followup?.entries?.length)add(flags,'span',r.followup.entries.length+' activité(s)')
   if(r.archived)add(flags,'span','Archivé')
   if(prosQuickLinks(info.parentElement,r,{notes:{has:!!r.notes,key:r.id,name:prosName(kind,r),open:()=>prosOpenNotes(kind,r.id)}}))info.parentElement.classList.add('prWithQuickLinks')
  }
  ctl.done()
  if(rows.length>prosState.limit)add(results,'button','Afficher plus ('+(rows.length-prosState.limit)+' restants)','alt').onclick=()=>{prosState.limit+=100;draw()}
 }
 draw()
}
// La fermeture par bouton ou Échap ne doit pas abandonner une saisie sans avertissement.
function prosResetClose(d){
 d.setAttribute('aria-label','Fiche prospect')
 d._prDirty=()=>false
 d._prSaving=false
 d.oncancel=e=>{if(!prosMayClose(d))e.preventDefault()}
}
function prosMayClose(d){
 if(d._prSaving)return false
 let dirty=true
 try{dirty=d._prDirty?.()||false}catch{}
 return !dirty||confirm('Des modifications ne sont pas enregistrées. Fermer sans enregistrer ?')
}
function prosClose(d){if(prosMayClose(d))d.close()}
function prosSaveBar(){
 const bar=document.createElement('div');bar.className='prSaveBar';return bar
}
// Accès isolé : un seul éditeur, aucune modification des coordonnées ni du suivi.
function prosOpenNotes(kind,id,leadId=null){
 const r=leadId?data.find(x=>x.id===leadId&&!x.deleted):prosState[kind].find(x=>x.id===id&&!x.deleted)
 if(!r)return say('Fiche introuvable. Actualise la liste.','error')
 const name=leadId?[r.name,r.company].filter(Boolean).join(' · '):prosName(kind,r)
 const d=prosDialog('Notes internes · '+name)
 d.setAttribute('aria-label','Notes internes · '+name)
 add(d,'small',leadId?'Notes du dossier Fillout.':'Notes de la fiche de prospection.')
 const max=leadId?6000:4000,notes=CDBNotes.editor(d,r.notes||'',r.notesRich,max)
 const initial={value:notes.value,rich:JSON.stringify(notes.rich)}
 const dirty=()=>notes.value!==initial.value||JSON.stringify(notes.rich)!==initial.rich
 d._prDirty=dirty
 const msg=add(d,'p','','prNotesMessage');msg.setAttribute('role','status')
 const bar=prosSaveBar(),save=add(bar,'button','Enregistrer');d.append(bar)
 d.scrollTop=0
 save.onclick=async()=>{
  msg.textContent=''
  if(d._prSaving)return
  d._prSaving=true;save.disabled=true
  try{
   if(!dirty()){msg.textContent='Aucune modification.';return}
   const value=notes.value,rich=notes.rich
   const result=leadId?await api('saveNotes',{id:leadId,revision:r.revision||0,notes:value,notesRich:rich})
     :await api('prUpdate',{kind,items:[{id:r.id,revision:r.rev||0}],notes:value,notesRich:rich})
   // La sauvegarde est confirmée avant la fermeture. Même si la lecture suivante
   // échoue, ne pas réexécuter la mutation ni perdre la version déjà enregistrée.
   r.notes=value;if(rich)r.notesRich=rich;else delete r.notesRich
   if(leadId)r.revision=result.revision;else r.rev=result.revisions[r.id]
   d._prDirty=()=>false;d.close()
   try{
    if(leadId)await load();else{await prosLoad();prosRedraw()}
    say('Notes enregistrées.')
   }catch{prosRedraw();say('Notes enregistrées. Actualise la liste pour la synchroniser.','warn')}
   const shortcut=[...document.querySelectorAll('[data-pr-notes]')].find(b=>b.dataset.prNotes===id)
   shortcut?.focus({preventScroll:true})
  }catch(e){msg.textContent=e.message}
  finally{d._prSaving=false;save.disabled=false}
 }
}
function prosOpen(kind,id){
 const r=prosState[kind].find(x=>x.id===id)
 if(!r)return say('Fiche introuvable. Actualise la liste.')
 const d=$('prospectDialog'),crm=prosCRMIndex(),lead=crm.match(kind,r)
 d.replaceChildren();prosResetClose(d)
 const head=add(d,'div','','spread prStickyHead');const title=add(head,'h2',prosName(kind,r));title.title=title.textContent
 prosMenu(head,kind,r,true)
 add(head,'button','Fermer','alt').onclick=()=>prosClose(d)
 const flags=add(d,'div','','prFlags')
 add(flags,'span',r.status||'Nouveau','badge');add(flags,'span',(r.sources||[r.source]).join(' + '))
 if(lead)add(flags,'span',r.leadId?'Converti en dossier':'Déjà dans le CRM','warn')
 if(r.review?.length)add(flags,'span',r.review.length+' doublon(s) possible(s)','warn')
 prosRegistryBadge(flags,r.registry,r.company)
 add(d,'small',['Importé le '+date(r.importedAt),r.syncedAt?'Synchronisé le '+date(r.syncedAt):'',r.apolloId?'Identifiant Apollo '+r.apolloId:''].filter(Boolean).join(' · '))
 prosQuickLinks(d,r)
 const links=add(d,'p','','flex')
 const link=(t,u)=>{const a=add(links,'a',t);a.href=u;a.target='_blank';a.rel='noopener noreferrer'}
 add(links,'button','Suivi commercial ↓','alt').onclick=()=>$('prosFollowAnchor')?.scrollIntoView({block:'start',behavior:'smooth'})
 if(r.personId)link('Profil Apollo ↗','https://app.apollo.io/#/people/'+encodeURIComponent(r.personId))
 if(r.apolloId)link('Voir dans Apollo ↗','https://app.apollo.io/#/'+(kind==='contacts'?'contacts/':'accounts/')+encodeURIComponent(r.apolloId))
 if(lead&&data.some(x=>x.id===lead.id))add(links,'button','Ouvrir le dossier CRM','alt').onclick=()=>{d.close();show(data.find(x=>x.id===lead.id))}
 prosRegistryPanel(d,kind,r)
 prosFollowPanel(d,kind,r)
 const status=ctrl(d,'Statut','select')
 for(const s of CDBProspect.STATUSES){const o=add(status,'option',s);o.value=s;if(s==='Converti'&&!r.leadId||s==='À contacter'&&prosRegistryState(r.registry,r.company)==='blocked')o.disabled=true}
 status.value=r.status||'Nouveau';status.disabled=!!r.leadId
 const inputs=prosCoordinateFields(d,kind,r,true)
 const notes=CDBNotes.editor(d,r.notes||'',r.notesRich,4000)
 if(kind==='accounts')add(d,'small','L’e-mail de l’entreprise est facultatif et indépendant des contacts.')
 add(d,'small','Les champs modifiés ici ne seront plus remplacés par Apollo. Les statuts et les notes ne sont jamais modifiés par une synchronisation.')
 const actions=add(d,'div','','flex')
 const saveBar=prosSaveBar()
 const initialFields=Object.fromEntries(Object.entries(inputs).map(([k,e])=>[k,e.value.trim()]))
 const initialNotes={value:notes.value,rich:JSON.stringify(notes.rich)}
 const changes=()=>{
  const fields=Object.fromEntries(Object.entries(inputs).filter(([k,e])=>e.value.trim()!==initialFields[k]).map(([k,e])=>[k,e.value.trim()]))
  const params={kind,items:[{id:r.id,revision:r.rev||0}]}
  if(Object.keys(fields).length)params.fields=fields
  if(notes.value!==initialNotes.value||JSON.stringify(notes.rich)!==initialNotes.rich){params.notes=notes.value;params.notesRich=notes.rich}
  if(!r.leadId&&status.value!==(r.status||'Nouveau'))params.status=status.value
  return params
 }
 d._prDirty=()=>Object.keys(changes()).length>2
 bind(add(saveBar,'button','Enregistrer'),async()=>{
  await inputs.city.finishLookup()
  const params=changes()
  if(Object.keys(params).length===2)throw Error('Aucune modification.')
  d._prSaving=true
  try{
   await api('prUpdate',params)
   await prosLoad();prosRedraw();prosOpen(kind,r.id);say('Fiche enregistrée.')
  }finally{d._prSaving=false}
 })
 if(kind==='contacts'&&!r.leadId){
  const conv=add(actions,'button','Convertir en dossier commercial','alt')
  if(prosRegistryState(r.registry,r.company)==='blocked'){conv.disabled=true;conv.title='Opposition ou fermeture déclarée : ne pas prospecter.'}
  const choice=add(d,'div','','memo');choice.hidden=true
  const linked=new Set(prosState.contacts.map(other=>other.leadId))
  const targets=data.filter(x=>!x.deleted&&x.stage!=='Test'&&!linked.has(x.id))
  if(targets.length){
   const picker=ctrl(d,'Associer à un dossier existant','select');picker.style.maxWidth='100%'
   opt(picker,'Choisir un dossier…','')
   for(const x of targets)opt(picker,[x.name,x.company,x.email,x.form,date(x.created)].filter(Boolean).join(' · '),x.id)
   picker.value=lead?.id||''
   bind(add(d,'button','Associer sans créer de dossier','alt'),async()=>{
    if(!picker.value)return say('Choisis un dossier.')
    if(confirm('Associer cette fiche à '+picker.selectedOptions[0].textContent+' ?'))await prosConvert(kind,r,{mode:'link',leadId:picker.value},choice)
   })
  }
  bind(conv,async()=>{
   if(!CDBProspect.fullName(r)||!CDBProspect.normEmail(r.email))throw Error('Le CRM exige un nom et une adresse e-mail valide. Complète et enregistre la fiche avant de convertir.')
   if(!confirm('Créer un dossier commercial pour '+CDBProspect.fullName(r)+' ('+r.email+') ? Le dossier démarre à l’étape « Nouveau », sans montant ni opportunité chiffrée.'))return
   await prosConvert(kind,r,{},choice)
  })
 }
 if(kind==='accounts'&&!r.leadId&&!r.archived){
  const linked=new Set(prosState.accounts.map(x=>x.leadId))
  const targets=data.filter(x=>!x.deleted&&!x.archived&&x.stage!=='Test'&&!linked.has(x.id))
  if(targets.length){
   const picker=ctrl(d,'Associer cette entreprise à un dossier existant','select')
   opt(picker,'Choisir un dossier…','')
   for(const x of targets)opt(picker,[x.name,x.company,x.email].filter(Boolean).join(' · '),x.id)
   picker.value=targets.some(x=>x.id===lead?.id)?lead.id:''
   bind(add(d,'button','Associer le suivi de l’entreprise','alt'),async()=>{
    if(!picker.value)throw Error('Choisis un dossier.')
    if(!confirm('Associer le suivi de cette entreprise au dossier sélectionné ? Aucun nouveau dossier ne sera créé.'))return
    const v=await api('prLinkAccount',{kind,id:r.id,revision:r.rev||0,leadId:picker.value,confirm:true})
    $('prospectDialog').close();await load();say('Historique de l’entreprise associé au dossier.')
    const row=data.find(x=>x.id===v.leadId);if(row)show(row)
   })
  }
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
 d.append(saveBar)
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
  add(choice,'p','Sélectionne le dossier à associer. Aucun dossier n’a été créé.')
  const row=add(choice,'div','','flex')
  if(e.body.leadId)bind(add(row,'button','Associer au dossier existant'),()=>prosConvert(kind,r,{mode:'link',leadId:e.body.leadId},choice))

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
   const sel=ctrl(grid,CDBProspect.fieldLabel(st.kind,f),'select')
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
  for(const h of ['N°',st.kind==='contacts'?'Nom':'Entreprise','E-mail',...(st.kind==='accounts'?['Domaine']:[]),st.kind==='contacts'?'Entreprise':'Secteur','Résultat'])add(hr,'th',h)
  const shown=[...out.filter(x=>x.state==='invalid').slice(0,10),...out.filter(x=>x.state!=='invalid')].slice(0,25).sort((a,b)=>a.line-b.line)
  for(const x of shown){
   const tr=add(tb,'tr')
   add(tr,'td',String(x.line))
   add(tr,'td',st.kind==='contacts'?CDBProspect.fullName(x.item)||'—':x.item.company||'—')
   add(tr,'td',x.item.email||'—')
   if(st.kind==='accounts')add(tr,'td',x.item.domain||'—')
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

// Projection en lecture seule : les demandes Fillout restent dans leurs dossiers.
function prosInbound(records,leads){
 const contacts=records.slice(),byEmail=new Map(),byLead=new Map(),seen=new Set()
 contacts.forEach((r,i)=>{
  if(r.archived)return
  const email=CDBProspect.normEmail(r.email)
  if(email)byEmail.set(email,i)
  if(r.leadId)byLead.set(r.leadId,i)
 })
 let count=0
 for(const x of leads){
  if(x.deleted||x.archived||x.stage==='Test'||x.source!=='Fillout'||x.form==='Saisie manuelle')continue
  count++
  const email=CDBProspect.normEmail(x.email)
  const i=byLead.get(x.id)??(email?byEmail.get(email):undefined)
  if(i!==undefined){
   const r=contacts[i]
   contacts[i]={...r,sources:[...new Set([...(r.sources||[r.source]),'Fillout'])]}
   seen.add(i)
  }else{
   const index=contacts.length
   contacts.push({id:'in-'+x.id,leadId:x.id,inbound:x,firstName:x.name,company:x.company,email,phone:x.phone,notes:x.notes,importedAt:x.created,status:x.stage==='Nouveau'?'Nouveau':'Converti',source:'Fillout'})
   if(email)byEmail.set(email,index)
   seen.add(index)
  }
 }
 return {contacts,count,unique:seen.size}
}
function prosDialog(title){
 const d=$('prospectDialog')
 d.replaceChildren();prosResetClose(d)
 const head=add(d,'div','','spread prStickyHead')
 add(head,'h2',title).title=title
 add(head,'button','Fermer','alt').onclick=()=>prosClose(d)
 if(!d.open)d.showModal()
 return d
}
function prosNew(kind,person=null){
 const contact=kind==='contacts'
 const d=prosDialog(contact?'Nouveau prospect':'Nouvelle entreprise')
 add(d,'p',contact?'E-mail, profil LinkedIn ou nom et entreprise. Un profil Apollo peut aussi être enregistré avec son identifiant.':'Renseigne le nom de l’entreprise ou son domaine.')
 const inputs=prosCoordinateFields(d,kind,person||{})
 const notes=CDBNotes.editor(d,'',null,4000)
 const msg=add(d,'p');msg.setAttribute('role','status')
 const saveBar=prosSaveBar();d.append(saveBar)
 const save=add(saveBar,'button','Enregistrer')
 const initial=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.trim()]))
 d._prDirty=()=>Object.entries(inputs).some(([k,v])=>v.value.trim()!==initial[k])||!!notes.value||!!notes.rich
 save.onclick=async()=>{
  save.disabled=true;d._prSaving=true
  try{
   await inputs.city.finishLookup()
   const fields=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value.trim()]))
   if(person)fields.personId=person.personId
   fields.notes=notes.value
   const result=await api('prCreate',{kind,fields,notesRich:notes.rich,fromApollo:!!person})
   await prosLoad();prosRedraw()
   if(!save.isConnected)return
   if(result.existing){
    msg.textContent='Une fiche correspond déjà. Aucune donnée remplacée.'
    if(!d.querySelector('[data-existing]')){add(d,'button','Voir la fiche existante','alt').dataset.existing='yes';d.append(saveBar)}
    d.querySelector('[data-existing]').onclick=()=>prosOpen(kind,result.id)
   }else{prosOpen(kind,result.id);say('Fiche créée.')}
  }catch(e){msg.textContent=e.message}finally{save.disabled=false;d._prSaving=false}
 }
}
function prosDiscover(){
 const d=prosDialog('Rechercher via Apollo')
 add(d,'p','Recherche sans enrichissement. Ouvre une fiche pour la compléter avant de l’enregistrer.')
 const keywords=ctrl(d,'Mots-clés'),title=ctrl(d,'Fonction'),location=ctrl(d,'Ville ou pays')
 const run=add(d,'button','Rechercher'),out=add(d,'div')
 out.setAttribute('aria-live','polite')
 async function find(page,query){
  run.disabled=true;out.replaceChildren();out.textContent='Recherche en cours…'
  try{
   const {people}=await api('prDiscover',{...query,page})
   out.textContent=people.length?'Page '+page:'Aucun résultat.'
   for(const r of people){
    const b=add(out,'button',prosName('contacts',r)==='Contact sans nom'?'Profil Apollo':prosName('contacts',r),'card')
    add(b,'small',[r.title,r.company,r.city,r.country].filter(Boolean).join(' · '))
    b.onclick=()=>prosNew('contacts',r)
   }
   if(page>1)add(out,'button','Précédent','alt').onclick=()=>find(page-1,query)
   if(people.length===15&&page<100)add(out,'button','Suivant','alt').onclick=()=>find(page+1,query)
  }catch(e){
   out.textContent=e.message
   const a=add(out,'a',' Ouvrir Apollo ↗')
   a.href='https://app.apollo.io/#/people';a.target='_blank';a.rel='noopener noreferrer'
  }finally{run.disabled=false}
 }
 run.onclick=()=>find(1,{keywords:keywords.value,title:title.value,location:location.value})
}

if(typeof document!=='undefined'){
 // Rafraîchir la vue d’ensemble sans interrompre une saisie.
 setInterval(()=>{
  if(document.hidden||typeof view==='undefined'||view!==10||prosState.tab!==0||prosState.busy||prosState.loading||document.querySelector('dialog[open]'))return
  prosState.loading=prosLoad().then(()=>{if(prosState.tab===0)prosRedraw()}).catch(()=>{}).finally(()=>prosState.loading=null)
 },60000)
}
