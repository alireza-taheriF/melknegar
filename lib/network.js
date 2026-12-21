import {requireUser} from './auth.js';
import {bad,forbidden,readJson,rateLimit} from './http.js';
import {loadTenant,loadPlatform} from './data.js';
import {load,mutate} from './store.js';
import {id,normPhone,oneLine} from './util.js';
import {matchScore} from './domain.js';

const key='network:v1';
const eligible=p=>p?.id&&!p.deleted&&!p.exclusive&&p.status==='active'&&['sale','presale'].includes(p.deal)&&p.area>0&&p.price>0;
const clean=s=>oneLine(s,60).replace(/[۰-۹٠-٩0-9]{5,}/g,'');
export function snapshot(t,row){
  if(row.builder)return t.projects?.some(p=>p.id===row.source)?row.unit:null;
  const p=t.properties[row.source];
  if(!eligible(p))return null;
  const {type,area,price,deal,rooms}=p;
  const unit={type,area,price,deal,rooms,neighborhood:clean(p.neighborhood)};
  // Changed public details require renewed consent.
  if(row.unit&&JSON.stringify(row.unit)!==JSON.stringify(unit))return null;
  return unit;
}
export function display(row,tenant,unit,clients){
  const own=row.tenant===tenant;
  const bids=row.bids.filter(x=>own||x.tenant===tenant).map(x=>({
    id:x.id,share:x.share,status:x.status,at:x.at,rating:x.rating,
    contact:unit&&x.status==='accepted'?(own?x.phone:row.phone):undefined
  }));
  if(!own&&(!unit||(row.closed||row.bids.some(b=>b.status==='accepted'))&&!bids.length))return null;
  const matches=!own&&!row.closed?clients.filter(c=>!c.deleted&&matchScore({...unit,status:'active'},c)>=80).length:0;
  return {id:row.id,own,unit,closed:row.closed||!unit,bids,matches,builder:row.builder,at:row.at};
}
export function transition(row,tenant,b,live){
  const own=row.tenant===tenant;
  if(own&&b.action==='withdraw'){
    row.closed=true;
    for(const x of row.bids)if(['pending','accepted'].includes(x.status))x.status='cancelled';
    return;
  }
  const bid=row.bids.find(x=>x.id===b.bid);
  if(!own&&bid?.tenant===tenant&&bid.status==='done'&&b.action==='rate'&&!bid.rating&&[1,2,3,4,5].includes(b.rating)){
    bid.rating=b.rating;return;
  }
  if(!live||row.closed)throw bad('همکاری بسته شده است');
  if(!own&&b.action==='bid'){
    const phone=normPhone(b.phone);
    if(!phone||!Number.isInteger(b.share)||b.share<1||b.share>99||b.consent!==true||row.bids.some(x=>x.tenant===tenant))throw bad('شماره کاری یا سهم نامعتبر است یا پیشنهاد تکراری است');
    row.bids.push({id:id('bid_'),tenant,at:Date.now(),share:b.share,phone,status:'pending'});
  }else if(own&&bid?.status==='pending'&&['accept','reject'].includes(b.action)){
    bid.status=b.action==='accept'?'accepted':'rejected';
    if(b.action==='accept')for(const x of row.bids)if(x.status==='pending')x.status='rejected';
  }else if(own&&bid?.status==='accepted'&&b.action==='finish'){
    row.closed=true;bid.status='done';

  }else throw forbidden();
}
async function member(req){
  const u=await requireUser(req);
  if(!u.tenantId||(!u.staff&&u.role!=='owner'&&u.profile!=='builder'))throw forbidden();
  return u;
}
export function network(on){
  on('GET','/api/network',async({req})=>{
    const u=await member(req),builder=u.profile==='builder';
    const [d,t,platform]=await Promise.all([load(key,{maxAge:0}),loadTenant(u.tenantId,{maxAge:0}),loadPlatform({maxAge:0})]);
    const options=(builder?t.projects||[]:Object.values(t.properties).filter(eligible)).map(p=>[p.id,builder?p.name:p.no+' · '+p.neighborhood+' · '+p.area+' متر']);
    const cache=new Map([[u.tenantId,t]]),rows=[];
    for(const r of d?.rows||[]){
      if(r.tenant!==u.tenantId&&(builder||!platform.tenants[r.tenant]?.active||r.closed&&!r.bids.some(b=>b.tenant===u.tenantId)))continue;
      if(!cache.has(r.tenant))cache.set(r.tenant,await loadTenant(r.tenant,{maxAge:0}));
      const view=display(r,u.tenantId,snapshot(cache.get(r.tenant),r),Object.values(t.clients));
      if(view)rows.push(view);
    }
    return {options,rows,builder};
  });
  on('POST','/api/network',async({req})=>{
    const u=await member(req),b=await readJson(req,3000),tenant=u.tenantId,builder=u.profile==='builder';
    rateLimit('network:'+u.id,60,3600000);
    if(b.action==='publish'){
      const phone=normPhone(b.phone),t=await loadTenant(tenant,{maxAge:0});
      const row={id:id('net_'),tenant,builder,source:oneLine(b.source,100),phone,at:Date.now(),bids:[]};
      if(builder){
        if(!Number.isSafeInteger(b.area)||b.area<1||b.area>1000000||!Number.isSafeInteger(b.price)||b.price<1||!clean(b.neighborhood))throw bad('اطلاعات واحد را بررسی کنید');
        row.unit={area:b.area,price:b.price,neighborhood:clean(b.neighborhood),deal:'presale',type:'apartment'};
      }
      if(!snapshot(t,row)||!phone||b.consent!==true)throw bad('اجازه انتشار، شماره کاری و مشخصات لازم است');
      if(!builder)row.unit=snapshot(t,row);
      await mutate(key,d=>{
        const rows=d.rows||=[];
        if(rows.some(r=>r.tenant===tenant&&r.source===row.source&&!r.closed))throw bad('قبلاً منتشر شده است');
        rows.unshift(row);
      });
    }else{
      const current=(await load(key,{maxAge:0}))?.rows?.find(r=>r.id===b.id);
      if(!current||builder&&current.tenant!==tenant)throw forbidden();
      const live=snapshot(await loadTenant(current.tenant,{maxAge:0}),current);
      if(tenant!==current.tenant&&!(await loadPlatform({maxAge:0})).tenants[current.tenant]?.active)throw forbidden();
      await mutate(key,d=>{
        const row=d.rows.find(r=>r.id===b.id);
        if(b.action==='bid'&&row.bids.some(x=>x.status==='accepted'))throw bad('همکار انتخاب شده است');
        transition(row,tenant,b,live);
      });
    }
    return {ok:true};
  });
}
