// Tests SIMULÉS : Apollo, Netlify Blobs et le contexte de déploiement sont remplacés par des doublures.
// Aucun appel réseau réel n'est effectué. Lancer avec : node --test tests/prospection.test.mjs
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {FakeStore} from './helpers/fake-blobs.mjs'
import {apolloSearch,ApolloError,mapContact,PER_PAGE} from '../netlify/functions/_shared/apollo.mjs'
import * as srv from '../netlify/functions/_shared/prospecting.mjs'
await import('../js/prospection.js')
const cli=globalThis.CDBProspect
const KEY=['test','apollo','key','not','real'].join('-')

// ---------- Doublure Apollo ----------
const hex=n=>n.toString(16).padStart(24,'0')
const person=(n,extra={})=>({id:hex(n),first_name:'Prénom'+n,last_name:'Nom'+n,email:'p'+n+'@societe'+(n%7)+'.fr',title:'Gérant',organization_name:'Société '+(n%7),
 linkedin_url:'https://fr.linkedin.com/in/p'+n+'/',city:'Lyon',country:'France',phone_numbers:[{type:'mobile',sanitized_number:'+33600000000'},{type:'work_hq',sanitized_number:'+33100000'+String(n).padStart(3,'0')}],
 organization:{industry:'Retail',estimated_num_employees:12,website_url:'http://www.societe'+(n%7)+'.fr',primary_domain:'societe'+(n%7)+'.fr'},...extra})
const account=n=>({id:hex(1000+n),name:'Compte '+n,website_url:'https://compte'+n+'.com/',primary_domain:'compte'+n+'.com',industry:'Services',estimated_num_employees:50,city:'Paris',country:'France'})
function fakeApollo(pages,{status=200,headers={}}={}){
 const calls=[]
 const fetchImpl=async(url,init)=>{
  calls.push({url,init,body:JSON.parse(init.body)})
  if(status!==200)return new Response(JSON.stringify({error:'secret detail '+KEY}),{status,headers})
  const p=JSON.parse(init.body).page,list=url.endsWith('/contacts/search')?'contacts':'accounts'
  return Response.json({[list]:pages[p-1]||[],pagination:{page:p,per_page:PER_PAGE,total_entries:pages.flat().length,total_pages:pages.length}})
 }
 return {calls,fetchImpl}
}
const pagesOf=(n,fn)=>{const all=Array.from({length:n},(_,i)=>fn(i+1)),out=[];for(let i=0;i<n;i+=PER_PAGE)out.push(all.slice(i,i+PER_PAGE));return out}
function env({pages=pagesOf(250,person),accPages=pagesOf(30,account),leads=[],fail=null}={}){
 const pdb=new FakeStore(),sales=new FakeStore()
 for(const l of leads)sales.map.set('lead/'+l.id,{data:l,etag:'"x"'})
 const state={pages,accPages,fail,calls:0}
 const search=async(kind,page)=>{
  state.calls++
  if(state.fail)throw state.fail(page)
  const {fetchImpl}=fakeApollo(kind==='contacts'?state.pages:state.accPages)
  return apolloSearch(kind,page,{key:KEY,fetchImpl})
 }
 const deps=(now=Date.now())=>({sales,pdb,now,search,apolloReady:true,leads:async()=>[...sales.map.entries()].filter(([k])=>k.startsWith('lead/')).map(([,v])=>v.data)})
 const call=async(a,now)=>{const [body,status]=await srv.handleProspecting(a,deps(now));return {body,status}}
 async function sync(kind){let page=1,runId=null,last;while(page){last=await call({action:'prSync',kind,page,runId});if(last.status!==200)return last;runId=last.body.runId;page=last.body.nextPage}return last}
 return {pdb,sales,state,call,sync}
}

