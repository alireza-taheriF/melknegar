import {bad,notFound} from './http.js';
import {id,oneLine} from './util.js';

function required(value){
  const s=oneLine(value,120);
  if(!s) throw bad('اطلاعات ناقص است');
  return s;
}
export function amount(n){
  if(!Number.isSafeInteger(n)||n<=0||n>1e15) throw bad('مبلغ نامعتبر');
  return n;
}
export function day(s){
  if(!/^\d{4}-\d\d-\d\d$/.test(s)|| !Number.isFinite(Date.parse(s)) || new Date(s).toISOString().slice(0,10)!==s) throw bad('تاریخ نامعتبر');
  return s;
}
export function change(projects,b){
  if(b.action==='create'){
    const p={id:id('job_'),name:required(b.name),city:required(b.city),area:amount(b.area),entries:[],needs:[],prices:[]};
    projects.push(p);
    return p.id;
  }
  const p=projects.find(x=>x.id===b.project);
  if(!p) throw notFound();
  if(b.action==='need'){
    const material=required(b.material),unit=required(b.unit);
    const quantity=amount(b.quantity),bought=b.bought===0?0:amount(b.bought);
    const row={material,unit,quantity,bought,deadline:day(b.deadline)};
    const old=p.needs.find(x=>x.material===material && x.unit===unit);
    if(old) Object.assign(old,row); else p.needs.push(row);
    return p.id;
  }
  if(b.action==='review'){
    const bid=p.bids?.find(x=>x.token===b.token);
    if(!bid) throw notFound();
    if(b.accept===true) p.prices=quotes(p.prices,[bid]);
    p.bids=p.bids.filter(x=>x!==bid);
    return p.id;
  }
  if(b.action==='quote'){p.prices=quotes(p.prices,[{...b,city:p.city}]);return p.id;}
  if(b.action==='clear'){
    const e=p.entries.find(x=>x.id===b.entry);
    if(!e?.check||e.cleared) throw bad('چک باز یافت نشد');
    e.cleared=Date.now();
  } else if(b.action==='entry'||b.action==='edit'){
    const old=b.action==='edit'?p.entries.find(e=>e.id===b.entry):null;
    if(b.action==='edit'&&(!old||old.cleared))throw bad('سند قابل ویرایش نیست');
    const check=b.check===0?0:amount(b.check);
    if(check>amount(b.total)) throw bad('مبلغ چک بیشتر از کل است');
    const next={id:old?.id||id('tx_'),category:required(b.category),party:required(b.party),
      total:b.total,income:b.income===true,check,date:day(b.date),
      due:check?day(b.due):null,serial:check?required(b.serial):null,note:oneLine(b.note,300)};
    if(old)Object.assign(old,next);else p.entries.unshift(next);
  } else throw bad('درخواست ناشناخته');
  return p.id;
}

export function quotes(old, items){
  if(!Array.isArray(items)||items.length>10000) throw bad('فهرست نامعتبر');
  const unique=new Map();
  for(const item of [...old,...items]){
    const q={city:required(item.city),material:required(item.material),unit:required(item.unit),
      source:required(item.source),date:day(item.date),price:amount(item.price)};
    if(Date.parse(q.date)>Date.now()+12600000) throw bad('قیمت آینده قابل ثبت نیست');
    unique.set(JSON.stringify([q.city,q.material,q.unit,q.date,q.source]),q);
  }
  return [...unique.values()].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10000);
}
