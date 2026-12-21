import {blank,change,documentData} from '../netlify/functions/_shared/finance.mjs'
import {rights} from '../netlify/functions/_shared/finance-policy.mjs'

export function cases(inspect){
 const book=blank(),date='2026-12-20',now=Date.parse(date+'T12:00Z')
 const examples=[]
 for(const [service,net,deposit] of [['Conception web',280001,50],['Audit digital',35000,100]]){
  const advance=Math.round(net*deposit/100),id='test'+deposit
  const source={kind:'Contrat',date,client:'Tricatel · Simulation',address:'Adresse fictive',ref:'TEST-CTR-'+deposit,parent:'TEST-DEV-'+deposit,net,deposit,advance,balance:net-advance,lines:[{label:service,qty:1,rate:[],price:net/100,sub:net}],rebate:0}
  const job={id,service,stage:'Signé'}
  const act=(op,fields={})=>change(book,{op,confirm:true,...fields},job,now,source)
  const issue=d=>{act('review',{doc:d.id});return act('issue',{doc:d.id})}
  const steps=[]
  function save(label){
   const state=rights(book,id)
   const docs=book.docs.filter(d=>d.job===id).map(d=>{
    const x=documentData(book,d,date,{payment:'Au comptant',discount:'Aucun escompte',penalty:''})
    return {ref:'TEST-'+x.ref,kind:x.kind,cents:d.cents,parent:d.parent?'TEST-'+d.parent:null,reason:d.reason}
   })
   steps.push({label,docs,paid:state.paid,deliver:state.deliver,start:state.start})
  }
  const pay=d=>act('confirmed',{doc:d.id,date,method:'Virement Revolut',currency:'EUR',bank:'test-'+d.ref,fee:0,cents:d.cents})
  const first=issue(act('bind',{contract:source.ref,quote:source.parent,date,customerType:'Pro',siren:'123456782',proof:'SIMULATION'}))
  save('Devis et contrat signés')
  pay(first)
  save(deposit===50?'Acompte encaissé':'Paiement intégral encaissé')
  const final=act('finish')
  if(deposit===50){
   issue(final)
   save('Prestation finalisée · solde en attente')
   pay(final)
  }
  save('Finalisation et encaissement intégral')
  issue(act('credit',{doc:deposit===50?final.id:first.id,cents:5000,reason:'Remise après finalisation'}))
  save('Avoir de 50 € · remboursement à traiter')
  examples.push({service,deposit,net,steps})
 }
 if(inspect)inspect(book)
 return examples
}