// ---------- Apollo : pagination, vides, erreurs ----------
test('Apollo : requête POST contacts/search paginée, clé en en-tête uniquement, champs réels seulement',async()=>{
 const {calls,fetchImpl}=fakeApollo(pagesOf(150,person))
 const r=await apolloSearch('contacts',2,{key:KEY,fetchImpl})
 assert.equal(calls[0].url,'https://api.apollo.io/api/v1/contacts/search')
 assert.equal(calls[0].init.method,'POST');assert.equal(calls[0].init.headers['X-Api-Key'],KEY)
 assert.equal(calls[0].body.page,2);assert.equal(calls[0].body.per_page,100)
 assert.ok(!JSON.stringify(calls[0].body).includes(KEY),'clé absente du corps')
 assert.equal(r.items.length,50);assert.equal(r.totalPages,2);assert.equal(r.totalEntries,150)
 const c=mapContact(person(3))
 assert.equal(c.phone,'+33100000003','téléphone professionnel, pas le mobile')
 assert.equal(mapContact({id:'abcdef12',email:'email_not_unlocked@domain.com'}).email,'','e-mail verrouillé ignoré')
 assert.deepEqual(Object.values(mapContact({id:'abcdef12'})).filter(Boolean),['abcdef12'],'aucune valeur inventée')
 const acc=await apolloSearch('accounts',1,{key:KEY,fetchImpl:fakeApollo(pagesOf(3,account)).fetchImpl})
 assert.equal(acc.items[0].domain,'compte1.com')
})
test('Apollo : réponse vide et réponse sans pagination',async()=>{
 const empty=await apolloSearch('contacts',1,{key:KEY,fetchImpl:async()=>Response.json({contacts:[],pagination:{total_pages:0,total_entries:0}})})
 assert.equal(empty.items.length,0)
 const none=await apolloSearch('contacts',1,{key:KEY,fetchImpl:async()=>Response.json({})})
 assert.equal(none.items.length,0);assert.equal(none.totalPages,1)
})
test('Apollo : erreurs HTTP 401, 403, 429, 500, délai dépassé et JSON illisible, sans fuite de clé ni de réponse',async()=>{
 for(const status of [401,403,429,500]){
  const {fetchImpl}=fakeApollo([],{status,headers:{'retry-after':'30'}})
  await assert.rejects(apolloSearch('contacts',1,{key:KEY,fetchImpl}),e=>{
   assert.ok(e instanceof ApolloError);assert.equal(e.status,status)
   assert.match(e.message,new RegExp(String(status)));assert.ok(!e.message.includes(KEY)&&!e.message.includes('secret'))
   if(status===429)assert.equal(e.retryAfter,30)
   return true
  })
 }
 await assert.rejects(apolloSearch('contacts',1,{key:KEY,fetchImpl:async()=>{throw new DOMException('t','TimeoutError')}}),e=>e.status===0&&/délai/.test(e.message))
 await assert.rejects(apolloSearch('contacts',1,{key:KEY,fetchImpl:async()=>new Response('<html>',{status:200})}),e=>e.status===502)
 await assert.rejects(apolloSearch('contacts',1,{key:'',fetchImpl:async()=>{throw Error('ne doit pas être appelé')}}),e=>e.status===401)
})

