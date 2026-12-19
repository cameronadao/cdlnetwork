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
 if(a.action==='project'){
 if(!Array.isArray(a.tasks)||a.tasks.length>100||a.tasks.some(t=>!clean(t.title)))return fail('Nomme chaque livrable (100 maximum).',400)
 r.tasks=a.tasks.map(t=>({title:clean(t.title),date:clean(t.date,10),state:clean(t.state,30)}))
 r.project=clean(a.project,60);r.plan=clean(a.plan,40);r.renewal=clean(a.renewal,10)
 log='Projet · '+r.project
 }else if(a.action==='report'){
 const x={when:a.when,created:now,subject:clean(a.subject),people:clean(a.people,500),channel:clean(a.channel,40),body:clean(a.body,12000),decisions:clean(a.decisions,3000),next:clean(a.next),due:a.due||null}
 if(!x.body||!x.subject||!Number.isFinite(x.when)||x.when<=0||x.when>now+60000||x.due&&(!Number.isFinite(x.due)||x.due<=0))return fail('Indique la date passée, l’objet et le compte rendu.',400)
 r.reports=[x,...(r.reports||[])].sort((a,b)=>b.when-a.when)
 log=x.channel+' · '+x.subject
 if(x.next)r.next=x.next
 if(x.due){r.due=x.due;delete r.cadence}
 }else if(a.action==='version'){
 const meta=r.docs?.find(x=>x.ref===a.ref)
 if(!meta)return fail()
 return reply(await get(db,'doc/'+r.id+'/'+meta.key))
 }else if(a.action==='generate'){
 const contract=a.kind==='Contrat',versions=r.docs||[],parent=versions.find(x=>x.kind==='Devis')
 if(!contract&&a.kind!=='Devis'||contract&&(!parent||parent.ref!==a.parent||r.stage!=='Devis accepté')||!contract&&['Contrat envoyé','Signé','Terminé','Devis accepté'].includes(r.stage))return fail('Vérifie l’étape et la dernière version du devis.')
 const n=1+versions.filter(v=>v.kind===a.kind).length
 const ref=(contract?'CTR':'DEV')+'-'+new Date(r.created).getFullYear()+'-'+r.id.slice(0,10).toUpperCase()+'-V'+n
 const date=new Date(now).toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'})
 let doc,pdf
 try{
 if(contract){
 const original=await get(db,'doc/'+r.id+'/'+parent.key)
 doc={...original.doc,parent:parent.ref,clauses:clean(a.clauses,10000)}
 if(a.clauses?.length>10000||!doc.clauses)return fail('Complète les clauses du contrat.',400)
 }else{
 const x=cdbCalc(a)
 doc={...x,lines:x.lines.map(l=>({...l,rate:cdbRates[l.index]})),lang:a.lang==='EN'?'EN':'FR',client:clean(a.client,300),email:r.email,address:clean(a.address,500),scope:clean(a.scope,4000),terms:clean(a.terms,4000),until:clean(a.until,10)}
 if(a.scope?.length>4000||a.terms?.length>4000||a.address?.length>500||a.client?.length>300)return fail('Texte trop long pour le document.',400)
 if(!doc.scope||!doc.terms||!doc.client||!doc.address||!/^\d{4}-\d\d-\d\d$/.test(doc.until)||doc.until<date)return fail('Complète le client, son adresse, la mission, les conditions et la validité.',400)
 }
 Object.assign(doc,{kind:a.kind,date,ref})
 pdf=pdfDoc(doc)
 }catch(e){return fail(e.message,400)}
 const docKey=random()
 await db.setJSON('doc/'+r.id+'/'+docKey,{pdf,doc},{onlyIfNew:true})
 r.docs=[{ref,key:docKey,at:now,kind:a.kind,lang:doc.lang,net:doc.net,monthly:doc.monthly,advance:doc.advance,balance:doc.balance},...versions]
 r.amount=doc.net/100;r.monthly=doc.monthly/100
 log='PDF créé · '+ref
 if(!contract&&r.stage==='Devis envoyé'){r.stage='Contacté';delete r.cadence;r.due=null}
 }else if(a.action==='payment'){
 const q=r.docs?.find(x=>x.kind==='Devis')
 if(!q||!['Signé','Terminé'].includes(r.stage)||!['advance','balance'].includes(a.part)||a.ref!==q.ref||!q[a.part]||!process.env.STRIPE_SECRET_KEY?.match(/^(sk|rk)_live_/))return fail('Vérifie le contrat signé, le montant et la configuration Stripe.')
 const k=q.ref+'-'+a.part
 r.payments??={}
 const old=r.payments[k],url='https://api.stripe.com/v1/checkout/sessions',headers={Authorization:'Bearer '+process.env.STRIPE_SECRET_KEY}
 let s
 if(old){
 const result=await fetch(url+'/'+encodeURIComponent(old.id),{headers})
 if(!result.ok)return fail('Lecture Stripe indisponible.')
 s=await result.json()
 }
 if((!s||s.status==='expired')&&a.create===true){
 if(a.part==='balance'&&q.advance&&r.payments[q.ref+'-advance']?.status!=='paid')return fail('Vérifie le règlement de l’acompte avant le solde.')
 const body=new URLSearchParams({mode:'payment',success_url:host+'/',cancel_url:host+'/',customer_email:r.email,'metadata[cdb_quote]':q.ref,'metadata[cdb_part]':a.part,'line_items[0][price_data][currency]':'eur','line_items[0][quantity]':'1','line_items[0][price_data][unit_amount]':String(q[a.part]),'line_items[0][price_data][product_data][name]':'CDB Projects · '+q.ref+' · '+(a.part==='advance'?'Acompte / Deposit':'Solde / Balance')})
 const result=await fetch(url,{method:'POST',headers:{...headers,'Idempotency-Key':hash(k+(old?.id||''))},body})
 if(!result.ok)return fail('Création Stripe non confirmée.')
 s=await result.json()
 }
 if(!s||s.amount_total!==q[a.part]||s.currency!=='eur'||s.metadata?.cdb_quote!==q.ref||s.metadata?.cdb_part!==a.part)return fail('Vérification Stripe impossible.')
 const status=s.payment_status==='paid'?'paid':s.status
 r.payments[k]={id:s.id,status,url:status==='open'?s.url:null,cents:s.amount_total}
 log='Stripe · '+k+' · '+status
 }else if(a.action==='save'){
 if(r.cadence&&(a.stage!==r.stage||Math.floor(a.due/60000)!==Math.floor(r.due/60000))){if(a.stage!==r.stage&&Math.floor(a.due/60000)===Math.floor(r.due/60000))a.due=null;delete r.cadence}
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
 if(r.stage==='Test')return fail('Aucun envoi depuis un test.')
 if(a.ref){
 const last=r.docs?.[0]
 if(!last||last.ref!==a.ref||last.kind!==a.kind||(await get(db,'doc/'+r.id+'/'+last.key)).pdf!==a.pdf)return fail('Document modifié ou obsolète.')
 }
 const fingerprint=hash(r.id+a.kind+a.pdf)
 if(r.sent.some(x=>x.key===fingerprint)||await get(db,'sent/'+fingerprint))return fail('Ce PDF a déjà été envoyé.',409)
 const subject='CDB Projects — '+(r.form==='Devis EN'?(a.kind==='Devis'?'Quote':'Contract'):a.kind)
 const messageId=await mail(r.email,subject,a.text,fingerprint,[{filename:'CDB-'+a.kind+'.pdf',content:a.pdf}])
 const receipt={key:fingerprint,kind:a.kind,ref:a.ref||null,at:now,messageId,to:r.email}
 await db.setJSON('sent/'+fingerprint,receipt)
 r.sent.push(receipt);r.stage=a.kind+' envoyé';r.due=now+72*3600000;r.cadence={start:now,index:0,stage:r.stage}
 }else return fail()
 r.revision=(r.revision||0)+1
 r.history=[{at:now,text:[before!==r.stage?before+' → '+r.stage:'',log].filter(Boolean).join(' · ')||'Suivi mis à jour'},...(r.history||[])].slice(0,200)
 if(!(await db.setJSON(key,r,{onlyIfMatch:entry.etag})).modified)return fail('Fiche modifiée en parallèle. Actualise et vérifie avant tout nouvel envoi.',409)
 return reply({ok:true})
 }catch{return fail('Opération non confirmée. Vérifie le suivi avant de réessayer.',502)}
}

