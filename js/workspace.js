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
async function load(){
 let result=await api('list');data=result.rows
 $('auth').hidden=true;$('board').hidden=false;$('exit').hidden=false
 $('summary').textContent=data.filter(active).length+' en cours · '+data.filter(late).length+' à relancer · '+data.length+' au total'
 $('links').replaceChildren()
 result.forms.forEach(({name,slug},i)=>{
 let p=add($('links'),'p',''),a=add(p,'a',name+' ↗');a.href='/'+slug;a.target='_blank';a.rel='noopener'
 bind(add(p,'button','Copier le webhook','alt'),async()=>{const {url}=await api('hook',{i});await navigator.clipboard.writeText(url);say('Adresse confidentielle copiée · '+name)})
 })
 list();let row=data.find(r=>r.id===selected);if(row)detail(row)
}
function list(){
 const q=$('search').value.toLowerCase(),f=$('filter').value
 const rows=data.filter(r=>(f==='Toutes'||(f==='Tests'?r.stage==='Test':f==='À relancer'?late(r):active(r)))&&[r.name,r.email,r.form,r.priority,r.stage,...r.answers.flat()].join(' ').toLowerCase().includes(q)).sort((a,b)=>(a.due||Infinity)-(b.due||Infinity)||b.created-a.created)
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
 let stage=field('select','Étape');stages.forEach(x=>add(stage,'option',x));stage.value=r.stage
 let due=field('input','Prochaine relance interne');due.type='datetime-local'
 if(r.due)due.value=new Date(r.due-new Date(r.due).getTimezoneOffset()*60000).toISOString().slice(0,16)
 let notes=field('textarea','Notes internes');notes.value=r.notes
 bind(add(root,'button','Enregistrer le suivi'),async()=>{await api('save',{id:r.id,stage:stage.value,due:due.value?Date.parse(due.value):null,notes:notes.value});await load();say('Suivi enregistré.')})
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
 draft={id:r.id,to:r.email,text:message.value,kind:kind.value,pdf:encoded}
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
