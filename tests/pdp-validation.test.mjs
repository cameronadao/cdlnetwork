import {test} from 'node:test'
import assert from 'node:assert/strict'
import {examples,validateExamples} from '../scripts/pdp-validation.mjs'
test('French UBL service profiles, fiscal identity and coded payment notes',()=>{
 const rows=examples()
 assert.deepEqual(rows.map(x=>x.kind),['advance','balance','credit','full','credit'])
 for(const {kind,xml} of rows){
  assert.match(xml,/<cac:PartyTaxScheme><cbc:CompanyID>315143296<\/cbc:CompanyID>/)
  for(const key of ['PMT','PMD','AAB'])assert.equal(xml.split('#'+key+'#').length,2)
  assert.ok(xml.includes('<cbc:ProfileID>'+(kind==='balance'?'S4':'S1')+'</cbc:ProfileID>'))
  assert.doesNotMatch(xml,/989337092|Cameron|Adao|Savigny|Saint-Martin/i)
 }
})
test('validation campaign denied outside PR 69 without network requests',async()=>{
 let requests=0
 for(const env of [{CONTEXT:'production',REVIEW_ID:'69'},{CONTEXT:'deploy-preview',REVIEW_ID:'70'}])await assert.rejects(validateExamples(env,()=>requests++))
 assert.equal(requests,0)
})
