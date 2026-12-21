import {h,fa,api,errorToast,toast,versionBadge} from '../core.js';
import {route,layout,loadLedger,invalidate,render,state} from '../app.js';
export const block=(...xs)=>h('section',{class:'card pad stack'},xs);
export const label=(title,el)=>h('label',{class:'stack'},title,el);
export const input=(placeholder,type='text',value='')=>h('input',{class:'input',placeholder,type,value});
export const pick=rows=>h('select',{class:'input'},rows.map(([value,name])=>h('option',{value},name)));
export const action=(title,run,cls='btn primary')=>{
  const btn=h('button',{class:cls,type:'button'},title);
  btn.onclick=async()=>{btn.disabled=true;try{await run()}catch(e){errorToast(e)}finally{btn.disabled=false}};
  return btn;
};
export async function save(path,data){
  await api('POST','/api/'+path,data);
  invalidate();toast('ذخیره شد');await render();
}
export const link=(title,path)=>h('a',{class:'btn',href:'#/'+path},title);
export const money=n=>n.toLocaleString('fa-IR')+' تومان';
export const owner=()=>state.user.role==='owner'||state.user.staff;
export const date=n=>new Date(n).toLocaleString('fa-IR',{dateStyle:'medium',timeStyle:'short'});
export const menu=()=>h('div',{class:'work-tools'},link('تقویم','calendar'),link('حساب و قرارداد','accounts'),link('مشتری‌ها','clients'),owner()&&link('مدیریت','office'),owner()&&link('کنترل دفتر','audit'),link('تنظیمات','settings'));
export const page=(title,...xs)=>layout({title,backTo:'/',content:h('div',{class:'workspace stack'},menu(),xs)});

route('/welcome',()=>{
  const el=document.querySelector('#intro').content.firstElementChild.cloneNode(true);
  for(const btn of el.querySelectorAll('[data-section]'))btn.onclick=()=> (el.querySelector('#'+btn.dataset.section)||el).scrollIntoView({behavior:'smooth'});
  el.querySelector('footer span').append(versionBadge());
  const slider=el.querySelector('input'),nodes=el.querySelectorAll('.calc b'),bars=el.querySelectorAll('.funds i');
  slider.oninput=()=>{
    const n=Number(slider.value);
    el.querySelector('output').textContent=fa(n);
    nodes[0].textContent=fa(1000-n);nodes[2].textContent=fa(800-n);
    bars[0].style.flex=n/200;bars[2].style.flex=(800-n)/200;
  };
  return el;
},{public:true});

export const outcomes={called:'گفت‌وگو',missed:'بی‌پاسخ',visited:'بازدید انجام شد',cancel:'لغو شد',deal:'توافق'};
route('/calendar',async({query})=>{
  const L=await loadLedger(true),{rows}=await api('GET','/api/calendar');
  const clients=new Map(L.clients.map(c=>[c.id,c.name||fa(c.no)])),staff=new Map(L.team.map(t=>[t.id,t.name]));
  const client=pick([...clients]),property=pick([['','بدون فایل'],...L.properties.map(p=>[p.id,fa(p.no)+' · '+(p.neighborhood||p.title||'')])]);
  const agent=pick(L.team.filter(t=>t.active).map(t=>[t.id,t.name])),kind=pick([['call','تماس'],['visit','بازدید حضوری']]);
  agent.value=state.user.id;
  const due=input('','datetime-local'),note=input('موضوع پیگیری');
  const filter=pick([['','همهٔ مشتریان'],...clients]),day=input('','date'),mode=pick([['open','برنامهٔ باز'],['late','عقب‌افتاده'],['done','تاریخچه']]);
  if(clients.has(query.get('client')))client.value=filter.value=query.get('client');
  const list=h('div',{class:'stack'}),newTask=h('details',{open:!rows.length||!!filter.value},h('summary',null,'＋ تنظیم قرار جدید'),
    clients.size?block(label('مشتری',client),property,kind,owner()&&label('مسئول',agent),label('زمان به وقت دستگاه',due),note,
      action('ثبت قرار',()=>save('calendar',{client:client.value,property:property.value,agent:agent.value,kind:kind.value,due:new Date(due.value).getTime(),note:note.value}))):link('ثبت اولین مشتری','clients/new'));
  const now=Date.now();
  function draw(){
    const matches=rows.filter(r=>(!filter.value||r.client===filter.value)&&(!day.value||new Date(r.due).toDateString()===new Date(day.value+'T12:00').toDateString())&&
      (mode.value==='done'?r.done:!r.done&&(mode.value!=='late'||r.due<now))).sort((a,b)=>mode.value==='done'?b.done-a.done:a.due-b.due);
    list.replaceChildren(...matches.map(r=>{
      const result=pick(Object.entries(outcomes).filter(([k])=>k!=='visited'||r.kind==='visit')),report=input('یادداشت نتیجه');
      return block(h('div',{class:'work-row'},h('strong',null,(r.kind==='visit'?'بازدید · ':'تماس · ')+(clients.get(r.client)||'پروندهٔ بسته')),date(r.due)),
        h('small',null,staff.get(r.agent),' · ',r.note),!r.done&&r.due<now&&h('b',{class:'warn'},'موعد گذشته'),
        h('div',{class:'work-tools'},clients.has(r.client)&&link('پرونده','clients/'+r.client),r.property&&link('ملک','files/'+r.property)),
        r.done?[outcomes[r.result],' · ',r.report,' · ',date(r.done)]:h('details',null,h('summary',null,'ثبت نتیجه'),result,report,action('پایان پیگیری',()=>save('calendar',{id:r.id,result:result.value,report:report.value}))));
    }));
    if(!matches.length)list.append('برای این انتخاب قراری ندارید.');
  }
  day.onchange=mode.onchange=filter.onchange=draw;draw();
  return page('تقویم پیگیری',block(newTask),block(h('strong',null,fa(rows.filter(r=>!r.done&&r.due<now).length)+' پیگیری عقب‌افتاده'),h('div',{class:'work-tools'},day,mode,filter)),list);
});

