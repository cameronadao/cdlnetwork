// Outil local, jamais importé par le site. Aucun droit d'écriture sur les magasins distants requis.
import {createHash,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {readFileSync,writeFileSync,realpathSync} from 'node:fs'
import {resolve,dirname,join,basename,sep} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {getStore} from '@netlify/blobs'
const stores=['cdb-sales-v1','cdb-prospects-v1']
const allowed=[
 /^(?:lead\/|doc\/|sent\/|signature\/|sw\/(?:env|file|usage|hook|notice)\/|dm\/audit\/|finance\/(?:pdf|commercial|pdp)\/|finance\/v1\/ledger$|settings\/sales-goals$)/,
 /^(?:list\/(?:contacts|accounts)|meta\/(?:history|tomb-contacts|tomb-accounts))$/
]
const sha=x=>createHash('sha256').update(x).digest('hex')
class BackupCheck extends Error {}
const ensure=(ok,message)=>{if(!ok)throw new BackupCheck(message)}
const header=Buffer.from('CDB-CRM-1\n')
async function inventory(dbs){
 const list=[]
 for(const [i,db] of dbs.entries()){
  const {blobs}=await db.list({paginate:false})
  for(const {key,etag} of blobs)if(allowed[i].test(key)){
   ensure(etag,'Version de stockage indisponible.')
   list.push([i,key,etag])
  }
 }
 return list.sort((a,b)=>a[0]-b[0]||(a[1]<b[1]?-1:a[1]>b[1]?1:0))
}
export async function capture(dbs){
 ensure(dbs.length===2,'Deux magasins requis.')
 const before=await inventory(dbs),entries=[]
 for(const [i,key,etag] of before){
  const result=await dbs[i].getWithMetadata(key,{type:'text'})
  ensure(result?.etag===etag&&typeof result.data==='string','Lecture concurrente ou donnée absente. Recommencer.')
  entries.push([i,key,result.data])
 }
 ensure(JSON.stringify(before)===JSON.stringify(await inventory(dbs)),'Données modifiées pendant la sauvegarde. Recommencer.')
 const snapshot={format:1,at:new Date().toISOString(),entries}
 restore(snapshot)
 return snapshot
}
export function restore(snapshot){
 ensure(snapshot?.format===1&&Array.isArray(snapshot.entries),'Format inconnu.')
 const maps=[new Map(),new Map()]
 for(const [i,key,value] of snapshot.entries){
  ensure([0,1].includes(i)&&typeof key==='string'&&allowed[i].test(key)&&!maps[i].has(key)&&typeof value==='string','Entrée inattendue ou dupliquée.')
  const record=key.startsWith('finance/pdf/')?value:JSON.parse(value)
  if(/^finance\/pdp\/(archive|ubl)\//.test(key))ensure(sha(record.content)===key.split('/').pop(),'Archive SUPER PDP altérée.')
  if(key.startsWith('finance/pdf/'))ensure(sha(value)===key.slice(12)&&value.startsWith('JVBER'),'PDF financier altéré.')
  if(key.startsWith('doc/')||key.startsWith('sw/file/')){
   const pdf=Buffer.from(record.pdf||'','base64')
   ensure(pdf.subarray(0,5).toString()==='%PDF-'&&(!record.sha256||sha(pdf)===record.sha256),'Document ou signature altéré.')
  }
  maps[i].set(key,record)
 }
 const [sales,prospects]=maps
 let leads=0
 const book=sales.get('finance/v1/ledger')
 for(const [key,r] of sales){
  if(key.startsWith('lead/')){
   leads++
   ensure(key==='lead/'+r.id,'Identifiant incohérent.')
   for(const d of [...(r.docs||[]),...(r.quoteBin||[])]){
    ensure(d.key&&sales.get('doc/'+r.id+'/'+d.key)?.doc?.ref===d.ref,'Document du dossier manquant.')
    const match=/^((?:DEV|CTR)-\d{4})-(\d{4,})$/.exec(d.ref)
    if(match)ensure(sales.get('finance/commercial/'+match[1])?.last>=Number(match[2]),'Compteur commercial incohérent.')
   }
   if(r.financeLocked)ensure(book?.jobs[r.id]&&book.audit.some(e=>e.job===r.id&&e.id===r.financeEvent),'Rapprochement financier incomplet.')
  }
  if(key.startsWith('sw/env/')&&r.archive)ensure(sales.get('sw/file/'+r.id+'/signed')?.sha256===r.archive.sha256,'Archive signée manquante.')
 }
 ensure(leads,'Aucun dossier. Vérifier le site source.')
 if(book){
  for(const hash of sales.get('finance/pdp/index')?.hashes||[])ensure(sales.has('finance/pdp/archive/'+hash),'Donnée SUPER PDP manquante.')
  for(const f of Object.values(book.flags||{}))if(f.pdp){
   ensure(sales.has('finance/pdp/ubl/'+f.pdp.hash),'UBL manquant.')
   if(f.pdp.state==='submitted')ensure(sales.get('finance/pdp/receipt/'+f.pdp.hash)?.id===f.pdp.id,'Accusé SUPER PDP absent.')
  }
  const refs=new Map(),seq=new Map(),banks=new Set()
  for(const id of Object.keys(book.jobs))ensure(sales.get('lead/'+id)?.financeLocked,'Contrat financier sans fiche.')
  for(const d of book.docs){
   ensure(Object.hasOwn(book.jobs,d.job),'Document financier sans contrat.')
   if(!d.ref)continue
   const m=/^((?:FAC|AVR|PV|BL)-\d{4})-(\d{4,})$/.exec(d.ref)
   ensure(m&&!refs.has(d.ref)&&sales.has('finance/pdf/'+d.hash),'Numéro dupliqué ou archive absente.')
   refs.set(d.ref,d.job)
   seq.set(m[1],Math.max(seq.get(m[1])||0,Number(m[2])))
  }
  for(const [series,n] of seq)ensure(book.series[series]===n,'Compteur financier incohérent.')
  for(const t of book.flows){
   ensure(t.bank&&!banks.has(t.bank)&&refs.get(t.invoice)===t.job,'Mouvement dupliqué ou sans facture.')
   banks.add(t.bank)
  }
 }
 return {sales,prospects,summary:{at:snapshot.at,leads,sales:sales.size,prospects:prospects.size,documents:book?.docs.length||0,movements:book?.flows.length||0}}
}
export function seal(snapshot,key){
 const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce)
 cipher.setAAD(header)
 const content=Buffer.concat([cipher.update(JSON.stringify(snapshot),'utf8'),cipher.final()])
 return Buffer.concat([header,nonce,cipher.getAuthTag(),content])
}
export function open(bytes,key){
 const n=header.length
 ensure(bytes.subarray(0,n).equals(header),'Format invalide.')
 const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(n,n+12))
 decipher.setAAD(header)
 decipher.setAuthTag(bytes.subarray(n+12,n+28))
 return restore(JSON.parse(Buffer.concat([decipher.update(bytes.subarray(n+28)),decipher.final()]).toString()))
}
async function main(){
 const [, ,mode,path]=process.argv
 ensure(path&&['capture','verify'].includes(mode),'Choisir capture ou verify et un fichier.')
 const secret=process.env.CDB_BACKUP_KEY
 ensure(/^[a-f0-9]{64}$/i.test(secret||''),'Clé de sauvegarde absente.')
 const key=Buffer.from(secret,'hex')
 if(mode==='capture'){
  const dest=join(realpathSync(dirname(resolve(path))),basename(path))
  const root=realpathSync(dirname(fileURLToPath(import.meta.url))+'/..')
  ensure(!dest.startsWith(root+sep),'Conserver la copie hors du dépôt.')
  const siteID=process.env.NETLIFY_SITE_ID,token=process.env.NETLIFY_AUTH_TOKEN
  ensure(siteID&&token,'Configuration Netlify absente.')
  const snapshot=await capture(stores.map(name=>getStore({name,siteID,token,consistency:'strong'})))
  const data=seal(snapshot,key)
  open(data,key)
  writeFileSync(dest,data,{flag:'wx',mode:0o600})
 }
 console.log(JSON.stringify(open(readFileSync(path),key).summary))
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 main().catch(error=>{
  const status=error?.statusCode??error?.status??error?.response?.status
  const code=error?.cause?.code??error?.code
  const detail=error instanceof BackupCheck ? error.message
   : Number.isInteger(status) ? 'Netlify HTTP '+status
   : ['ENOTFOUND','ECONNRESET','ETIMEDOUT','EACCES','EEXIST','ENOSPC','EPERM','ENOENT'].includes(code) ? code
   : error instanceof SyntaxError ? 'Format JSON illisible.'
   : 'Vérifier la connexion, les accès et la clé.'
  console.error('Sauvegarde ou contrôle impossible. '+detail)
  process.exitCode=1
 })
}
