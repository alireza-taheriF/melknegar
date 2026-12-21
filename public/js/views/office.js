import {h,fa,errorToast,toast} from '../core.js';

const stages=['تماس اولیه','هماهنگی بازدید','مذاکره','تنظیم قرارداد'];
const outcomes={missed:'بدون پاسخ',retry:'پیگیری مجدد',connected:'گفت‌وگو انجام شد',confirmed:'بازدید تأیید شد'};
const div=(cls,...children)=>h('div',{class:cls},children);
const btn=(label,click,cls='')=>h('button',{class:cls,on:{click}},label);
const name=p=>[p.neighborhood||p.title||'فایل '+fa(p.no),p.area?fa(p.area)+' متر':''].filter(Boolean).join(' · ');
const count=rows=>rows.reduce((s,v)=>s+v.calls.length,0);
function choice(label,items,value,change){
  const el=h('select',{'aria-label':label,class:'input'},items.map(([id,text])=>h('option',{value:id},text)));
  el.value=value;
  el.onchange=()=>change(el.value);
  return el;
}

export function office({properties,team},visits,api,demo,invalidate,inbox){
  const people=new Map(team.map(t=>[t.id,t.name]));
  const history=new Map(properties.map(p=>[p.id,[]]));
  for(const v of visits)history.get(v.propertyId)?.push(v);
  const agent=id=>people.get(id)||'بدون مسئول';
  const covers=new Map();
  function picture(p){
    if(demo)return h('img',{src:p.photo,alt:'',loading:'lazy',draggable:'false'});
    const art=div('file-art',fa(p.no),' / ',p.deal==='rent'?'اجاره':p.deal==='presale'?'پیش‌فروش':'فروش');
    if(p.hasCover){
      if(!covers.has(p.id))covers.set(p.id,api('GET','/api/cover/'+p.id));
      covers.get(p.id).then(({photo})=>{
        if(photo)art.replaceWith(h('img',{src:photo,alt:'',draggable:'false'}));
      }).catch(()=>covers.delete(p.id));
    }
    return art;
  }
  function coverEditor(p){
    function upload(photo){
      return save(p,{photo},()=>{covers.delete(p.id);p.hasCover=!!photo},'/api/cover/'+p.id);
    }
    const input=h('input',{type:'file',accept:'image/jpeg,image/png,image/webp',style:{width:'100%'}});
    input.onchange=async()=>{
      const file=input.files[0];
      if(!file)return;
      if(file.size>12000000)return toast('سقف حجم عکس ۱۲ مگابایت است','error');
      try{
        const bitmap=await createImageBitmap(file);
        const canvas=document.createElement('canvas');
        canvas.width=480;canvas.height=270;
        const ratio=Math.max(480/bitmap.width,270/bitmap.height);
        const w=bitmap.width*ratio,h=bitmap.height*ratio;
        canvas.getContext('2d').drawImage(bitmap,(480-w)/2,(270-h)/2,w,h);
        bitmap.close();
        await upload(canvas.toDataURL('image/jpeg',0.78));
      }catch{toast('خواندن عکس ممکن نشد','error')}
    };
    return h('details',null,h('summary',null,'عکس روی کارت'),input,
      p.hasCover&&btn('حذف عکس',()=>{if(confirm('عکس حذف شود؟'))upload('')}));
  }
  const root=div('workspace stack'),body=div('stack'),nav=div('work-tabs');
  let tab=0,selected='',owner='',drag='',limit=40,busy=false;
  const search=h('input',{type:'search',class:'input',placeholder:'محله، کد، مالک یا مشتری'});
  const staff=choice('مسئول فعلی',[['','همهٔ مشاوران'],...people],'',v=>{owner=v;refresh()});
  search.oninput=refresh;
  function refresh(){limit=40;draw()}
  function switchTo(i){tab=i;refresh()}
  function inspect(p){selected=p.id;switchTo(2);root.querySelector('.case-panel')?.scrollIntoView({block:'nearest'})}
  async function save(p,data,apply,path='/api/followup'){
    if(busy)return draw();
    busy=true;
    try{
      await api('POST',path,{propertyId:p.id,...data});
      apply();if(!demo)invalidate();toast('ذخیره شد');
    }catch(e){errorToast(e)}finally{busy=false;draw()}
  }
  function move(p,stage){
    if((p.stage??0)!==stage)return save(p,{stage},()=>{p.stage=stage});
  }
  const stageMenu=p=>choice('مرحلهٔ '+name(p),stages.map((s,i)=>[i,s]),p.stage??0,v=>move(p,+v));
  function board(list){
    return div('work-board',stages.map((s,i)=>{
      const group=list.filter(p=>p.status==='active'&&(p.stage??0)===i);
      const lane=h('section',{class:'work-lane'},div('work-row',h('strong',null,s),fa(group.length)),
        group.slice(0,limit).map(p=>h('article',{class:'work-box',draggable:true,on:{
          dragstart:e=>{drag=p.id;e.dataTransfer.setData('text/plain',p.id)},
          dragend:()=>{drag=''}
        }},btn([picture(p),h('strong',null,name(p)),h('small',null,agent(p.agentId)+' · '+fa(p.no)),
          p.price?h('b',null,p.price.toLocaleString('fa-IR')+' تومان'):null],()=>inspect(p),'work-cover'),stageMenu(p))));
      lane.ondragover=e=>e.preventDefault();
      lane.ondrop=e=>{e.preventDefault();const p=list.find(x=>x.id===drag);drag='';if(p)move(p,i)};
      return lane;
    }));
  }
  function panel(p){
    const who=choice('واگذاری به',team.filter(t=>t.active&&!t.restricted).map(t=>[t.id,t.name]),p.agentId,()=>{});
    const exclusive=h('input',{type:'checkbox',checked:p.exclusive});
    const rows=history.get(p.id);
    return div('case-panel work-box stack',picture(p),h('strong',null,name(p)),!demo&&coverEditor(p),
      !demo&&h('a',{href:'#/files/'+p.id},'باز کردن پروندهٔ '+fa(p.no)+' ←'),
      p.status==='active'&&stageMenu(p),who,h('label',null,exclusive,' فقط مسئول و مدیر'),
      btn('ثبت واگذاری',()=>{
        if(!who.value)return toast('مشاور را انتخاب کنید','error');
        const data={agentId:who.value,exclusive:exclusive.checked};
        save(p,data,()=>Object.assign(p,data),'/api/assign');
      },'btn primary'),
      h('strong',null,'سابقهٔ مشاهده و پیگیری'),
      !rows.length?'هنوز مشاهده‌ای ثبت نشده است.':rows.map(v=>h('details',{open:v===rows[0]},
        h('summary',null,agent(v.by)+' · '+new Date(v.at).toLocaleString('fa-IR')+' · '+fa(v.calls.length)+' تماس'),
        v.calls.map((c,index)=>div('stack',h('small',null,c.name+' · '+new Date(c.at).toLocaleString('fa-IR')),
          choice('نتیجهٔ تماس با '+c.name,[['','نتیجه ثبت نشده'],...Object.entries(outcomes)],c.outcome||'',outcome=>{
            if(!outcome)return draw();
            save(p,{visitId:v.id,index,outcome},()=>{c.outcome=outcome});
          }))))));
  }
  function draw(){
    const q=fa(search.value.trim());
    const list=properties.filter(p=>(!owner||p.agentId===owner)&&(!q||
      fa([p.no,p.title,p.neighborhood,p.ownerName].join(' ')).includes(q)||
      history.get(p.id).some(v=>v.calls.some(c=>fa(c.name).includes(q)))));
    const rows=list.flatMap(p=>history.get(p.id));
    const active=list.filter(p=>p.status==='active');
    nav.replaceChildren(...['نمای مدیریت','مسیر معاملات','میز پیگیری'].map((t,i)=>btn(t,()=>switchTo(i),tab===i?'current':'')));
    const focus=list.find(p=>p.id===selected)||list[0];
    const table=()=>div('work-box work-scroll',h('table',null,h('thead',null,h('tr',null,
      ['فایل','مسئول فعلی','مشاهده','اقدام به تماس','مرحله'].map(x=>h('th',null,x)))),
      h('tbody',null,list.slice(0,limit).map(p=>{
        const events=history.get(p.id);
        return h('tr',{class:tab===2&&focus===p?'chosen':'',on:{click:()=>inspect(p)}},
          h('td',null,btn([name(p),h('small',null,' #'+fa(p.no))],()=>{})),h('td',null,agent(p.agentId)),
          h('td',null,fa(events.length)),h('td',null,fa(count(events))),h('td',null,p.status==='active'?stages[p.stage??0]:'غیرفعال'));
      }))));
    const stats=team.map(t=>{const events=rows.filter(v=>v.by===t.id);return [t.name,events.length,count(events)]}).sort((a,b)=>b[2]-a[2]);
    const bars=(title,data)=>div('work-box work-pad stack',h('strong',null,title),
      !data.length?'داده‌ای موجود نیست':data.map(([label,views,calls])=>div('work-stat',
        div('work-row',label,h('small',null,fa(views)+' مشاهده · '+fa(calls)+' اقدام')),
        h('meter',{value:calls,max:Math.max(1,data[0][2])}))));
    const summary=div('work-metrics',...[
      ['فایل فعال',active.length],['فایل اختصاصی',active.filter(p=>p.exclusive).length],
      ['مشاهده',rows.length],['اقدام به تماس',count(rows)]
    ].map(([label,n])=>div('work-box work-pad',label,h('b',null,fa(n)))));
    body.replaceChildren(...[
      tab===0&&summary,
      tab===0&&div('work-split',bars('بیشترین اقدام به تماس بر اساس فایل',list.map(p=>[name(p),history.get(p.id).length,count(history.get(p.id))]).sort((a,b)=>b[2]-a[2]).slice(0,5)),bars('عملکرد به نام انجام‌دهنده',stats)),
      tab===1?h('small',null,'فقط فایل‌های فعال · کارت را جابه‌جا کنید یا مرحله را از منو انتخاب کنید.'):null,
      !list.length?div('work-box work-pad','فایلی پیدا نشد.'):tab===1?board(list):tab===2?div('work-split',table(),panel(focus)):table(),
      list.length>limit&&btn('نمایش بیشتر',()=>{limit+=40;draw()},'btn'),
      h('small',null,'مبنای گزارش، حداکثر ۲٬۰۰۰ مشاهدهٔ اخیر دفتر برای فایل‌های موجود است. اقدام به تماس به معنی برقراری تماس نیست.'),
      !tab&&inbox
    ].filter(Boolean));
  }
  root.append(div('work-head',h('strong',null,'دفتر معاملات'),nav),div('work-tools',search,staff),body);
  draw();return root;
}