const cdbRates=[[0,"Site vitrine Essentiel","Essential website",990,"","",0],[0,"Site vitrine Signature","Signature website",1290,"","",0],[0,"Configuration et intégration de la réservation en ligne","Online booking setup",350,"","min",0],[0,"Création graphique","Graphic design",150,"","",0],[0,"Logo Essentiel","Essential logo",290,"","",0],[0,"Identité visuelle","Visual identity",690,"","",0],[0,"Page supplémentaire sur un modèle existant","Extra page using existing layout",120,"","",0],[0,"Page supplémentaire avec une nouvelle mise en page","Extra page with new layout",190,"","",0],[0,"Rédaction d’une page courte","Short page copywriting",90,"","",0],[0,"Configuration des acomptes en ligne","Online deposit setup",0,"","custom",0],[1,"Landing Express","Express landing page",350,"","",0],[1,"Landing Campagne","Campaign landing page",590,"","",0],[1,"Configuration et intégration de la réservation en ligne","Online booking setup",350,"","min",0],[1,"Rédaction d’une page courte","Short page copywriting",90,"","",0],[1,"Configuration des acomptes en ligne","Online deposit setup",0,"","custom",0],[2,"Vente de fichiers numériques","Digital file sales setup",390,"","",0],[2,"Boutique Essentielle","Essential store",1690,"","min",0],[2,"Boutique Développement","Growth store",2290,"","min",0],[2,"Template numérique personnalisé","Custom digital template",290,"","",0],[2,"Guide numérique","Digital guide",490,"","",0],[2,"Tableau de bord","Dashboard",590,"","min",0],[2,"Ajout de 10 fiches produits","10 additional product listings",190,"","",0],[3,"Refonte ciblée","Targeted redesign",890,"","",0],[3,"Refonte avec changement de plateforme","Redesign with platform migration",1490,"","",0],[3,"Page supplémentaire sur un modèle existant","Extra page using existing layout",120,"","",0],[3,"Page supplémentaire avec une nouvelle mise en page","Extra page with new layout",190,"","",0],[3,"Rédaction d’une page courte","Short page copywriting",90,"","",0],[4,"Maintenance site simple","Basic site maintenance",49,"m","",0],[4,"Maintenance site avec espace d’administration","CMS website maintenance",89,"m","",0],[4,"Maintenance boutique","Store maintenance",149,"m","",0],[4,"Intervention ponctuelle","One-off support (2 h minimum)",70,"h","",0],[4,"Vérification avant reprise en maintenance","Pre-maintenance review",150,"","",0],[5,"Présence Express","Express presence",350,"","",0],[5,"Lancement Campagne","Campaign launch",590,"","",0],[5,"Vitrine Professionnelle","Professional website",1290,"","",0],[5,"Lancement Clé en Main","Turnkey launch",0,"","custom",0],[5,"Commerce & Marque · Projet sur mesure","Bespoke commerce and branding",0,"","custom",0],[6,"Visuel IA professionnel","Professional AI visual",39,"","min",0],[6,"Pack de 5 visuels IA","5 AI visuals",149,"","",0],[6,"Photographie produit IA","AI product photography",79,"","min",0],[6,"Vidéo courte IA","Short AI video",119,"","min",0],[6,"Vidéo publicitaire IA","AI ad video",249,"","min",0],[6,"Vidéo avec avatar IA","AI avatar video",149,"","min",0],[6,"Vidéo produit IA","AI product video",199,"","min",0],[6,"Vidéo explicative IA","AI explainer video",349,"","min",0],[6,"Campagne créative IA","Creative AI campaign",590,"","min",0],[6,"AI Starter","AI Starter",199,"m","",0],[6,"AI Growth","AI Growth",449,"m","",0],[6,"AI Business","AI Business",899,"m","",0],[6,"AI Studio Premium","AI Studio Premium",1790,"m","min",0],[7,"Lancement · 20 prospects","Launch · 20 prospects",199,"m","",15],[7,"Développement · 30 prospects","Development · 30 prospects",350,"m","",12],[7,"Croissance · 50 prospects","Growth · 50 prospects",590,"m","",10],[7,"Renfort · 80 prospects","Reinforcement · 80 prospects",990,"m","",8],[7,"Prospection · jour","Outreach · day",225,"","",-75],[7,"Prospection · 5 jours","Outreach · 5 days",1000,"","",-75],[7,"Prospection · 20 jours","Outreach · 20 days",3800,"","",-75],[7,"Closing · jour","Closing · day",250,"","",5],[7,"Closing · 5 jours","Closing · 5 days",1150,"","",5],[7,"Closing · 20 jours","Closing · 20 days",4400,"","",5],[7,"Cycle complet · jour","Full cycle · day",275,"","",8],[7,"Cycle complet · 5 jours","Full cycle · 5 days",1250,"","",8],[7,"Cycle complet · 20 jours","Full cycle · 20 days",4800,"","",8],[7,"Relance de devis · 10 jours","Quote follow-up · 10 days",149,"","",5],[7,"Premiers contacts · 2 semaines","First contacts · 2 weeks",249,"","",-75],[7,"Multicanal · 3 semaines","Multichannel · 3 weeks",590,"","",-75],[7,"Closing · 30 jours","Closing · 30 days",790,"","",5],[7,"Cycle complet · 30 jours","Full cycle · 30 days",1490,"","",8]]
function cdbCalc(input){
 const pct=n=>Number.isFinite(n)&&n>=0&&n<=100
 if(!pct(input.discount)||!pct(input.deposit)||!Array.isArray(input.lines)||!input.lines.length||input.lines.length>30)throw Error('Vérifie les pourcentages et les lignes du devis.')
 let fixed=0,monthly=0,variable=0
 const lines=input.lines.map(({index,qty,price})=>{
 const rate=cdbRates[index]
 if(!Number.isInteger(index)||!rate||!Number.isInteger(qty)||qty<(rate[4]==='h'?2:1)||qty>999||!Number.isFinite(price)||price<=0||price>1000000||price<rate[3])throw Error('Vérifie le prix minimum, la quantité et les tarifs sur mesure.')
 const cents=Math.round(price*100),sub=cents*qty
 if(rate[4]==='m')monthly+=sub
 else fixed+=sub
 if(rate[6])variable++
 return {index,qty,price:cents/100,sub}
 })
 if(variable>1)throw Error('Une seule formule à commission par devis.')
 const rebate=Math.round(fixed*input.discount/100),net=fixed-rebate,advance=Math.round(net*input.deposit/100)
 return {lines,discount:input.discount,deposit:input.deposit,fixed,monthly,rebate,net,advance,balance:net-advance}
}

