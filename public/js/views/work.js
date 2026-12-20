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
