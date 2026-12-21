import test from 'node:test'
import assert from 'node:assert/strict'
import {checkSuperPdp as check} from '../netlify/functions/_shared/superpdp-production.mjs'
const ctx={deploy:{context:'production',published:true},site:{id:'19d3e1ef-4882-44ff-a458-0bcba6fbc791'}}
const env={SUPERPDP_CLIENT_ID:'00000000-0000-4000-8000-000000000001',SUPERPDP_CLIENT_SECRET:'fixture'}
test('no calls outside published CDB or with wrong credentials',async()=>{
 let calls=0
 for(const [c,e] of [[{},env],[{...ctx,site:{}},env],[{...ctx,deploy:{context:'deploy-preview',published:true}},env],[{...ctx,deploy:{context:'production',published:false}},env],[ctx,{}],[ctx,{...env,SUPERPDP_CLIENT_ID:'test'}]]){
 assert.notEqual(await check(c,e,()=>calls++),'verified')
 }
 assert.equal(calls,0)
})
for(const [name,company,want] of [['valid',{id:144506,siren:'989337092'},'verified'],['sandbox',{id:144508},'company'],['wrong SIREN',{id:144506,siren:'000000001'},'company'],['test flag',{id:144506,sandbox:true},'company']]){
 test(name,async()=>{
 const calls=[]
 const result=await check(ctx,env,async(url,o)=>{
 calls.push([url,o.method,o.redirect])
 return Response.json(calls.length===1?{access_token:'fake'}:company)
 })
 assert.deepEqual(calls,[['https://api.superpdp.tech/oauth2/token','POST','error'],['https://api.superpdp.tech/v1.beta/companies/me','GET','error']])
 assert.equal(result,want)
 })
}
test('errors are sanitized',async()=>{
 assert.equal(await check(ctx,env,()=>{throw Error('fixture')}),'unavailable')
 assert.equal(await check(ctx,env,()=>new Response('fixture',{status:401})),'oauth')
 assert.equal(await check(ctx,env,()=>Response.json({})),'oauth')
})
