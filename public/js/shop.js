import {h,api,fa,errorToast,toast,en} from './core.js';
import {render} from './app.js';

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
  const {used,limit,prices:p,orders,slug}=await api('GET',path);
  const box=h('section',{class:'card pad stack'},h('strong',null,admin?'فروش صندلی و زیردامنه':'ظرفیت آژانس و خرید'));
  async function send(data){
    await api('POST',path,data);
    toast('ثبت شد');render();
  }
  if(admin){
    const seat=field('هر صندلی اضافه، تومان',p.seat||0,'number'),domain=field('زیردامنه، تومان',p.domain||0,'number');
    const card=field('شماره کارت مقصد',p.card),holder=field('نام صاحب کارت',p.holder);
    box.append(h('details',null,h('summary',null,'تعرفه و کارت مقصد · صفر برای توقف فروش'),
      h('div',{class:'stack'},seat,domain,card,holder,button('ذخیره تعرفه',()=>send({action:'prices',
        seat:+seat.lastChild.value,domain:+domain.lastChild.value,card:card.lastChild.value,holder:holder.lastChild.value})))));
  }else{
    box.append(h('strong',null,fa(used)+' از '+fa(limit)+' صندلی در استفاده یا انتظار تأیید'),
      h('small',null,'دو مشاور رایگان‌اند. مدیر صندلی مصرف نمی‌کند. غیرفعال کردن مشاور صندلی‌اش را آزاد می‌کند.'));
    if(slug)box.append(h('a',{href:'https://'+slug+'.pelaknegar.ir',dir:'ltr'},slug+'.pelaknegar.ir'));
    if(!p.seat&&!p.domain)box.append('فروش پس از تعیین تعرفه توسط مدیرکل باز می‌شود.');
    else if(!orders.some(o=>o.status==='pending')){
      const seats=field('تعداد صندلی اضافه · '+money(p.seat),0,'number'),domain=field('زیردامنه اختیاری · '+money(p.domain));
      domain.lastChild.placeholder='shahed';domain.lastChild.dir='ltr';
      const total=h('strong'),ref=field('کد پیگیری رسید کارت‌به‌کارت');
      const image=h('input',{type:'file',accept:'image/jpeg,image/png,image/webp'});
      function quote(){
        const n=+seats.lastChild.value,s=domain.lastChild.value.trim().toLowerCase();
        const amount=n*p.seat+(s?p.domain:0);
        total.textContent='جمع پرداخت یک‌باره ‌ '+money(amount)+(s?' · '+s+'.pelaknegar.ir':'');
        return {seats:n,slug:s,amount};
      }
      seats.oninput=domain.oninput=quote;quote();
      box.append(h('div',{class:'stack'},p.seat?seats:null,!slug&&p.domain?domain:null,total,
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
      fa(o.seats)+' صندلی '+(o.slug?o.slug+'.pelaknegar.ir':''),
      h('small',null,new Date(o.at).toLocaleString('fa-IR')+' · پیگیری '+o.receipt));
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
