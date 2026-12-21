import {h,api,fa,errorToast,toast,en} from './core.js';
import {render} from './app.js';

export const names={seat:'صندلی دائمی',domain:'زیردامنه',pro30:'حرفه‌ای ۵ نفره · ۳۰ روز',pro365:'حرفه‌ای ۵ نفره · ۳۶۵ روز',team30:'تیمی ۱۵ نفره · ۳۰ روز',team365:'تیمی ۱۵ نفره · ۳۶۵ روز'};
const summary=p=>Object.keys(names).filter(k=>p[k]).map(k=>names[k]+' '+money(p[k])).join(' / ')||'فروش بسته است';
const money=x=>x.toLocaleString('fa-IR')+' تومان';
const field=(title,value='',type='text')=>h('label',{class:'stack'},title,h('input',{class:'input',type,value,min:0}));
function button(text,run){
  const el=h('button',{class:'btn primary',type:'button'},text);
  el.onclick=async()=>{
    el.disabled=true;
    try{await run()}catch(e){errorToast(e)}finally{el.disabled=false}
  };
  return el;
}
async function receipt(input){
  const file=input.files[0];
  if(!file)return '';
  if(file.size>10000000)throw Error('تصویر باید کمتر از ۱۰ مگابایت باشد');
  const bitmap=await createImageBitmap(file);
  const c=document.createElement('canvas'),s=Math.min(1,1100/Math.max(bitmap.width,bitmap.height));
  c.width=bitmap.width*s;c.height=bitmap.height*s;
  c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);
  bitmap.close();
  return c.toDataURL('image/jpeg',.76);
}
export async function storePanel(tenants){
  const admin=!!tenants,path=admin?'/api/admin/shop':'/api/shop';
  const {used,limit,prices:p,orders,slug,draft,term,until,code}=await api('GET',path);
  const box=h('section',{class:'card pad stack'},h('strong',null,admin?'فروش صندلی و زیردامنه':'ظرفیت آژانس و خرید'));
  async function send(data){
    await api('POST',path,data);
    toast('ثبت شد');render();
  }
  if(admin){
    const q=draft||p;
    const fields=Object.entries(names).map(([k,name])=>[k,field(name+' · تومان',q[k]||0,'number')]);
    const card=field('شماره کارت مقصد',q.card),holder=field('نام صاحب کارت',q.holder);
    box.append(h('details',null,h('summary',null,'تعرفه و کارت مقصد · صفر برای توقف فروش'),
      h('div',{class:'stack'},'فعال · '+summary(p),fields.map(x=>x[1]),card,holder,
      button('ذخیره پیش‌نویس',()=>send({action:'prices',...Object.fromEntries(fields.map(([k,f])=>[k,+f.lastChild.value])),card:card.lastChild.value,holder:holder.lastChild.value})),
      draft&&h('div',{class:'stack'},'پیش‌نویس ذخیره‌شده · '+summary(draft)+' · '+draft.card+' · '+draft.holder,
      button('تأیید و انتشار پیش‌نویس ذخیره‌شده',()=>{if(confirm('تعرفه و کارت ذخیره‌شده فعال شوند؟ تغییرات ذخیره‌نشده اعمال نمی‌شوند.'))return send({action:'publish',revision:draft.revision})})))));
    box.append('وصولی تأییدشده · '+money(orders.filter(o=>o.status==='approved').reduce((n,o)=>n+o.amount,0)));
  }else{
    box.append(h('strong',null,fa(used)+' از '+fa(limit)+' صندلی در استفاده یا انتظار تأیید'),
      h('small',null,'دو مشاور رایگان‌اند. مدیر صندلی مصرف نمی‌کند. غیرفعال کردن مشاور صندلی‌اش را آزاد می‌کند.'));
    if(slug)box.append(h('a',{href:'https://'+slug+'.pelaknegar.ir',dir:'ltr'},slug+'.pelaknegar.ir'));
    box.append('کد معرفی شما · '+code+' · با نخستین خرید طرح توسط آژانس معرفی‌شده، ۳۰ روز هدیه می‌گیرید.');
    if(until)box.append(names[term]+' · '+(until<Date.now()?'منقضی شده':'تا')+' '+new Date(until).toLocaleDateString('fa-IR'));
    else box.append(button('شروع ۳۰ روز آزمایشی · ۵ مشاور',()=>{if(confirm('ظرفیت آزمایشی از امروز شروع شود؟'))return send({action:'trial'})}));
    if(!Object.keys(names).some(k=>p[k]))box.append('فروش پس از تعیین تعرفه توسط مدیرکل باز می‌شود.');
    else if(!orders.some(o=>o.status==='pending')){
      const seats=field('تعداد صندلی اضافه · '+money(p.seat),0,'number'),domain=field('زیردامنه اختیاری · '+money(p.domain));
      domain.lastChild.placeholder='shahed';domain.lastChild.dir='ltr';
      const total=h('strong'),ref=field('کد پیگیری رسید کارت‌به‌کارت');
      const image=h('input',{type:'file',accept:'image/jpeg,image/png,image/webp'});
      const select=h('select',{class:'input'},h('option',{value:''},'بدون طرح دوره‌ای'),Object.keys(names).slice(2).filter(k=>p[k]).map(k=>h('option',{value:k},names[k]+' · '+money(p[k]))));
      const invite=field('کد معرف اختیاری · نخستین خرید طرح');
      function quote(){
        const n=+seats.lastChild.value,s=domain.lastChild.value.trim().toLowerCase();
        const amount=n*p.seat+(s?p.domain:0)+(p[select.value]||0);
        total.textContent='جمع پرداخت یک‌باره ‌ '+money(amount)+(s?' · '+s+'.pelaknegar.ir':'');
        return {seats:n,slug:s,amount,term:select.value,invite:invite.lastChild.value.trim()};
      }
      select.onchange=seats.oninput=domain.oninput=quote;quote();
      box.append(h('div',{class:'stack'},'تمدید دستی است. صندلی دائمی جدا محاسبه می‌شود. با پایان طرح، ثبت مشاور جدید تا آزاد شدن ظرفیت محدود می‌شود.',select,invite,p.seat?seats:null,!slug&&p.domain?domain:null,total,
        !slug&&p.domain?button('بررسی آزاد بودن نشانی',async()=>{
          const {slug}=quote();
          await api('GET','/api/shop/available?slug='+encodeURIComponent(slug));
          toast(slug+'.pelaknegar.ir در حال حاضر آزاد است');
        }):null,
        h('small',null,'قبل از واریز، آزاد بودن نشانی را بررسی کنید. نشانی هنگام ثبت رسید رزرو می‌شود.'),
        h('b',{dir:'ltr'},p.card.match(/.{4}/g).join(' ')),p.holder,ref,h('label',null,'تصویر رسید (اختیاری)',image),
        button('ثبت رسید برای بررسی',async()=>send({...quote(),receipt:en(ref.lastChild.value.trim()),image:await receipt(image)}))));
    }
  }
  for(const o of orders){
    const pending=o.status==='pending';
    const row=h('div',{class:'stack card pad'},
      h('strong',null,(tenants?.[o.tenantId]||'')+' · '+money(o.amount)+' · '+({pending:'در انتظار بررسی',approved:'تأیید شد',rejected:'رد شد'})[o.status]),
      (names[o.term]||'')+' · '+fa(o.seats)+' صندلی دائمی '+(o.slug?o.slug+'.pelaknegar.ir':''),
      h('small',null,new Date(o.at).toLocaleString('fa-IR')+' · پیگیری '+o.receipt));
    if(o.status==='approved')row.append(button('چاپ رسید '+o.id,()=>{
      const copy=row.cloneNode(true);copy.querySelectorAll('button,img').forEach(el=>el.remove());
      copy.prepend(h('h2',null,'پلاک‌نگار · رسید '+o.id));copy.id='print-order';document.body.append(copy);
      try{window.print()}finally{copy.remove()}
    }));
    if(admin&&o.hasImage)row.append(button('مشاهدهٔ تصویر رسید',async()=>{
      const {image}=await api('GET',path+'/'+o.id);
      row.append(h('img',{src:image,alt:'رسید',style:{maxWidth:'100%'}}));
    }));
    if(admin&&pending){
      if(o.slug)row.append('اتصال امن زیردامنه پیش از فعال‌سازی به‌صورت خودکار بررسی می‌شود.');
      for(const approve of [true,false])row.append(button(approve?'تأیید واریز و فعال‌سازی':'رد سفارش',()=>{
        if(confirm(approve?'واریز را با گردش حساب تطبیق داده‌اید؟':'سفارش رد شود؟'))return send({id:o.id,approve});
      }));
    }
    box.append(row);
  }
  return box;
}
