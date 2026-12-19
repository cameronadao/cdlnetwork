import recurring from '../../../js/recurring.js'
import {ready} from './test-billing.mjs'
export const updateSubscription=recurring.update
export async function stripeSubscription(id,key,now,request=fetch){
 if(!ready(key)||!/^sub_[a-zA-Z0-9]{1,100}$/.test(id))throw Error('Vérifie la clé TEST et la référence sub_ de l’abonnement.')
 let s
 try{
  const result=await request('https://api.stripe.com/v1/subscriptions/'+id,{method:'GET',headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(7000)})
  if(result.ok)s=await result.json()
 }catch{}
 const states={active:'Actif',trialing:'Essai',canceled:'Résilié',incomplete:'Incomplet',incomplete_expired:'Expiré',unpaid:'Impayé',past_due:'En retard',paused:'Suspendu'}
 if(s?.livemode!==false||s.id!==id||!Object.hasOwn(states,s.status))throw Error('Abonnement Stripe TEST non confirmé.')
 const items=s.items?.data||[]
 const periods=items.map(x=>x.current_period_end||s.current_period_end).filter(Number.isSafeInteger)
 return {id,status:states[s.status],checked:now,end:periods.length?Math.min(...periods)*1000:null,cancel:!!s.cancel_at_period_end}
}
