import test from 'node:test'
import assert from 'node:assert/strict'
import {legalSettings,validIdentifier,seller,vatNotice} from '../netlify/functions/_shared/finance-legal.mjs'
import {blank,change,documentData,info} from '../netlify/functions/_shared/finance.mjs'
const config={enabled:true,siret:seller.siret,identityVerified:true,franchise293B:true,reconciliationVerified:true,seriesVerified:true,eInvoicingChecked:true,noEarlyDiscount:true}
const {terms}=legalSettings(JSON.stringify(config))
const job={id:'a',stage:'Signé',registry:{siren:'123 456 782'}}
const contract={kind:'Contrat',client:'Exemple',address:'Adresse test',deposit:100,net:100,advance:100,balance:0,ref:'CTR-X',parent:'DEV-X',date:'2026-12-01',lines:[{label:'Test',rate:[]}]}
const base={op:'bind',confirm:true,quote:contract.parent,contract:contract.ref,date:'2026-12-02',proof:'TEST',customerType:'Pro'}
const now=Date.parse('2026-12-04T12:00Z')
test('Identifiants et configuration incomplète',()=>{
 assert.ok(validIdentifier(seller.siren)&&validIdentifier(seller.siret,14))
 for(const s of ['000000000','123456789','x23456782'])assert.equal(validIdentifier(s),false)
 for(const raw of ['null','{}','{'])assert.equal(legalSettings(raw).ready,false)
 for(const name of Object.keys(config))assert.equal(legalSettings(JSON.stringify({...config,[name]:false})).ready,false)
 assert.ok(legalSettings(JSON.stringify(config)).ready)
 assert.throws(()=>change(blank(),{...base,siren:'123456789'},job,now,contract),/SIREN/)
})
test('TVA conditionnelle et date de référence',()=>{
 assert.doesNotMatch(vatNotice('2026-12-20',false,false),/non applicable/)
 for(const date of ['2026-08-31','2026-09-01','2026-12-31'])assert.equal(vatNotice(date,false,true),'TVA non applicable, article 293 B du Code général des impôts.')
 assert.match(vatNotice('2027-01-01',false,true),/article L\. 233-3 .*ancien article 293 B/)
})
test('Professionnel, échéance inchangée malgré émission tardive',()=>{
 const b=blank(),d=change(b,{...base,billingAddress:'Autre adresse'},job,now,contract)
 for(const op of ['review','issue'])change(b,{op,doc:d.id,confirm:true},job,now)
 assert.equal(d.date,'2026-12-04')
 assert.equal(d.dueDate,base.date)
 assert.equal(info(b,d,d.date).late,true)
 const pdf=documentData(b,d,d.date,terms)
 assert.match(pdf.scope,/Autre adresse/)
 assert.match(pdf.scope,/123456782/)
 assert.match(pdf.terms,/40 €/)
 assert.match(pdf.terms,/10 points/)
 assert.match(pdf.terms,/néant/)
})
test('Particulier sans indemnité B2B, taux BCE ni SIREN acheteur',()=>{
 const b=blank(),d=change(b,{...base,customerType:'Particulier'},job,now,contract)
 const pdf=documentData(b,d,base.date,terms)
 assert.doesNotMatch(pdf.terms,/40 €|BCE|recouvrement/)
 assert.doesNotMatch(pdf.scope,/SIREN/)
})

test('La confirmation du titulaire ne valide ni le registre ni la TVA ni l’émission',()=>{
 const state=legalSettings('{}')
 assert.equal(state.seller.ownerConfirmedOn,'2026-12-20')
 assert.equal(state.exempt,false)
 assert.equal(state.ready,false)
 assert.equal(state.checks.filter(([,ok])=>ok).length,1)
})

test('Aucun escompte par défaut, sans autorisation d’émettre',()=>{
 const state=legalSettings('{}')
 assert.equal(state.terms.discount,'Escompte pour paiement anticipé : néant.')
 assert.equal(state.ready,false)
 assert.equal(legalSettings('{"noEarlyDiscount":false}').noEarlyDiscount,false)
})