const chars={'€':128,'’':146,'‘':145,'“':147,'”':148,'–':150,'—':151,'…':133,'œ':156,'Œ':140,'•':149}
function enc(s){
 let b=''
 for(let x of String(s).normalize('NFC').replace(/[\u202f\u00a0\t]/g,' ')){
 let n=chars[x]||x.codePointAt(0)
 if(n>255||n<32)throw Error('Caractère non pris en charge dans le PDF.')
 b+=n.toString(16).padStart(2,'0')
 }return '<'+b+'>'
}
export function pdfDoc(d){
 const en=d.lang==='EN',t=(a,b)=>en?b:a,m=n=>(n/100).toFixed(2).replace('.',en?'.':',')+' €',pages=[]
 let y,ops
 const ink='0.09 0.15 0.14',green='0.06 0.30 0.24',muted='0.32 0.38 0.36'
 function rect(x,y,w,h,c){ops+=c+' rg '+x+' '+(842-y-h)+' '+w+' '+h+' re f\n'}
 function print(x,y,s,size=10,b=false,c=ink){ops+='BT '+c+' rg /'+(b?'B':'R')+' '+size+' Tf '+x+' '+(842-y)+' Td '+enc(s)+' Tj ET\n'}
 function start(){
 if(ops)pages.push(ops)
 ops='';rect(0,0,595,92,ink);print(38,40,'CDB Projects',21,true,'1 1 1');print(39,66,'STUDIO   /   '+d.lang,10,false,'0.73 0.88 0.79')
 print(322,39,d.kind==='Contrat'?t('Contrat de prestation','Service agreement'):t('Devis','Quote'),18,true,'1 1 1')
 print(322,65,d.ref+'   /   '+d.date,10,false,'1 1 1')
 rect(38,787,519,1,'0.79 0.84 0.82');print(38,807,'CDB Projects    /    contact@cdbprojects.com    /    cdbprojects.com',9,false,muted);print(510,807,'P. '+(pages.length+1),9,true);y=118
 }
 function room(h){if(y+h>770)start()}
 function para(s,size=10,b=false,color=ink,n=86){
 for(let line of String(s).split(/\r?\n/)){
 while(line.length>n){let j=line.lastIndexOf(' ',n);if(j<10)j=n;room(size+5);print(38,y,line.slice(0,j),size,b,color);y+=size+5;line=line.slice(j).trimStart()}
 room(size+5);print(38,y,line,size,b,color);y+=size+5
 }}
 start()
 para('Cameron ADAO EI    /    CDB Projects    /    SIRET 989 337 092 00013',10,true)
 para('30 rue des Prés-Saint-Martin, 91600 Savigny-sur-Orge, France',9,false,muted)
 y+=10;para(t('CLIENT','CLIENT'),9,true,green);para(d.client,11,true,ink,65);para(d.email);para(d.address)
 if(d.parent)para(t('Devis accepté ','Accepted quote ')+d.parent,10,true)
 else para(t('Valable jusqu’au ','Valid until ')+d.until,10,true)
 y+=12;room(62);rect(38,y-15,519,23,green)
 ;[t('Prestation','Service'),t('Qté','Qty'),t('Prix unitaire','Unit price'),t('Montant','Amount')].forEach((s,i)=>print([46,312,356,460][i],y,s,10,true,'1 1 1'));y+=28
 for(let l of d.lines){
 let a=l.rate,desc=a[en?2:1]+(a[4]==='m'?t(' / mois',' / month'):a[4]==='h'?' / h':'')
 room(70);print(312,y,l.qty);print(356,y,m(Math.round(l.price*100)));print(460,y,m(l.sub),10,true)
 para(desc,10,true,ink,40)
 if(a[6])para(a[6]<0?t('+ 75 € par premier RDV qualifié tenu par entreprise ou organisme','+ €75 per first qualified meeting held per organisation'):' + '+a[6]+t(' % des ventes attribuées et encaissées HT','% on attributed net sales collected excl. tax'),9,false,green)
 rect(38,y-4,519,1,'0.90 0.92 0.91');y+=12
 }
 room(132)
 function total(s,v,b=false){print(225,y,s,10,b);print(437,y,m(v),11,true,green);y+=19}
 if(d.rebate){total(t('Sous-total','Subtotal'),d.fixed);total(t('Remise sur le ponctuel','One-off discount')+' ('+d.discount+' %)',-d.rebate)}
 total(t('Total ponctuel','One-off total'),d.net,true)
 if(d.advance){total(t('Acompte','Deposit')+' ('+d.deposit+' %)',d.advance);total(t('Solde','Balance'),d.balance)}
 if(d.monthly)total(t('En supplément par mois','Additional monthly fee'),d.monthly,true)
 para(t('TVA non applicable, art. 293 B du CGI.','VAT not applicable under Article 293 B of the French Tax Code.'),9,false,muted)
 if(d.lines.some(l=>l.rate[6]))para(t('Commission en supplément. RDV avec décideur et besoin confirmé, hors reports et absences. Pour les pourcentages, seul le premier contrat signé pendant la mission ou dans les 90 jours suivants est retenu, sur les encaissements HT des 12 premiers mois nets des remboursements, hors renouvellements.','Commission extra. Meetings require a decision maker and a confirmed need. No-shows and postponements excluded. Percentage applies only to the first contract signed during the assignment or within 90 days thereafter, on the first 12 months of receipts net of tax and refunds, excluding renewals.'),9)
 y+=16;room(46);para(t('Mission et calendrier','Scope and schedule'),12,true,green);para(d.scope)
 y+=10;room(46);para(t('Conditions','Terms'),12,true,green);para(d.terms)
 if(d.clauses){y+=8;para(d.clauses)}
 room(82);y+=18;print(38,y,t('Prestataire · date et signature','Provider · date and signature'),10,true);print(315,y,t('Client · date et signature','Client · date and signature'),10,true)
 pages.push(ops)
 let obj=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(5+2*i)+' 0 R').join(' ')+'] >>',...['Helvetica','Helvetica-Bold'].map(n=>'<< /Type /Font /Subtype /Type1 /BaseFont /'+n+' /Encoding /WinAnsiEncoding >>')]
 pages.forEach((s,i)=>obj.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents '+(6+i*2)+' 0 R >>','<< /Length '+s.length+' >>\nstream\n'+s+'endstream'))
 let file='%PDF-1.4\n',xref='xref\n0 '+(obj.length+1)+'\n0000000000 65535 f \n'
 obj.forEach((s,i)=>{xref+=String(file.length).padStart(10,'0')+' 00000 n \n';file+=(i+1)+' 0 obj\n'+s+'\nendobj\n'})
 return Buffer.from(file+xref+'trailer\n<< /Size '+(obj.length+1)+' /Root 1 0 R >>\nstartxref\n'+file.length+'\n%%EOF\n').toString('base64')
}
