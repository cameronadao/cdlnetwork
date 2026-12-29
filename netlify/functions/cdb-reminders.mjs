import {store,prospectStore,rows,notify} from './_shared/pipeline.mjs'
import {autoPurge} from './_shared/data-management.mjs'
import {prospectReminders} from './_shared/prospect-reminders.mjs'
export default async function(req,context){
 if(context?.deploy?.context!=='production'||context.deploy.published!==true)return
 const db=store()
 for(const row of await rows(db)){
 // Dossiers archivés ou dans la corbeille : aucune notification ni relance automatique.
 if(['Test','Perdu','Terminé'].includes(row.stage)||row.archived||row.deleted)continue
 if(row.form.startsWith('Devis'))await notify(db,row).catch(()=>console.warn('Notification à reprendre'))
 if(row.due&&row.due<=Date.now()){
 try{
 const key='lead/'+row.id,entry=await db.getWithMetadata(key,{type:'json'}),x=entry?.data
 if(!x||x.archived||x.deleted||x.due!==row.due||x.stage!==row.stage)continue
 await notify(db,x,true)
 if(x.cadence?.stage===x.stage){
 const days=(Array.isArray(x.cadence.days)?x.cadence.days:x.stage==='Contrat envoyé'?[2,5]:[3,7,14])[++x.cadence.index]
 x.due=days?x.cadence.start+days*86400000:null
 if(!days)delete x.cadence
 x.revision=(x.revision||0)+1
 await db.setJSON(key,x,{onlyIfMatch:entry.etag})
 }
 }catch{console.warn('Rappel à reprendre')}
 }
 }
 await prospectReminders({db,pdb:prospectStore()}).catch(()=>console.warn('Rappels de prospection à reprendre'))
 // Purge de la corbeille : inactive tant que le propriétaire ne l'a pas activée (dm/settings.autoPurge).
 await autoPurge({db,pdb:prospectStore(),now:Date.now()}).then(v=>{if(v.purged)console.log('Corbeille · '+v.purged+' élément(s) purgé(s)')}).catch(()=>console.warn('Purge de la corbeille à reprendre'))
}