// ---------- Synchronisation ----------
test('Synchronisation paginée (3 pages), puis synchronisations répétées sans doublon',async()=>{
 const e=env()
 const first=await e.sync('contacts')
 assert.equal(first.status,200);assert.equal(first.body.run.state,'Terminée')
 assert.equal(first.body.run.fetched,250);assert.equal(first.body.run.created,250);assert.equal(first.body.run.page,3)
 for(let i=0;i<2;i++){
  const again=await e.sync('contacts')
  assert.equal(again.body.run.created,0);assert.equal(again.body.run.updated,0);assert.equal(again.body.run.unchanged,250)
 }
 const {body}=await e.call({action:'prospects'})
 assert.equal(body.contacts.length,250)
 assert.equal(new Set(body.contacts.map(r=>r.apolloId)).size,250)
 assert.equal(body.history.length,3)
 const acc=await e.sync('accounts')
 assert.equal(acc.body.run.created,30)
})
test('Synchronisation : réponse vide, page hors séquence refusée, limite de pages',async()=>{
 const e=env({pages:[[]]})
 const r=await e.sync('contacts')
 assert.equal(r.body.run.state,'Terminée');assert.equal(r.body.run.fetched,0);assert.match(r.body.run.messages.join(),/Aucun élément/)
 const e2=env()
 const p1=await e2.call({action:'prSync',kind:'contacts',page:1})
 assert.equal((await e2.call({action:'prSync',kind:'contacts',page:3,runId:p1.body.runId})).status,409)
 assert.equal((await e2.call({action:'prSync',kind:'contacts',page:2,runId:'f'.repeat(24)})).status,409)
 assert.equal((await e2.call({action:'prSync',kind:'leads',page:1})).status,400)
 assert.equal((await e2.call({action:'prSync',kind:'contacts',page:51})).status,400)
 const big=env({pages:Array.from({length:60},(_,p)=>Array.from({length:2},(_,i)=>person(p*2+i+1)))})
 const run=await big.sync('contacts')
 assert.equal(run.body.run.state,'Partielle');assert.equal(run.body.run.page,50);assert.match(run.body.run.messages.join(),/Limite de 50 pages/)
 assert.equal(big.state.calls,50)
})
test('Synchronisation : erreurs Apollo 401/403/429/500 enregistrées dans l’historique sans secret',async()=>{
 for(const status of [401,403,429,500]){
  const e=env({fail:()=>new ApolloError(status,'HTTP '+status,status===429?60:null)})
  const r=await e.call({action:'prSync',kind:'contacts',page:1})
  assert.equal(r.status,status===429?429:502)
  assert.equal(r.body.run.state,'Échec');assert.equal(r.body.run.errors,1)
  if(status===429)assert.equal(r.body.retryAfter,60)
  const raw=JSON.stringify([...e.pdb.map.values()])
  assert.ok(!raw.includes(KEY),'aucune clé dans le stockage')
 }
 const e=env()
 const p1=await e.call({action:'prSync',kind:'contacts',page:1})
 e.state.fail=()=>new ApolloError(500,'HTTP 500')
 const p2=await e.call({action:'prSync',kind:'contacts',page:2,runId:p1.body.runId})
 assert.equal(p2.body.run.state,'Partielle');assert.equal(p2.body.run.created,100)
})
test('Synchronisation : notes, statuts et champs corrigés à la main préservés ; rien supprimé si absent d’Apollo',async()=>{
 const e=env({pages:pagesOf(5,person)})
 await e.sync('contacts')
 let {body}=await e.call({action:'prospects'})
 const r=body.contacts.find(x=>x.apolloId===hex(1))
 const upd=await e.call({action:'prUpdate',kind:'contacts',items:[{id:r.id,revision:r.rev}],status:'En discussion',notes:'Rappeler mardi',fields:{title:'Directrice'}})
 assert.equal(upd.status,200)
 e.state.pages=[[person(1,{title:'CEO',city:'Marseille',first_name:''}),person(2,{city:'Nice'})]]
 const again=await e.sync('contacts')
 assert.equal(again.body.run.updated,2)
 body=(await e.call({action:'prospects'})).body
 const x=body.contacts.find(y=>y.apolloId===hex(1))
 assert.equal(x.status,'En discussion');assert.equal(x.notes,'Rappeler mardi');assert.equal(x.title,'Directrice')
 assert.equal(x.city,'Marseille','champ non modifié mis à jour');assert.equal(x.firstName,'Prénom1','valeur vide entrante n’efface rien')
 assert.equal(body.contacts.length,5,'contacts absents d’Apollo conservés')
})
test('Aucune opportunité ni dossier CRM créé par une synchronisation ou un import',async()=>{
 const e=env()
 await e.sync('contacts');await e.sync('accounts')
 await e.call({action:'prImport',kind:'contacts',rows:[{line:1,email:'x@y.fr',firstName:'A'}],final:true})
 assert.equal([...e.sales.map.keys()].filter(k=>k.startsWith('lead/')).length,0)
 assert.equal(e.sales.writes,0)
})

