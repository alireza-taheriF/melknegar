import {requireUser,requireTenant} from './auth.js';
import {loadTenant,mutateTenant,loadUsers,addActivity} from './data.js';
import {bad,forbidden,notFound,readJson} from './http.js';
import {id,oneLine} from './util.js';
import {canSee} from './agency.js';

export const manager=u=>u.role==='owner'||!!u.staff;
export async function office(req,owner=false){
  const u=await requireUser(req);
  requireTenant(u);
  if(owner&&!manager(u))throw forbidden();
  return u;
}
export function event(t,u,b,team){
  const list=t.appointments||=[];
  if(b.id){
    const row=list.find(r=>r.id===b.id);
    if(!row||(!manager(u)&&row.agent!==u.id))throw notFound();
    if(row.done||!['called','missed','visited','cancel','deal'].includes(b.result))throw bad('نتیجه نامعتبر یا قبلاً ثبت شده است');
    if(b.result==='visited'&&row.kind!=='visit')throw bad();
    Object.assign(row,{result:b.result,done:Date.now(),report:oneLine(b.report,500),by:u.id});
    addActivity(t,{by:u.id,kind:'task.done',ref:row.client,text:'ثبت نتیجهٔ پیگیری'});
    return;
  }
  const agent=manager(u)&&b.agent?b.agent:u.id;
  const person=team[agent];
  if(!person?.active||person.tenantId!==u.tenantId||person.profile==='builder')throw bad('مسئول نامعتبر');
  const valid=x=>x?.id&&!x.deleted&&canSee(u,t,x)&&canSee(person,t,x);
  if(!valid(t.clients[b.client])||(b.property&&!valid(t.properties[b.property])))throw bad('پرونده برای مسئول در دسترس نیست');
  if(!['visit','call'].includes(b.kind)||!Number.isSafeInteger(b.due)||!Number.isFinite(new Date(b.due).getTime())||b.due<=0)throw bad('زمان یا نوع پیگیری معتبر نیست');
  if(list.some(x=>x.agent===agent&&!x.done&&x.due===b.due))throw bad('مشاور در این ساعت قرار دارد');
  list.push({id:id('task_'),client:b.client,property:b.property||'',kind:b.kind,agent,due:b.due,note:oneLine(b.note,500),creator:u.id,created:Date.now()});
  addActivity(t,{by:u.id,kind:'task.new',ref:b.client,text:'تعیین قرار بعدی'});
}
export function registerDesk(on){
  on('GET','/api/calendar',async({req})=>{
    const u=await office(req),t=await loadTenant(u.tenantId);
    return {rows:(t.appointments||[]).filter(r=>manager(u)||r.agent===u.id&&t.clients[r.client]&&!t.clients[r.client].deleted&&canSee(u,t,t.clients[r.client])&&(!r.property||t.properties[r.property]&&!t.properties[r.property].deleted&&canSee(u,t,t.properties[r.property])))};
  });
  on('POST','/api/calendar',async({req})=>{
    const u=await office(req),b=await readJson(req,5000),team=(await loadUsers()).users;
    await mutateTenant(u.tenantId,t=>event(t,u,b,team));
    return {ok:true};
  });
}

import {sessionId} from './auth.js';
import {mutateUsers} from './data.js';
export function transfer(t,team,tenantId,from,to){
  if(!team[from]?.id||team[from].tenantId!==tenantId||team[from].role!=='agent'||from===to||team[to]?.tenantId!==tenantId||!team[to].active||team[to].profile==='builder')throw bad('مبدأ یا مقصد نامعتبر');
  let n=0;
  for(const item of [...Object.values(t.clients),...Object.values(t.properties)]){
    if(item.agentId===from&&!item.deleted){item.agentId=to;item.updatedAt=Date.now();n++}
  }
  for(const r of t.appointments||[])if(!r.done&&r.agent===from)r.agent=to;
  return n;
}
export function security(on){
  on('GET','/api/devices',async({req})=>{
    const u=await requireUser(req);
    return {devices:(u.devices||[]).filter(d=>d.expires>Date.now()).map(d=>({...d,current:d.sid===sessionId(req)}))};
  });
  on('POST','/api/devices',async({req})=>{
    const u=await requireUser(req),{sid}=await readJson(req,500);
    if(!sid||sid===sessionId(req))throw bad();
    await mutateUsers(d=>{const x=d.users[u.id];x.devices=(x.devices||[]).filter(s=>s.sid!==sid)});
    return {ok:true};
  });
  on('POST','/api/transfer',async({req})=>{
    const u=await office(req,true),b=await readJson(req,1000),team=(await loadUsers()).users;
    await mutateTenant(u.tenantId,t=>{
      const n=transfer(t,team,u.tenantId,b.from,b.to);
      addActivity(t,{by:u.id,kind:'transfer',text:'انتقال '+n+' پرونده از '+team[b.from].name+' به '+team[b.to].name});
    });
    return {ok:true};
  });
  on('POST','/api/reveal',async({req})=>{
    const u=await office(req),{property}=await readJson(req,500);
    return mutateTenant(u.tenantId,t=>{
      const p=t.properties[property];
      if(!p?.id||p.deleted||!canSee(u,t,p)||(!manager(u)&&t.settings?.privateOwners&&p.agentId!==u.id))throw forbidden();
      const log=t.reveals||=[];
      log.unshift({by:u.id,no:p.no,at:Date.now()});log.splice(2000);
      return {phone:p.ownerPhone};
    });
  });
  on('GET','/api/audit',async({req})=>{
    const u=await office(req,true),t=await loadTenant(u.tenantId);
    return {log:t.reveals||[],changes:t.changes||[],activity:t.activity};
  });
}

