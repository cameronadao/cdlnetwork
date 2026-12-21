;(async()=>{
 const root=document.createElement('main')
 document.getElementById('finance').after(root)
 root.innerHTML=`<strong>Simuler une prestation</strong>
 <p>Exemples calculés par le CRM. Aucun envoi à SUPER PDP ni mouvement bancaire.</p>
 <section><label>Prestation<br><select id="service"></select></label><label>Étape du dossier<br><select id="step"></select></label></section>
 <p aria-live="polite" id="delivery"></p>
 <table><thead><tr><th>Document</th><th>Référence</th><th>Document lié</th><th>Montant</th></tr></thead><tbody></tbody></table>
 <p id="totals"></p><button id="next">Étape suivante</button>`
 const $=s=>root.querySelector(s)
 const euro=n=>(n/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})
 const data=await fetch('/cases.json').then(r=>r.json())
 const service=$('#service'),step=$('#step')
 for(const d of data)service.add(new Option(d.service+' · '+(d.deposit===50?'50/50':'100 %')+' · '+euro(d.net)))
 function display(){
  const stages=data[service.selectedIndex].steps
  const s=stages[step.selectedIndex]
  $('#delivery').textContent=(s.start?'Démarrage autorisé':'Démarrage bloqué')+' · '+(s.deliver?'Livraison autorisée':'Livraison bloquée')
  $('tbody').replaceChildren()
  let billed=0
  for(const d of s.docs){
   const row=$('tbody').insertRow(),amount=d.kind==='Avoir'?-d.cents:d.cents
   billed+=amount
   for(const v of [d.kind,d.ref,d.parent||'—',euro(amount)])row.insertCell().textContent=v
  }
  $('#totals').textContent='Facturé net '+euro(billed)+' · Encaissé '+euro(s.paid)+' · '+(billed<s.paid?'À rembourser '+euro(s.paid-billed):'Exigible '+euro(billed-s.paid))
  $('#next').textContent=step.selectedIndex===stages.length-1?'Recommencer':'Étape suivante'
 }
 service.onchange=()=>{
  step.replaceChildren(...data[service.selectedIndex].steps.map(s=>new Option(s.label)))
  display()
 }
 step.onchange=display
 $('#next').onclick=()=>{step.selectedIndex=(step.selectedIndex+1)%step.length;display()}
 service.onchange()
})()
