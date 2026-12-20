import { h,api,fa,errorToast,toast } from '../core.js';
import { route,layout,loadLedger,invalidate,render,go } from '../app.js';

const stack = (...items)=>h('div',{class:'stack'},...items);
const card = (title,...items)=>h('section',{class:'card stack',style:{padding:'16px'}},h('strong',null,title),...items);
const button = (text,click)=>h('button',{class:'btn primary',on:{click}},text);
const option = (value,label)=>h('option',{value},label);
const select = (...options)=>h('select',{class:'input',style:{width:'100%',padding:'10px'}},...options);
const time = at=>new Date(at).toLocaleString('fa-IR');
route('/office',async()=>{
  const L=await loadLedger(true);
  const {visits}=await api('GET','/api/visits');
  const files=select(option('','همه فایل‌ها'),...L.properties.map(p=>option(p.id,fa(p.no)+' • '+(p.neighborhood||''))));
  const staff=select(...L.team.filter(x=>x.active).map(x=>option(x.id,x.name)));
  const exclusive=h('input',{type:'checkbox'});
  const controls=stack(staff,h('label',null,exclusive,' فقط مشاور مسئول و مدیر'),button('ثبت واگذاری',async()=>{
    try {
      await api('POST','/api/assign',{propertyId:files.value,agentId:staff.value,exclusive:exclusive.checked});
      invalidate(); toast('واگذاری ثبت شد'); render();
    } catch(e){errorToast(e)}
  }));
  const report=stack();
  function refresh(){
    const file=L.properties.find(p=>p.id===files.value);
    controls.style.display=file?'grid':'none';
    if(file){ staff.value=file.agentId; exclusive.checked=!!file.exclusive; }
    report.replaceChildren(...L.team.map(person=>{
      const rows=visits.filter(v=>v.by===person.id && (!file||v.propertyId===file.id));
      return card(person.name,h('details',null,
        h('summary',null,fa(rows.length)+' مشاهده • '+fa(rows.reduce((a,v)=>a+v.calls.length,0))+' اقدام به تماس'),
        rows.map(v=>h('p',null,'فایل '+fa(v.no)+' • '+time(v.at),
          v.calls.map(c=>h('div',{class:'muted'},c.name+' • '+time(c.at)))))));
    }));
  }
  files.onchange=refresh;
  refresh();
  return layout({title:'مدیریت آژانس',backTo:'/',content:stack(
    card('انتخاب و واگذاری فایل',files,controls),
    h('small',null,'آخرین ۲۰۰۰ مشاهده صفحه جزئیات در دفتر • کلیک تماس به معنی برقراری تماس نیست.'),report)});
});

const field=(label,type='text',value='',optional=false)=>h('label',{class:'stack'},label,
  h('input',{class:'input',type,value,required:!optional,min:type==='number'?'0':null}));
const val=f=>f.lastChild.value;
const num=f=>Number(val(f));
const cash=n=>n.toLocaleString('fa-IR')+' تومان';
const today=()=>new Date(Date.now()+12600000).toISOString().slice(0,10);
const calendar=d=>new Date(d).toLocaleDateString('fa-IR');
function form(text,items,save){
  const submit=h('button',{class:'btn primary'},text);
  return h('form',{class:'stack',on:{submit:async e=>{
    e.preventDefault();
    submit.disabled=true;
    try{await save()}catch(err){errorToast(err)}finally{submit.disabled=false}
  }}},items,submit);
}
const post=b=>api('POST','/api/projects',b);
route('/build',async()=>{
  const {projects}=await api('GET','/api/projects');
  const name=field('نام پروژه'),city=field('شهر'),area=field('زیربنای کل به متر مربع','number');
  return layout({title:'دفتر سازنده',backTo:'/',content:stack(
    projects.map(p=>button(p.name+' • '+p.city,()=>go('/build/'+p.id))),
    card('پروژه جدید',form('ایجاد پروژه',[name,city,area],async()=>{
      const r=await post({action:'create',name:val(name),city:val(city),area:num(area)});
      go('/build/'+r.project);
    })))});
});
route('/build/:id',async({params})=>{
  const {projects}=await api('GET','/api/projects');
  const p=projects.find(x=>x.id===params.id);
  if(!p) throw Error('پروژه پیدا نشد');
  const save=async b=>{await post({...b,project:p.id});toast('ثبت شد');render()};
  const kind=select(option('out','هزینه'),option('in','دریافت'));
  const category=field('گروه هزینه یا منبع دریافت'),party=field('طرف حساب'),total=field('کل مبلغ به تومان','number'),
    dateField=field('تاریخ سند','date',today()),check=field('مبلغ چک از کل • مابقی نقدی','number',0),
    due=field('سررسید چک','date','',true),serial=field('شماره چک','text','',true),note=field('شرح','text','',true);
  const open=p.entries.filter(e=>e.check&&!e.cleared).sort((a,b)=>a.due.localeCompare(b.due));
  return layout({title:p.name,backTo:'/build',content:stack(
    card(p.city+' • '+fa(p.area)+' متر مربع','هزینه کل '+cash(p.entries.reduce((s,e)=>s+(e.income?0:e.total),0))),
    card('چک‌های باز • '+fa(open.length),open.map(e=>stack(
      (e.due<=today()?'🔴 ':'')+calendar(e.due)+' • '+e.party+' • '+e.serial+' • '+(e.income?'دریافتی ':'پرداختی ')+cash(e.check),
      button('ثبت وصول',async()=>{if(confirm('چک وصول شده؟'))try{await save({action:'clear',entry:e.id})}catch(err){errorToast(err)}})))),
    card('ثبت سند',form('ثبت',[kind,dateField,category,party,total,check,serial,due,note],()=>save({
      action:'entry',income:kind.value==='in',category:val(category),party:val(party),date:val(dateField),
      total:num(total),check:num(check),due:val(due),serial:val(serial),note:val(note)
    }))),
    card('دفتر تراکنش‌ها',p.entries.map(e=>h('p',null,calendar(e.date)+' • '+e.category+' • '+e.party+' • '+(e.income?'دریافت ':'هزینه ')+cash(e.total)+' '+e.note,
      e.check?h('small',null,' • چک '+e.serial+(e.cleared?' وصول شده':' باز')):null))))});
});
