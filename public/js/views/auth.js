import { versionBadge, h, icon, api, busy, errorToast, toast, wordmark } from '../core.js';
import { route, go, state } from '../app.js';

const homeFor = (u) => (u.mustChange ? '/password' : u.staff && !u.tenantId ? '/admin' : u.profile==='builder'?'/build':u.role==='owner'&&!u.staff?'/office':'/');

async function afterAuth() {
  const me = await api('GET', '/api/auth/me');
  state.user = me.user;
  state.ai = me.ai;
  state.bots = me.bots;
  state.ledger = null;
  go(homeFor(me.user));
}

function authShell(formCard, below,portal) {
  return h('div', { class: 'auth sunset' },
    h('section', { class: 'auth-art' },
      h('h2', null,portal==='builder'?'دفتر ساخت‌وساز':portal==='agency'?'دفتر معاملات املاک':'از ساخت تا فروش'),
      h('p', null, portal==='builder'?'هزینه‌ها، چک‌ها و نیاز هر پروژه را کنار هم ببینید.':'فایل‌های دفتر را به مشاورها بسپارید و نتیجهٔ تماس‌ها را ببینید.')),
    h('section', { class: 'auth-form' },
      h('div',{class:'pn-brand'}, h('span',{class:'towers','aria-hidden':'true'},h('i'),h('i'),h('i')), 'پلاک‌نگار'),
      h('p',{class:'center muted small'},'دفتر هوشمند املاک و ساخت‌وساز ',versionBadge()),
      h('a',{class:'center small',href:'/'},'بازگشت به صفحهٔ اصلی'),
      formCard,
      ...below));
}

for(const portal of ['agency','builder'])route(portal==='builder'?'/login/builder':'/signin', async () => {
  const builder=portal==='builder';
  const branded=(await import('./desk.js')).branded();
  if(branded&&builder)return h('a',{href:'#/signin'},'ورود به آژانس');
  let brand;
  if(branded){
    try{brand=(await api('GET','/api/brand')).name}catch{return h('p',{class:'card pad'},'این آدرس فعال نیست.')}
  }
  if (state.user) {
    setTimeout(() => go(homeFor(state.user), { replace: true }));
    return h('div');
  }
  const idInput = h('input', { class: 'input', name: 'username', autocomplete: 'username', inputmode: 'text', placeholder: 'نام کاربری یا موبایل', required: true, dir: 'auto', autocapitalize: 'off', spellcheck: 'false' });
  const pwInput = h('input', { class: 'input', name: 'password', type: 'password', autocomplete: 'current-password', placeholder: 'رمز عبور', required: true, dir: 'ltr' });
  const btn = h('button', { class: 'btn primary lg block', type: 'submit' }, 'ورود');
  const err = h('div', { class: 'alert danger', hidden: true });
  const show = h('button', { type: 'button', class: 'icon-btn plain', 'aria-label': 'نمایش رمز', on: { click: () => (pwInput.type = pwInput.type === 'password' ? 'text' : 'password') } }, icon('eye'));

  const form = h('form', {
    class: 'stack',
    on: {
      submit: async (e) => {
        e.preventDefault();
        err.hidden = true;
        busy(btn, true, 'در حال ورود...');
        try {
          await api('POST', '/api/auth/login', { identifier: idInput.value, portal,password: pwInput.value });
          await afterAuth();
        } catch (ex) {
          err.textContent = ex.message;
          err.hidden = false;
          busy(btn, false);
        }
      },
    },
  },
  h('div', { class: 'field' }, h('label', null, 'موبایل یا نام کاربری'), idInput),
  h('div', { class: 'field' }, h('label', null, 'رمز عبور'), h('div', { class: 'row' }, pwInput, show)),
  err,
  btn);

  return authShell(h('div',{class:'card pad stack portal '+portal},
    !branded&&h('div',{class:'portal-tabs'},h('a',{href:'#/signin',class:builder?'':'chosen'},'آژانس و مشاور'),
      h('a',{href:'#/login/builder',class:builder?'chosen':''},'سازنده')),
    h('strong',null,brand|| (builder?'ورود به دفتر سازنده':'ورود به دفتر املاک')),
    h('small',null,builder?'پروژه‌ها، هزینه‌ها و برنامه خرید':'فایل‌ها، مشتریان و پیگیری معاملات'),form), branded?[]:[
    h('div', { class: 'auth-switch' }, 'حساب ندارید؟', h('button', { on: { click: () => go('/signup?portal='+portal) } }, 'ثبت‌نام رایگان')),
    h('div',{class:'divider'},'دمو بدون ثبت‌نام'),
    h('div',{class:'trial-buttons'},
      h('a',{href:'#/demo/office'},icon('users'),'مدیریت آژانس'),
      h('a',{href:'#/demo/build/sample'},icon('building'),'ساخت‌وساز')),
    h('details',{class:'small muted bot-guide'},h('summary',null,'ورود با بله یا تلگرام'), 'در ربات متصل به حساب خود «ورود» را بفرستید تا لینک ورود بگیرید.'),
    h('div', { class: 'divider' }, 'خریدار ملک هستید؟'),
    h('button', { class: 'btn ghost block', on: { click: () => go('/inspect') } }, icon('shield'), 'درخواست بازدید فنی قبل از خرید'),
  ],portal);
}, { public: true });

