import webpush from 'web-push'
import {hash,get,owner} from './pipeline.mjs'
const prefix='push-device/', keyPath='private/web-push-v1'
async function identity(db){
 let keys=await get(db,keyPath)
 if(!keys){
 await db.setJSON(keyPath,webpush.generateVAPIDKeys(),{onlyIfNew:true})
 keys=await get(db,keyPath)
 }
 return keys
}
function valid(s){
 if(typeof s?.endpoint!=='string'||s.endpoint.length>3000||!/^https:\/\/(([\w-]+\.)*push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com)\//i.test(s.endpoint))return false
 return /^[a-zA-Z0-9_-]{87}$/.test(s.keys?.p256dh)&&/^[a-zA-Z0-9_-]{22}$/.test(s.keys?.auth)
}
async function send(db,key,sub,payload,keys){
 try{
 await webpush.sendNotification(sub,JSON.stringify(payload),{vapidDetails:{subject:'mailto:'+owner,...keys},TTL:3600,urgency:'high',timeout:4500})
 return true
 }catch(e){
 if([404,410].includes(e.statusCode))await db.delete(key)
 else console.warn('Push non remis',Number(e.statusCode)||0)
 return false
 }
}
export async function device(db,a){
 if(a.action==='pushKey')return {publicKey:(await identity(db)).publicKey}
 if(!valid(a.subscription))return null
 const {endpoint,keys:{auth,p256dh}}=a.subscription,key=prefix+hash(endpoint),sub={endpoint,keys:{auth,p256dh}}
 if(a.action==='pushOff'){await db.delete(key);return {active:false}}
 if(a.action==='pushOn'){
 await db.setJSON(key,sub)
 return {active:true}
 }
 const current=await get(db,key)
 if(a.action==='pushStatus')return {active:!!current}
 if(a.action==='pushTest'&&current)return {sent:await send(db,key,current,{test:true},await identity(db))}
 return null
}
export async function alertLead(db,row){
 if(row.stage==='Test'||!['Devis FR','Devis EN','Audit','Partenariat'].includes(row.form))return
 const {blobs}=await db.list({prefix})
 if(!blobs.length)return
 const keys=await identity(db)
 await Promise.allSettled(blobs.map(async({key})=>{
 const sub=await get(db,key)
 if(sub)await send(db,key,sub,{id:row.id,form:row.form},keys)
 }))
}
