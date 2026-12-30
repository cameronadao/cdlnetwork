import { getMode, db, eq, codePattern, tierRate, json } from './_shared/cdb-partners.mjs';

export function monthBounds(month) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month||'')) return null;
  const start = new Date(month+'-01T00:00:00.000Z');
  const end = new Date(start); end.setUTCMonth(end.getUTCMonth()+1);
  return [start.toISOString(),end.toISOString()];
}
export function summarize(rows) {
  const validated=rows.filter(s=>['validated','paid'].includes(s.status));
  const total=(list)=>list.reduce((sum,s)=>sum+(Number.isSafeInteger(s.commission_cents)?s.commission_cents:0),0);
  return {validated:validated.length,pending:rows.filter(s=>s.status==='pending').length,
    review:rows.filter(s=>s.status==='review_required').length,rate:tierRate(validated.length),
    approvedCents:total(validated.filter(s=>s.status==='validated')),paidCents:total(validated.filter(s=>s.status==='paid'))};
}
function authConfig(env) {
  const mode=getMode(env),root=env.SUPABASE_URL,key=env.SUPABASE_PARTNER_PUBLISHABLE_KEY;
  if (env.CDB_PARTNERS_PORTAL_ENABLED!=='true'||!mode||!root||!key) return null;
  try { const u=new URL(root); if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash) return null; } catch { return null; }
  return {mode,root:root.replace(/\/$/,''),key};
}
export function makeHandler({env=process.env,fetcher=fetch,database=db}={}) {
  return async request=>{
    const cfg=authConfig(env);
    if (!cfg) return json({error:'Portal not available'},503);
    const url=new URL(request.url);
    const action=url.searchParams.get('action')||'dashboard';
    const auth=(method,path,body,token)=>fetcher(cfg.root+'/auth/v1/'+path,{method,headers:{apikey:cfg.key,'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
    try {
      if(action==='status'&&request.method==='GET') return json({enabled:true,mode:cfg.mode});
      if (['send','verify'].includes(action)) {
        if(request.method!=='POST') return json({error:'Method not allowed'},405);
        if(!request.headers.get('content-type')?.startsWith('application/json')) return json({error:'Invalid request'},400);
        const body=await request.json();
        const email=String(body?.email||'').trim().toLowerCase();
        if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({error:'Invalid email'},400);
        // No public signup. Supabase enforces OTP email rate limits and expiry.
        if(action==='send') {
          const partners=await database('cdb_partners?contact_email=eq.'+eq(email)+'&status=eq.active&auth_user_id=not.is.null&select=id&limit=1');
          if(partners?.length) await auth('POST','otp',{email,create_user:false});
          return json({message:'If eligible, an authentication code will be sent.'});
        }
        const token=String(body?.code||'');
        if(!/^\d{6}$/.test(token)) return json({error:'Invalid code'},400);
        const response=await auth('POST','verify',{email,token,type:'email'});
        if(!response.ok) return json({error:'Invalid or expired code'},401);
        const data=await response.json();
        if(!data.access_token||!data.user?.id) return json({error:'Invalid session'},401);
        const p=await database('cdb_partners?auth_user_id=eq.'+eq(data.user.id)+'&status=eq.active&select=id&limit=1');
        if(!p?.length) return json({error:'Not authorized'},403);
        return json({access_token:data.access_token}); // no refresh token or customer data returned
      }
      if(action!=='dashboard'||request.method!=='GET') return json({error:'Method not allowed'},405);
      const token=request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9._-]{16,8192})$/)?.[1];
      if(!token) return json({error:'Authentication required'},401);
      const response=await auth('GET','user',null,token);
      if(!response.ok) return json({error:'Authentication required'},401);
      const user=await response.json();
      if(!/^[a-f0-9-]{36}$/i.test(user.id||'')) return json({error:'Authentication required'},401);
      const p=(await database('cdb_partners?auth_user_id=eq.'+eq(user.id)+'&status=eq.active&select=id,code,terms_version,accepted_at&limit=1'))?.[0];
      if(!p||!p.accepted_at||!p.terms_version||!codePattern.test(p.code)) return json({error:'Not authorized'},403);
      const bounds=monthBounds(url.searchParams.get('month')||new Date().toISOString().slice(0,7));
      if(!bounds) return json({error:'Invalid month'},400);
      const sales=[];
      for(let offset=0;offset<10000;offset+=500){
        const batch=await database('cdb_partner_sales?partner_id=eq.'+eq(p.id)+'&mode=eq.'+cfg.mode+'&sold_at=gte.'+eq(bounds[0])+'&sold_at=lt.'+eq(bounds[1])+'&select=sold_at,status,commission_cents,commission_rate&order=sold_at.desc,stripe_session_id.asc&limit=500&offset='+offset);
        if(!Array.isArray(batch)) throw Error('Invalid data');
        sales.push(...batch); if(batch.length<500) break;
        if(offset===9500) return json({error:'Volume exceeds dashboard limit'},503);
      }
      const offers=await database('cdb_partner_offers?enabled=eq.true&mode=eq.'+cfg.mode+'&select=product_id,locale&order=product_id.asc,locale.asc&limit=500');
      return json({mode:cfg.mode,termsVersion:p.terms_version,summary:summarize(sales),sales:sales.slice(0,100),offers:offers.map(o=>({product:o.product_id,locale:o.locale,link:'/api/cdb-partner-link?'+new URLSearchParams({code:p.code,product:o.product_id,lang:o.locale})}))});
    } catch { return json({error:'Portal temporarily unavailable'},503); }
  };
}
export default makeHandler();
export const config={path:'/api/cdb-partner-dashboard',method:['GET','POST']};
