(() => {
  'use strict';
  const site='https://cdbprojects.com';
  const id=new URLSearchParams(location.hash.slice(1)).get('session_id');
  // Drop the fragment before any other operation. Never store the Stripe ID.
  if(location.hash||location.search) history.replaceState(null,'',location.pathname);
  if(location.origin!==site||!/^cs_live_[A-Za-z0-9]{6,160}$/.test(id??''))return;
  const measurement='G-DE2BFDVDKV';
  const freshConsent=()=>{
    try{
      const cs=document.cookie.split(';').map(x=>x.trim()).filter(v=>v.startsWith('eu-consent='));
      if(cs.length!==1)return false;
      const consent=JSON.parse(decodeURIComponent(cs[0].slice(11)));
      const age=Date.now()-Date.parse(consent.changedAt);
      return consent.version===1&&consent.analytics===true&&typeof consent.changedAt==='string'&&age>=0&&age<183*864e5;
    }catch{return false;}
  };
  if(!freshConsent()||!navigator.locks)return;
  void (async()=>{
    try{
      const res=await fetch('/api/stripe-purchase-verify',{method:'POST',credentials:'same-origin',cache:'no-store',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({session_id:id}),redirect:'error',signal:AbortSignal.timeout(5500)});
      if(!res.ok||!freshConsent())return;
      const data=(await res.json()).purchase, item=data?.items?.[0];
      if(!/^cdb_[a-f0-9]{64}$/.test(data?.transaction_id??'')||data.currency!=='EUR'||
         !Number.isFinite(data.value)||data.value<=0||data.value>6.99||data.items?.length!==1||
         item?.item_id!=='the-bible-explained-a-complete-guide-to-the-66-books'||
         item.price!==data.value||item.quantity!==1)return;
      const key='cdb-purchase:'+data.transaction_id;
      await navigator.locks.request(key, async()=>{
        if(!freshConsent()||localStorage.getItem(key))return;
        const clean=site+'/payment-return.html';
        window.dataLayer=window.dataLayer||[];
        window.gtag=window.gtag||function(){window.dataLayer.push(arguments);};
        gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});
        gtag('js',new Date());
        gtag('config',measurement,{send_page_view:false,allow_google_signals:false,allow_ad_personalization_signals:false,page_location:clean,page_referrer:''});
        const script=document.createElement('script');
        script.async=true;
        script.src='https://www.googletagmanager.com/gtag/js?id='+measurement;
        script.referrerPolicy='no-referrer';
        await new Promise(resolve => {
          const timer=setTimeout(()=>resolve(false),5000);
          script.onload=()=>{clearTimeout(timer);resolve(true)};
          script.onerror=()=>{clearTimeout(timer);resolve(false)};
          document.head.append(script);
        }).then(loaded=>{
          if(!loaded||!freshConsent())return;
          localStorage.setItem(key,'1');
          gtag('event','purchase',{
            send_to:measurement,transaction_id:data.transaction_id,value:data.value,currency:'EUR',
            items:[{item_id:item.item_id,price:item.price,quantity:1}],page_location:clean,page_referrer:''
          });
        });
      });
    }catch{ /* Measurement is optional and cannot interrupt the return page. */ }
  })();
})();
