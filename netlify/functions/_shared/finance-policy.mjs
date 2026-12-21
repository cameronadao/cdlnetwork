export const sum=(rows,f)=>rows.reduce((n,x)=>n+f(x),0)
export function schedule(d){
 if(!Number.isSafeInteger(d.net)||d.net<2||![50,100].includes(d.deposit)||d.advance!==Math.round(d.net*d.deposit/100)||d.balance!==d.net-d.advance)throw Error('Paiement à la signature de 100 % ou 50 % puis solde à la finalisation uniquement.')
 return d.deposit===50?[d.advance,d.balance]:[d.net]
}
export function rights(book,id){
 const job=book.jobs[id]
 if(!job?.proof)return {start:false,deliver:false}
 const docs=book.docs.filter(d=>d.job===id&&d.ref)
 const flows=book.flows.filter(t=>t.job===id)
 const paid=sum(flows,t=>t.type==='confirmed'?t.cents:t.type==='refund'?-t.cents:0)
 const blocked=docs.some(d=>d.kind==='credit'||book.flags[d.ref]?.dispute)||flows.some(t=>t.type==='dispute'&&!flows.some(u=>u.type==='resolved'&&u.parent===t.id))
 const start=!blocked&&paid>=job.parts[0]
 return {start,deliver:start&&paid===job.total&&!!job.finished,paid}
}
export function gate(r,a,access){
 const delivery=(a.action==='save'&&a.stage==='Terminé'&&r.stage!=='Terminé')||
 (a.action==='project'&&(a.project==='Livré'||a.tasks?.some(t=>t.state==='Livré')))
 const start=a.action==='project'&&(['En production','En validation','Corrections'].includes(a.project)||a.plan==='Actif'||a.tasks?.some(t=>!['Prévu','Annulé'].includes(t.state)))||a.action==='subscription'&&(a.plan==='Actif'||a.advance)
 if(delivery&&!access.deliver)throw Error('Livraison bloquée. Finalisation et encaissement intégral requis.')
 if(start&&!access.start)throw Error('Démarrage bloqué. Devis et contrat signés et premier règlement encaissé requis.')
}
