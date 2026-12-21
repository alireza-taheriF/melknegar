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
export const menu=()=>h('div',{class:'work-tools'},link('تقویم','calendar'),link('مشتری‌ها','clients'),owner()&&link('مدیریت','office'),link('تنظیمات','settings'));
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
