import {store,rows,notify} from './_shared/pipeline.mjs'
export default async function(req,context){
 if(context?.deploy?.context!=='production'||context.deploy.published!==true)return
 const db=store()
 for(const row of await rows(db)){
 if(['Test','Perdu','Terminé'].includes(row.stage))continue
 if(row.form.startsWith('Devis'))await notify(db,row).catch(()=>console.warn('Notification à reprendre'))
 if(row.due&&row.due<=Date.now()){
 try{
 const key='lead/'+row.id,entry=await db.getWithMetadata(key,{type:'json'}),x=entry?.data
 if(!x||x.due!==row.due||x.stage!==row.stage)continue
 await notify(db,x,true)
 if(x.cadence?.stage===x.stage){
 const days=[3,7,14][++x.cadence.index]
 x.due=days?x.cadence.start+days*86400000:null
 if(!days)delete x.cadence
 x.revision=(x.revision||0)+1
 await db.setJSON(key,x,{onlyIfMatch:entry.etag})
 }
 }catch{console.warn('Rappel à reprendre')}
 }
 }
}
