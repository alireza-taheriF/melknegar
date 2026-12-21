import {bad,forbidden} from './http.js';
import {oneLine} from './util.js';

export function capacity(d,tenantId){
  const used=Object.values(d.users).filter(x=>x.tenantId===tenantId&&!x.staff&&x.role==='agent'&&
    (x.active||x.pending||x.beforeSuspend)).length;
  return {used,limit:2+(d.plans?.[tenantId]?.extra||0)};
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
  return {...capacity(d,tenantId),slug:d.plans?.[tenantId]?.slug,prices:d.prices||{},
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
  const seats=b.seats;
  if(!Number.isInteger(seats)||seats<0||seats>500||(!seats&&!slug))throw bad('تعداد صندلی یا نشانی را مشخص کنید');
  if(slug)available(d,u,slug);
  if(orders.some(o=>o.tenantId===u.tenantId&&o.status==='pending'))throw bad('یک سفارش در انتظار بررسی دارید');
  const {seat,domain}=d.prices||{};
  if((seats&&!seat)||(slug&&!domain))throw bad('تعرفه هنوز تعیین نشده است');
  const amount=(seats?seats*seat:0)+(slug?domain:0);
  if(amount!==b.amount)throw bad('تعرفه تغییر کرده است. صفحه را تازه کنید.');
  const receipt=oneLine(b.receipt,100);
  if(receipt.length<4||orders.some(o=>o.status!=='rejected'&&o.receipt===receipt))throw bad('شناسه پرداخت نامعتبر یا تکراری است');
  orders.unshift({id:purchaseId,hasImage:!!b.image,tenantId:u.tenantId,seats,slug,amount,receipt,at:Date.now(),status:'pending'});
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
    plan.extra+=o.seats;
  }
  Object.assign(o,{status:b.approve?'approved':'rejected',reviewedBy:actor,reviewedAt:Date.now()});
}
