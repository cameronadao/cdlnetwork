// Notes riches : texte simple conservé pour la recherche, l'import CSV et les anciens clients.
// Le format facultatif est une liste d'opérations Quill Delta. Aucun HTML ni média accepté.
const bool=new Set(['bold','italic','underline','strike','code','blockquote'])
const values={header:[1,2,3,4,5,6],list:['ordered','bullet','checked','unchecked'],align:['center','right','justify'],direction:['rtl'],script:['sub','super'],font:['serif','monospace'],size:['small','large','huge']}
export function validateNotesRich(ops,plain,max=4000){
 if(ops===null)return null
 if(!Array.isArray(ops)||!ops.length||ops.length>max+1||typeof plain!=='string'||plain.length>max||JSON.stringify(ops).length>300000)throw Error('Mise en forme des notes invalide ou trop longue.')
 let text='',formatted=false
 const clean=[]
 for(const op of ops){
  if(!op||typeof op!=='object'||Array.isArray(op)||Object.keys(op).some(k=>!['insert','attributes'].includes(k))||typeof op.insert!=='string'||!op.insert.length)throw Error('Seul le texte est autorisé dans les notes.')
  text+=op.insert
  if(text.length>max+1)throw Error('Notes trop longues.')
  const attrs={}
  if(op.attributes!==undefined){
   if(!op.attributes||typeof op.attributes!=='object'||Array.isArray(op.attributes))throw Error('Mise en forme invalide.')
   for(const [k,v] of Object.entries(op.attributes)){
    const color=(k==='color'||k==='background')&&typeof v==='string'&&/^#[a-f0-9]{3}(?:[a-f0-9]{3})?$/i.test(v)
    let link=false
    if(k==='link'&&typeof v==='string'&&v.length<=2048&&!/[\s\u0000-\u001f]/.test(v)){
     try{link=['http:','https:','mailto:','tel:'].includes(new URL(v).protocol)}catch{}
    }
    const valid=(bool.has(k)&&v===true)||(Object.hasOwn(values,k)&&values[k].includes(v))||(k==='indent'&&Number.isInteger(v)&&v>=1&&v<=8)||(k==='code-block'&&(v===true||typeof v==='string'&&/^[a-z0-9_-]{1,30}$/i.test(v)))||color||link
    if(!valid)throw Error('Option de mise en forme non autorisée.')
    attrs[k]=v
   }
  }
  if(Object.keys(attrs).length){formatted=true;clean.push({insert:op.insert,attributes:attrs})}else clean.push({insert:op.insert})
 }
 if(text!==plain+'\n')throw Error('Le texte et la mise en forme ne correspondent pas.')
 return formatted?clean:null
}
export function setNotesRich(record,plain,rich,max=4000){
 if(rich!==undefined){const checked=validateNotesRich(rich,plain,max);if(checked)record.notesRich=checked;else delete record.notesRich}
 else if((record.notes||'')!==plain)delete record.notesRich // ancien client : conserver le format seulement pour le texte inchangé
 record.notes=plain
}
export function mergeRichNotes(dst,src,plain,max){
 if(!dst.notesRich&&!src.notesRich)return undefined
 const first=dst.notes||'',second=src.notes||''
 try{
  const a=dst.notesRich?validateNotesRich(dst.notesRich,first,max):null,b=src.notesRich?validateNotesRich(src.notesRich,second,max):null
  const ops=[...(first?(a||[{insert:first+'\n'}]):[]),...(first&&second?[{insert:'— Fusion —\n'}]:[]),...(second?(b||[{insert:second+'\n'}]):[])]
  // La fusion existante plafonne le texte : tronquer les opérations au même endroit.
  let remaining=plain.length+1
  const sliced=[]
  for(const op of ops){if(!remaining)break;const insert=op.insert.slice(0,remaining);remaining-=insert.length;sliced.push({...op,insert})}
  const text=sliced.map(x=>x.insert).join('')
  if(text!==plain+'\n'){
   if(text.slice(0,plain.length)!==plain)return null
   const last=sliced.at(-1);if(last){last.insert=last.insert.slice(0,-1);if(!last.insert)sliced.pop()}
   sliced.push({insert:'\n'})
  }
  return validateNotesRich(sliced,plain,max)
 }catch{return null}
}