route('/devices',async()=>{
  const {devices}=await api('GET','/api/devices');
  return layout({title:'نشست‌های ورود',backTo:'/settings',content:block('۱۲ ورود اخیر فعال',devices.map(d=>
    block(date(d.at),h('small',{dir:'ltr',style:{overflowWrap:'anywhere'}},d.label),d.current?'این دستگاه':action('بستن نشست',()=>save('devices',{sid:d.sid})))))});
});
route('/audit',async()=>{
 const L=await loadLedger(true),{log,changes,activity}=await api('GET','/api/audit'),{visits}=await api('GET','/api/visits'),{rows}=await api('GET','/api/calendar');
 const names=new Map(L.team.map(x=>[x.id,x.name]));
 const options=L.team.filter(t=>t.active).map(x=>[x.id,x.name]);
 const from=pick(L.team.filter(t=>t.role==='agent').map(x=>[x.id,x.name])),to=pick(options);
 const hide=h('input',{type:'checkbox',checked:L.settings.privateOwners});
 const stats=L.team.map(t=>{
   const v=visits.filter(x=>x.by===t.id),calls=v.flatMap(x=>x.calls),tasks=rows.filter(x=>x.agent===t.id);
   const hourly=new Set(v.filter(x=>Date.now()-x.at<3600000).map(x=>x.propertyId)).size;
   const metrics=start=>{
     const recent=v.filter(x=>x.at>=start&&x.at<start+30*86400000);
     return fa(recent.length)+' مشاهده، '+fa(recent.flatMap(r=>r.calls).length)+' اقدام به تماس';
   };
   return block(h('strong',null,t.name),hourly>=30&&h('b',{class:'warn'},'بررسی شود · '+fa(hourly)+' فایل متفاوت در یک ساعت'),
    '۳۰ روز اخیر · '+metrics(Date.now()-30*86400000),'۳۰ روز قبل · '+metrics(Date.now()-60*86400000),
    'گفت‌وگو یا تأیید بازدید ‌ '+fa(calls.filter(c=>['connected','confirmed'].includes(c.outcome)).length)+' · بازدید انجام شده ‌ '+fa(tasks.filter(x=>x.result==='visited').length),
    'قرار عقب‌افتاده ‌ '+fa(tasks.filter(x=>!x.done&&x.due<Date.now()).length));
 });
 const trail=(title,items)=>h('details',null,h('summary',null,title+' · '+fa(items.length)),items.map(x=>h('p',null,date(x.at),' · ',names.get(x.by)||'سیستم',' · ',x.text||('فایل '+fa(x.no)),x.fields?.length?' · '+x.fields.join('، '):'')));
 return page('کنترل دفتر',block(label('مشخصات مالک، نشانی و یادداشت‌ها فقط برای مدیر و مسئول فایل',hide),action('ذخیرهٔ دسترسی',async()=>{await api('PATCH','/api/agency/settings',{privateOwners:hide.checked});invalidate();toast('ذخیره شد')})),
   block('انتقال فایل‌ها، مشتری‌ها و پیگیری‌های باز',label('از مشاور',from),label('به مسئول جدید',to),action('انتقال پرونده‌ها',()=>{if(confirm('مسئول همهٔ پرونده‌های این مشاور تغییر کند؟'))return save('transfer',{from:from.value,to:to.value})})),
   block('عملکرد مشاوران',h('small',null,'بر اساس حداکثر ۲٬۰۰۰ مشاهدهٔ اخیر دفتر. آستانهٔ هشدار ۳۰ فایل متفاوت در ساعت است.'),stats),
   block(trail('نمایش شماره در وب',log),trail('تغییرات فایل‌ها',changes),trail('رویدادها',activity)));
});