// ---------- Doublons ----------
test('Normalisation : e-mail, LinkedIn, domaine ; parité navigateur / serveur',()=>{
 const samples={
  normEmail:['  Jean.Dupont@Société.FR ','JEAN@EXEMPLE.FR','pas un mail','a@b','email_not_unlocked@domain.com'],
  normLinkedin:['https://fr.linkedin.com/in/jean-dupont/?trk=x','HTTP://WWW.LINKEDIN.COM/in/Jean-Dupont','linkedin.com/company/cdb-projects/about/','https://evil.com/linkedin.com/in/x','https://www.linkedin.com/in/%C3%A9lodie'],
  normDomain:['https://www.Exemple.fr/contact?x=1','exemple.fr:443','WWW.EXEMPLE.FR.','contact@exemple.fr','société.fr','pas de domaine'],
  normText:['Société Générale SAS','  L’Atelier   des Fleurs  ']
 }
 for(const [fn,list] of Object.entries(samples))for(const v of list)assert.equal(cli[fn](v),srv[fn](v),fn+' '+v)
 assert.equal(srv.normEmail('  Jean.Dupont@Exemple.FR '),'jean.dupont@exemple.fr')
 assert.equal(srv.normLinkedin('https://fr.linkedin.com/in/jean-dupont/?trk=x'),srv.normLinkedin('HTTP://WWW.LINKEDIN.COM/in/Jean-Dupont'))
 assert.equal(srv.normLinkedin('https://evil.com/linkedin.com/in/x'),'')
 assert.equal(srv.normDomain('https://www.Exemple.fr/contact?x=1'),'exemple.fr')
 assert.equal(srv.normDomain('société.fr'),'xn--socit-esab.fr')
 for(const kind of ['contacts','accounts']){
  const raw={firstName:' Élodie ',lastName:'Martin',email:'E@X.FR',phone:'01 23 45 67 89',company:'Ma Boîte',website:'www.x.fr/',linkedin:'fr.linkedin.com/in/elo',size:'11-50',apolloId:'abc123def',notes:'n'}
  assert.deepEqual(cli.cleanItem(kind,raw),srv.cleanItem(kind,raw))
 }
})
test('Doublons contacts : identifiant Apollo > e-mail > LinkedIn ; approximatifs proposés, jamais fusionnés',()=>{
 const list=[]
 const now=1
 let c=srv.mergeBatch('contacts',list,[{apolloId:'aaaaaa1',email:'Jean@X.fr',firstName:'Jean',lastName:'Dupont',company:'X SAS'}],{source:'Apollo',now})
 assert.equal(c.created,1)
 c=srv.mergeBatch('contacts',list,[{email:' JEAN@x.FR ',title:'CEO'}],{source:'CSV',now})
 assert.equal(c.created,0);assert.equal(c.duplicates,1);assert.equal(list[0].title,'CEO')
 c=srv.mergeBatch('contacts',list,[{linkedin:'https://www.linkedin.com/in/jd',email:'autre@x.fr',firstName:'J',company:'Y'}],{source:'CSV',now})
 assert.equal(c.created,1)
 c=srv.mergeBatch('contacts',list,[{linkedin:'http://fr.linkedin.com/in/JD/',city:'Lyon'}],{source:'CSV',now})
 assert.equal(c.created,0);assert.equal(list[1].city,'Lyon')
 c=srv.mergeBatch('contacts',list,[{firstName:'jean',lastName:'DUPONT',company:'X',email:'jdupont@gmail.com'}],{source:'CSV',now})
 assert.equal(c.created,1);assert.equal(c.duplicates,1)
 assert.deepEqual(list[2].review,[list[0].id]);assert.deepEqual(list[0].review,[list[2].id])
 c=srv.mergeBatch('contacts',list,[{apolloId:'bbbbbb2',email:'jean@x.fr'}],{source:'Apollo',now})
 assert.equal(c.created,1,'deux ID Apollo différents pour un même e-mail : nouvelle fiche à valider');assert.ok(list[3].review.includes(list[0].id))
})
test('Doublons entreprises : identifiant Apollo puis domaine normalisé',()=>{
 const list=[]
 srv.mergeBatch('accounts',list,[{apolloId:'acc0001',company:'Alpha',website:'https://www.alpha.fr'}],{source:'Apollo',now:1})
 const c=srv.mergeBatch('accounts',list,[{company:'Alpha Groupe',domain:'ALPHA.fr'},{company:'Alpha',domain:'alpha-paris.fr'}],{source:'CSV',now:1})
 assert.equal(list.length,2);assert.equal(c.updated,1);assert.equal(c.created,1);assert.ok(list[1].review.includes(list[0].id))
})
test('Validation manuelle : fusion et fiches distinctes',async()=>{
 const e=env({pages:[[person(1)]]})
 await e.sync('contacts')
 await e.call({action:'prImport',kind:'contacts',rows:[{line:1,firstName:'Prénom1',lastName:'Nom1',company:'Société 1',email:'perso@gmail.com',notes:'Vu au salon'}],final:true})
 let {body}=await e.call({action:'prospects'})
 const [a,b]=[body.contacts.find(x=>x.apolloId),body.contacts.find(x=>!x.apolloId)]
 assert.deepEqual(b.review,[a.id])
 assert.equal((await e.call({action:'prResolve',kind:'contacts',id:b.id,target:a.id,revision:0,decision:'merge'})).status,409,'révision périmée')
 const m=await e.call({action:'prResolve',kind:'contacts',id:b.id,target:a.id,revision:b.rev,decision:'merge'})
 assert.equal(m.status,200)
 body=(await e.call({action:'prospects'})).body
 assert.equal(body.contacts.length,1);assert.equal(body.contacts[0].email,a.email,'la cible garde ses valeurs');assert.match(body.contacts[0].notes,/Vu au salon/)
 const e2=env({pages:[[person(1)]]})
 await e2.sync('contacts')
 await e2.call({action:'prImport',kind:'contacts',rows:[{line:1,firstName:'Prénom1',lastName:'Nom1',company:'Société 1'}],final:true})
 const l=(await e2.call({action:'prospects'})).body.contacts,x=l.find(y=>!y.apolloId)
 assert.equal((await e2.call({action:'prResolve',kind:'contacts',id:x.id,target:x.review[0],revision:x.rev,decision:'distinct'})).status,200)
 const after=(await e2.call({action:'prospects'})).body.contacts
 assert.ok(after.every(y=>!y.review?.length));assert.equal(after.length,2)
})

