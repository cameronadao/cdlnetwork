// Source interne : legal-notice.html. Un contrôle de chiffres ne certifie pas l'inscription au RNE.
export const seller=Object.freeze({
 ownerConfirmedOn:'2026-12-20',
 name:'Cameron ADAO EI',brand:'CDB Projects',siren:'989337092',siret:'98933709200013',
 address:'30 rue des Prés-Saint-Martin, 91600 Savigny-sur-Orge, France'
})
export function validIdentifier(value,size=9){
 if(typeof value!=='string'||value.length!==size||!/^\d+$/.test(value)||/^0+$/.test(value))return false
 return [...value].reverse().reduce((sum,n,i)=>{
  const v=Number(n)*(i%2?2:1)
  return sum+(v>9?v-9:v)
 },0)%10===0
}
export const penalty='Pénalités de retard exigibles dès le lendemain de l’échéance, sans rappel. Taux annuel de refinancement de la BCE en vigueur au 1er janvier ou au 1er juillet selon le semestre, majoré de 10 points de pourcentage.'
export const recovery='Indemnité forfaitaire pour frais de recouvrement en cas de retard de paiement : 40 €.'
export function legalSettings(raw=process.env.CDB_FINANCE_CONFIG){
 let c={}
 try{const x=JSON.parse(raw||'{}');if(x&&typeof x==='object')c=x}catch{}
 const identity=c.identityVerified===true&&c.siret===seller.siret&&seller.siret.startsWith(seller.siren)&&validIdentifier(seller.siren)&&validIdentifier(seller.siret,14)
 const exempt=c.franchise293B===true
 const noEarlyDiscount=c.noEarlyDiscount===undefined||c.noEarlyDiscount===true
 const checks=[
  ['Vérification administrative de l’établissement',identity],['Franchise en base de TVA',exempt],
  ['Séries et reprise des numéros',c.seriesVerified===true],
  ['Circuit de facturation électronique',c.eInvoicingChecked===true],
  ['Absence d’escompte confirmée',noEarlyDiscount],
  ['Reprise des dossiers validée',c.reconciliationVerified===true],
  ['Émission autorisée',c.enabled===true]
 ]
 const terms={
  payment:'Paiement au comptant selon le devis et le contrat signés.',
  discount:noEarlyDiscount?'Escompte pour paiement anticipé : néant.':'Escompte pour paiement anticipé à confirmer.',
  penalty
 }
 return {noEarlyDiscount,checks,ready:checks.every(([,ok])=>ok),terms,exempt,seller}
}
export function vatNotice(date,en,exempt){
 if(!exempt)return en?'VAT treatment pending confirmation.':'Régime de TVA à confirmer.'
 // Transfert de la TVA au CIBS reporté au 1er janvier 2027 par l’ordonnance n° 2026-671 du 27 juillet 2026.
 return date>='2027-01-01'
  ?'TVA non applicable, article L. 233-3 du Code des impositions sur les biens et services (CIBS), ancien article 293 B du Code général des impôts.'
  :'TVA non applicable, article 293 B du Code général des impôts.'
}
