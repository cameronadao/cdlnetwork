import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {register} from 'node:module'
import vm from 'node:vm'
register('./helpers/stub-hooks.mjs',import.meta.url)
const {cdbCalc,syncTerms,pdfDoc}=await import('../netlify/functions/cdb-sales.mjs')
const js=readFileSync(new URL('../js/workspace.js',import.meta.url),'utf8')
const ui=vm.runInNewContext(js.slice(js.indexOf('const cdbRates='),js.indexOf('function ctrl('))+';({cdbCalc,syncTerms,cdbRates})')
const index=name=>ui.cdbRates.findIndex(rate=>rate[1]===name)
const input={discount:50,discountMode:'fixed',deposit:30,discountLabel:'Première collaboration',lines:[
 {index:index('Refonte ciblée'),qty:1,price:890,label:'Refonte ciblée – Site Systeme.io'},
 {index:index('Intervention ponctuelle'),qty:28,price:70,label:'Intégration technique, funnels et automatisations'}]}
for(const [name,calc] of [['CRM',ui.cdbCalc],['serveur',cdbCalc]]){
 test(name+' · remise fixe et arrondi historique',()=>{
  const x=calc(input)
  assert.deepEqual([x.net,x.rebate,x.advance,x.balance],[280000,5000,84000,196000])
  assert.equal(x.lines[0].label,input.lines[0].label)
  assert.equal(calc({...input,discountMode:undefined,discount:1.75}).net,280012)
  for(const discount of [-1,2851,0.001,NaN])assert.throws(()=>calc({...input,discount}))
  assert.throws(()=>calc({...input,discountMode:'percent',discount:101}))
 })
 test(name+' · mensualité exclue',()=>{
  const i=ui.cdbRates.findIndex(a=>a[4]==='m'&&!a[6])
  const x=calc({...input,lines:[...input.lines,{index:i,qty:1,price:9999}]})
  assert.equal(x.net,280000);assert.equal(x.monthly,999900)
 })
}
test('conditions · forfait dynamique, autre tarif intact',()=>{
 for(const sync of [syncTerms,ui.syncTerms]){
  const x=sync('Le montant forfaitaire de la prestation est fixé à 2 800 € HT. Intervention 70 € HT par heure.',280012,false)
  assert.match(x.value,/2\s800,12 € HT. Intervention 70 €/)
  assert.match(sync(x.template,280000,false).value,/2\s800,00 €/)
  assert.equal(sync('Fee {{total}}',280000,true).value,'Fee 2,800.00 €')
 }
})
test('devis long · livrables et signatures sur trois pages',()=>{
 const d={...cdbCalc(input),client:'Client',address:'Adresse',email:'client@example.org',lang:'FR',date:'2026-12-19',until:'2027-01-18',ref:'DEV-TEST',kind:'Devis',scope:'Mission\nTest\nLivrables\n'+'Étape de livraison\n'.repeat(22)+'Calendrier prévisionnel\nPhase 1',terms:'Conditions de paiement\n'+'Texte des conditions\n'.repeat(30)}
 d.lines=d.lines.map(l=>({...l,rate:ui.cdbRates[l.index]}))
 const pdf=Buffer.from(pdfDoc(d),'base64').toString('latin1')
 assert.match(pdf,/\/Count 3\b/)
 assert.ok(pdf.includes(Buffer.from('Première collaboration','latin1').toString('hex')))
 assert.ok(pdf.includes(Buffer.from('Client · date et signature','latin1').toString('hex')))
})