route('/signup', ({query}) => {
  const builder=query.get('portal')==='builder';
  const loginPage=()=>profile.value==='builder'?'/login/builder':'/signin';
  if (state.user) {
    setTimeout(() => go(homeFor(state.user), { replace: true }));
    return h('div');
  }
  const startedAt = Date.now();
  const profile=h('select',{class:'input',required:true,name:'profile'},
    h('option',{value:''},'نقش خود را انتخاب کنید'),
    h('option',{value:'consultant'},'مشاور مستقل'),
    h('option',{value:'agency'},'مدیر آژانس'),
    h('option',{value:'builder'},'سازنده'));

  if(builder)profile.value='builder';
  if(['agency','builder'].includes(query.get('portal')))for(const opt of [...profile.options])if(opt.value&&builder!==(opt.value==='builder'))opt.remove();
  const f = {
    agency: h('input', { class: 'input', name: 'organization', autocomplete: 'organization', placeholder: 'مثلاً املاک آرین', required: true, maxlength: 80 }),
    name: h('input', { class: 'input', name: 'name', autocomplete: 'name', placeholder: 'نام و نام خانوادگی مدیر', required: true, maxlength: 80 }),
    phone: h('input', { class: 'input ltr', name: 'tel', type: 'tel', autocomplete: 'tel', inputmode: 'tel', placeholder: '09151234567', required: true, dir: 'ltr' }),
    username: h('input', { class: 'input ltr', name: 'username', autocomplete: 'username', autocapitalize: 'off', spellcheck: 'false', required: true, dir: 'ltr', maxlength: 32, placeholder: 'مثلاً arian_amlak' }),
    city: h('input', { class: 'input', name: 'city', autocomplete: 'address-level2', value: 'مشهد', maxlength: 40 }),
    password: h('input', { class: 'input', name: 'new-password', type: 'password', autocomplete: 'new-password', minlength: 8, required: true, dir: 'ltr', placeholder: 'حداقل ۸ کاراکتر' }),
    website: h('input', { name: 'website', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true', style: { position: 'absolute', opacity: '0', height: '1px', width: '1px', pointerEvents: 'none', clipPath: 'inset(50%)' } }),
  };
  const org=h('div',{class:'field'},h('label',null,'نام دفتر یا شرکت سازنده'),f.agency);
  const fields=h('div',{class:'stack',hidden:true});
  profile.onchange=()=>{
    fields.hidden=!profile.value;
    org.hidden=profile.value==='consultant';
    f.agency.disabled=org.hidden;
    f.agency.required=!org.hidden;
  };
  const btn = h('button', { class: 'btn primary lg block', type: 'submit' }, 'ارسال درخواست عضویت');
  const err = h('div', { class: 'alert danger', hidden: true });
  const form = h('form', {
    class: 'stack',
    on: {
      submit: async (e) => {
        e.preventDefault();
        err.hidden = true;
        busy(btn, true, 'در حال ساخت حساب...');
        try {
          await api('POST', '/api/auth/signup', {
            profile:profile.value,agency: f.agency.disabled?'':f.agency.value, name: f.name.value, phone: f.phone.value, username: f.username.value.trim(), city: f.city.value,
            password: f.password.value, website: f.website.value, startedAt,
          });
          form.replaceChildren(h('strong',null,'درخواست ثبت شد'),
            h('p',null,'پس از تأیید مدیرکل با همین نام کاربری و رمز وارد شوید.'),
            h('button',{type:'button',class:'btn primary',on:{click:()=>go(loginPage())}},'بازگشت به ورود'));
        } catch (ex) {
          err.textContent = ex.message;
          err.hidden = false;
          busy(btn, false);
        }
      },
    },
  },
  h('label',{class:'field'},'نقش شما',profile),fields);
  profile.onchange();
  fields.append(org,
  h('div', { class: 'field' }, h('label', null, 'نام و نام خانوادگی'), f.name),
  h('div', { class: 'grid2' },
    h('div', { class: 'field' }, h('label', null, 'موبایل'), f.phone),
    h('div', { class: 'field' }, h('label', null, 'شهر'), f.city)),
  h('div', { class: 'field' }, h('label', null, 'نام کاربری'), f.username, h('div', { class: 'hint' }, 'انگلیسی، حداقل ۳ حرف. حروف، عدد، _ و . مجاز است.')),
  h('div', { class: 'field' }, h('label', null, 'رمز عبور'), f.password, h('div', { class: 'hint' }, 'با نام کاربری یا موبایل و همین رمز وارد می‌شوید.')),
  f.website,
  err,
  btn,
  h('p', { class: 'tiny muted center', style: { margin: '0' } }, 'فعال‌سازی حساب به تأیید مدیرکل نیاز دارد.'));

  return authShell(h('div', { class: 'card pad' }, h('h1', { style: { margin: '0 0 14px', fontSize: '18px', textAlign: 'start' } }, 'عضویت در پلاک‌نگار'), form), [
    h('div', { class: 'auth-switch' }, 'قبلاً ثبت‌نام کرده‌اید؟', h('button', { on: { click: () => go(loginPage()) } }, 'ورود')),
  ]);
}, { public: true });

route('/password', () => {
  const forced = state.user?.mustChange;
  const cur = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', dir: 'ltr' });
  const next = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', dir: 'ltr', minlength: 8 });
  const rep = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', dir: 'ltr' });
  const btn = h('button', { class: 'btn primary lg block', type: 'submit' }, 'ذخیره رمز جدید');
  const form = h('form', {
    class: 'stack',
    on: {
      submit: async (e) => {
        e.preventDefault();
        if (next.value !== rep.value) return errorToast(new Error('تکرار رمز با رمز جدید یکی نیست'));
        busy(btn, true);
        try {
          await api('POST', '/api/auth/password', { current: cur.value, next: next.value });
          state.user.mustChange = false;
          toast('رمز عبور تغییر کرد');
          go(homeFor(state.user));
        } catch (ex) {
          errorToast(ex);
          busy(btn, false);
        }
      },
    },
  },
  forced ? h('div', { class: 'alert warn' }, icon('key'), h('div', { class: 'small' }, 'برای امنیت حساب، رمز موقت را با یک رمز شخصی عوض کنید.')) : null,
  forced ? null : h('div', { class: 'field' }, h('label', null, 'رمز فعلی'), cur),
  h('div', { class: 'field' }, h('label', null, 'رمز جدید'), next, h('div', { class: 'hint' }, 'حداقل ۸ کاراکتر؛ ترکیب حروف و عدد امن‌تر است.')),
  h('div', { class: 'field' }, h('label', null, 'تکرار رمز جدید'), rep),
  btn,
  forced ? h('button', { type: 'button', class: 'btn ghost block', on: { click: async () => { await api('POST', '/api/auth/logout').catch(() => {}); state.user = null; state.ledger=null; go('/',{replace:true}); } } }, 'خروج') : null);

  return h('div', { class: 'auth sunset' }, h('section', { class: 'auth-art' }, h('h2',null,'از ساخت تا فروش')),
    h('section', { class: 'auth-form' },
      wordmark({ class: 'logo', style: { height: '36px', width: 'auto', margin: '0 auto' } }),
      h('h1', null, forced ? 'تعیین رمز عبور شخصی' : 'تغییر رمز عبور'),
      h('p', { class: 'center muted small' }, state.user?.name || ''),
      h('div', { class: 'card pad' }, form),
      forced ? null : h('button', { class: 'btn ghost block', style: { marginTop: '12px' }, on: { click: () => go('/settings') } }, 'بازگشت')));
});