// ---------- Import CSV ----------
test('CSV : séparateurs, guillemets, retours à la ligne, accents, BOM et Windows-1252',()=>{
 const fr='\uFEFFPrénom;Nom;E-mail;Entreprise;Notes internes\r\n"Élodie";"Martin";elodie@exemple.fr;"Boîte ""Fleurs""; Lyon";"Ligne 1\nLigne 2"\r\n;;;;\r\nJosé;Núñez;jose@exemple.es;Café;\r\n'
 assert.equal(cli.detectSeparator(fr.slice(1)),';')
 const r=cli.parseCSV(cli.decode(new TextEncoder().encode(fr)))
 assert.equal(r.separator,';');assert.equal(r.rows.length,3,'ligne vide ignorée')
 assert.deepEqual(r.rows[1],['Élodie','Martin','elodie@exemple.fr','Boîte "Fleurs"; Lyon','Ligne 1\nLigne 2'])
 const en='First Name,Last Name,Email,"Company"\n"Smith, Jr",John,john@x.com,Acme'
 assert.deepEqual(cli.parseCSV(en).rows[1],['Smith, Jr','John','john@x.com','Acme'])
 assert.equal(cli.detectSeparator('a\tb\tc\n1\t2\t3'),'\t')
 const latin=Uint8Array.from([0x50,0x72,0xe9,0x6e,0x6f,0x6d,0x0a,0xc9,0x6c,0x6f,0x64,0x69,0x65])
 assert.equal(cli.decode(latin),'Prénom\nÉlodie')
 assert.equal(cli.parseCSV('a,b\n"non fermé').unterminated,true)
})
test('CSV : correspondance automatique des colonnes Apollo (EN) et françaises',()=>{
 const apollo=['First Name','Last Name','Title','Company','Company Name for Emails','Email','Email Status','Mobile Phone','Work Direct Phone','Corporate Phone','# Employees','Industry','Person Linkedin Url','Website','Company Linkedin Url','City','State','Country','Company City','Apollo Contact Id','Apollo Account Id']
 const m=cli.guessMapping(apollo,'contacts'),at=k=>apollo[m[k]]
 assert.equal(at('email'),'Email');assert.equal(at('phone'),'Work Direct Phone');assert.equal(at('linkedin'),'Person Linkedin Url')
 assert.equal(at('size'),'# Employees');assert.equal(at('company'),'Company');assert.equal(at('apolloId'),'Apollo Contact Id');assert.equal(at('city'),'City')
 const ma=cli.guessMapping(apollo,'accounts'),ata=k=>apollo[ma[k]]
 assert.equal(ata('linkedin'),'Company Linkedin Url');assert.equal(ata('apolloId'),'Apollo Account Id');assert.equal(ata('city'),'Company City')
 const fr=['Prénom','Nom','Adresse e-mail','Téléphone','Fonction','Société','Secteur d’activité','Effectif','Site internet','Ville','Pays','Commentaires']
 const f=cli.guessMapping(fr,'contacts'),atf=k=>fr[f[k]]
 assert.equal(atf('firstName'),'Prénom');assert.equal(atf('lastName'),'Nom');assert.equal(atf('email'),'Adresse e-mail');assert.equal(atf('company'),'Société')
 assert.equal(atf('industry'),'Secteur d’activité');assert.equal(atf('size'),'Effectif');assert.equal(atf('notes'),'Commentaires')
})
test('CSV : validation, aperçu des doublons et import serveur par lots avec rapport',async()=>{
 const e=env({leads:[{id:'c'.repeat(64),name:'Client',email:'deja@client.fr',stage:'Nouveau',answers:[],sent:[]}]})
 const text='Prénom,Nom,E-mail,Entreprise\nA,Un,a@x.fr,X\nB,Deux,mauvais-mail,X\nC,Trois,A@X.FR,X\n,,,\nD,Quatre,deja@client.fr,Y\nE,Cinq,,\n'
 const p=cli.parseCSV(text),headers=p.rows[0],raws=cli.buildRows(p.rows.slice(1),cli.guessMapping(headers,'contacts'))
 const crm=item=>item.email==='deja@client.fr'
 const out=cli.classify('contacts',[],raws,crm)
 assert.deepEqual(out.map(x=>x.state),['new','invalid','duplicate','new','invalid'])
 assert.ok(out[3].crm)
 const res=await e.call({action:'prImport',kind:'contacts',rows:raws,final:true})
 assert.equal(res.status,200)
 const run=res.body.run
 assert.deepEqual([run.created,run.duplicates,run.errors,run.state],[2,1,2,'Partielle'])
 assert.ok(run.messages.some(m=>/Ligne 2 : e-mail invalide/.test(m)))
 assert.ok(!JSON.stringify(run).includes('mauvais-mail'),'pas de donnée personnelle dans les messages')
 assert.equal((await e.call({action:'prImport',kind:'contacts',rows:Array(251).fill({}),final:true})).status,400)
 const batch1=await e.call({action:'prImport',kind:'accounts',rows:[{line:1,company:'Z'}]})
 const batch2=await e.call({action:'prImport',kind:'accounts',rows:[{line:2,company:'W',domain:'w.fr'}],runId:batch1.body.runId,final:true})
 assert.equal(batch2.body.run.created,2);assert.equal(batch2.body.run.state,'Terminée')
 assert.equal((await e.call({action:'prImport',kind:'accounts',rows:[],runId:batch1.body.runId})).status,409,'import terminé non réouvrable')
})

