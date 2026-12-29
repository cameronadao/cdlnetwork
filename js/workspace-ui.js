'use strict';
// CDB Workspace · interactions partagées : gestes tactiles, sélection intelligente, menus contextuels
// et notifications. Ce module ne fait aucune requête réseau : les écrans lui fournissent leurs actions,
// qui passent par les API existantes (et leurs confirmations). Un geste ne fait que révéler des boutons.
// Conventions documentées dans docs/workspace-design-system.md.
(g=>{
 const T={longPress:450,slop:10,swipeStart:12,reveal:.25,action:76}

 // ---------- Logique pure (tests/workspace-ui.test.mjs) ----------
 // Décide, à partir du déplacement, si l'utilisateur fait défiler la liste ou glisse une ligne.
 function intent(dx,dy){
  const ax=Math.abs(dx),ay=Math.abs(dy)
  if(ay>T.slop&&ay>=ax)return 'scroll'
  if(ax>T.swipeStart&&ax>ay)return 'swipe'
  return 'pending'
 }
 // Position finale d'une ligne glissée : ouverte sur la largeur des actions ou refermée. Jamais d'exécution.
 function settle(dx,width,endPanel,startPanel){
  const panel=dx<0?endPanel:startPanel
  if(!panel||!dx)return 0
  return Math.abs(dx)>=Math.min(width*T.reveal,panel*.6)?(dx<0?-panel:panel):0
 }
 const clamp=(dx,endPanel,startPanel)=>Math.max(-endPanel,Math.min(startPanel,dx))
 // Sélection : uniquement les éléments affichés, jamais d'éléments masqués ou non chargés.
 const selection={
  prune(set,visible){const v=new Set(visible);for(const k of [...set])if(!v.has(k))set.delete(k);return set},
  toggle(set,k){set.has(k)?set.delete(k):set.add(k);return set},
  all(set,visible){for(const k of visible)set.add(k);return set},
  // Après une action groupée : on garde les éléments restants (échecs, blocages) pour les traiter ensuite.
  settle(set,result){
   if(!result)return {exit:false,changed:false}
   set.clear();for(const k of result.remaining||[])set.add(k)
   return {exit:!set.size,changed:true}
  }
 }
 const pure={T,intent,settle,clamp,selection}
 if(typeof document==='undefined'){g.CDBUI=pure;return}

 // ---------- Notifications ----------
 const errorish=/impossible|erreur|échec|refus|invalide|introuvable|incorrect|expir|bloqu|vérifie|conflit|modifié entre-temps/i
 function toast(msg,opt={}){
  const box=document.getElementById('notice');if(!box)return
  clearTimeout(box._t);box.replaceChildren()
  if(!msg){box.className='';return}
  if(typeof opt==='string')opt={tone:opt}
  const tone=opt.tone||(errorish.test(msg)?'warn':'info')
  box.className='gToast '+tone
  const text=document.createElement('span');text.textContent=msg;box.append(text)
  if(opt.undo){
   const u=document.createElement('button');u.type='button';u.className='gUndo';u.textContent='Annuler';box.append(u)
   u.onclick=async()=>{u.disabled=true;try{await opt.undo()}catch(e){toast(e.message,'error')}}
  }
  const x=document.createElement('button');x.type='button';x.className='gClose';x.textContent='×';x.setAttribute('aria-label','Fermer la notification');x.onclick=()=>toast('');box.append(x)
  if(tone!=='error')box._t=setTimeout(()=>toast(''),Math.min(12000,(opt.undo?7000:4000)+msg.length*45))
 }
 const guard=async fn=>{try{return await fn()}catch(e){toast(e.message,'error')}}

 // ---------- Menu contextuel (desktop : à côté de l'élément ; mobile : feuille d'actions) ----------
 let menuEl=null,menuBack=null,menuReturn=null
 function closeMenu(){if(!menuEl)return;menuEl.remove();menuBack.remove();menuEl=menuBack=null;menuReturn?.focus?.({preventScroll:true});menuReturn=null}
 function menu(items,at,title){
  closeMenu();items=items.filter(Boolean);if(!items.length)return
  const sheet=matchMedia('(max-width:750px)').matches
  menuReturn=document.activeElement
  menuBack=document.createElement('div');menuBack.className='gBack'+(sheet?' gDim':'');menuBack.onclick=closeMenu
  menuEl=document.createElement('div');menuEl.className='gMenu'+(sheet?' gSheet':'');menuEl.setAttribute('role','menu');menuEl.setAttribute('aria-label',title||'Actions')
  if(sheet&&title){const h=document.createElement('p');h.className='gMenuTitle';h.textContent=title;menuEl.append(h)}
  for(const [label,fn,tone] of items){
   const b=document.createElement('button');b.type='button';b.setAttribute('role','menuitem');b.className=tone==='trash'||tone==='danger'?'danger':'';b.textContent=label
   b.onclick=()=>{closeMenu();guard(fn)};menuEl.append(b)
  }
  if(sheet){const c=document.createElement('button');c.type='button';c.className='gCancel';c.textContent='Annuler';c.onclick=closeMenu;menuEl.append(c)}
  menuEl.onkeydown=e=>{
   const list=[...menuEl.querySelectorAll('button')],i=list.indexOf(document.activeElement)
   if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();list[(i+(e.key==='ArrowDown'?1:-1)+list.length)%list.length].focus()}
   if(e.key==='Tab')closeMenu()
  }
  document.body.append(menuBack,menuEl)
  if(!sheet){
   const r=menuEl.getBoundingClientRect(),vw=innerWidth,vh=innerHeight
   let x=at.x,y=at.y
   if(x+r.width>vw-8)x=Math.max(8,vw-r.width-8)
   if(y+r.height>vh-8)y=Math.max(8,at.y-r.height)
   menuEl.style.left=x+'px';menuEl.style.top=y+'px'
  }
  menuEl.querySelector('button').focus({preventScroll:true})
 }

 // ---------- Listes : appui, swipe, appui long, sélection, clic droit ----------
 let openRow=null,activeList=null
 // Une même sélection peut être reprise par une liste reconstruite : la dernière affichée la présente.
 const owners=new WeakMap()
 function closeRow(){
  if(!openRow)return
  const f=openRow.querySelector('.gFace');if(f)f.style.transform=''
  openRow.classList.remove('gOpen','gToEnd','gToStart');openRow=null
 }
 const current=()=>{const c=activeList&&(owners.get(activeList.sel)||activeList);return c&&c.root.isConnected?c:null}
 const isField=t=>t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
   if(menuEl){closeMenu();e.preventDefault();return}
   if(openRow){closeRow();return}
   const cur=current();if(cur?.selecting&&!document.querySelector('dialog[open]')){cur.exit();e.preventDefault()}
  }
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='a'&&current()?.selecting&&!isField(e.target)&&!document.querySelector('dialog[open]')){e.preventDefault();current().selectAll()}
 })
 document.addEventListener('pointerdown',e=>{if(openRow&&!openRow.contains(e.target))closeRow()},true)
 addEventListener('resize',closeMenu)

 // o : {root, bar, label, selection:Set, open(key), actions(key)→{menu,end,start}, bulk(keys,ui)}
 // end = actions révélées en glissant vers la gauche (gestion), start = vers la droite (actions rapides).
 function list(o){
  const set=o.selection||new Set(),root=o.root
  // Le mode sélection est actif tant qu'au moins un élément est sélectionné.
  const c={root,sel:set,visible:[],get selecting(){return set.size>0}}
  owners.set(set,c)
  root.classList.add('gList')
  const acts=key=>(o.actions&&o.actions(key))||{}
  c.row=(parent,key,label)=>{
   const row=document.createElement('div');row.className='gRow';row.dataset.gkey=key
   const face=document.createElement('div');face.className='gFace'
   const check=document.createElement('span');check.className='gCheck';check.setAttribute('aria-hidden','true')
   const body=document.createElement('button');body.type='button';body.className='gBody'
   face.append(check,body)
   if(o.actions){const m=document.createElement('button');m.type='button';m.className='gMore';m.textContent='⋯';m.title='Actions';m.setAttribute('aria-label','Actions · '+label);face.append(m)}
   row.append(face);parent.append(row);c.visible.push(key);paintRow(row)
   return body
  }
  const paintRow=row=>{
   const on=set.has(row.dataset.gkey);row.classList.toggle('gSel',on)
   const b=row.querySelector('.gBody');if(c.selecting)b.setAttribute('aria-pressed',on);else b.removeAttribute('aria-pressed')
  }
  // À appeler avant de reconstruire les lignes, puis done() après.
  c.reset=()=>{c.visible=[]}
  c.done=()=>{selection.prune(set,c.visible);paint()}
  c.refresh=()=>paint()
  function paint(){
   root.classList.toggle('gSelecting',c.selecting)
   document.body.classList.toggle('gSelectMode',!!document.querySelector('.gList.gSelecting'))
   root.querySelectorAll('.gRow').forEach(paintRow)
   drawBar()
  }
  function drawBar(){
   const bar=o.bar;if(!bar)return
   bar.replaceChildren();bar.classList.add('gBar');bar.hidden=!c.selecting
   if(!c.selecting)return
   const count=document.createElement('strong');count.className='gCount';count.textContent=set.size+' sélectionné'+(set.size>1?'s':'');count.setAttribute('aria-live','polite');bar.append(count)
   const btn=(label,fn,tone)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.className=tone==='trash'?'trash':tone==='primary'?'':'alt';b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){toast(e.message,'error')}finally{b.disabled=false}};bar.append(b);return b}
   const allShown=c.visible.length>0&&c.visible.every(k=>set.has(k))
   btn(allShown?'Tout désélectionner':'Tout sélectionner ('+c.visible.length+')',()=>allShown?c.exit():c.selectAll())
   if(o.bulk)o.bulk([...set],{el:bar,button:(label,fn,tone)=>btn(label,async()=>{const r=await fn([...set]);if(selection.settle(set,r).changed){const cur=owners.get(set);(cur&&cur.root.isConnected?cur:c).refresh()}},tone)})
   btn('Annuler',()=>c.exit())
  }
  c.enter=key=>{closeRow();closeMenu();set.add(key);activeList=c;paint()}
  c.exit=()=>{set.clear();paint()}
  c.toggle=key=>{selection.toggle(set,key);if(!set.size)c.exit();else paint()}
  c.selectAll=()=>{selection.all(set,c.visible);paint()}
  c.menuFor=key=>{
   const m=[...(acts(key).menu||[])]
   if(o.bulk)m.push(set.has(key)&&c.selecting?['Désélectionner',()=>c.toggle(key)]:['Sélectionner',()=>c.enter(key)])
   return m
  }

  // Gestes (délégation d'événements : un seul jeu d'écouteurs par liste)
  let st=null,mute=0,lastTouch=0
  const rowOf=t=>t.closest?.('.gRow')
  function panels(row,key){
   row.querySelectorAll('.gActs').forEach(x=>x.remove())
   const a=acts(key),make=(items,side)=>{
    const box=document.createElement('div');box.className='gActs '+side
    for(const [label,fn,tone] of items||[]){const b=document.createElement('button');b.type='button';b.className=tone==='trash'?'danger':tone==='primary'?'primary':'';b.textContent=label;b.onclick=e=>{e.stopPropagation();closeRow();guard(fn)};box.append(b)}
    row.prepend(box);return (items||[]).length*T.action
   }
   return {end:make(a.end,'gEnd'),start:make(a.start,'gStart')}
  }
  root.addEventListener('pointerdown',e=>{
   const row=rowOf(e.target);if(!row||!root.contains(row)||e.button!==0||e.target.closest('.gMore,.gActs,.prQuickLinks'))return
   if(e.pointerType!=='mouse')lastTouch=Date.now()
   const face=row.querySelector('.gFace'),base=openRow===row?parseFloat(face.style.transform.slice(11))||0:0
   st={row,face,key:row.dataset.gkey,x:e.clientX,y:e.clientY,id:e.pointerId,type:e.pointerType,mode:'pending',base,w:row.offsetWidth}
   if(e.pointerType!=='mouse'&&(o.bulk||o.actions))st.timer=setTimeout(()=>{
    if(!st||st.mode!=='pending')return
    st.mode='long';mute=Date.now()+700
    if(o.bulk){if(!c.selecting)c.enter(st.key);else if(!set.has(st.key))c.toggle(st.key)}
    else menu(c.menuFor(st.key),{x:st.x,y:st.y},o.label)
    if(navigator.userActivation?.hasBeenActive)try{navigator.vibrate?.(8)}catch{}
   },T.longPress)
  })
  root.addEventListener('pointermove',e=>{
   if(!st||e.pointerId!==st.id)return
   const dx=e.clientX-st.x,dy=e.clientY-st.y
   if(st.mode==='pending'){
    const i=intent(dx,dy)
    if(i==='scroll'){clearTimeout(st.timer);st=null;return}
    if(Math.hypot(dx,dy)>T.slop)clearTimeout(st.timer)
    if(i!=='swipe')return
    if(c.selecting||st.type==='mouse'||!o.actions){st=null;return}
    if(openRow&&openRow!==st.row)closeRow()
    st.mode='swipe';Object.assign(st,panels(st.row,st.key))
    if(!st.end&&!st.start){st=null;return}
    st.row.classList.add('gDrag');try{st.face.setPointerCapture(e.pointerId)}catch{}
   }
   if(st.mode==='swipe'){
    const x=clamp(st.base+dx,st.end,st.start)
    st.row.classList.toggle('gToEnd',x<0);st.row.classList.toggle('gToStart',x>0)
    st.face.style.transform='translateX('+x+'px)'
   }
  })
  const finish=e=>{
   if(!st||e.pointerId!==st.id)return
   clearTimeout(st.timer)
   if(st.mode==='long')mute=Date.now()+350
   if(st.mode==='swipe'){
    const pos=e.type==='pointercancel'?0:settle(st.base+e.clientX-st.x,st.w,st.end,st.start)
    st.row.classList.remove('gDrag');st.face.style.transform=pos?'translateX('+pos+'px)':''
    if(pos){openRow=st.row;st.row.classList.add('gOpen');st.row.querySelector(pos<0?'.gEnd button':'.gStart button')?.focus({preventScroll:true})}
    else{st.row.classList.remove('gOpen','gToEnd','gToStart');if(openRow===st.row)openRow=null}
    mute=Date.now()+350
   }
   st=null
  }
  root.addEventListener('pointerup',finish);root.addEventListener('pointercancel',finish)
  root.addEventListener('click',e=>{
   const row=rowOf(e.target);if(!row||!root.contains(row)||e.target.closest('.gActs,.prQuickLinks'))return
   if(Date.now()<mute){e.preventDefault();e.stopPropagation();return}
   const key=row.dataset.gkey
   if(e.target.closest('.gMore')){const r=e.target.getBoundingClientRect();menu(c.menuFor(key),{x:r.right-4,y:r.bottom+4},o.label);return}
   if(!e.target.closest('.gBody'))return
   if(openRow===row){closeRow();return}
   if(c.selecting){if(o.bulk)c.toggle(key);return}
   o.open?.(key)
  },true)
  root.addEventListener('contextmenu',e=>{
   const row=rowOf(e.target);if(!row||!root.contains(row)||!o.actions||e.target.closest('.prQuickLinks'))return
   e.preventDefault()
   if(Date.now()-lastTouch<1200)return // appui long tactile : géré par la sélection
   const r=row.getBoundingClientRect()
   menu(c.menuFor(row.dataset.gkey),e.clientX||e.clientY?{x:e.clientX,y:e.clientY}:{x:r.left+16,y:r.bottom},o.label)
  })
  root.addEventListener('dragstart',e=>{if(rowOf(e.target))e.preventDefault()})
  if(c.selecting)activeList=c
  return c
 }
 // Changement d'onglet : aucune ligne ouverte, aucun menu, aucune sélection conservée.
 function leave(){closeRow();closeMenu();if(activeList){activeList.sel.clear();activeList=null}document.body.classList.remove('gSelectMode')}

 g.CDBUI={...pure,toast,menu,closeMenu,list,leave,guard}
})(globalThis)
