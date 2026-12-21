import {seller,legalSettings,vatNotice,recovery,validIdentifier} from './finance-legal.mjs'
const xml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const amount=n=>(n/100).toFixed(2)
const money=(key,n)=>'<cbc:'+key+' currencyID="EUR">'+amount(n)+'</cbc:'+key+'>'
function party(role,name,id,endpoint,street,zip,city){
 return `<cac:Accounting${role}Party><cac:Party>
<cbc:EndpointID schemeID="0225">${endpoint}</cbc:EndpointID>
<cac:PostalAddress><cbc:StreetName>${xml(street)}</cbc:StreetName><cbc:CityName>${xml(city)}</cbc:CityName><cbc:PostalZone>${zip}</cbc:PostalZone><cac:Country><cbc:IdentificationCode>FR</cbc:IdentificationCode></cac:Country></cac:PostalAddress>
${role==='Supplier'?'<cac:PartyTaxScheme><cbc:CompanyID>'+id+'</cbc:CompanyID><cac:TaxScheme><cbc:ID>TAX</cbc:ID></cac:TaxScheme></cac:PartyTaxScheme>':''}
<cac:PartyLegalEntity><cbc:RegistrationName>${xml(name)}</cbc:RegistrationName><cbc:CompanyID schemeID="0002">${id}</cbc:CompanyID></cac:PartyLegalEntity>
</cac:Party></cac:Accounting${role}Party>`
}
export function ubl(book,d,{endpoint,street,zip,city}){
 const j=book.jobs[d.job],credit=d.kind==='credit',balance=d.kind==='balance'
 const parent=book.docs.find(x=>x.ref===d.parent&&x.job===d.job)
 if(!d.ref||!d.hash||!['advance','balance','full','credit'].includes(d.kind)||j.customerType!=='Pro'||!validIdentifier(j.siren)||j.siren===seller.siren||
 ![endpoint,street,city,zip].every(x=>typeof x==='string'&&x.trim()===x&&x&&x.length<=180&&!/[\x00-\x1f]/.test(x))||
 !/^\d{5}$/.test(zip)||!/^\d{9}(?:\d{5})?(?:_[a-zA-Z0-9._-]{1,60})?$/.test(endpoint)||!endpoint.startsWith(j.siren)||
 ((credit||balance)&&!parent?.ref)||!Number.isSafeInteger(d.cents)||d.cents<=0)throw Error('profile')
 const total=balance?j.total:d.cents,prepaid=total-d.cents
 if(balance&&(parent.cents!==prepaid||parent.kind!=='advance'))throw Error('advance')
 const {terms}=legalSettings(),notice=vatNotice(d.date,false,true)
 const type=credit?'CreditNote':'Invoice',qty=credit?'Credited':'Invoiced'
 const title=({advance:'Acompte 50 %',balance:'Facture finale',full:'Prestation',credit:'Avoir'})[d.kind]
 const note=[notice,j.quote,j.contract,credit?d.reason:terms.payment].join(' · ')
 return `<?xml version="1.0" encoding="UTF-8"?>
<${type} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${type}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
<cbc:CustomizationID>urn:cen.eu:en16931:2017</cbc:CustomizationID>
<cbc:ProfileID>${balance?'S4':'S1'}</cbc:ProfileID>
<cbc:ID>${xml(d.ref)}</cbc:ID><cbc:IssueDate>${d.date}</cbc:IssueDate>
${credit?'':'<cbc:DueDate>'+d.dueDate+'</cbc:DueDate>'}
<cbc:${type}TypeCode>${credit?381:d.kind==='advance'?386:380}</cbc:${type}TypeCode>
<cbc:Note>#PMT#${xml(recovery)}</cbc:Note>
<cbc:Note>#PMD#${xml(terms.penalty)}</cbc:Note>
<cbc:Note>#AAB#${xml(terms.discount)}</cbc:Note>
<cbc:Note>${xml(note)}</cbc:Note><cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>
<cbc:BuyerReference>${xml(j.quote)}</cbc:BuyerReference>
${j.order?'<cac:OrderReference><cbc:ID>'+xml(j.order)+'</cbc:ID></cac:OrderReference>':''}
${parent?'<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>'+xml(parent.ref)+'</cbc:ID><cbc:IssueDate>'+parent.date+'</cbc:IssueDate></cac:InvoiceDocumentReference></cac:BillingReference>':''}
${party('Supplier',seller.name,seller.siren,seller.siren,'30 rue des Prés-Saint-Martin','91600','Savigny-sur-Orge')}
${party('Customer',j.client,j.siren,endpoint,street,zip,city)}
<cac:TaxTotal>${money('TaxAmount',0)}<cac:TaxSubtotal>${money('TaxableAmount',total)}${money('TaxAmount',0)}<cac:TaxCategory><cbc:ID>E</cbc:ID><cbc:Percent>0</cbc:Percent><cbc:TaxExemptionReason>${xml(notice)}</cbc:TaxExemptionReason><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>
<cac:LegalMonetaryTotal>${money('LineExtensionAmount',total)}${money('TaxExclusiveAmount',total)}${money('TaxInclusiveAmount',total)}${prepaid?money('PrepaidAmount',prepaid):''}${money('PayableAmount',d.cents)}</cac:LegalMonetaryTotal>
<cac:${type}Line><cbc:ID>1</cbc:ID><cbc:${qty}Quantity unitCode="C62">1</cbc:${qty}Quantity>${money('LineExtensionAmount',total)}
<cac:Item><cbc:Name>${xml(title+' · '+j.service)}</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>E</cbc:ID><cbc:Percent>0</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:ClassifiedTaxCategory></cac:Item>
<cac:Price>${money('PriceAmount',total)}</cac:Price></cac:${type}Line></${type}>`
}