// ---------- Gestion commerciale et conversion ----------
test('Statuts : modification groupée, statut Converti réservé, conflits de révision',async()=>{
 const e=env({pages:pagesOf(3,person)})
 await e.sync('contacts')
 const l=(await e.call({action:'prospects'})).body.contacts
 const items=l.map(r=>({id:r.id,revision:r.rev}))
 items[2].revision=99
 const r=await e.call({action:'prUpdate',kind:'contacts',items,status:'À contacter'})
 assert.deepEqual([r.body.updated,r.body.conflicts],[2,1])
 assert.equal((await e.call({action:'prUpdate',kind:'contacts',items:items.slice(0,1),status:'Converti'})).status,400)
 assert.equal((await e.call({action:'prUpdate',kind:'contacts',items:items.slice(0,2),notes:'x'})).status,400,'notes groupées refusées')
 assert.equal((await e.call({action:'prUpdate',kind:'contacts',items:[{id:l[0].id,revision:l[0].rev}],status:'Qualifié'})).status,409,'révision périmée')
 assert.equal((await e.call({action:'prUpdate',kind:'contacts',items:[{id:l[2].id,revision:l[2].rev}],fields:{email:'invalide'}})).status,400)
})
test('Conversion : confirmation, champs obligatoires, doublon CRM, association, idempotence',async()=>{
 const existing={id:'d'.repeat(64),name:'Déjà',email:'p2@societe2.fr',stage:'Contacté',answers:[],sent:[]}
 const e=env({pages:[[person(1),person(2),{id:hex(9),first_name:'',last_name:'',email:'anonyme@x.fr'}]],leads:[existing]})
 await e.sync('contacts')
 const l=(await e.call({action:'prospects'})).body.contacts,by=id=>l.find(r=>r.apolloId===hex(id))
 const p1=by(1)
 await e.call({action:'prUpdate',kind:'contacts',items:[{id:p1.id,revision:p1.rev}],notes:'Intéressé par une refonte'})
 assert.equal((await e.call({action:'prConvert',id:p1.id,revision:p1.rev+1})).status,400,'confirmation explicite requise')
 const c=await e.call({action:'prConvert',id:p1.id,revision:p1.rev+1,confirm:true})
 assert.equal(c.status,200)
 const lead=(await e.sales.get('lead/'+c.body.leadId))
 assert.match(c.body.leadId,/^[a-f0-9]{64}$/)
 assert.equal(lead.name,'Prénom1 Nom1');assert.equal(lead.email,'p1@societe1.fr');assert.equal(lead.stage,'Nouveau');assert.equal(lead.amount,undefined)
 assert.equal(lead.form,'Saisie manuelle');assert.equal(lead.notes,'Intéressé par une refonte');assert.equal(lead.revision,1);assert.deepEqual(lead.sent,[])
 const after=(await e.call({action:'prospects'})).body.contacts.find(r=>r.id===p1.id)
 assert.equal(after.status,'Converti');assert.equal(after.leadId,c.body.leadId)
 assert.equal((await e.call({action:'prConvert',id:p1.id,revision:after.rev,confirm:true})).status,409,'pas de second dossier')
 const p2=by(2),dup=await e.call({action:'prConvert',id:p2.id,revision:p2.rev,confirm:true})
 assert.equal(dup.status,409);assert.equal(dup.body.duplicate,true);assert.equal(dup.body.leadId,existing.id)
 const link=await e.call({action:'prConvert',id:p2.id,revision:p2.rev,confirm:true,mode:'link',leadId:existing.id})
 assert.equal(link.body.leadId,existing.id)
 assert.equal([...e.sales.map.keys()].filter(k=>k.startsWith('lead/')).length,2,'association sans création')
 const anon=by(9)
 assert.equal((await e.call({action:'prConvert',id:anon.id,revision:anon.rev,confirm:true})).status,400,'nom obligatoire')
 const again=await e.sync('contacts')
 assert.equal(again.status,200)
 assert.equal((await e.call({action:'prospects'})).body.contacts.find(r=>r.id===p1.id).status,'Converti','la synchronisation ne touche pas au statut')
})

