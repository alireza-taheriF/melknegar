import {loadUsers,loadTenant,mutateTenant,loadPlatform,mutateUsers} from './data.js';
import {bad,readJson,notFound,rateLimit,clientIp,forbidden} from './http.js';
import {subdomain} from './subscriptions.js';
import {office} from './desk.js';
import {oneLine,id,normPhone} from './util.js';
import {load,mutate} from './store.js';
import {resolveTxt} from 'node:dns/promises';
import {cleanClient} from './domain.js';

export function published(t){
  return Object.values(t.properties).filter(x=>x.publicCard&&!x.deleted&&x.status==='active'&&!x.exclusive)
    .map(x=>({no:x.no,area:x.area,rooms:x.rooms,neighborhood:x.neighborhood,price:x.price,rent:x.rent,deposit:x.deposit,deal:x.deal,
      summary:x.publicCard.summary,point:x.publicCard.point,image:!!x.hasCover&&x.publicCard.image}));
}
async function resolveSite(req){
 const d=await loadUsers({maxAge:0}),slug=subdomain(req.headers.host,d);
 const tenantId=Object.keys(d.plans||{}).find(k=>slug&&d.plans[k].slug===slug);
 if(!tenantId)throw notFound();
 const tenant=(await loadPlatform()).tenants[tenantId],t=await loadTenant(tenantId,{maxAge:0});
 if(!tenant?.active||!t.site?.live)throw notFound();
 const staff=Object.values(d.users).filter(x=>x.active&&x.tenantId===tenantId&&t.site.team.includes(x.id));
 return {tenantId,t,name:tenant.name,staff};
}
export function registerSites(on){
 on('GET','/api/site',async({req})=>{
   const u=await office(req,true),t=await loadTenant(u.tenantId),plan=(await loadUsers()).plans?.[u.tenantId];
   return {site:t.site,slug:plan?.slug,domain:plan?.domain,views:(await load('traffic:'+u.tenantId))?.count||0,
     leads:Object.values(t.clients).filter(x=>x.source==='site'&&!x.deleted).length};
 });
 on('POST','/api/site',async({req})=>{
   const u=await office(req,true),b=await readJson(req,220000),d=await loadUsers();
   if(b.domain){
     const host=oneLine(b.domain,150).toLowerCase();
     if(!/^(?:[a-z0-9][a-z0-9-]{0,60}\.)+[a-z]{2,20}$/.test(host)||/(^|\.)(pelaknegar\.ir|vercel\.app)$/.test(host))throw bad();
     const answers=await resolveTxt('_pelaknegar.'+host).catch(()=>[]);
     if(!answers.some(a=>a.join('')===u.tenantId))throw bad('رکورد تأیید مالکیت پیدا نشد');
     await mutateUsers(data=>{
       const plan=data.plans?.[u.tenantId];
       if(!plan?.slug||Object.values(data.plans).some(x=>x.domain===host))throw bad();
       plan.domain=host;
     });
     return {ok:true};
   }
   await mutateTenant(u.tenantId,t=>{
     if(b.property){
       const p=t.properties[b.property];
       if(!p?.id||p.deleted)throw notFound();
       if(!b.publish){delete p.publicCard;return}
       if(p.exclusive||p.status!=='active')throw bad('فایل اختصاصی یا غیرفعال قابل انتشار نیست');
       const point=b.point?.trim()?b.point.split(',').map(Number):null;
       if(point&&(point.length!==2||!point.every(Number.isFinite)||point[0]<24||point[0]>41||point[1]<44||point[1]>64))throw bad('مختصات تقریبی را بررسی کنید');
       p.publicCard={summary:oneLine(b.summary,350),point,image:b.image===true};
       return;
     }
     if(b.live&&!d.plans?.[u.tenantId]?.slug)throw forbidden('ابتدا آدرس دفتر را فعال کنید');
     const logo=b.logo??t.site?.logo??'';
     if(logo&&!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(logo))throw bad();
     t.site={live:b.live===true,logo,bio:oneLine(b.bio,500),phone:normPhone(b.phone),color:/^#[0-9a-f]{6}$/i.test(b.color)?b.color:'#115744',
       team:Object.values(d.users).filter(x=>x.tenantId===u.tenantId&&x.active&&b.team?.includes(x.id)).map(x=>x.id)};
   });
   return {ok:true};
 });
 on('GET','/api/showroom',async({req})=>{
   const {t,name,staff}=await resolveSite(req);
   return {name,...t.site,team:staff.map(x=>({id:x.id,name:x.name})),cards:published(t)};
 });
 on('GET','/api/showroom/:no',async({req,params})=>{
   const {tenantId,t}=await resolveSite(req);
   const p=Object.values(t.properties).find(x=>String(x.no)===params.no);
   if(!p||!published(t).some(x=>x.no===p.no&&x.image))throw notFound();
   return (await load('cover:'+tenantId+':'+p.id))||{};
 });
 on('POST','/api/showroom',async({req})=>{
   const {tenantId,t,staff}=await resolveSite(req),b=await readJson(req,3000);
   if(b.view){
     rateLimit('page:'+clientIp(req),30,60000);
     await mutate('traffic:'+tenantId,z=>{z.count=(z.count||0)+1});
     return {ok:true};
   }
   rateLimit('lead:'+clientIp(req),5,3600000);
   const phone=normPhone(b.phone),name=oneLine(b.name,70),card=published(t).find(x=>x.no===b.no);
   if(!phone||!name||(b.no&&!card)||!['buy','sell','visit'].includes(b.kind)||(b.kind==='visit'&&(!card||!Number.isSafeInteger(b.due)||b.due<=Date.now()||b.due>Date.now()+90*86400000)))throw bad('نام، موبایل و زمان درخواستی را بررسی کنید');
   const rep=staff.find(x=>x.id===b.agent);
   await mutateTenant(tenantId,data=>{
     if(!data.site?.live||card&&!published(data).some(x=>x.no===card.no))throw notFound();
     if(Object.keys(data.clients).length>=10000)throw bad('ظرفیت تکمیل است');
     const at=Date.now(),key=id('c_');
     data.clients[key]={...cleanClient({name,phone,deal:card?.deal,neighborhoods:card?.neighborhood?[card.neighborhood]:[],needsReview:true,
        notes:[{buy:'خرید',sell:'فروش',visit:'درخواست بازدید'}[b.kind],card?'فایل '+card.no:'',b.kind==='visit'?new Date(b.due).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'}):'',oneLine(b.note,400)].join(' ')}),
        id:key,no:++data.seq,createdAt:at,updatedAt:at,agentId:rep?.id||'',source:'site',exclusive:true,requestedAt:b.kind==='visit'?b.due:null};
   });
   return {ok:true};
 });
}
