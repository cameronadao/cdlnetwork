import test from 'node:test'
import assert from 'node:assert/strict'
import {signwellApi} from '../netlify/functions/_shared/signwell.mjs'
for(const [status,body,expected] of [
 [401,'{"error":"Invalid API key SECRET"}',/invalide/],
 [403,'{"message":"permission denied"}',/Autorisation/],
 [422,'{"errors":{"recipients":[{"email":["invalid SECRET@example.com"]}]}}',/recipients, email/],
 [401,'<html>SECRET</html>',/Authentification/],
 [401,JSON.stringify({error:'invalid api key'+'x'.repeat(17000)}),/Authentification/],
 [503,'{}',/incertain/],
 [429,'{}',/Limite/]
])test(status+' '+expected,async()=>{
 let calls=0
 await assert.rejects(signwellApi.create({draft:true,test_mode:true},{key:'SECRET',fetchImpl:async()=>{calls++;return new Response(body,{status})}}),e=>{
  assert.equal(e.status,status)
  assert.equal(e.uncertain,status>=500)
  assert.match(e.message,/Brouillon TEST/)
  assert.match(e.message,expected)
  assert.doesNotMatch(e.message,/SECRET|example.com/)
  return true
 })
 assert.equal(calls,1)
})
test('la clé « message » de la réponse SignWell n’est pas présentée comme un champ du CRM',async()=>{
 await assert.rejects(signwellApi.create({draft:true,test_mode:true},{key:'SECRET',fetchImpl:async()=>new Response('{"message":"Please verify your email"}',{status:401})}),e=>{
  assert.match(e.message,/Vérification du compte requise/)
  assert.doesNotMatch(e.message,/Champs/)
  return true
 })
})
