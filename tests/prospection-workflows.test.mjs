import test from 'node:test'
import assert from 'node:assert/strict'
import {register} from 'node:module'
import {readFile} from 'node:fs/promises'
import vm from 'node:vm'
import {FakeStore,getStore} from './helpers/fake-blobs.mjs'
register('./helpers/stub-hooks.mjs',import.meta.url)
const {handleProspecting,read}=await import('../netlify/functions/_shared/prospecting.mjs')
const {discover}=await import('../netlify/functions/_shared/apollo.mjs')
const {syncSaved}=await import('../netlify/functions/apollo-sync.mjs')
const {default:handler}=await import('../netlify/functions/cdb-sales.mjs')
const {hash}=await import('../netlify/functions/_shared/pipeline.mjs')
const js=await readFile(new URL('../js/prospection.js',import.meta.url),'utf8')
const ctx={URL}
vm.runInNewContext(js,ctx)
const env=()=>{const pdb=new FakeStore(),sales=new FakeStore()
 return {pdb,sales,call:a=>handleProspecting(a,{pdb,sales,leads:async()=>[]})}}
const create=(fields,kind='contacts')=>({action:'prCreate',kind,fields})
test('Espace privé : création refusée sans session et autorisée avec session',async()=>{
 const token='c'.repeat(64),origin='https://cdbprojects.com'
 const run=(action,cookie='')=>handler(new Request(origin+'/api',{method:'POST',headers:{origin,'x-cdb':'workspace',cookie},body:JSON.stringify(action)}),{deploy:{context:'production',published:true}})
 const payload=create({email:'contact@example.org'})
 assert.equal((await run(payload)).status,401)
 assert.equal((await run({action:'prDiscover',title:'CEO'})).status,401)
 await getStore({name:'cdb-sales-v1'}).setJSON('session/'+hash(token),{until:Date.now()+60000})
 assert.equal((await run(payload,'__Host-cdbsales='+token)).status,200)
})
test('Création simultanée sans doublon et sans écraser une fiche',async()=>{
 const {pdb,call}=env()
 const a=create({email:'Cam@example.org',firstName:'Cam'})
 const [[one],[two]]=await Promise.all([call(a),call(a)])
 assert.equal(one.id,two.id)
 assert.equal((await call(create({email:'cam@example.org',firstName:'Autre'})))[0].existing,true)
 const {list}=await read(pdb,'contacts')
 assert.equal(list.length,1);assert.equal(list[0].firstName,'Cam')
 assert.equal((await call(create({email:'invalide'})))[1],400)
 const acc=create({company:'Studio CDB'},'accounts')
 assert.equal((await call(acc))[0].id,(await call(acc))[0].id)
})
test('Fillout : deux demandes du même e-mail, tests et archives écartés, rapprochement à la volée',()=>{
 const x={id:'1',source:'Fillout',email:'one@example.org',stage:'Nouveau'}
 const leads=[x,{...x,id:'2',email:'ONE@example.org'},{...x,stage:'Test'},{...x,deleted:true},{...x,archived:true}]
 const result=ctx.prosInbound([],leads)
 assert.equal(result.count,2);assert.equal(result.unique,1);assert.equal(result.contacts.length,1)
 const p={email:x.email,source:'Apollo'}
 assert.equal(ctx.prosInbound([p],leads).contacts.length,1)
 assert.equal(p.sources,undefined)
})
test('Association sans création : dossier choisi, déjà lié, test ou supprimé',async()=>{
 const {call,sales}=env(),leadId='d'.repeat(64)
 const [p]=await call(create({company:'Studio',firstName:'Alice'}))
 const [q]=await call(create({company:'Studio',firstName:'Claire'}))
 const action={action:'prConvert',id:p.id,revision:1,confirm:true,mode:'link',leadId}
 for(const x of [{stage:'Test'},{deleted:true}]){
  await sales.setJSON('lead/'+leadId,x);assert.equal((await call(action))[1],404)
 }
 await sales.setJSON('lead/'+leadId,{stage:'Nouveau'})
 assert.equal((await call(action))[1],200)
 assert.equal((await call({...action,id:q.id}))[1],409)
 assert.equal(sales.map.size,1)
})
test('Recherche Apollo filtrée, sans enrichissement, et refus du forfait',async()=>{
 const people=await discover({keywords:'studio',title:'CEO',location:'Paris',page:2},{key:'test',fetchImpl:async(url,init)=>{
  assert.ok(url.endsWith('/mixed_people/api_search'))
  assert.deepEqual(JSON.parse(init.body),{page:2,per_page:15,q_keywords:'studio',person_titles:['CEO'],person_locations:['Paris']})
  return Response.json({people:[{id:'person_01',first_name:'Cam',organization:{name:'Studio'}}]})
 }})
 assert.equal(people[0].personId,'person_01')
 await assert.rejects(discover({keywords:'Paris'},{key:'test',fetchImpl:async()=>new Response(null,{status:403})}),/403/)
})
test('Synchronisation planifiée, pagination, déduplication et préservation de la saisie',async()=>{
 const {pdb,call}=env()
 await call(create({firstName:'Manuel',email:'user@example.org'}))
 await call({...create({firstName:'A',company:'Studio',personId:'person_02'}),fromApollo:true})
 const search=async(kind,page)=>({items:kind==='contacts'?[{firstName:'Auto',email:page===1?'user@example.org':'two@example.org',personId:'person_0'+page,apolloId:'contact_0'+page}]:[{company:'Studio',domain:'example.org'}],totalPages:kind==='contacts'?2:1})
 for(let i=0;i<2;i++)assert.equal(await syncSaved(pdb,search),true)
 const {list}=await read(pdb,'contacts')
 assert.equal(list.length,2);assert.equal(list[0].firstName,'Manuel')
 assert.equal((await read(pdb,'accounts')).list.length,1)
})

