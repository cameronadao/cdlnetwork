'use strict';
// Éditeur de notes partagé. Quill est hébergé localement (2.0.3). Le serveur garde
// le texte brut en plus du Delta validé : recherche et import restent compatibles.
(function(root){
 const formatLabels={bold:'Gras',italic:'Italique',underline:'Souligné',strike:'Barré',blockquote:'Citation','code-block':'Bloc de code',code:'Code',link:'Lien',clean:'Effacer la mise en forme'}
 const formats=['bold','italic','underline','strike','blockquote','code-block','code','link','header','list','indent','align','direction','script','font','size','color','background']
 const palette=['#000000','#444444','#666666','#999999','#cccccc','#ffffff','#e60000','#ff9900','#ffff00','#008a00','#0066cc','#9933ff','#facccc','#ffebcc','#ffffcc','#cce8cc','#cce0f5','#ebd6ff','#cdb78c']
 const node=(p,tag,text='',cls='')=>{const el=document.createElement(tag);el.className=cls;el.textContent=text;p.append(el);return el}
 // La sélection native reste prioritaire. Certains moteurs peuvent laisser un caret
 // vide après un double-clic dans un contenteditable ; on rétablit alors le mot sous le pointeur.
 function wordRange(text,index){
  if(!Number.isInteger(index)||index<0||index>text.length)return null
  const words=typeof Intl.Segmenter==='function'
   ?Array.from(new Intl.Segmenter('fr',{granularity:'word'}).segment(text)).filter(s=>s.isWordLike).map(s=>({index:s.index,length:s.segment.length}))
   :Array.from(text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu),m=>({index:m.index,length:m[0].length}))
  return words.find(w=>w.index<=index&&index<w.index+w.length)||words.find(w=>w.index+w.length===index)||null
 }
 function preserveDoubleClick(quill){
  const el=quill.root
  el.addEventListener('dblclick',e=>{
   if(e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||!el.isContentEditable)return
   const x=e.clientX,y=e.clientY
   // Laisser le navigateur terminer le traitement natif avant de vérifier la sélection.
   requestAnimationFrame(()=>{
    if(!el.isConnected||!el.contains(document.activeElement))return
    const sel=getSelection()
    if(!sel||!sel.isCollapsed)return
    const pos=document.caretPositionFromPoint?.(x,y)
    const range=pos?null:document.caretRangeFromPoint?.(x,y)
    const node=pos?.offsetNode||range?.startContainer,offset=pos?.offset??range?.startOffset
    if(!node||node.nodeType!==3||!el.contains(node)||!Number.isInteger(offset))return
    const leaf=root.Quill.find(node)
    if(!leaf)return
    const hit=wordRange(quill.getText(),quill.getIndex(leaf)+offset)
    if(!hit)return
    // Le clic doit tomber sur le texte, et non dans la marge vide de l’éditeur.
    const bounds=quill.getBounds(hit.index,hit.length),box=quill.container.getBoundingClientRect()
    if(!bounds||x<box.left+bounds.left-1||x>box.left+bounds.right+1||y<box.top+bounds.top-1||y>box.top+bounds.bottom+1)return
    quill.setSelection(hit.index,hit.length,'user')
   })
  })
 }
 function editor(parent,initial='',saved=null,max=4000){
  const plain=String(initial??''),shell=node(parent,'div','','noteEditor')
  node(shell,'label','Notes internes','noteEditorLabel')
  const fallback=()=>{
   shell.querySelectorAll(':scope > :not(.noteEditorLabel)').forEach(e=>e.remove())
   const input=node(shell,'textarea');input.setAttribute('aria-label','Notes internes');input.value=plain;input.rows=6;input.maxLength=max
   node(shell,'small','Édition texte simple. La mise en forme est conservée si le texte reste inchangé.')
   return {get value(){return input.value},get rich(){return input.value===plain?saved||null:null}}
  }
  if(typeof root.Quill!=='function')return fallback()
  const toolbar=node(shell,'div','','noteToolbar')
  toolbar.setAttribute('role','toolbar');toolbar.setAttribute('aria-label','Mise en forme des notes')
  const group=()=>node(toolbar,'span','','ql-formats')
  const button=(p,name,value,label=formatLabels[name])=>{
   const b=node(p,'button','','ql-'+name);b.type='button';b.setAttribute('aria-label',label);b.title=label;if(value!==undefined)b.value=value;return b
  }
  const select=(p,name,label,options)=>{
   const sel=node(p,'select','','ql-'+name);sel.setAttribute('aria-label',label);sel.title=label
   for(const [text,value] of options){const o=node(sel,'option',text);o.value=value;if(value==='')o.selected=true}
   return sel
  }
  let g=group()
  select(g,'header','Titres',[['Normal',''],['Titre 1','1'],['Titre 2','2'],['Titre 3','3']])
  select(g,'font','Police',[['Sans sérif',''],['Sérif','serif'],['Monospace','monospace']])
  select(g,'size','Taille du texte',[['Petit','small'],['Normal',''],['Grand','large'],['Très grand','huge']])
  g=group();for(const n of ['bold','italic','underline','strike'])button(g,n)
  button(g,'script','sub','Indice');button(g,'script','super','Exposant')
  g=group()
  select(g,'color','Couleur du texte',[['Automatique',''],...palette.map(x=>[x,x])])
  select(g,'background','Surlignage',[['Aucun',''],...palette.map(x=>[x,x])])
  g=group();button(g,'list','ordered','Liste numérotée');button(g,'list','bullet','Liste à puces');button(g,'list','check','Liste de tâches')
  button(g,'indent','-1','Diminuer le retrait');button(g,'indent','+1','Augmenter le retrait')
  select(g,'align','Alignement',[['À gauche',''],['Centré','center'],['À droite','right'],['Justifié','justify']])
  button(g,'direction','rtl','Sens du texte')
  g=group();for(const n of ['blockquote','code','code-block','link','clean'])button(g,n)
  g=group()
  const undo=node(g,'button','↶','noteUndo'),redo=node(g,'button','↷','noteRedo')
  for(const [b,t] of [[undo,'Annuler'],[redo,'Rétablir']]){b.type='button';b.title=t;b.setAttribute('aria-label',t)}
  const host=node(shell,'div','','noteRich')
  const count=node(shell,'small','','noteCount')
  let quill
  try{
   quill=new root.Quill(host,{theme:'snow',formats,modules:{toolbar,history:{delay:500,maxStack:100,userOnly:true}},placeholder:'Écris tes notes…'})
   // Ne jamais injecter de HTML fourni par les notes. Les données existantes sont du texte
   // ou un Delta sans média. Le texte simple reste disponible si la mise en forme est invalide.
   const valid=Array.isArray(saved)&&saved.every(op=>op&&typeof op.insert==='string')&&saved.map(op=>op.insert).join('')===plain+'\n'
   if(valid)quill.setContents({ops:saved},'silent');else quill.setText(plain+'\n','silent')
   quill.history.clear()
  }catch{return fallback()}
  quill.root.setAttribute('aria-label','Notes internes');quill.root.setAttribute('role','textbox');quill.root.setAttribute('aria-multiline','true')
  preserveDoubleClick(quill)
  // Quill crée des listes déroulantes visuelles ; leur libellé demeure accessible en français.
  for(const sel of toolbar.querySelectorAll('select')){const picker=sel.previousElementSibling;if(picker?.classList.contains('ql-picker')){const trigger=picker.querySelector('.ql-picker-label');if(trigger){trigger.setAttribute('aria-label',sel.getAttribute('aria-label'));trigger.title=sel.title}}}
  undo.onclick=()=>quill.history.undo();redo.onclick=()=>quill.history.redo()
  const value=()=>{const t=quill.getText().slice(0,-1);return t.trim()?t:''}
  const refresh=()=>{const n=value().length;count.textContent=n+' / '+max+' caractères';count.classList.toggle('late',n>max)}
  quill.on('text-change',refresh);refresh()
  return {
   get value(){const text=value();if(text.length>max)throw Error('Notes trop longues ('+max+' caractères maximum).');return text},
   get rich(){if(!value())return null;const ops=quill.getContents().ops;return ops.some(x=>x.attributes&&Object.keys(x.attributes).length)?ops:null}
  }
 }
 root.CDBNotes={editor,wordRange}
})(globalThis)
