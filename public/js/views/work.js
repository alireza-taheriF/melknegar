import {menu} from './desk.js';
import { h,api,fa,errorToast,toast } from '../core.js';
import { route,layout,loadLedger,invalidate,render,go } from '../app.js';
import {fileToBase64,downscale} from './capture.js';
import {office} from './office.js';
import {finance} from './finance.js';
import {forecast} from '../flow.js';
import {purchasePlan} from '../flow.js';
import { createDemo } from '../demo.js';

const stack = (...items)=>h('div',{class:'stack'},...items);
const card = (title,...items)=>h('section',{class:'card stack',style:{padding:'16px'}},h('strong',null,title),...items);
const button = (text,click)=>h('button',{class:'btn primary',on:{click}},text);
const option = (value,label)=>h('option',{value},label);
const select = (...options)=>h('select',{class:'input',style:{width:'100%',padding:'10px'}},...options);
const time = at=>new Date(at).toLocaleString('fa-IR');

function workspace({route,layout,api,go,demo=false}){

route('/office',async()=>{
  const L=demo?await api('GET','/api/ledger'):await loadLedger(true);
  const {visits}=await api('GET','/api/visits');
  return layout({title:'مدیریت آژانس',backTo:'/',content:stack(!demo&&menu(),office(L,visits,api,demo,invalidate,demo?null:await inboxPanel()))});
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
    !demo&&h('a',{class:'btn',href:'#/network'},'همکاری با آژانس‌ها'),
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
  const market=await api("GET","/api/market");
  p.history=[...p.prices,...market.rows.filter(q=>q.city===p.city)].sort((a,b)=>b.date.localeCompare(a.date));
  const save=async b=>{await post({...b,project:p.id});toast('ثبت شد');render()};
  function documentForm(e={}){
    const kind=select(option('out','هزینه'),option('in','دریافت'));
    kind.value=e.income?'in':'out';
    const category=field('سرفصل','text',e.category),party=field('طرف حساب','text',e.party),
      total=field('کل مبلغ به تومان','number',e.total),dateField=field('تاریخ سند','date',e.date||today()),
      check=field('سهم چک از کل مبلغ','number',e.check||0),due=field('سررسید چک','date',e.due||'',true),
      serial=field('شماره چک','text',e.serial||'',true),note=field('شرح','text',e.note||'',true);
    return form(e.id?'ذخیره اصلاحات':'ثبت سند',[kind,dateField,category,party,total,check,serial,due,note],()=>save({
      action:e.id?'edit':'entry',entry:e.id,income:kind.value==='in',category:val(category),party:val(party),date:val(dateField),
      total:num(total),check:num(check),due:val(due),serial:val(serial),note:val(note)
    }));
  }
  const open=p.entries.filter(e=>e.check&&!e.cleared).sort((a,b)=>a.due.localeCompare(b.due));
  const records=card('دفتر تراکنش‌ها',p.entries.map(e=>{
    const row=h('details',null,h('summary',null,calendar(e.date)+' · '+e.category+' · '+e.party+' · '+(e.income?'دریافت ':'هزینه ')+cash(e.total)),
      h('p',null,e.note||'',e.check?' · چک '+e.serial+' · '+cash(e.check)+(e.cleared?' وصول شده':' باز'):''));
    if(!e.cleared)row.ontoggle=()=>{if(row.open&&!row.querySelector('form'))row.append(documentForm(e))};
    return row;
  }));
  const checks=card('چک‌های باز · '+fa(open.length),open.map(e=>h('div',{class:'work-row'},
    (e.due<=today()?'موعد پرداخت · ':'')+calendar(e.due)+' · '+e.party+' · '+e.serial+' · '+(e.income?'دریافتی ':'پرداختی ')+cash(e.check),
    button('ثبت وصول',async()=>{if(confirm('چک وصول شده؟'))try{await save({action:'clear',entry:e.id})}catch(err){errorToast(err)}}))));
  const tabs=h('div',{class:'work-tools'}),body=stack();
  const sections=[['امور مالی',[finance(p),checks,records]],['ثبت سند',[card('سند جدید',documentForm())]],
    ['مصالح و بازار',[marketPanel(p,market,save),needsPanel(p,save)]]];
  if(!demo)sections.push(['همکاری',[partners(p,save)]]);
  function display(i){
    tabs.replaceChildren(...sections.map(([label],j)=>h('button',{class:'btn'+(j===i?' primary':''),on:{click:()=>display(j)}},label)));
    body.replaceChildren(...sections[i][1]);
  }
  display(0);
  return layout({title:p.name,backTo:'/build',content:h('div',{class:'workspace stack'},tabs,body)});
});

function marketPanel(p,market,save){
  const material=field('مصالح و مشخصات دقیق'),unit=field('واحد'),source=field('منبع یا فروشنده'),
    price=field('تومان برای هر واحد','number'),date=field('تاریخ قیمت','date',today());
  return card('بازار '+p.city,market.at?'آخرین دریافت '+time(market.at):'هنوز داده خودکار دریافت نشده',
    h('details',null,h('summary',null,'ثبت استعلام'),
      form('افزودن قیمت',[material,unit,price,source,date],()=>save({action:'quote',material:val(material),
        unit:val(unit),price:num(price),date:val(date),source:val(source)}))),
    h('details',null,h('summary',null,'تاریخچه قیمت‌ها • '+fa(p.history.length)),
      p.history.slice(0,100).map(q=>h('p',null,calendar(q.date)+' • '+q.material+' / '+q.unit+' • '+cash(q.price)+' • '+q.source))));
}

function needsPanel(p,save){
  const draft=stack();
  function editor(item={}){
    const name=field('مشخصات مصالح','text',item.material||''),unit=field('واحد','text',item.unit||''),
      qty=field('نیاز کل طبق متره','number',item.quantity||''),bought=field('خرید قبلی','number',item.bought||0),
      deadline=field('تاریخ نیاز','date',item.deadline||''),
      factor=field('مصرف در هر متر مربع طبق نظر مهندس','number',item.perMeter||'',true);
    factor.lastChild.step='any';
    factor.lastChild.oninput=()=>{qty.lastChild.value=Math.ceil(num(factor)*p.area)};
    return form('تأیید و ذخیره نیاز',[name,unit,factor,qty,bought,deadline],
      ()=>save({action:'need',material:val(name),unit:val(unit),quantity:num(qty),bought:num(bought),deadline:val(deadline)}));
  }
  const text=h('textarea',{class:'input',placeholder:'نوع اسکلت، مرحله کار، متره، مصالح مورد نیاز و خریدهای قبلی…',required:true});
  const media=h('input',{type:'file',accept:'audio/*,image/*',class:'input'});
  const progress=h('small');
  media.onchange=async()=>{
    const file=media.files[0];if(!file)return;
    const image=file.type.startsWith('image/');
    progress.textContent='در حال خواندن…';media.disabled=true;
    try{
      const data=image?(await downscale(file)).blob:file;
      if(data.size>3000000)throw Error('فایل باید کمتر از ۳ مگابایت باشد');
      const r=await api('POST','/api/capture/'+(image?'image':'voice'),{data:await fileToBase64(data),mime:data.type});
      text.value+=(text.value?'\n':'')+r.transcript;
      progress.textContent='متن را قبل از استفاده بررسی کنید.';
    }catch(e){errorToast(e);progress.textContent=''}finally{media.disabled=false}
  };
  const extract=form('تحلیل شرح پروژه با هوش مصنوعی',[text],async()=>{
    const r=await api('POST','/api/materials',{project:p.id,text:text.value});
    draft.replaceChildren(...r.questions.map(q=>h('p',null,q)),...r.items.map(editor));
    if(!draft.childNodes.length)draft.append('اطلاعات بیشتری وارد کنید.');
  });
  const voice=window.SpeechRecognition||window.webkitSpeechRecognition;
  return card('برنامه مصالح','پیش‌نویس را با متره مهندس کنترل کنید. هر قلم را جدا تأیید کنید.',
    !demo&&h('label',{class:'stack'},'تبدیل عکس یا صدای فارسی به متن · تا ۶۰ ثانیه',media,progress),
    voice&&!demo?button('گفتار فارسی با سرویس مرورگر',()=>{
      const rec=new voice(); rec.lang='fa-IR';
      rec.onresult=e=>{text.value+=' '+e.results[0][0].transcript};
      rec.onerror=()=>toast('گفتار دریافت نشد','error');rec.start();
    }):null,demo?null:extract,draft,h('details',null,h('summary',null,'افزودن دستی'),editor()),
    p.needs.map(n=>{
      const left=Math.max(0,n.quantity-n.bought);
      const history=p.history.filter(q=>q.material===n.material&&q.unit===n.unit);
      const days=(Date.parse(n.deadline)-Date.parse(today()))/86400000;
      const horizon=Math.min(30,days);
      const f=forecast(history,today(),horizon);
      return card(n.material+' • مانده '+fa(left)+' '+n.unit,calendar(n.deadline),
        !left?'تأمین شده':days<=0?'موعد تأمین رسیده':f?
        'روند خطی '+fa(f.n)+' روز داده • برآورد '+fa(horizon)+' روز آینده '+cash(f.estimate)+' • خطای برازش '+cash(f.spread):
        'برای پیش‌بینی حداقل ۷ روز قیمت تازه و سابقه‌ای به طول افق پیش‌بینی لازم است.',
        advisor(p,n,history,left,f,horizon),
        left&&!demo?invite(p,n):null,
        h('details',null,h('summary',null,'اصلاح مقادیر با همان نام و واحد'),editor(n)));
    }));
}

function advisor(p,n,history,left,f,horizon){
  if(!left && !history.length) return null;
  const holding=field('هزینه اضافه حمل، انبار و سرمایه برای هر واحد تا موعد • تومان','number',0);
  const storage=field('ظرفیت انبار به واحد کالا','number',left);
  const result=stack();
  function compute(){
    if(!f||!left)return;
    const plan=purchasePlan(p.entries,n.deadline,left,f,num(holding),num(storage));
    result.replaceChildren('ذخیره چک‌ها '+cash(plan.reserve)+' • وجه آزاد '+cash(plan.available),
      h('p',null,'آخرین نرخ روزانه '+cash(f.last)+' • اختلاف برآوردی خرید کل امروز با '+fa(horizon)+' روز دیگر '+cash(Math.round((f.estimate-f.last-num(holding))*left))),
      h('strong',null,plan.qty?'خرید زودتر تا '+fa(plan.qty)+' '+n.unit+' • صرفه‌جویی احتمالی '+cash(plan.benefit):
        'مزیت کافی برای خرید زودتر یا ظرفیت مالی و انبار وجود ندارد.'),
      h('small',null,'هر قلم مستقل بررسی می‌شود. بودجه مشترک است و پیش‌بینی تضمین ندارد.'));
  }
  holding.oninput=storage.oninput=compute;
  compute();
  const actual=field('قیمت واقعی هر واحد • تومان','number');
  const quantity=field('مقدار خرید','number',n.bought||left);
  const extra=field('کل هزینه اضافه در تاریخ جایگزین','number',0);
  const quote=select(...history.map((q,i)=>option(String(i),calendar(q.date)+' • '+q.source+' • '+cash(q.price))));
  const diff=h('strong');
  return stack(f&&left?stack(holding,storage,result):null,history.length?h('details',null,
    h('summary',null,'اگر در تاریخ دیگری می‌خریدم؟'),
    form('مقایسه',[actual,quantity,quote,extra],()=>{
      const saving=(num(actual)-history[Number(quote.value)].price)*num(quantity)-num(extra);
      diff.textContent=(saving<0?'هزینه بیشتر ':'صرفه‌جویی ')+cash(Math.abs(saving));
    }),diff):null);
}

async function inboxPanel(){
  const data=await api('GET','/api/inbox');
  return card('صندوق سازندگان','کد دریافت دفتر',h('code',null,data.code),data.items.map(({id,city,data:d})=>{
    const review=async accept=>{
      try{
        const res=await api('POST','/api/inbox',{id,accept});
        invalidate();
        if(res.propertyId) go('/files/'+res.propertyId); else render();
      }catch(e){errorToast(e)}
    };
    return card(d.title,city+' • '+d.neighborhood+' • '+fa(d.area)+' متر • '+cash(d.price),
      d.ownerName+' • '+d.ownerPhone,button('پذیرش به عنوان فایل اختصاصی',()=>review(true)),
      button('رد پیشنهاد',()=>review(false)));
  }));
}
function partners(p,save){
  const target=field('کد دفتر مقصد'),title=field('عنوان واحد'),phone=field('موبایل تماس','tel'),
    area=field('متراژ','number'),price=field('قیمت کل به تومان','number'),neighborhood=field('محله'),
    deal=select(option('sale','فروش'),option('presale','پیش‌فروش'));
  return card('همکاری با دفتر و تأمین‌کننده',
    h('details',null,h('summary',null,'معرفی آپارتمان به یک آژانس'),
      form('ارسال به مدیر دفتر',[target,title,deal,area,price,neighborhood,phone],async()=>{
        if(!confirm('نام شما، شهر و مشخصات این فرم به دفتر '+val(target)+' ارسال شود؟'))return;
        await api('POST','/api/offer',{project:p.id,target:val(target),title:val(title),phone:val(phone),
          deal:deal.value,area:num(area),price:num(price),neighborhood:val(neighborhood)});
        toast('ارسال شد');
      })),
    (p.bids||[]).map(b=>{
      const review=async accept=>{try{await save({action:'review',accept,token:b.token})}catch(e){errorToast(e)}};
      return card('قیمت پیشنهادی تأییدنشده • '+b.source,b.material+' / '+b.unit+' • '+cash(b.price),
        button('تأیید و ثبت در تاریخچه',()=>review(true)),button('رد',()=>review(false)));
    }));
}
function invite(p,n){
  const link=h('input',{class:'input',readonly:true,placeholder:'پیوند اختصاصی برای یک فروشنده'});
  return stack(button('ساخت پیوند استعلام هفت‌روزه',async()=>{
    try{
      const r=await api('POST','/api/rfq',{project:p.id,material:n.material,unit:n.unit});
      link.value=location.origin+'/#/bid/'+r.token;
      link.select();
    }catch(e){errorToast(e)}
  }),link);
}

}
workspace({route,layout,api,go});
let tryIt;
workspace({
  demo:true, api:(...args)=>(tryIt ??= createDemo())(...args),
  route:(path,view)=>route('/demo'+path,view,{public:true}),
  go:path=>go('/demo'+path),
  layout:({title,content,backTo})=>h('main',{class:'trial'},
    h('header',null,h('strong',null,'پلاک‌نگار • دمو'),h('a',{href:'#/login'},'خروج از دمو')),
    h('nav',null,h('a',{href:'#/demo/office'},'مدیریت آژانس'),h('a',{href:'#/demo/build/sample'},'ساخت‌وساز'),
      h('a',{href:'#/demo/build'},'پروژه‌ها')),
    h('p',{class:'muted small'},'داده‌ها فرضی‌اند. تغییرات فقط تا بازخوانی صفحه می‌مانند. اطلاعات واقعی وارد نکنید.'),
    h('h1',null,title),content)
});

route('/bid/:token',async({params})=>{
  const path='/api/bid/'+params.token;
  const r=await api('GET',path);
  const source=field('نام فروشنده و راه تماس'),price=field('قیمت واحد به تومان','number');
  const box=card('استعلام خرید • '+r.city,r.material+' • '+fa(r.quantity)+' '+r.unit+' • '+calendar(r.deadline),
    form('ارسال قیمت به سازنده',[source,price],async()=>{
      await api('POST',path,{source:val(source),price:num(price)});
      box.replaceChildren('پیشنهاد شما ثبت شد.');
    }));
  return box;
},{public:true});