test('Entreprise : e-mail facultatif, indépendant des contacts, modifiable et protégé contre les imports',async()=>{
 const {pdb,sales,call}=env()
 const [old]=await call(create({company:'Atelier historique',domain:'atelier.example.org'},'accounts'))
 const [newAccount]=await call(create({company:'Atelier nouveau',email:'  CONTACT@NOUVEAU.EXAMPLE.ORG  '},'accounts'))
 assert.equal((await read(pdb,'accounts')).list.find(r=>r.id===newAccount.id).email,'contact@nouveau.example.org')
 assert.equal((await call(create({company:'Erreur',email:'pas-un-mail'},'accounts')))[1],400)
 assert.equal((await call(create({email:'contact@nouveau.example.org'},'accounts')))[1],400)
 const update=(email,revision)=>call({action:'prUpdate',kind:'accounts',items:[{id:old.id,revision}],fields:{email}})
 assert.equal((await update('CONTACT@ATELIER.EXAMPLE.ORG',1))[1],200)
 assert.equal((await update('invalide',2))[1],400)
 const importAccount=email=>call({action:'prImport',kind:'accounts',rows:[{company:'Atelier historique',domain:'atelier.example.org',email}],final:true})
 await importAccount('autre@atelier.example.org')
 let r=(await read(pdb,'accounts')).list.find(x=>x.id===old.id)
 assert.equal(r.email,'contact@atelier.example.org')
 assert.equal(r.edited.email,true)
 assert.equal((await update('',r.rev))[1],200)
 await importAccount('autre@atelier.example.org')
 r=(await read(pdb,'accounts')).list.find(x=>x.id===old.id)
 assert.equal(r.email,undefined)
 assert.equal(r.edited.email,true)
 assert.equal((await read(pdb,'contacts')).list.length,0)
 assert.equal(sales.map.size,0)
})
test('Entreprise : import CSV E-mail, aperçu et serveur cohérents ; adresse partagée ne fusionne pas deux sociétés',async()=>{
 const {pdb,call}=env(),cli=ctx.CDBProspect
 const {rows}=cli.parseCSV('Entreprise;E-mail;Domaine\nAlpha;CONTACT@EXAMPLE.ORG;alpha.example.org\nBeta;contact@example.org;beta.example.org\nGamma;incorrect;gamma.example.org')
 const mapping=cli.guessMapping(rows[0],'accounts')
 assert.equal(mapping.email,1)
 assert.equal(cli.fieldLabel('accounts','email'),'E-mail')
 assert.equal(cli.fieldLabel('contacts','email'),'E-mail professionnel')
 const payload=cli.buildRows(rows.slice(1),mapping)
 const preview=cli.classify('accounts',[],payload)
 assert.deepEqual(Array.from(preview,x=>x.state),['new','new','invalid'])
 await call({action:'prImport',kind:'accounts',rows:payload,final:true})
 const {list}=await read(pdb,'accounts')
 assert.equal(list.length,2)
 assert.ok(list.every(r=>r.email==='contact@example.org'))
})