// ---------- Secrets côté navigateur ----------
test('Aucune clé ni appel Apollo direct dans les fichiers servis au navigateur',async()=>{
 for(const f of ['js/prospection.js','js/workspace.js','workspace.html']){
  const s=await readFile(new URL('../'+f,import.meta.url),'utf8')
  assert.ok(!/api\.apollo\.io|X-Api-Key|APOLLO_API_KEY\s*[:=]/i.test(s),f)
 }
})

test('Le menu Pays inclut 249 pays/territoires, France en premier, sans réécrire les anciennes valeurs',()=>{
 const names=cli.COUNTRIES
 assert.equal(names.length,249)
 assert.equal(new Set(names).size,249)
 assert.equal(names[0],'France')
 assert.deepEqual(names.slice(1),names.slice(1).sort(new Intl.Collator('fr').compare))
 for(const name of ['Royaume-Uni','États-Unis','Suisse','Canada','Belgique','Émirats arabes unis'])assert.ok(names.includes(name),name)
 assert.deepEqual(cli.countryOptions(''),[['','Non renseigné'],...names.map(n=>[n,n])])
 assert.deepEqual(cli.countryOptions('United Kingdom').slice(0,3),[['','Non renseigné'],['United Kingdom','United Kingdom (valeur existante)'],['France','France']])
 assert.equal(cli.countryOptions('France').filter(([v])=>v==='France').length,1)
 assert.equal(cli.cleanItem('contacts',{country:'United Kingdom'}).country,'United Kingdom')
})
