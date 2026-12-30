(()=>{
  const $=id=>document.getElementById(id); if(!$('portal-month'))return;
  const fr=document.documentElement.lang.startsWith('fr'), t=(a,b)=>fr?a:b;
  const money=n=>new Intl.NumberFormat(fr?'fr-FR':'en-GB',{style:'currency',currency:'EUR'}).format(n/100);
  const today=new Date().toISOString().slice(0,7); $('portal-month').value=today;
  const statusText={pending:t('En attente','Pending'),validated:t('Validée','Approved'),paid:t('Versée','Paid'),review_required:t('À vérifier','Under review'),rejected:t('Rejetée','Rejected')};
  let token='',realMode=null,requestId=0;
  const api='/api/cdb-partner-dashboard';
  function demo(month){
    const count=month===today?12:month<today?4:0; const rate=count>=10?30:count?20:0;
    const sales=Array.from({length:count},(_,i)=>({sold_at:`${month}-${String(i+1).padStart(2,'0')}T12:00:00Z`,status:i<2?'paid':'validated',commission_rate:rate,commission_cents:rate*15})).reverse();
    if(count) sales.unshift({sold_at:month+'-20T12:00:00Z',status:'pending',commission_rate:null,commission_cents:null});
    return {summary:{validated:count,rate,pending:count?1:0,review:0,approvedCents:Math.max(0,count-2)*rate*15,paidCents:Math.min(count,2)*rate*15},sales,offers:[{product:t('Exemple : guide entrepreneurial','Example: business guide'),locale:fr?'fr':'en'}]};
  }
  function render(d){
    const s=d.summary; for(const key of ['validated','rate','approvedCents','paidCents']) $('metric-'+key).textContent=key.endsWith('Cents')?money(s[key]):key==='rate'?s[key]+'%':s[key];
    const next=s.validated<10?10:30; $('portal-tier').textContent=s.validated>=30?'Premium Partner':s.validated>=10?'Advanced Partner':s.validated?'Partner':t('Pas encore de niveau','No tier yet');
    $('portal-progress').max=next;$('portal-progress').value=Math.min(s.validated,next);
    $('portal-next').textContent=s.validated>=30?t('Niveau maximum atteint','Highest tier reached'):t(`${next-s.validated} ventes validées avant le niveau suivant`,`${next-s.validated} validated sales to the next tier`);
    $('portal-pending').textContent=t(`${s.pending} en attente`,`${s.pending} pending`);$('portal-review').textContent=t(`${s.review} à vérifier`,`${s.review} under review`);
    const body=$('portal-sales');body.replaceChildren();
    for(const row of d.sales){const tr=document.createElement('tr');for(const v of [new Date(row.sold_at).toLocaleDateString(fr?'fr-FR':'en-GB',{timeZone:'UTC'}),statusText[row.status]||'—',row.commission_rate==null?'—':row.commission_rate+'%',row.commission_cents==null?'—':money(row.commission_cents)]){const td=document.createElement('td');td.textContent=v;tr.append(td)}body.append(tr)}
    if(!d.sales.length){const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=4;td.textContent=t('Aucune vente pour ce mois.','No sales for this month.');tr.append(td);body.append(tr)}
    const offers=$('portal-offers');offers.replaceChildren();
    for(const offer of d.offers){const box=document.createElement('article');box.className='eco-tile';const h=document.createElement('h3');h.textContent=offer.product+' · '+offer.locale.toUpperCase();box.append(h);const p=document.createElement('p');p.className='eco-offer-link';p.textContent=offer.link?new URL(offer.link,location.origin).href:t('Lien fictif — indisponible','Example link — unavailable');box.append(p);
      if(offer.link){const button=document.createElement('button');button.type='button';button.className='eco-button';button.textContent=t('Copier le lien','Copy link');button.onclick=async()=>{try{await navigator.clipboard.writeText(p.textContent);button.textContent=t('Lien copié','Link copied')}catch{button.textContent=t('Vous pouvez copier le lien manuellement','Copy the link manually')}};box.append(button)}offers.append(box)}
    if(!d.offers.length){const p=document.createElement('p');p.textContent=t('Aucun produit éligible disponible.','No eligible products available.');offers.append(p)}
  }
  function showDemo(){token='';realMode=null;requestId++;$('portal-logout').hidden=true;$('portal-mode').textContent=t('Démonstration — données fictives. Aucun gain ni compte réel.','Demo — fictional data. No actual earnings or account.');render(demo($('portal-month').value||today));}
  async function load(){const id=++requestId;const month=$('portal-month').value||today;if(!token){render(demo(month));return}try{const r=await fetch(api+'?month='+encodeURIComponent(month),{headers:{authorization:'Bearer '+token},cache:'no-store'});if(id!==requestId)return;if(!r.ok)throw Error();const d=await r.json();if(id!==requestId)return;realMode=d.mode;$('portal-mode').textContent=d.mode==='test'?t('Mode test — aucune commission payable','Test mode — no payable commissions'):t('Compte partenaire — seules les commissions approuvées sont affichées.','Partner account — approved commissions only.');render(d);$('portal-logout').hidden=false;}catch{if(id===requestId){showDemo();$('portal-auth-status').textContent=t('Session indisponible. Reconnectez-vous.','Session unavailable. Sign in again.')}}}
  $('portal-month').addEventListener('change',load);$('portal-logout').addEventListener('click',showDemo);showDemo();
  fetch(api+'?action=status',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>{if(d?.enabled)$('portal-auth').hidden=false}).catch(()=>{});
  async function auth(action,body){const r=await fetch(api+'?action='+action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),cache:'no-store'});if(!r.ok)throw Error();return r.json()}
  $('portal-login').addEventListener('submit',async e=>{e.preventDefault();const button=e.submitter;button.disabled=true;try{await auth('send',{email:$('portal-email').value});$('portal-auth-status').textContent=t('Si votre compte est éligible, vous recevrez un code.','If your account is eligible, you will receive a code.')}catch{$('portal-auth-status').textContent=t('Connexion momentanément indisponible.','Sign-in temporarily unavailable.')}finally{button.disabled=false}});
  $('portal-verify').addEventListener('click',async()=>{const button=$('portal-verify');if(!$('portal-email').reportValidity()||!/^\d{6}$/.test($('portal-code').value)){ $('portal-auth-status').textContent=t('Saisissez un code à six chiffres.','Enter a six-digit code.');return }button.disabled=true;try{const d=await auth('verify',{email:$('portal-email').value,code:$('portal-code').value});token=d.access_token;$('portal-code').value='';$('portal-auth-status').textContent='';await load()}catch{$('portal-auth-status').textContent=t('Code invalide, expiré ou compte non autorisé.','Invalid or expired code, or unauthorised account.')}finally{button.disabled=false}});
})();