test('Notes internes : paragraphes, puces et indentation restent intacts en création, modification et import',async()=>{
 const {pdb,call}=env(),cli=ctx.CDBProspect
 const multiline='Contexte\n\n• Premier point\n  - Sous-point\n\t- Autre sous-point\nDeuxième paragraphe'
 const windows=multiline.replaceAll('\n','\r\n')
 assert.equal(cli.noteText(windows),multiline)
 for(const kind of ['contacts','accounts']){
  const fields=kind==='accounts'?{company:'Atelier notes',domain:'notes.example.org'}:{company:'Atelier notes',firstName:'Test',email:'test@notes.example.org'}
  const [created]=await call(create({...fields,notes:windows},kind))
  const get=async()=>(await read(pdb,kind)).list.find(x=>x.id===created.id)
  assert.equal((await get()).notes,multiline)
  const updated=multiline+'\n\n- Relancer mardi'
  assert.equal((await call({action:'prUpdate',kind,items:[{id:created.id,revision:(await get()).rev}],notes:updated}))[1],200)
  assert.equal((await get()).notes,updated)
  const {rows}=cli.parseCSV('Entreprise;Notes internes\n"Import notes";"'+windows+'"')
  const payload=cli.buildRows(rows.slice(1),cli.guessMapping(rows[0],kind))
  if(kind==='contacts')payload[0].email='import@notes.example.org'
  const preview=cli.classify(kind,[],payload)
  assert.equal(preview[0].item.notes,multiline)
  await call({action:'prImport',kind,rows:payload,final:true})
  const imported=(await read(pdb,kind)).list.find(x=>x.company==='Import notes')
  assert.equal(imported.notes,multiline)
  assert.equal((await get()).notes,updated)
 }
 assert.equal(cli.noteText('  \n\t '),'')
 assert.equal(cli.noteText('A\u0000B\nC'),'A B\nC')
})
test('Notes internes : fusion et conversion conservent les retours à la ligne',async()=>{
 const {pdb,sales,call}=env()
 const a='Contexte\n• Première note',b='Autre contexte\n- Deuxième note'
 const [target]=await call(create({firstName:'Test',email:'test@example.org',notes:a}))
 const [source]=await call(create({firstName:'Autre',email:'autre@example.org',notes:b}))
 assert.equal((await call({action:'prResolve',kind:'contacts',id:source.id,target:target.id,revision:1,decision:'merge'}))[1],200)
 const record=(await read(pdb,'contacts')).list.find(x=>x.id===target.id)
 const expected=a+'\n— Fusion —\n'+b
 assert.equal(record.notes,expected)
 const [converted,status]=await call({action:'prConvert',id:target.id,revision:record.rev,confirm:true})
 assert.equal(status,200)
 assert.equal((await sales.get('lead/'+converted.leadId)).notes,expected)
})

test('Notes riches : texte brut, formats validés, protection de la mise en forme et suppression explicite',async()=>{
 const {pdb,call}=env(),kind='accounts',notes='Note importante\nDeuxième ligne'
 const rich=[{insert:'Note importante',attributes:{bold:true,color:'#e60000'}},{insert:'\n',attributes:{header:2}},{insert:'Deuxième ligne',attributes:{italic:true,underline:true,link:'https://example.org'}},{insert:'\n',attributes:{list:'bullet'}}]
 const [rec,status]=await call({...create({company:'Entreprise riche',notes},kind),notesRich:rich})
 assert.equal(status,200)
 const get=async()=>(await read(pdb,kind)).list.find(x=>x.id===rec.id)
 assert.equal((await get()).notes,notes);assert.deepEqual((await get()).notesRich,rich)
 const update=async props=>call({action:'prUpdate',kind,items:[{id:rec.id,revision:(await get()).rev}],...props})
 for(const bad of [[{insert:{image:'https://example.org'}}],[{insert:notes+'\n',attributes:{link:'javascript:alert(1)'}}],[{insert:notes+'\n',attributes:{onerror:'alert(1)'}}],[{insert:'wrong\n',attributes:{bold:true}}]]){
  assert.equal((await update({notes,notesRich:bad}))[1],400)
  assert.deepEqual((await get()).notesRich,rich)
 }
 await update({notes});assert.deepEqual((await get()).notesRich,rich)
 await update({notes,notesRich:null});assert.equal((await get()).notesRich,undefined)
 await update({notes,notesRich:rich});assert.deepEqual((await get()).notesRich,rich)
 await update({notes:'nouveau texte'});assert.equal((await get()).notesRich,undefined)
})
test('Notes riches : fusion et conversion en dossier conservent les styles et le texte',async()=>{
 const {pdb,sales,call}=env(),kind='contacts'
 const [target]=await call({...create({firstName:'Test',email:'test@example.org',notes:'Important'}),notesRich:[{insert:'Important',attributes:{bold:true}},{insert:'\n'}]})
 const [source]=await call({...create({firstName:'Autre',email:'autre@example.org',notes:'Relancer'}),notesRich:[{insert:'Relancer',attributes:{italic:true}},{insert:'\n',attributes:{list:'ordered'}}]})
 assert.equal((await call({action:'prResolve',kind,id:source.id,target:target.id,revision:1,decision:'merge'}))[1],200)
 const record=(await read(pdb,kind)).list.find(x=>x.id===target.id)
 assert.equal(record.notes,'Important\n— Fusion —\nRelancer')
 assert.equal(record.notesRich[0].attributes.bold,true)
 assert.equal(record.notesRich.at(-1).attributes.list,'ordered')
 const [converted,status]=await call({action:'prConvert',id:target.id,revision:record.rev,confirm:true})
 assert.equal(status,200)
 assert.deepEqual((await sales.get('lead/'+converted.leadId)).notesRich,record.notesRich)
})

