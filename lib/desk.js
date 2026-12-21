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
