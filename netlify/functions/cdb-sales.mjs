import {forms,store,hash,random,get,normalize,owner,mail,notify,rows} from './_shared/pipeline.mjs'
const reply=(x,status=200,cookie)=>Response.json(x,{status,headers:{'Cache-Control':'private, no-store',...(cookie?{'Set-Cookie':'__Host-cdbsales='+cookie+'; Max-Age='+(cookie?28800:0)+'; Secure; HttpOnly; SameSite=Strict; Path=/'}:{})}})
const fail=(error='Accès refusé',status=403)=>reply({error},status)
const host='https://cdbprojects.com'
export default async function(req,context){
 const url=new URL(req.url)
 if(req.method!=='POST'||url.origin!==host||context?.deploy?.context!=='production'||context.deploy.published!==true)return fail()
 try{
 const db=store(),now=Date.now(),hook=url.searchParams.get('hook')
 if(hook){
 if(!/^[a-f0-9]{64}$/.test(hook))return fail()
 const index=await get(db,'hooks/'+hash(hook)),form=forms[index?.i]
 if(!form)return fail()
 const body=await req.json()
 const row=normalize(form,body)
 if(!row)return fail('Réponse incomplète',400)
 const k='lead/'+row.id
 const saved=await db.setJSON(k,row,{onlyIfNew:true})
 if(saved.modified&&row.form.startsWith('Devis'))await notify(db,row).catch(()=>console.warn('Alerte différée'))
 return reply({ok:true})
 }
 if(req.headers.get('origin')!==host||req.headers.get('x-cdb')!=='workspace')return fail()
 const a=await req.json()
 if(a.action==='login'){
 const k='rate/'+Math.floor(now/120000)
 if(!(await db.setJSON(k,{now},{onlyIfNew:true})).modified)return fail('Un code a déjà été demandé. Réessaie dans deux minutes.',429)
 const code=random().slice(0,12)
 await db.setJSON('login/'+hash(code),{until:now+600000})
 await mail(owner,'CDB Workspace · Connexion','Code personnel valable 10 minutes : '+code+'\nNe partagez pas ce code.','login-'+hash(code))
 return reply({ok:true})
 }
 if(a.action==='verify'){
 const k='login/'+hash(String(a.code).trim().toLowerCase())
 if(!((await get(db,k))?.until>now)||!(await db.setJSON('used/'+k,{now},{onlyIfNew:true})).modified)return fail('Code incorrect ou expiré.',401)
 const token=random()
 await db.setJSON('session/'+hash(token),{until:now+28800000})
 return reply({ok:true},200,token)
 }
 const session='session/'+hash((req.headers.get('cookie')||'').match(/(?:^|; *)__Host-cdbsales=([a-f0-9]{64})/)?.[1]||'')
 if(!((await get(db,session))?.until>now))return fail('Connexion requise',401)
 if(a.action==='logout'){await db.delete(session);return reply({ok:true},200,'')}
 if(a.action==='list')return reply({rows:await rows(db),forms:forms.map(([slug,,name])=>({slug,name}))})
 if(a.action==='hook'&&Number.isInteger(a.i)&&forms[a.i]){
 const key='integration/'+a.i
 await db.setJSON(key,{token:random()},{onlyIfNew:true})
 const {token}=await get(db,key)
 await db.setJSON('hooks/'+hash(token),{i:a.i})
 return reply({url:host+'/.netlify/functions/cdb-sales?hook='+token})
 }
 const clean=(v,n=180)=>String(v??'').trim().slice(0,n)
 if(a.action==='create'){
 const name=clean(a.name),email=clean(a.email,254),id=random()
 if(!name||!email.match(/^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/))return fail('Vérifie le nom et l’adresse mail.',400)
 await db.setJSON('lead/'+id,{id,name,email,form:'Saisie manuelle',company:clean(a.company),phone:clean(a.phone,50),service:clean(a.service),source:clean(a.source),priority:'À qualifier',answers:[],score:null,created:now,stage:'Nouveau',due:null,notes:'',sent:[],revision:1},{onlyIfNew:true})
 return reply({id})
 }
 if(!/^[a-f0-9]{64}$/.test(a.id))return fail()
 const key='lead/'+a.id,entry=await db.getWithMetadata(key,{type:'json'})
 if(!entry)return fail('Demande introuvable',404)
 const r=entry.data
 if(a.revision!=null&&a.revision!==(r.revision||0))return fail('Fiche modifiée. Actualise avant de continuer.',409)
 const before=r.stage
 let log=''
 if(a.action==='save'){
 if(a.amount!=null&&(!Number.isFinite(a.amount)||a.amount<0||a.amount>1e9))return fail('Montant incorrect',400)
 if('amount' in a)r.amount=a.amount==null?null:Math.round(a.amount*100)/100
 for(const k of ['company','phone','source','service','next'])if(k in a)r[k]=clean(a[k])
 log=clean(a.log,1200)
 if(log)log=clean(a.channel,25)+' · '+log
 if(!['Nouveau','Contacté','Devis envoyé','Devis accepté','Contrat envoyé','Signé','Terminé','Perdu','Test'].includes(a.stage))return fail()
 r.stage=a.stage;r.notes=String(a.notes||'').slice(0,6000);r.due=Number.isFinite(a.due)&&a.due>0?a.due:null
 }else if(a.action==='approve'){
 if(!['Devis','Contrat'].includes(a.kind)||a.confirm!==true||a.to!==r.email||!/^\S+@[^\s,;]+\.[^\s,;]+$/.test(r.email)||/[,;<>]/.test(r.email)||!a.pdf?.startsWith('JVBERi0')||a.pdf.length>4200000||!a.text?.trim()||a.text.length>6000)return fail('Document ou destinataire invalide')
 if(a.kind==='Contrat'&&r.stage!=='Devis accepté')return fail('Confirme d’abord l’acceptation du devis.')
 const fingerprint=hash(r.id+a.kind+a.pdf)
 if(r.sent.some(x=>x.key===fingerprint)||await get(db,'sent/'+fingerprint))return fail('Ce PDF a déjà été envoyé.',409)
 const subject='CDB Projects — '+(r.form==='Devis EN'?(a.kind==='Devis'?'Quote':'Contract'):a.kind)
 const messageId=await mail(r.email,subject,a.text,fingerprint,[{filename:'CDB-'+a.kind+'.pdf',content:a.pdf}])
 const receipt={key:fingerprint,kind:a.kind,at:now,messageId,to:r.email}
 await db.setJSON('sent/'+fingerprint,receipt)
 r.sent.push(receipt);r.stage=a.kind+' envoyé';r.due=now+72*3600000
 }else return fail()
 r.revision=(r.revision||0)+1
 r.history=[{at:now,text:[before!==r.stage?before+' → '+r.stage:'',log].filter(Boolean).join(' · ')||'Suivi mis à jour'},...(r.history||[])].slice(0,200)
 if(!(await db.setJSON(key,r,{onlyIfMatch:entry.etag})).modified)return fail('Fiche modifiée en parallèle. Actualise et vérifie avant tout nouvel envoi.',409)
 return reply({ok:true})
 }catch{return fail('Opération non confirmée. Vérifie le suivi avant de réessayer.',502)}
}
