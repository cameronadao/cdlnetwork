;(()=>{
const fields={
 bank:['ID','Transaction ID','Identifiant','ID de transaction','Payment ID'],
 date:['Date','Completed Date','Date de fin','Date de réalisation','Date d’encaissement'],
 ref:['Facture','Invoice Number','Référence facture','Reference','Référence','Description'],
 amount:['Montant','Amount','Gross','Montant brut'],fee:['Fee','Frais','Fees'],
 currency:['Currency','Devise'],status:['Status','State','Statut','État']
}
const normalize=s=>s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
function parse(text){
 const raw=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
 const header=raw.split('\n',1)[0],sep=header.includes(';')?';':header.includes('\t')?'\t':','
 const rows=[]
 let row=[],value='',quoted=false,closed=false
 for(let i=0;i<=raw.length;i++){
  const c=raw[i]??'\n'
  if(quoted){
   if(c!=='"')value+=c
   else if(raw[i+1]==='"'){value+='"';i++}
   else{quoted=false;closed=true}
  }else if(c===sep||c==='\n'){
   row.push(value.trim());value='';closed=false
   if(row.length>200)throw Error('Trop de colonnes.')
   if(c==='\n'){
    if(row.some(Boolean))rows.push(row)
    if(rows.length>2001)throw Error('Limite de 2 000 mouvements par fichier.')
    row=[]
   }
  }else if(c==='"'&&!value&&!closed)quoted=true
  else if(closed||c==='"')throw Error('Guillemets CSV incorrects.')
  else value+=c
 }
 if(quoted||rows.length<2||rows.some(r=>r.length!==rows[0].length))throw Error('CSV incomplet ou colonnes incohérentes.')
 const names=rows.shift()
 const indexes={}
 for(const [key,aliases] of Object.entries(fields)){
  const found=aliases.map(s=>normalize(s)).find(name=>names.some(n=>normalize(n)===name))
  if(!found||names.filter(n=>normalize(n)===found).length!==1)throw Error('Colonne absente ou ambiguë · '+aliases[0])
  indexes[key]=names.findIndex(n=>normalize(n)===found)
 }
 return rows.map(r=>{
  const item=Object.fromEntries(Object.entries(indexes).map(([k,i])=>[k,r[i]]))
  item.review=names.some((name,i)=>{
   const key=normalize(name),v=normalize(r[i])
   if(['livemode','live mode','mode'].includes(key))return !['true','live','1','reel'].includes(v)
   if(/refund|rembours|disput|litige|chargeback|test mode/.test(key))return !['','no','non','false'].includes(v)&&cents(v)!==0
   return false
  })
  return item
 })
}
function cents(s){
 const m=/^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(s)
 return m?Number(m[1])*100+Number((m[2]||'').padEnd(2,'0')):NaN
}
function match(text,b,method){
 const rows=parse(text),seen=new Set(b.flows.map(t=>t.bank.normalize('NFKC').toUpperCase()))
 const docs=new Map(b.docs.filter(d=>d.ref&&['advance','full','balance'].includes(d.kind)).map(d=>[d.ref,d]))
 const counts=new Map(),refs=new Map()
 for(const x of rows){
  x.key=x.bank.normalize('NFKC').toUpperCase()
  counts.set(x.key,(counts.get(x.key)||0)+1)
  const hits=x.ref.toUpperCase().match(/\bFAC-\d{4}-\d{4,}\b/g)||[]
  x.invoice=hits.length===1?hits[0]:''
  refs.set(x.invoice,(refs.get(x.invoice)||0)+1)
 }
 return rows.map((x,i)=>{
  const d=docs.get(x.invoice),amount=cents(x.amount),fee=cents(x.fee)
  const date=x.date.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/,'$3-$2-$1')
  const reject=reason=>({line:i+1,reason,invoice:x.invoice})
  if(!/^[A-Za-z0-9._:-]{1,140}$/.test(x.bank))return reject('Identifiant à vérifier')
  if(seen.has(x.key)||counts.get(x.key)>1)return reject('Doublon')
  if(x.review||/^(?:cs_test_|test_)/i.test(x.bank))return reject('Test, remboursement ou contestation possible')
  if(!d)return reject('Facture inconnue ou référence ambiguë')
  if(refs.get(x.invoice)>1)return reject('Plusieurs mouvements sur cette facture')
  if(!['Stripe','Virement Revolut','Lien Revolut'].includes(method)||!(method==='Stripe'?['succeeded','reussi']:['completed','termine']).includes(normalize(x.status)))return reject('Statut à contrôler')
  if(x.currency.toUpperCase()!=='EUR'||!(amount>0&&amount===d.due&&fee>=0&&fee<=amount)||d.status==='Contestée')return reject('Devise, montant, frais ou litige à vérifier')
  if(!/^20\d\d-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date>b.today||date<(d.dueDate||d.date))return reject('Date à vérifier')
  return {line:i+1,invoice:x.invoice,job:d.job,doc:d.id,cents:amount,fee,method,date,bank:x.bank}
 })
}
globalThis.CDBMatch={match,template:Object.values(fields).map(x=>x[0])}
})()
