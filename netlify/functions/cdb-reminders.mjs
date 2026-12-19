import {store,rows,notify} from './_shared/pipeline.mjs'
export default async function(req,context){
 if(context?.deploy?.context!=='production'||context.deploy.published!==true)return
 const db=store()
 for(const row of await rows(db)){
 if(['Test','Perdu','Terminé'].includes(row.stage))continue
 if(row.form.startsWith('Devis'))await notify(db,row).catch(()=>console.warn('Notification à reprendre'))
 if(row.due&&row.due<=Date.now())await notify(db,row,true).catch(()=>console.warn('Rappel à reprendre'))
 }
}
