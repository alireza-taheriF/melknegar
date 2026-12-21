import {bad,forbidden} from './http.js';
import {oneLine} from './util.js';

const day=86400000;
export const terms={pro30:3,pro365:3,team30:13,team365:13};
export function rates(d){
  return Object.fromEntries(['seat','domain',...Object.keys(terms)].map(k=>[k,d.prices?.[k]||0]));
}
export function trial(d,key){
  const p=(d.plans||={})[key]||={extra:0};
  if(p.until)throw bad('قبلاً از طرح استفاده کرده‌اید');
  p.until=Date.now()+30*day;p.term='pro30';
}
export function capacity(d,tenantId){
  const used=Object.values(d.users).filter(x=>x.tenantId===tenantId&&!x.staff&&x.role==='agent'&&
    (x.active||x.pending||x.beforeSuspend)).length;
  const p=d.plans?.[tenantId]||{};
  return {used,limit:2+(p.extra||0)+(p.until>Date.now()?terms[p.term]||0:0)};
}
export function checkSeat(d,x){
  if(x.role!=='agent'||x.staff||x.active||x.pending||x.beforeSuspend)return;
  const {used,limit}=capacity(d,x.tenantId);
  if(used>=limit)throw bad('صندلی خالی ندارید. یک مشاور را غیرفعال کنید یا صندلی بخرید.');
}
export function subdomain(host,d){
  const name=String(host).toLowerCase().split(':')[0];
  if(d){
    const custom=Object.values(d.plans||{}).find(p=>p.domain===name);
    if(custom)return custom.slug;
  }
  return name.endsWith('.pelaknegar.ir')&&name!=='www.pelaknegar.ir'?name.slice(0,-14):'';
}
export function checkHost(req,d,u){
  const slug=subdomain(req.headers.host,d);
  if(slug&&(!u.tenantId||d.plans?.[u.tenantId]?.slug!==slug||u.profile==='builder'))throw forbidden('این حساب عضو آژانس این نشانی نیست');
}
export function shop(d,tenantId){
  const {term,until}=d.plans?.[tenantId]||{};
  return {term,until,code:tenantId,draft:!tenantId?d.priceDraft:undefined,...capacity(d,tenantId),slug:d.plans?.[tenantId]?.slug,prices:d.prices||{},
    orders:(d.purchases||[]).filter(o=>!tenantId||o.tenantId===tenantId)};
}
export function available(d,u,slug){
  if(!slug||d.purchases?.some(o=>o.slug===slug&&o.status==='pending'))throw bad('نشانی خالی یا رزرو شده است');
  if(!/^[a-z][a-z0-9-]{1,28}[a-z0-9]$/.test(slug)||['www','app','api','admin','mail','support','ns1','ns2','test','cdn','static','dev','auth','login','demo','ftp'].includes(slug))throw bad('نام زیردامنه معتبر نیست');
  if(d.plans?.[u.tenantId]?.slug||Object.values(d.plans||{}).some(p=>p.slug===slug))throw bad('این نشانی یا آژانس قبلاً ثبت شده است');
}
export function order(d,u,b,purchaseId){
  const orders=d.purchases||=[];
  const slug=oneLine(b.slug,80).toLowerCase();
  const seats=b.seats,term=oneLine(b.term,20),invite=oneLine(b.invite,100);
  if(term&&(!Object.hasOwn(terms,term)||!d.prices?.[term]))throw bad('طرح فعال نیست');
  const current=d.plans?.[u.tenantId];
  if(term&&current?.until>Date.now()&&terms[current.term]>terms[term])throw bad('برای کاهش ظرفیت تا پایان طرح صبر کنید');
  if(invite&&(!term||invite===u.tenantId||!Object.values(d.users).some(x=>x.tenantId===invite&&x.active&&x.profile!=='builder'&&x.role==='owner')||
    orders.some(o=>o.tenantId===u.tenantId&&o.term&&o.status==='approved')))throw bad('کد معرفی معتبر نیست یا قبلاً خرید داشته‌اید');
  if(!Number.isInteger(seats)||seats<0||seats>500||(!seats&&!slug&&!term))throw bad('تعداد صندلی یا نشانی را مشخص کنید');
  if(slug)available(d,u,slug);
  if(orders.some(o=>o.tenantId===u.tenantId&&o.status==='pending'))throw bad('یک سفارش در انتظار بررسی دارید');
  const {seat,domain}=d.prices||{};
  if((seats&&!seat)||(slug&&!domain))throw bad('تعرفه هنوز تعیین نشده است');
  const amount=(seats?seats*seat:0)+(slug?domain:0)+(term?d.prices[term]:0);
  if(amount!==b.amount)throw bad('تعرفه تغییر کرده است. صفحه را تازه کنید.');
  const receipt=oneLine(b.receipt,100);
  if(receipt.length<4||orders.some(o=>o.status!=='rejected'&&o.receipt===receipt))throw bad('شناسه پرداخت نامعتبر یا تکراری است');
  orders.unshift({id:purchaseId,term,invite,hasImage:!!b.image,tenantId:u.tenantId,seats,slug,amount,receipt,at:Date.now(),status:'pending'});
}
export function review(d,b,actor){
  const o=d.purchases?.find(x=>x.id===b.id);
  if(!o||o.status!=='pending'||typeof b.approve!=='boolean')throw bad('سفارش باز پیدا نشد');
  if(b.approve){
    const plans=d.plans||={};
    const plan=plans[o.tenantId]||={extra:0};
    if(o.slug){
      if(plan.slug||Object.values(plans).some(p=>p.slug===o.slug))throw bad('نشانی قبلاً ثبت شده است');
      plan.slug=o.slug;
    }
    plan.extra=(plan.extra||0)+o.seats;
    if(o.term){
      plan.term=o.term;
      plan.until=Math.max(plan.until||0,Date.now())+(o.term.endsWith('365')?365:30)*day;
      o.until=plan.until;
      if(o.invite){
        const gift=plans[o.invite]||={extra:0};
        if(!(gift.until>Date.now()))gift.term='pro30';
        gift.until=Math.max(gift.until||0,Date.now())+30*day;
      }
    }
  }
  Object.assign(o,{status:b.approve?'approved':'rejected',reviewedBy:actor,reviewedAt:Date.now()});
}