export function metrics(items){
 return h('div',{class:'work-metrics'},items.map(([t,v])=>h('div',{class:'work-box work-pad'},t,h('b',null,v))));
}
route('/accounts',async()=>{
 const L=await loadLedger(true),{rows}=await api('GET','/api/accounts');
 const names={seller:'مشاور فروشنده',buyer:'مشاور خریدار',referrer:'معرف',in:'دریافت از مشتری'};
 const number=input('شماره قرارداد'),client=pick(L.clients.map(c=>[c.id,c.name||fa(c.no)])),property=pick(L.properties.map(p=>[p.id,fa(p.no)+' · '+(p.neighborhood||p.title||'')]));
 const [price,fee,cost]=['مبلغ معامله','کمیسیون کل','هزینه جانبی'].map(x=>input(x,'number',0));
 const shares=['seller','buyer','referrer'].map(key=>({key,agent:pick([['','بدون سهم'],...L.team.filter(x=>x.active).map(x=>[x.id,x.name])]),value:input('سهم','number',0)}));
 const form=h('details',null,h('summary',null,'＋ قرارداد جدید'),block(number,label('ملک',property),label('مشتری',client),label('ارزش معامله',price),label('کمیسیون کل',fee),label('هزینه جانبی',cost),
   shares.map(s=>label(names[s.key],h('div',{class:'work-tools'},s.agent,s.value))),
   action('ثبت قرارداد',()=>save('accounts',{number:number.value,client:client.value,property:property.value,price:+price.value,fee:+fee.value,cost:+cost.value,
    ...Object.fromEntries(shares.map(s=>[s.key,{value:+s.value.value,agent:s.agent.value}]))}))));
 const sum=(rows,f)=>rows.reduce((a,x)=>a+f(x),0),paid=(d,k)=>sum(d.payments,x=>x.key===k?x.value:0);
 const earned=sum(rows,d=>sum(d.shares,s=>s.value)),settled=sum(rows,d=>sum(d.shares,s=>paid(d,s.key)));
 return page(owner()?'قراردادها و تسویه':'حساب من',h('small',null,'همه مبالغ به تومان · صرفاً ثبت حساب داخلی، بدون انتقال بانکی'),
   metrics([['قرارداد',fa(rows.length)],['سهم قابل پرداخت',money(earned)],['تسویه‌شده',money(settled)],['طلب',money(earned-settled)]]),
   owner()&&block('سهم خالص دفتر ‌ '+money(sum(rows,d=>d.officeShare))+' · ماندهٔ وصول ‌ '+money(sum(rows,d=>d.fee-paid(d,'in'))),form),
   rows.map(d=>{
    const key=pick(['in',...d.shares.map(s=>s.key)].map(k=>[k,names[k]])),value=input('مبلغ','number'),ref=input('شماره سند واریز');
    return block(h('strong',null,'قرارداد '+d.number+' · '+date(d.at)),
      owner()&&[d.title+' · '+money(d.price),'کمیسیون '+money(d.fee)+' · وصول '+money(paid(d,'in')),'هزینه '+money(d.cost)+' · دفتر '+money(d.officeShare)],
      d.shares.map(s=>h('p',null,names[s.key]+' · '+(L.team.find(x=>x.id===s.agent)?.name||'')+' · '+money(s.value)+' · مانده '+money(s.value-paid(d,s.key)))),
      d.payments.map(p=>h('small',null,date(p.at)+' · '+names[p.key]+' · '+money(p.value)+' '+(p.ref||''))),
      owner()&&h('details',null,h('summary',null,'ثبت دریافت یا تسویه'),block(key,value,ref,action('ثبت سند',()=>save('accounts',{id:d.id,key:key.value,value:+value.value,ref:ref.value})))));
   }));
});
