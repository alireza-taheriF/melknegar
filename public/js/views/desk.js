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
export const menu=()=>h('div',{class:'work-tools'},link('تقویم','calendar'),link('حساب و قرارداد','accounts'),link('مشتری‌ها','clients'),owner()&&link('مدیریت','office'),owner()&&link('کنترل دفتر','audit'),owner()&&link('تحلیل فروش','insights'),owner()&&link('شبکه همکاری','network'),owner()&&link('ویترین','website'),link('تنظیمات','settings'));
export const page=(title,...xs)=>layout({title,backTo:'/',content:h('div',{class:'workspace stack'},menu(),xs)});

const welcome=document.getElementById('intro').cloneNode(true);
welcome.removeAttribute('id');
route('/welcome',()=>{
  const el=welcome.cloneNode(true);
  if(state.user){
    const header=el.querySelector('header .pair');
    header.replaceChildren(h('a',{class:'ink',href:'#/signin'},'ورود به پنل من'));
  }
  const tabs=el.querySelectorAll('.role-preview button');
  tabs.forEach((tab,i)=>tab.onclick=()=>{
    tabs.forEach(t=>t.setAttribute('aria-pressed',String(tab===t)));
    const copy=(selector,value)=>{el.querySelector(selector).textContent=value??welcome.querySelector(selector).textContent};
    const title=el.querySelector('h1');
    title.replaceChildren(...welcome.querySelector('h1').cloneNode(true).childNodes);
    if(i)title.replaceChildren('از خرید مصالح',h('br'),h('em',null,'تا تسویهٔ چک.'));
    copy('.pitch p',i?'هزینهٔ هر خرید و موعد چک‌ها را ثبت کنید. روی نمودار ببینید بودجه کجا خرج شده و برای خرید بعدی چقدر پول دارید.':null);
    copy('.pitch small',i?'دموی تعاملی با دادهٔ نمونه، بدون ثبت‌نام':null);
    copy('.pitch .ink',i?'پروژه‌ام را بسازم ←':null);
    el.querySelector('.pitch .ink').href='#/signup?portal='+(i?'builder':'agency');
    const demo=i?'#/demo/build/sample':'#/demo/office';
    copy('.try-demo',i?'دموی ساخت‌وساز ◁':null);
    el.querySelector('.try-demo').href=demo;
    const image=el.querySelector('.photo-pn img');
    image.src=i?'/img/sample0.jpg':'/img/sample4.jpg';
    image.alt=i?'نمونه پروژه ساختمانی':'خانه‌ای با نمای مدرن در غروب';
    copy('.photo-pn span',i?'نمونهٔ حساب پروژه':null);
    copy('.ticket b',i?'چک خرید میلگرد':null);
    copy('.ticket time',i?'۲۵ مهر':null);
    copy('.ticket strong',i?'۲۰۰ میلیون تومان':null);
    copy('.ticket small',i?'پروژهٔ سپید · مرحلهٔ اسکلت':null);
    copy('.ticket a',i?'دیدن نمودار هزینه‌ها ←':null);
    el.querySelector('.ticket a').href=demo;
  });
  for(const btn of el.querySelectorAll('[data-section]'))btn.onclick=()=> (el.querySelector('#'+btn.dataset.section)||el).scrollIntoView({behavior:'smooth'});
  el.querySelector('footer span').append(versionBadge());
  Promise.all([api('GET','/api/rates'),import('../shop.js')]).then(([p,{names}])=>{for(const k of Object.keys(names))if(p[k])el.querySelector('#rates').append(h('p',null,names[k]+' · '+money(p[k]))) }).catch(()=>{});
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

export function branded(){
 return !window.pnMainSite;
}
route('/website',async()=>{
 const L=await loadLedger(true),{site:s={},slug,views,leads,domain}=await api('GET','/api/site');
 const live=h('input',{type:'checkbox',checked:s.live}),bio=input('معرفی دفتر','text',s.bio),color=input('','color',s.color||'#115744'),phone=input('موبایل عمومی','tel',s.phone);
 const logo=input('','file');logo.accept='image/png,image/jpeg,image/webp';
 const staff=L.team.filter(t=>t.active).map(x=>({...x,checked:h('input',{type:'checkbox',checked:s.team?.includes(x.id)})}));
 const host=input('example.ir'),base=slug?'https://'+slug+'.pelaknegar.ir':'';
 const prop=pick(L.properties.map(p=>[p.id,fa(p.no)+' · '+(p.title||p.neighborhood||'')]));
 const info=input('توضیح عمومی بدون مشخصات مالک'),point=input('مختصات تقریبی مثل 36.3,59.6'),image=h('input',{type:'checkbox'});
 const publish=h('input',{type:'checkbox'});
 prop.onchange=()=>{
   const pc=L.properties.find(p=>p.id===prop.value)?.publicCard;
   publish.checked=!!pc;image.checked=!!pc?.image;point.value=pc?.point?.join(',')||'';info.value=pc?.summary||'';
 };prop.onchange();
 return page('ویترین دفتر',metrics([['بازدید صفحه',fa(views)],['درخواست دریافتی',fa(leads)]]),
   block(slug?h('a',{href:base,target:'_blank',rel:'noopener'},base):link('خرید نشانی در تنظیمات','settings'),
    label('نمایش عمومی سایت',live),bio,phone,label('رنگ دفتر',color),label('لوگوی جدید',logo),'نام مشاوران منتخب و لینک اختصاصی آن‌ها عمومی می‌شود.',
    staff.map(x=>h('div',{class:'work-row'},h('label',null,x.checked,' ',x.name),base&&x.checked.checked&&h('a',{href:base+'/#/showroom?agent='+x.id},'لینک مشاور'))),
    action('ذخیره تنظیمات سایت',async()=>{
      let data;
      if(logo.files[0]){
        const {downscale,fileToBase64}=await import('./capture.js');
        data='data:image/jpeg;base64,'+await fileToBase64((await downscale(logo.files[0],250)).blob);
      }
      return save('site',{bio:bio.value,live:live.checked,phone:phone.value,color:color.value,team:staff.filter(x=>x.checked.checked).map(x=>x.id),logo:data});
    })),
   L.properties.length?block('انتخاب فایل برای انتشار',prop,info,point,h('label',null,image,' انتشار عکس فعلی ملک'),h('label',null,publish,' انتشار مشخصات عمومی و قیمت'),
    action('ذخیره وضعیت فایل',()=>save('site',{property:prop.value,publish:publish.checked,image:image.checked,point:point.value,summary:info.value}))):link('ثبت ملک','files/new'),
   slug&&block('دامنهٔ شخصی',domain||'', 'دامنه را به پروژه در ورسل متصل کنید. برای اثبات مالکیت، رکورد TXT با نام ‎_pelaknegar‎ و مقدار زیر بسازید.',h('code',null,state.user.tenantId),host,action('بررسی مالکیت',()=>save('site',{domain:host.value}))));
});
route('/showroom',async({query})=>{
 let data;
 try{data=await api('GET','/api/showroom')}catch{return block('ویترین فعالی در این نشانی وجود ندارد.',link('ورود اعضای دفتر','login'))}
 const {name,team,bio,phone,color,logo,cards}=data;
 document.title=name+' | املاک و درخواست بازدید';
 document.querySelector('meta[name=description]').content=bio||name;
 api('POST','/api/showroom',{view:true}).catch(()=>{});
 const q=input('جست‌وجوی محله'),max=input('سقف قیمت فروش','number'),list=h('div',{class:'grid2'}),form=h('div',{class:'stack'});
 const agent=pick([['','مدیر دفتر'],...team.map(x=>[x.id,x.name])]);
 if(team.some(x=>x.id===query.get('agent')))agent.value=query.get('agent');
 function contact(c){
   const customer=input('نام شما'),mobile=input('موبایل','tel'),note=input('شرح درخواست'),due=input('','datetime-local');
   const kind=pick(c?[['visit','درخواست بازدید فایل '+fa(c.no)]]:[['buy','خرید ملک'],['sell','فروش ملک']]);
   form.replaceChildren(block(kind,customer,mobile,label('ارجاع به',agent),note,c&&label('زمان پیشنهادی · پس از تماس دفتر قطعی می‌شود',due),
    action('ارسال به '+name,async()=>{
      await api('POST','/api/showroom',{kind:kind.value,no:c?.no,name:customer.value,phone:mobile.value,note:note.value,due:new Date(due.value).getTime(),agent:agent.value});
      form.replaceChildren('درخواست برای دفتر ارسال شد.');
    })));
   form.scrollIntoView({block:'center'});
 }
 function draw(){
  const nodes=cards.filter(x=>(x.neighborhood||'').includes(q.value)&&(!max.value||x.price&&x.price<=+max.value)).map(c=>{
    const cover=h('div',{class:'sitepic'});
    if(c.image)api('GET','/api/showroom/'+c.no).then(({photo})=>{if(photo)cover.append(h('img',{src:photo,alt:c.neighborhood||name}),h('b',null,name))}).catch(()=>{});
    return block(cover,h('strong',null,(c.neighborhood||'ملک')+' ‌ '+(c.area?fa(c.area)+' متر':'')+' · '+fa(c.no)),c.summary,
     c.deal==='rent'?'ودیعه '+money(c.deposit||0)+' · اجاره '+money(c.rent||0):c.price?money(c.price):'قیمت توافقی',
     c.point&&h('a',{target:'_blank',rel:'noopener',href:'https://www.openstreetmap.org/?mlat='+c.point[0]+'&mlon='+c.point[1]},'موقعیت تقریبی روی نقشه'),
     action('درخواست بازدید',()=>contact(c)));
  });
  list.replaceChildren(...nodes);if(!nodes.length)list.append('ملکی با این مشخصات پیدا نشد.');
 }
 q.oninput=max.oninput=draw;draw();
 return h('main',{class:'container stack workspace',style:{paddingBlock:'32px','--tint':color}},h('div',{class:'work-head',style:{background:color}},
   logo&&h('img',{src:logo,style:{width:'72px',height:'72px',borderRadius:'50%'},alt:name}),h('h1',null,name),h('a',{href:'#/signin',style:{color:'white'}},'ورود اعضا')),
   bio,phone&&h('a',{href:'tel:'+phone},fa(phone)),action('ثبت درخواست خرید یا فروش',()=>contact()),form,h('div',{class:'work-tools'},q,max),list);
},{public:true});

function salesFlow(flow){
  const svg=h('svg',{viewBox:'0 0 640 220',role:'img','aria-label':'مسیر مشتریان '+flow.join('، ')});
  const height=n=>130*n/flow[0];
  const names=['مشتری','تماس','بازدید','قرارداد'];
  flow.forEach((n,i)=>{
    const x=570-i*165;
    const text=(y,label)=>h('text',{svg:true,x,y,'text-anchor':'middle',fill:'currentColor','font-size':18},label);
    svg.append(text(22,names[i]+' '+fa(n)),h('rect',{svg:true,x:x-5,y:38,width:10,height:height(n),fill:'#148771'}));
    if(i===3)return;
    const next=flow[i+1];
    for(const [count,start,drop,color] of [[next,0,0,'#1aaa9066'],[n-next,height(next),20,'#db984644']]){
      if(!count)continue;
      const y=38+start;
      svg.append(h('path',{svg:true,d:'M'+(x-5)+' '+(y+height(count)/2)+' c-75 0 -80 '+drop+' -155 '+drop,fill:'none',stroke:color,'stroke-width':height(count)}));
    }
    svg.append(text(211,'توقف '+fa(n-next)));
  });
  return svg;
}
route('/insights',async()=>{
 const r=await api('GET','/api/insights');
 const sections=[
   block(h('b',null,'چه کسی پیگیری می‌خواهد؟'),fa(r.late)+' قرار عقب‌افتاده · '+fa(r.cold.length)+' مشتری فعال بدون تماس یا بازدید ثبت‌شده در ۷ روز اخیر',link('تقویم','calendar'),r.cold.slice(0,30).map(c=>link((c.name||'بدون نام')+' · '+fa(c.days)+' روز','clients/'+c.id))),
   block(h('b',null,'برای فایل‌های تازه به چه کسی زنگ بزنم؟'),'بهترین تطبیق با امتیاز ۸۰ به بالا برای ۲۰ فایل آخر هفتهٔ اخیر، بر اساس معیارهای ثبت‌شده',
     r.matches.length?r.matches.map(m=>block(fa(m.score)+'٪ · '+fa(m.reasons.join(' · ')),link('ملک','files/'+m.property),link(m.name||'مشتری','clients/'+m.client))):'فعلاً تطبیقی پیدا نشد.'),
   block(h('b',null,'کدام فایل‌ها ارزان‌ترند؟'),'قیمت هر متر بیش از ۱۰٪ پایین‌تر از میانهٔ فایل‌های فروش فعال همین دفتر در محله، نوع و بازهٔ ۲۵ متری یکسان. حداقل چهار نمونه لازم است. سن و کیفیت بنا را جدا بررسی کنید.',
     r.cheap.length?r.cheap.map(p=>link(p.hood+' · '+fa(p.discount)+'٪ پایین‌تر در '+fa(p.n)+' فایل','files/'+p.id)):'نمونهٔ واجد شرایط نداریم.'),
   block(h('b',null,'عملکرد مسئول فعلی مشتری‌ها'),r.agents.map(a=>block(a.name,metrics([['مشتری',fa(a.count)],['تلاش تماس',fa(a.calls)],['تبدیل به قرارداد',fa(Math.round(a.sold/a.count*100))+'٪'],['میانگین ساعت تا اولین تلاش',a.hours===null?'—':fa(a.hours)]]))))
 ];
 const answer=h('div',null,sections[0]),question=input('مثلاً کدام فایل ارزان است؟');
 function ask(i){answer.replaceChildren(sections[i]||'دربارهٔ پیگیری، تطبیق، قیمت یا عملکرد مشاور بپرسید.')}
 return page('تحلیل فروش',metrics(r.months.map((m,i)=>[i?'۳۰ روز قبل':'۳۰ روز اخیر',fa(m.count)+' قرارداد · '+money(m.fees)+' کمیسیون'])),
   block(h('b',null,'مسیر فروش · مشتریان یکتا'),r.flow[0]?salesFlow(r.flow):'هنوز مشتری ندارید.',
   'فقط مراحل ثبت‌شده به ترتیب شمارش می‌شوند. تماس یعنی تلاش ثبت‌شده در تقویم یا سوابق باز کردن فایل (حداکثر ۲۰۰۰ بازدید اخیر). توقف یعنی مرحلهٔ بعد ثبت نشده است.'),
   block('دستیار دفتر · گزارش خلاصه در گفت‌وگوی خصوصی ربات با /report',question,action('پرسش',()=>ask([/پیگیر|عقب|فراموش/,/زنگ|تطبیق|تازه/,/قیمت|ارزان/,/مشاور|عملکرد/].findIndex(x=>x.test(question.value)))),
    h('div',{class:'work-tools'},['پیگیری','تطبیق '+fa(r.matches.length),'قیمت','مشاوران'].map((x,i)=>action(x,()=>ask(i),'btn')))),answer);
});

route('/network',async()=>{
 const {options,rows,builder}=await api('GET','/api/network');
 const phone=input('موبایل کاری','tel'),source=pick(options),area=input('متراژ','number'),price=input('قیمت کل به تومان','number'),hood=input('فقط محله');
 const consent=input('','checkbox');
 const post=data=>save('network',{...data,phone:phone.value,consent:consent.checked});
 const states={pending:'در انتظار',accepted:'پذیرفته شده',rejected:'رد شده',done:'پایان همکاری',cancelled:'لغو شده'};
 const cards=rows.map(r=>{
   const unit=r.unit,share=input('سهم درخواستی خودم از کمیسیون، درصد','number');
   const send=(action,bid,rating)=>post({id:r.id,action,bid,rating,share:+share.value});
   return block(h('b',null,(r.own?'انتشار من':'همکاری')+' · '+(r.builder?'سازنده':'آژانس')+' · '+date(r.at)),
     unit?[unit.neighborhood,fa(unit.area)+' متر',money(unit.price),unit.deal==='presale'?'پیش‌فروش':'فروش'].join(' · '):'فایل از دسترس خارج شده',
     r.matches>0&&fa(r.matches)+' مشتری سازگار در دفتر شما',
     r.bids.map(b=>block(fa(b.share)+'٪ سهم آژانس همکار · '+states[b.status]+' · '+date(b.at),
       b.contact&&h('a',{href:'tel:'+b.contact},'شماره کاری '+b.contact),
       r.own&&!r.closed&&b.status==='pending'&&[action('پذیرش و تبادل شماره کاری',()=>{if(confirm('فقط همین پیشنهاد پذیرفته شود؟'))return send('accept',b.id)}),action('رد',()=>send('reject',b.id),'btn')],
       r.own&&b.status==='accepted'&&action('اتمام همکاری',()=>send('finish',b.id)),
       b.rating?'امتیاز '+fa(b.rating)+' از ۵':!r.own&&b.status==='done'&&h('div',{class:'work-tools'},'امتیاز شما',[1,2,3,4,5].map(n=>action(fa(n),()=>send('rate',b.id,n),'btn'))))),
     r.closed&&(!r.own||r.unit)?'بسته':r.own?action('لغو انتشار',()=>send('withdraw'),'btn'):!r.bids.length&&[share,action('ارسال پیشنهاد با شماره کاری بالا',()=>send('bid'))]);
 });
 return layout({title:'شبکه همکاری',backTo:builder?'/build':'/office',content:h('div',{class:'workspace stack'},!builder&&menu(),
  block('فقط مدیران آژانس‌ها خلاصهٔ ملک را می‌بینند. شماره‌های کاری بعد از پذیرش ردوبدل می‌شوند. اطلاعات شخصی در محله ننویسید.',phone,
    h('label',null,consent,' اجازهٔ انتشار خلاصه و تبادل شماره کاری را دارم.'),
    options.length?h('details',null,h('summary',null,builder?'معرفی واحد پیش‌فروش':'انتشار ملک غیرانحصاری'),h('div',{class:'stack'},source,builder&&[hood,area,price],action('انتشار در شبکه',()=>post({action:'publish',source:source.value,area:+area.value,price:+price.value,neighborhood:hood.value})))):'برای انتشار، پروژه یا ملک فروش فعال با قیمت و متراژ لازم است.'),
  cards.length?cards:'هنوز موردی منتشر نشده است.')});
});