test('Réseaux sociaux : création, validation, import, modification et protection des valeurs manuelles',async()=>{
 const {pdb,call}=env()
 const fields={company:'Studio social',domain:'social.example.org',instagram:'@studio.test',facebook:'https://facebook.com/profile.php?id=123456&ref=abc',tiktok:'@studio.test',youtube:'https://www.youtube.com/@StudioTest',x:'https://twitter.com/studio_test',threads:'@studio.test',pinterest:'@studio_test',whatsapp:'+33 6 00 00 00 00'}
 const [rec,status]=await call(create(fields,'accounts'));assert.equal(status,200)
 let r=(await read(pdb,'accounts')).list.find(x=>x.id===rec.id)
 const expected={instagram:'https://www.instagram.com/studio.test',facebook:'https://facebook.com/profile.php?id=123456',tiktok:'https://www.tiktok.com/@studio.test',youtube:'https://www.youtube.com/@StudioTest',x:'https://twitter.com/studio_test',threads:'https://www.threads.net/@studio.test',pinterest:'https://www.pinterest.com/studio_test',whatsapp:'https://wa.me/33600000000'}
 for(const [key,value] of Object.entries(expected)){
  assert.equal(r[key],value);assert.equal(r.edited[key],true)
  assert.equal(ctx.CDBProspect.cleanItem('accounts',fields)[key],value)
 }
 for(const invalid of ['https://evil.example/instagram.com/studio','https://instagram.com.evil.example/studio','javascript:alert(1)','https://instagram.com@evil.example/studio','https://evil.example@instagram.com/studio','https://instagram.com/','https://instagram.com/redirect?u=foo']){
  assert.equal((await call(create({company:'Invalide',instagram:invalid},'accounts')))[1],400)
  assert.equal(ctx.CDBProspect.socialUrl('instagram',invalid),'')
 }
 const update=fields=>call({action:'prUpdate',kind:'accounts',items:[{id:r.id,revision:r.rev}],fields})
 assert.equal((await update({tiktok:'https://facebook.com/incorrect'}))[1],400)
 assert.equal((await update({instagram:'@nouveau',whatsapp:''}))[1],200)
 await call({action:'prImport',kind:'accounts',rows:[{company:'Studio social',domain:'social.example.org',instagram:'@autre',whatsapp:'+33600000000'}],final:true})
 r=(await read(pdb,'accounts')).list.find(x=>x.id===rec.id)
 assert.equal(r.instagram,'https://www.instagram.com/nouveau');assert.equal(r.whatsapp,undefined)
 const mapping=ctx.CDBProspect.guessMapping(['Entreprise','Instagram','TikTok','Facebook','Twitter','WhatsApp'],'accounts')
 assert.equal(mapping.instagram,1);assert.equal(mapping.tiktok,2);assert.equal(mapping.facebook,3);assert.equal(mapping.x,4);assert.equal(mapping.whatsapp,5)
 const [contact,code]=await call(create({email:'contact@example.org',instagram:'@personne'}))
 assert.equal(code,200)
 assert.equal((await read(pdb,'contacts')).list.find(r=>r.id===contact.id).instagram,'https://www.instagram.com/personne')
})
