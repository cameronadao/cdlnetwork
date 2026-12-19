'use strict';
const $=id=>document.getElementById(id),say=x=>$('notice').textContent=x, date=x=>x?new Date(x).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'}):'Sans échéance'
let data=[],selected=location.hash.slice(1),draft,blobURL
const stages=['Nouveau','Contacté','Devis envoyé','Devis accepté','Contrat envoyé','Signé','Terminé','Perdu','Test']
async function api(action,values={}){
 const r=await fetch('/.netlify/functions/cdb-sales',{method:'POST',headers:{'Content-Type':'application/json','X-CDB':'workspace'},body:JSON.stringify({action,...values})})
 if(r.status===401){$('auth').hidden=false;$('board').hidden=true;$('exit').hidden=true}
 const body=await r.json()
 if(!r.ok)throw Error(body.error)
 return body
}
function bind(el,fn){el.onclick=async()=>{el.disabled=true;say('');try{await fn()}catch(err){say(err.message)}finally{el.disabled=false}}}
function add(parent,tag,text,cls=''){let e=document.createElement(tag);e.className=cls;e.textContent=text;parent.append(e);return e}
bind($('login'),async()=>{await api('login');say('Code envoyé. Il reste valable dix minutes.')})
bind($('verify'),async()=>{await api('verify',{code:$('code').value});$('code').value='';await load()})
$('code').onkeydown=e=>{if(e.key==='Enter')$('verify').click()}
bind($('exit'),async()=>{await api('logout');location.replace('/workspace')})
bind($('sync'),()=>load())
const active=r=>!['Terminé','Perdu','Test'].includes(r.stage),late=r=>active(r)&&r.due&&r.due<=Date.now()
const rank=r=>r.priority+(r.score==null?'':' · '+r.score+'/100')
const tabs=['Vue d’ensemble','Opportunités','Contacts','Dossiers','Relances','Documents','Formulaires']
let view=selected?3:0
const money=n=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(n)
const total=rs=>money(rs.reduce((s,r)=>s+(r.amount||0),0))
const company=r=>r.company??r.answers.find(([k])=>/^(entreprise|company|société)/i.test(k))?.[1]??''
const service=r=>r.service??r.answers.find(([k])=>/quelle prestation|what service/i.test(k))?.[1]??''
const phone=r=>r.phone??r.answers.find(([k])=>/téléphone|phone/i.test(k))?.[1]??''
const identity=r=>r.email?.trim().toLowerCase()||r.id
const won=r=>['Signé','Terminé'].includes(r.stage)
const openDeals=rs=>rs.filter(r=>active(r)&&!won(r)&&(['Devis FR','Devis EN','Saisie manuelle','Audit','Partenariat'].includes(r.form)||r.amount!=null||r.stage.includes('envoyé')||r.stage==='Devis accepté'))
const order=(a,b)=>(a.due||Infinity)-(b.due||Infinity)||b.created-a.created
function go(i){view=i;render();window.scrollTo(0,0)}
function show(r){
 selected=r.id;history.replaceState(null,'','#'+r.id);$('filter').value=r.stage==='Test'?'Tests':'Toutes';$('search').value='';go(3);detail(r)
}
function card(p,r,info){
 let b=add(p,'button',r.name||r.email||r.form,'card')
 add(b,'small',[company(r),service(r)||r.form,r.amount==null?'':money(r.amount)].filter(Boolean).join(' · '))
 add(b,'small',info||[r.stage,rank(r)].join(' · '))
 if(r.due&&active(r))add(b,'small',(r.next||'Relancer')+' · '+date(r.due),late(r)?'late':'')
 b.onclick=()=>show(r)
}
function render(){
 let p=$('panel');p.replaceChildren();$('tabs').replaceChildren()
 tabs.forEach((s,i)=>add($('tabs'),'button',s,i===view?'current':'').onclick=()=>go(i))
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
 if(view===0){
 let tiles=add(p,'div','','tiles')
 for(let [name,num,i] of [['Potentiel estimé',total(deals),1],['Signé ou terminé',total(rs.filter(won)),3],['Contacts',new Set(rs.map(identity)).size,2],['Relances dues',rs.filter(late).length,4]]){
 let b=add(tiles,'button',name);add(b,'strong',num);b.onclick=()=>{if(i===3){$('filter').value='Toutes';$('search').value=''}go(i)}
 }
 add(p,'small','Montants saisis par dossier, hors tests. Les montants signés ne représentent pas les encaissements.')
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
 else if(view===4){
 let g=add(p,'div','','pair');group(g,'À traiter',due.filter(late));group(g,'À venir',due.filter(r=>!late(r)));group(p,'Sans échéance',deals.filter(r=>!r.due))
 }else if(view===5){
 let g=add(p,'div','','pair');group(g,'Devis à préparer',deals.filter(r=>stages.indexOf(r.stage)<2));group(g,'Contrats à préparer',deals.filter(r=>r.stage==='Devis accepté'))
 let sent=add(p,'section','');add(sent,'h2','Historique des envois')
 let entries=rs.flatMap(r=>r.sent.map(x=>({r,x}))).sort((a,b)=>b.x.at-a.x.at)
 if(!entries.length)add(sent,'small','Aucun document envoyé.')
 entries.forEach(({r,x})=>card(sent,r,x.kind+' · '+date(x.at)+' · '+x.to))
 }
}
let inputs={}
for(let [k,label] of Object.entries({name:'Nom complet *',email:'E-mail *',company:'Entreprise',phone:'Téléphone',service:'Prestation',source:'Origine du contact'})){
 let l=add($('inputs'),'label',label);inputs[k]=add(l,'input','');inputs[k].maxLength=k==='email'?254:180
}
$('create').onclick=()=>{$('issue').textContent='';$('new').showModal()}
$('closeNew').onclick=()=>$('new').close()
bind($('saveNew'),async()=>{
 try{let {id}=await api('create',Object.fromEntries(Object.entries(inputs).map(([k,e])=>[k,e.value])))
 $('new').close();Object.values(inputs).forEach(e=>e.value='');await load();show(data.find(r=>r.id===id))}
 catch(e){$('issue').textContent=e.message;say(e.message)}
})

async function load(){
 let result=await api('list');data=result.rows
 $('auth').hidden=true;$('board').hidden=false;$('exit').hidden=false
 $('summary').textContent=data.filter(active).length+' en cours · '+data.filter(late).length+' à relancer · '+data.length+' au total'
 $('links').replaceChildren()
 result.forms.forEach(({name,slug},i)=>{
 let p=add($('links'),'p',''),a=add(p,'a',name+' ↗');a.href='/'+slug;a.target='_blank';a.rel='noopener'
 bind(add(p,'button','Copier le webhook','alt'),async()=>{const {url}=await api('hook',{i});await navigator.clipboard.writeText(url);say('Adresse confidentielle copiée · '+name)})
 })
 render();let row=data.find(r=>r.id===selected);if(row)detail(row)
}
function list(){
 const q=$('search').value.toLowerCase(),f=$('filter').value
 const rows=data.filter(r=>(f==='Toutes'||(f==='Tests'?r.stage==='Test':f==='À relancer'?late(r):active(r)))&&[r.name,r.email,company(r),service(r),phone(r),r.source,r.notes,r.form,r.priority,r.stage,...r.answers.flat()].join(' ').toLowerCase().includes(q)).sort((a,b)=>(a.due||Infinity)-(b.due||Infinity)||b.created-a.created)
 $('items').replaceChildren()
 if(!rows.length)add($('items'),'p','Aucune demande dans cette vue.')
 for(const r of rows){let b=add($('items'),'button',r.name||r.email||r.form,selected===r.id?'current':'');add(b,'small',r.form+' · '+rank(r));add(b,'small',r.stage+' · '+date(r.due),late(r)?'late':'');b.onclick=()=>{selected=r.id;history.replaceState(null,'','#'+r.id);list();detail(r)}}
}
$('filter').onchange=list;$('search').oninput=list
function detail(r){
 const root=$('detail');root.replaceChildren()
 add(root,'span',rank(r),'badge');add(root,'h2',r.name||r.form);add(root,'p',r.email);add(root,'small',r.form+' · '+date(r.created))
 let d=add(root,'details','');add(d,'summary','Réponses complètes');for(const [k,v] of r.answers){add(d,'b',k);add(d,'pre',v)}
 const field=(tag,label)=>{let l=add(root,'label',label),input=add(root,tag,'');input.setAttribute('aria-label',label);return input}
 const extra={}
 for(let [key,label,value] of [['company','Entreprise',company(r)],['phone','Téléphone',phone(r)],['source','Origine',r.source??r.form],['service','Prestation',service(r)],['next','Prochaine action',r.next]]){
 let e=extra[key]=field('input',label);e.value=value||'';e.maxLength=180
 }
 const amount=field('input','Montant du dossier (€ hors taxes, hors récurrence future)');amount.type='number';amount.min='0';amount.step='0.01';amount.value=r.amount??''
 let stage=field('select','Étape');stages.forEach(x=>add(stage,'option',x));stage.value=r.stage
 let due=field('input','Prochaine relance interne');due.type='datetime-local'
 if(r.due)due.value=new Date(r.due-new Date(r.due).getTimezoneOffset()*60000).toISOString().slice(0,16)
 let notes=field('textarea','Notes internes');notes.value=r.notes
 let channel=field('select','Type d’activité');for(let c of ['Note','Appel','E-mail','Rendez-vous','LinkedIn'])add(channel,'option',c)
 let log=field('textarea','Ajouter au journal');log.maxLength=1200;notes.maxLength=6000
 bind(add(root,'button','Enregistrer le suivi'),async()=>{
 if(!amount.checkValidity())throw Error('Vérifie le montant.')
 await api('save',{id:r.id,revision:r.revision||0,amount:amount.value===''?null:Number(amount.value),channel:channel.value,log:log.value,...Object.fromEntries(Object.entries(extra).map(([k,e])=>[k,e.value])),stage:stage.value,due:due.value?Date.parse(due.value):null,notes:notes.value});await load();say('Suivi enregistré.')})
 let journal=add(root,'details','');add(journal,'summary','Journal du dossier')
 for(let x of r.history||[]){add(journal,'small',date(x.at));add(journal,'pre',x.text)}
 add(journal,'small',date(r.created)+' · Création du dossier')
 let related=data.filter(x=>x.id!==r.id&&identity(x)===identity(r)&&x.stage!=='Test')
 if(related.length){let d=add(root,'details','');add(d,'summary','Autres dossiers du contact');related.forEach(x=>card(d,x))}
 add(root,'hr','');add(root,'h3','Documents')
 for(let x of r.sent)add(root,'p',x.kind+' · transmis au service d’envoi le '+date(x.at)+' · '+x.to)
 if(!r.email)return
 let kind=field('select','Document à transmettre');add(kind,'option','Devis')
 if(r.stage==='Devis accepté'){add(kind,'option','Contrat');kind.value='Contrat'}else add(root,'small','Pour préparer un contrat, enregistre d’abord l’étape « Devis accepté ».')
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
load().catch(e=>{if(e.message!=='Connexion requise')say(e.message)})
