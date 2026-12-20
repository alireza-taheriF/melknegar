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
  if(b.action==='clear'){
    const e=p.entries.find(x=>x.id===b.entry);
    if(!e?.check||e.cleared) throw bad('چک باز یافت نشد');
    e.cleared=Date.now();
  } else if(b.action==='entry'){
    const check=b.check===0?0:amount(b.check);
    if(check>amount(b.total)) throw bad('مبلغ چک بیشتر از کل است');
    p.entries.unshift({id:id('tx_'),category:required(b.category),party:required(b.party),
      total:b.total,income:b.income===true,check,date:day(b.date),
      due:check?day(b.due):null,serial:check?required(b.serial):null,note:oneLine(b.note,300)});
  } else throw bad('درخواست ناشناخته');
  return p.id;
}
