self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('push',event=>{
 let p={}
 try{p=event.data.json()}catch{}
 const id=/^[a-f0-9]{64}$/.test(p.id)?p.id:''
 const type={'Devis FR':'Devis en français','Devis EN':'Devis en anglais',Audit:'Audit digital',Partenariat:'Partenariat'}[p.form]||'Demande Fillout'
 event.waitUntil(self.registration.showNotification(p.test?'CDB · Test réussi':'CDB · Nouveau prospect',{
 body:p.test?'Les notifications sont actives sur cet appareil.':type+' · Toucher pour consulter la fiche.',
 icon:'/assets/images/logo.png',tag:id||'cdb-test',data:{id}
 }))
})
self.addEventListener('notificationclick',event=>{
 event.notification.close()
 const id=event.notification.data?.id
 event.waitUntil(self.clients.openWindow('/workspace'+(/^[a-f0-9]{64}$/.test(id)?'#'+id:'')))
})
