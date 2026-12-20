;(()=>{
 const weights={'Nouveau':10,'Contacté':25,'Devis envoyé':50,'Devis accepté':85,'Contrat envoyé':90}
 const reasons=['Autre','Budget insuffisant','Concurrent choisi','Délai incompatible','Offre inadaptée','Projet abandonné','Projet reporté','Sans réponse']
 const date=ms=>Number.isFinite(ms)&&ms>0?new Date(ms).toLocaleDateString('sv-SE',{timeZone:'Europe/Paris'}):''
 const valid=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
 const won=s=>s==='Signé'||s==='Terminé'
 function closeTime(r){
  if(!won(r.stage)&&r.stage!=='Perdu')return null
  if(r.closedAt)return r.closedAt
  const history=r.history||[]
  const transition=s=>history.find(h=>h.text?.split(' · ')[0].endsWith(' → '+s))?.at
  return won(r.stage)?transition('Signé')||transition('Terminé'):transition('Perdu')
 }
 function fields(r,a,now){
  const out={}
  if(a.stage!==r.stage){
   out.closedAt=won(a.stage)?(won(r.stage)?closeTime(r)||null:now):a.stage==='Perdu'?now:null
   if(a.stage!=='Perdu')out.lossReason=''
  }
  if(a.stage==='Perdu'&&a.lossReason!==undefined){
   if(a.lossReason!==''&&!reasons.includes(a.lossReason))throw Error('Motif de perte inconnu.')
   out.lossReason=a.lossReason
  }
  if(a.expectedClose!==undefined){
   if(a.expectedClose!==''&&!valid(a.expectedClose))throw Error('Date de signature prévue incorrecte.')
   out.expectedClose=a.expectedClose
  }
  return out
 }
 function goals(a){
  const keys=Object.keys(a)
  if(keys.length>200||keys.some(k=>!/^20\d\d(-(?:0[1-9]|1[0-2]))?$/.test(k)||!Number.isSafeInteger(a[k])||a[k]<=0||a[k]>1e12))throw Error('Objectif incorrect.')
  return a
 }
 const cents=r=>Number.isFinite(r.amount)?Math.round(100*r.amount):0
 function analyze(rows,from,to,today){
  const within=d=>d&&d>=from&&d<=to
  const all=rows.filter(r=>!r.deleted&&r.stage!=='Test')
  const closed=[],open=[],paid=[],unknown=[],undated=[],seen=new Set()
  for(const r of all){
   if(won(r.stage)||r.stage==='Perdu'){
    const d=date(closeTime(r))
    if(!d)unknown.push(r)
    else if(within(d))closed.push(r)
   }else if(!r.archived&&Object.hasOwn(weights,r.stage)&&r.deal)open.push(r)
   if(r.finance){
    for(const t of r.finance.receipts)if(within(t.date))paid.push(t)
    continue
   }
   for(const p of Object.values(r.payments||{})){
    if(!p||p.status!=='paid'||typeof p.id!=='string'||!p.id.startsWith('cs_live_')||p.livemode===false||seen.has(p.id)||!Number.isSafeInteger(p.cents))continue
    seen.add(p.id)
    const d=date(p.paidAt)
    if(!d)undated.push(p)
    else if(within(d))paid.push(p)
   }
  }
  const signed=closed.filter(r=>won(r.stage)),priced=signed.filter(r=>Number.isFinite(r.amount))
  const durations=signed.filter(r=>r.created>0&&closeTime(r)>=r.created).map(r=>(closeTime(r)-r.created)/86400000)
  const sum=list=>list.reduce((v,r)=>v+cents(r),0)
  const forecast=[30,60,90].map(days=>{
   const list=open.filter(r=>valid(r.expectedClose)&&r.expectedClose>=today&&Date.parse(r.expectedClose)<=Date.parse(today)+days*86400000&&Number.isFinite(r.amount))
   return {days,list,raw:sum(list),weighted:list.reduce((n,r)=>n+Math.round(cents(r)*weights[r.stage]/100),0)}
  })
  function groups(key,list=closed){
   const map=new Map()
   for(const r of list){
    const label=r[key]?.trim()||'Non renseigné'
    if(!map.has(label))map.set(label,[])
    map.get(label).push(r)
   }
   return [...map].map(([label,items])=>({label,items,wins:items.filter(r=>won(r.stage)).length})).sort((a,b)=>b.items.length-a.items.length||a.label.localeCompare(b.label,'fr'))
  }
  return {closed,signed,open,unknown,undated,paid,groups,forecast,potential:sum(open),total:sum(priced),priced,
   received:paid.reduce((n,p)=>n+p.cents,0),average:priced.length?Math.round(sum(priced)/priced.length):null,
   cycle:durations.length?durations.reduce((a,b)=>a+b)/durations.length:null,cycles:durations.length}
 }
 const api={weights,reasons,fields,goals,analyze,closeTime}
 if(typeof module!=='undefined'&&module.exports)module.exports=api
 else globalThis.CDBAnalytics=api
})()
