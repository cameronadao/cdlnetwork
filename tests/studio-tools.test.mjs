import {test} from 'node:test'
import assert from 'node:assert/strict'
import {register} from 'node:module'
import {library} from '../netlify/functions/_shared/prompt-library.mjs'
import {getStore} from './helpers/fake-blobs.mjs'
register('./helpers/stub-hooks.mjs',import.meta.url)
const {default:handler}=await import('../netlify/functions/cdb-sales.mjs')
const {forms,hash}=await import('../netlify/functions/_shared/pipeline.mjs')
const db=getStore({name:'cdb-sales-v1'}),host='https://cdbprojects.com',session='e'.repeat(64)
const post=(body,url=host+'/api',auth=true)=>handler(new Request(url,{method:'POST',headers:{origin:host,'x-cdb':'workspace',cookie:auth?'__Host-cdbsales='+session:''},body:JSON.stringify(body)}),{deploy:{published:true,context:'production'}})
test('Bibliothèque privée, pagination, lecture et refus des pages étrangères',async()=>{
 assert.equal((await post({action:'promptLibrary'},undefined,false)).status,401)
 const page='a'.repeat(32)
 let calls=0
 const mock=async url=>{
  calls++
  if(url.pathname.includes(page))return Response.json({results:[{type:'code',code:{rich_text:[{plain_text:'Mon prompt'}]}}]})
  if(url.searchParams.get('start_cursor')==='next')return Response.json({results:[{type:'child_page',id:page,child_page:{title:'Test'}}]})
  return Response.json({results:[{type:'heading_1',heading_1:{rich_text:[{plain_text:'Création'}]}}],has_more:true,next_cursor:'next'})
 }
 const {pages:[entry]}=await library({},'mock',mock)
 assert.equal(entry.category,'Création')
 assert.equal((await library(entry,'mock',mock)).text,'Mon prompt')
 await assert.rejects(library({...entry,page:'b'.repeat(32)},'mock',mock))
 assert.equal(calls,3)
})
test('Fillout : 13 formulaires, idempotence et remontée après 30 suppressions',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({id:'simulated'}))
 await db.setJSON('session/'+hash(session),{until:Date.now()+60000})
 for(let i=0;i<30;i++)await db.setJSON('lead/'+i,{deleted:true})
 for(const [i,form] of forms.entries()){
  const {url}=await (await post({action:'hook',i})).json()
  const submission={submissionId:'mock',questions:[{name:'Nom complet',value:'Exemple'},{name:'Email',value:'demo@example.org'}]}
  for(const payload of [{formId:form[1],submission},submission])assert.equal((await post(payload,url,false)).status,200)
  assert.equal((await post({formId:'other',submission},url,false)).status,400)
 }
 const {rows}=await (await post({action:'incoming',known:[]})).json()
 assert.equal(rows.length,13)
 assert.ok(rows.every(r=>r.source==='Fillout'&&r.email==='demo@example.org'&&r.stage==='Nouveau'))
})