const total=rows=>rows.reduce((n,x)=>n+x.value,0);
function amount(v,zero=false){
  if(!Number.isSafeInteger(v)||v<(zero?0:1)||v>1e15)throw bad('مبلغ نامعتبر');
  return v;
}
export function contract(t,u,b,team){
  const deals=t.contracts||=[];
  const now=Date.now();
  if(b.id){
    const deal=deals.find(d=>d.id===b.id);
    if(!deal)throw notFound();
    const row={value:amount(b.value),at:now,by:u.id,ref:oneLine(b.ref,80)};
    if(!row.ref||deal.payments.some(p=>p.ref===row.ref))throw bad('شماره سند خالی یا تکراری است');
    const due=deal.shares.find(s=>s.key===b.key);
    if(b.key!=='in'&&!due)throw bad();
    const sum=k=>total(deal.payments.filter(x=>x.key===k));
    if(row.value+sum(b.key)>(due?.value??deal.fee))throw bad('مبلغ بیشتر از مانده است');
    if(due&&row.value+total(deal.payments.filter(x=>x.key!=='in'))>sum('in'))throw bad('وصولی این قرارداد کافی نیست');
    deal.payments.push({...row,key:b.key});
    return;
  }
  const p=t.properties[b.property],c=t.clients[b.client],number=oneLine(b.number,60);
  if(!p?.id||p.deleted||!c?.id||c.deleted||!number||deals.some(d=>d.number===number))throw bad('ملک، مشتری یا شماره قرارداد را بررسی کنید');
  const shares=['seller','buyer','referrer'].map(key=>{
    const {agent,value}=b[key]||{};
    if(amount(value,true)&&(!team[agent]?.active||team[agent].tenantId!==u.tenantId||team[agent].profile==='builder'))throw bad('ذی‌نفع معتبر نیست');
    return {agent,key,value};
  }).filter(x=>x.value);
  const fee=amount(b.fee),cost=amount(b.cost,true),officeShare=fee-total(shares)-cost;
  if(officeShare<0)throw bad('مجموع سهم‌ها و هزینه‌ها از کمیسیون بیشتر است');
  deals.unshift({id:id('deal_'),number,at:now,by:u.id,client:c.id,property:p.id,title:p.neighborhood||p.title||String(p.no),price:amount(b.price),fee,cost,officeShare,shares,payments:[]});
  addActivity(t,{by:u.id,kind:'contract',ref:p.id,text:'ثبت قرارداد '+number});
}
export function accounts(on){
  on('GET','/api/accounts',async({req})=>{
    const u=await office(req),t=await loadTenant(u.tenantId);
    const rows=t.contracts||[];
    return {rows:manager(u)?rows:rows.flatMap(d=>{
      const shares=d.shares.filter(s=>s.agent===u.id);
      if(!shares.length)return [];
      return [{number:d.number,at:d.at,shares,payments:d.payments.filter(p=>shares.some(s=>s.key===p.key)).map(({at,key,value})=>({at,key,value}))}];
    })};
  });
  on('POST','/api/accounts',async({req})=>{
    const u=await office(req,true),b=await readJson(req,5000),team=(await loadUsers()).users;
    await mutateTenant(u.tenantId,t=>contract(t,u,b,team));
    return {ok:true};
  });
}
