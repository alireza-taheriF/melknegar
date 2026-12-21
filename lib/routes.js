import { profiles, changeAccess, revokeSessions } from './access.js';
// All API routes. Each handler gets (ctx) and returns a JSON-able value.
import { config } from './config.js';
import { HttpError, bad, forbidden, notFound, readJson, send, redirect, rateLimit, clientIp } from './http.js';
import { login, currentUser,sessionId,requireUser, requireStaff, requireTenant, sessionCookie, clearCookie, changePassword, consumeMagicLink, registerLogins, checkPasswordPolicy } from './auth.js';
import { loadUsers, mutateUsers, loadPlatform, mutatePlatform, loadTenant, mutateTenant, publicUser } from './data.js';
import { canSee, listAll, createRecords, updateProperty, deleteProperty, updateClient, deleteClient, summarize } from './agency.js';
import { matchScore, topMatches } from './domain.js';
import {parseTranscript, extractFromText, extractFromAudio, extractFromImage, aiEnabled, MASHHAD_HOODS } from './ai.js';
import { CATALOG, ORDER_STATUS, cleanOrderInput, publicOrderView } from './services.js';
import { connectBot, disconnectBot, botInfo, createLinkToken, handleUpdate, notifyNewOrder, notifyRegistration, setNotifyUsernames, notifyStatus } from './bots.js';
import { hashPassword } from './crypto.js';
import { storeStats, NO_WRITE } from './store.js';
import { id, oneLine, normPhone, toEnDigits, pick } from './util.js';
import crypto from 'node:crypto';

import {checkHost,subdomain,available,checkSeat,shop,order,review,terms,trial,rates} from './subscriptions.js';
const routes = [];
const on = (method, pattern, handler, opts = {}) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
  routes.push({ method, re, keys, handler, opts });
};

export function matchRoute(method, path) {
  for (const r of routes) {
    if (r.method !== method) continue;
    const m = path.match(r.re);
    if (m) {
      const params = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      return { route: r, params };
    }
  }
  return null;
}

function tempPassword() {
  const a = '23456789abcdefghjkmnpqrstuvwxyz';
  const b = crypto.randomBytes(10);
  let s = '';
  for (let i = 0; i < 10; i++) s += a[b[i] % a.length];
  return `${s.slice(0, 5)}-${s.slice(5)}`;
}

const decodeB64 = (data, max) => {
  const s = String(data || '').replace(/^data:[^,]*,/, '');
  if (!s || s.length > Math.ceil((max * 4) / 3) + 8) throw new HttpError(413, 'فایل خیلی بزرگ است');
  return Buffer.from(s, 'base64');
};

// ------------------------------------------------------------------ auth
on('POST', '/api/auth/login', async ({ req, res }) => {
  const body = await readJson(req, 4096);
  const u = await login(req, body.identifier, body.password);
  if(body.portal!==undefined&&!u.staff&&body.portal!==(u.profile==='builder'?'builder':'agency'))throw forbidden('از صفحه ورود مربوط به نقش خود استفاده کنید');
  checkHost(req,await loadUsers(),u);
  const plat = await loadPlatform();
  res.setHeader('Set-Cookie', await sessionCookie(u,req));
  return { user: publicUser(u, plat.tenants[u.tenantId]) };
});

// Public profiles always start inactive, in an isolated workspace.
on('POST', '/api/auth/signup', async ({ req, res }) => {
  if(subdomain(req.headers.host))throw forbidden();
  const ip = clientIp(req);
  rateLimit('signup-try:' + ip, 20, 60 * 60_000);
  const body = await readJson(req, 4096);
  if (body.website) throw bad('ثبت‌نام انجام نشد'); // honeypot
  const startedAt = Number(body.startedAt || 0);
  if (!startedAt || Date.now() - startedAt < 4000) throw bad('لطفاً فرم را کامل پر کنید');
  const profile = body.profile;
  if (typeof profile !== 'string' || !Object.hasOwn(profiles,profile)) throw bad('نقش خود را انتخاب کنید');
  const agency = oneLine(body.agency || body.name, 80);
  const name = oneLine(body.name, 80);
  const phone = normPhone(body.phone);
  const city = oneLine(body.city || 'مشهد', 40);
  if (agency.length < 2) throw bad('نام دفتر یا شرکت را وارد کنید');
  if (name.length < 2) throw bad('نام و نام خانوادگی را وارد کنید');
  if (!phone) throw bad('شماره موبایل معتبر وارد کنید (مثل ۰۹۱۵۱۲۳۴۵۶۷)');
  const username = oneLine(body.username, 32).toLowerCase();
  if (!/^[a-z][a-z0-9_.]{2,31}$/.test(username)) throw bad('نام کاربری باید با حروف انگلیسی شروع شود و ۳ تا ۳۲ حرف باشد (حروف، عدد، _ و .)');
  if (['admin', 'ali', 'partner', 'demo', 'root', 'support', 'pelaknegar'].includes(username)) throw bad('این نام کاربری قبلاً ثبت شده است');
  checkPasswordPolicy(body.password);
  rateLimit('signup-ip:' + ip, 3, 60 * 60_000);
  rateLimit('signup-global', 60, 24 * 60 * 60_000);
  const hash = await hashPassword(String(body.password));
  const tenantId = id('t_');
  const user = { id: id('u_'), name, phone, username, profile, role: profile==='consultant'?'agent':'owner', staff: null, tenantId, pass: hash, mustChange: false, sv: 1, active: false, pending:true, createdAt: Date.now(), selfSignup: true };
  await mutateUsers((d) => {
    registerLogins(d, user); // throws if the phone or username is already registered
    d.users[user.id] = user;
  });
  const tenant = { id: tenantId, name: agency, city, phone, active: true, createdAt: Date.now(), selfSignup: true };
  await mutatePlatform((p) => {
    p.tenants[tenantId] = tenant;
  });
  await notifyRegistration(user,tenant).catch(()=>console.warn('Registration queued for admin review'));
  return {pending:true};
}, { public: true });

on('POST', '/api/auth/logout', async ({req,res})=>{
  const u=await currentUser(req);
  if(u&&sessionId(req))await mutateUsers(d=>{const x=d.users[u.id];x.devices=(x.devices||[]).filter(s=>s.sid!==sessionId(req))});
  res.setHeader('Set-Cookie', clearCookie());
  return { ok: true };
});

on('POST', '/api/auth/logout-all', async ({ req, res }) => {
  const u = await requireUser(req, { allowMustChange: true });
  await mutateUsers((d) => {
    revokeSessions(d.users[u.id]);
  });
  res.setHeader('Set-Cookie', clearCookie());
  return { ok: true };
});

on('GET', '/api/auth/me', async ({ req }) => {
  const u = await requireUser(req, { allowMustChange: true });
  const plat = await loadPlatform();
  return { user: publicUser(u, plat.tenants[u.tenantId]), ai: aiEnabled(), bots: await botInfo() };
});

on('POST', '/api/auth/password', async ({ req, res }) => {
  const u = await requireUser(req, { allowMustChange: true });
  rateLimit('pw:' + u.id, 6, 10 * 60_000);
  const body = await readJson(req, 4096);
  const updated = await changePassword(u, body.current, body.next);
  res.setHeader('Set-Cookie', await sessionCookie(updated,req));
  return { ok: true };
});

on('GET', '/api/auth/magic', async ({ req, res, url }) => {
  rateLimit('magic:' + clientIp(req), 20, 10 * 60_000);
  const u = await consumeMagicLink(url.searchParams.get('uid'), url.searchParams.get('t'));
  if (!u) return redirect(res, '/#/login?expired=1');
  checkHost(req,await loadUsers(),u);
  // Optional deep link from the bot, e.g. /files/p_abc. Only simple in-app paths.
  const next = url.searchParams.get('next') || '/';
  const safe = /^\/[A-Za-z0-9_/-]{0,80}$/.test(next) && !next.startsWith('//') ? next : '/';
  return redirect(res, '/#' + safe, { 'Set-Cookie': await sessionCookie(u,req) });
}, { raw: true });

// ------------------------------------------------------------------ ledger
on('GET', '/api/ledger', async ({ req }) => {
  const u = await requireUser(req);
  requireTenant(u);
  const { t, props, clients } = await listAll(u);
  const users = await loadUsers();
  const team = Object.values(users.users)
    .filter((x) => x.tenantId === u.tenantId && x.profile!=='builder')
    .map((x) => ({ id: x.id, name: x.name, role: x.role, active: x.active, pending: Boolean(x.pending), restricted: Boolean(x.blockedByPlatform||x.tenantDisabled) }));
  const names = Object.fromEntries(team.map((x) => [x.id, x.name]));
  const activity = t.activity.filter(a => u.role === "owner" || props.some(p => p.id === a.ref) || clients.some(c => c.id === a.ref)).slice(0, 30).map((a) => ({ ...a, byName: names[a.by] || '' }));
  return { properties: props, clients, summary: summarize(props, clients), settings: t.settings, team, activity, hoods: MASHHAD_HOODS };
});

on('POST', '/api/properties', async ({ req }) => {
  const u = await requireUser(req);
  requireTenant(u);
  const body = await readJson(req);
  const out = await createRecords(u, [{ kind: 'property', data: body }], 'app');
  return { property: out.properties[0] };
});

on('PATCH', '/api/properties/:id', async ({ req, params }) => {
  const u = await requireUser(req);
  requireTenant(u);
  return { property: await updateProperty(u, params.id, await readJson(req)) };
});

on('DELETE', '/api/properties/:id', async ({ req, params }) => {
  const u = await requireUser(req);
  requireTenant(u);
  await deleteProperty(u, params.id);
  return { ok: true };
});

on('POST', '/api/clients', async ({ req }) => {
  const u = await requireUser(req);
  requireTenant(u);
  const out = await createRecords(u, [{ kind: 'client', data: await readJson(req) }], 'app');
  return { client: out.clients[0] };
});

on('PATCH', '/api/clients/:id', async ({ req, params }) => {
  const u = await requireUser(req);
  requireTenant(u);
  return { client: await updateClient(u, params.id, await readJson(req)) };
});

on('DELETE', '/api/clients/:id', async ({ req, params }) => {
  const u = await requireUser(req);
  requireTenant(u);
  await deleteClient(u, params.id);
  return { ok: true };
});

on('GET', '/api/matches/property/:id', async ({ req, params }) => {
  const u = await requireUser(req);
  requireTenant(u);
  const { props, clients } = await listAll(u);
  const p = props.find((x) => x.id === params.id);
  if (!p) throw notFound();
  return { matches: topMatches(clients, p, (c, pp) => matchScore(pp, c)).map((m) => ({ id: m.item.id, score: m.score })) };
});

// ------------------------------------------------------------------ quick capture
on('POST', '/api/capture/text', async ({ req }) => {
  const u = await requireUser(req);
  requireTenant(u);
  rateLimit('cap:' + u.id, 30, 60_000);
  const body = await readJson(req, 16 * 1024);
  return body.local?parseTranscript(body.text,'image'):await extractFromText(body.text);
});

on('POST', '/api/capture/voice', async ({ req }) => {
  const u = await requireUser(req);
  if(!u.tenantId)throw forbidden();
  rateLimit('capm:' + u.id, 12, 60_000);
  const body = await readJson(req, 4 * 1024 * 1024);
  const mime = pick(String(body.mime || '').split(';')[0], ['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/wav'], 'audio/webm');
  const result=await extractFromAudio(decodeB64(body.data, 3 * 1024 * 1024), mime);
  return u.profile==='builder'?{transcript:result.transcript}:result;
});

on('POST', '/api/capture/image', async ({ req }) => {
  const u = await requireUser(req);
  if(!u.tenantId)throw forbidden();
  rateLimit('capm:' + u.id, 12, 60_000);
  const body = await readJson(req, 4 * 1024 * 1024);
  const mime = pick(body.mime, ['image/jpeg', 'image/png', 'image/webp'], 'image/jpeg');
  const result=await extractFromImage(decodeB64(body.data, 3 * 1024 * 1024), mime);
  return u.profile==='builder'?{transcript:result.transcript}:result;
});

on('POST', '/api/capture/save', async ({ req }) => {
  const u = await requireUser(req);
  requireTenant(u);
  const body = await readJson(req, 512 * 1024);
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 60).map((it) => ({ kind: it.kind === 'client' ? 'client' : 'property', data: it.data || {} }));
  if (!items.length) throw bad('موردی برای ثبت انتخاب نشده');
  return await createRecords(u, items, 'app');
});

// ------------------------------------------------------------------ team (agency owner)
function requireBuilder(u) {
  if(!u.tenantId||(!u.staff&&u.profile!=='builder'))throw forbidden();
}
function requireOwner(u) {
  if(u.profile==='builder') throw forbidden();
  requireTenant(u);
  if (u.role !== 'owner' && !u.staff) throw forbidden('فقط مدیر دفتر');
}

on('GET','/api/rates',async()=>rates(await loadUsers({maxAge:0})));
on('GET','/api/shop',async({req})=>{
  const u=await requireUser(req);
  requireOwner(u);
  return shop(await loadUsers({maxAge:0}),u.tenantId);
});
on('GET','/api/shop/available',async({req,url})=>{
  const u=await requireUser(req);
  requireOwner(u);
  available(await loadUsers({maxAge:0}),u,url.searchParams.get('slug'));
  return {ok:true};
});
on('POST','/api/shop',async({req})=>{
  const u=await requireUser(req);
  requireOwner(u);
  rateLimit('purchase:'+u.id,10,3600000);
  const b=await readJson(req,700000);
  if(b.action==='trial'){await mutateUsers(d=>trial(d,u.tenantId));return {ok:true}}
  if(b.image&&(!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(b.image)||typeof b.image!=='string'))throw bad('تصویر رسید معتبر نیست');
  const purchaseId=id('buy_');
  if(b.image)order(await loadUsers({maxAge:0}),u,b,purchaseId);
  if(b.image)await mutate('receipt:'+purchaseId,doc=>{doc.image=b.image});
  await mutateUsers(d=>order(d,u,b,purchaseId));
  return {ok:true};
});
on('GET','/api/admin/shop',async({req})=>{
  requireStaff(await requireUser(req),'superadmin');
  return shop(await loadUsers({maxAge:0}));
});
on('GET','/api/admin/shop/:id',async({req,params})=>{
  requireStaff(await requireUser(req),'superadmin');
  const o=(await loadUsers()).purchases?.find(o=>o.id===params.id);
  if(!o?.hasImage)throw notFound();
  return load('receipt:'+o.id);
});
on('GET','/api/domain-check',async()=>({service:'pelaknegar-agency-v1'}));
on('POST','/api/admin/shop',async({req})=>{
  const u=await requireUser(req);
  requireStaff(u,'superadmin');
  const b=await readJson(req,2048);
  if(b.approve===true){
    const o=(await loadUsers({maxAge:0})).purchases?.find(o=>o.id===b.id);
    if(o?.slug){
      const response=await fetch('https://'+o.slug+'.pelaknegar.ir/api/domain-check',{redirect:'error',signal:AbortSignal.timeout(6000)}).catch(()=>null);
      if(!response?.ok||(await response.json().catch(()=>null))?.service!=='pelaknegar-agency-v1')throw bad('اتصال HTTPS زیردامنه به پروژه هنوز تأیید نشده است');
    }
  }
  await mutateUsers(d=>{
    if(b.action==='publish'){
      if(!d.priceDraft||b.revision!==d.priceDraft.revision)throw bad('پیش‌نویس تغییر کرده است');
      d.prices={...d.priceDraft,approvedBy:u.id,approvedAt:Date.now()};
      delete d.priceDraft;
    }else if(b.action==='prices'){
      const {seat,domain}=b;
      const card=toEnDigits(oneLine(b.card,40)).replace(/[ -]/g,'');
      const holder=oneLine(b.holder,80);
      if(![seat,domain].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12)||!/^\d{16}$/.test(card)||!holder)throw bad('تعرفه و مشخصات کارت را بررسی کنید');
      const extra=Object.fromEntries(Object.keys(terms).map(k=>[k,b[k]??0]));
      if(!Object.values(extra).every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12))throw bad('قیمت طرح معتبر نیست');
      d.priceDraft={seat,domain,...extra,card,holder,revision:id('rate')};
    }else review(d,b,u.id);
  });
  return {ok:true};
});
on('GET','/api/brand',async({req})=>{
  const d=await loadUsers({maxAge:0});
  const slug=subdomain(req.headers.host,d);
  if(!slug)return {};
  const match=Object.entries(d.plans||{}).find(([,plan])=>plan.slug===slug);
  const tenant=match&&(await loadPlatform()).tenants[match[0]];
  if(!tenant?.active)throw notFound('این نشانی فعال نیست');
  return {name:tenant.name};
});

on('POST', '/api/team', async ({ req }) => {
  const u = await requireUser(req);
  requireOwner(u);
  const body = await readJson(req, 4096);
  return await createUser({ pending:u.staff!=='superadmin', name: body.name, phone: body.phone, username: body.username, role:'agent', teamMember:true, tenantId: u.tenantId });
});

on('PATCH', '/api/team/:id', async ({ req, params }) => {
  const u = await requireUser(req);
  requireOwner(u);
  const body = await readJson(req, 4096);
  await mutateUsers((d) => {
    const x = d.users[params.id];
    if (!x || x.profile==='builder' || x.tenantId !== u.tenantId) throw notFound();
    if (x.id === u.id) throw bad('نمی‌توانید حساب خودتان را غیرفعال کنید');
    if (x.staff || x.pending || x.blockedByPlatform || x.tenantDisabled) throw forbidden();
    if ('active' in body) {
      if(body.active)checkSeat(d,x);
      x.active = Boolean(body.active);
      revokeSessions(x);
    }
  });
  return { ok: true };
});

on('POST', '/api/team/:id/reset', async ({ req, params }) => {
  const u = await requireUser(req);
  requireOwner(u);
  return await resetPassword(u, params.id, (x) => x.tenantId === u.tenantId && !x.staff && x.profile!=='builder');
});

on('PATCH', '/api/agency/settings', async ({ req }) => {
  const u = await requireUser(req);
  requireOwner(u);
  const body = await readJson(req, 4096);
  let settings;
  await mutateTenant(u.tenantId, (t) => {
    if ('privateOwners' in body) t.settings.privateOwners=body.privateOwners===true;
    if ('agentsSeeAll' in body) t.settings.agentsSeeAll = Boolean(body.agentsSeeAll);
    settings = t.settings;
  });
  return { settings };
});

async function createUser({ teamMember=false,name, phone, username, role, tenantId, staff = null, pending=false }) {
  const cleanName = oneLine(name, 80);
  if (!cleanName) throw bad('نام را وارد کنید');
  const p = phone ? normPhone(phone) : '';
  if (phone && !p) throw bad('شماره موبایل معتبر نیست');
  const uname = username ? oneLine(username, 32).toLowerCase() : '';
  if (uname && !/^[a-z][a-z0-9_.]{2,31}$/.test(uname)) throw bad('نام کاربری باید انگلیسی و حداقل ۳ حرف باشد');
  if (!p && !uname) throw bad('موبایل یا نام کاربری لازم است');
  const pw = tempPassword();
  const hash = await hashPassword(pw);
  const user = { id: id('u_'), name: cleanName, phone: p, username: uname, role, staff, tenantId, pass: hash, mustChange: true, sv: 1, pending, active: !pending, createdAt: Date.now() };
  await mutateUsers((d) => {
    if(teamMember)checkSeat(d,{tenantId,role});
    registerLogins(d, user);
    d.users[user.id] = user;
  });
  if(pending) await notifyRegistration(user,(await loadPlatform()).tenants[tenantId]).catch(()=>console.warn('Team request queued'));
  return { user: publicUser(user), tempPassword: pw, login: uname || p };
}

async function resetPassword(actor, targetId, allowed) {
  const pw = tempPassword();
  const hash = await hashPassword(pw);
  let target;
  await mutateUsers((d) => {
    const x = d.users[targetId];
    if (!x || !allowed(x)) throw notFound();
    if(!x.active||x.pending)throw forbidden();
    x.tempUntil=Date.now()+15*60000;
    x.pass = hash;
    x.mustChange = true;
    revokeSessions(x);
    delete x.lockUntil;
    target = x;
  });
  return { tempPassword: pw, login: target.username || target.phone };
}

// ------------------------------------------------------------------ bots (user side)
on('POST', '/api/bot-link', async ({ req }) => {
  const u = await requireUser(req);
  rateLimit('link:' + u.id, 10, 10 * 60_000);
  return await createLinkToken(u.id);
});

on('POST', '/api/bot-unlink', async ({ req }) => {
  const u = await requireUser(req);
  const body = await readJson(req, 1024);
  const platform = pick(body.platform, ['telegram', 'bale'], null);
  if (!platform) throw bad();
  await mutateUsers((d) => {
    const x = d.users[u.id];
    delete x[platform === 'telegram' ? 'tg' : 'bale'];
    for (const [k, v] of Object.entries(d.byChat)) if (v === u.id && k.startsWith(platform + ':')) delete d.byChat[k];
  });
  return { ok: true };
});

on('POST', '/api/bot/:platform/:secret', async ({ req, res, params }) => {
  if (!['telegram', 'bale'].includes(params.platform)) throw notFound();
  const update = await readJson(req, 64 * 1024);
  const r = await handleUpdate(params.platform, params.secret, req.headers['x-telegram-bot-api-secret-token'], update);
  return send(res, r.status, { ok: r.status === 200 });
}, { raw: true, noCsrf: true });

// ------------------------------------------------------------------ services
on('GET', '/api/services/catalog', async () => ({ catalog: CATALOG }), { public: true });

async function createOrder(input, { tenantId = null, userId = null, source }) {
  let order;
  await mutatePlatform((p) => {
    const seq = (p.orderSeq = (p.orderSeq || 1000) + 1);
    order = {
      id: id('o_'),
      code: `MN-${seq}`,
      ...input,
      tenantId,
      createdBy: userId,
      source,
      status: 'new',
      price: null,
      history: [{ at: Date.now(), status: 'new', note: 'ثبت درخواست' }],
      createdAt: Date.now(),
    };
    p.orders[order.id] = order;
    const ids = Object.keys(p.orders);
    if (ids.length > 5000) delete p.orders[ids[0]];
  });
  await notifyNewOrder(order);
  return order;
}

on('POST', '/api/services/orders', async ({ req }) => {
  const u = await requireUser(req);
  requireTenant(u);
  rateLimit('ord:' + u.id, 10, 10 * 60_000);
  const body = await readJson(req, 8192);
  let input;
  try {
    input = cleanOrderInput(body);
  } catch (e) {
    throw bad(e.message);
  }
  if (input.propertyId) {
    const t = await loadTenant(u.tenantId);
    const p = t.properties[input.propertyId];
    if (p && !canSee(u,t,p)) throw notFound();
    if (!p || p.deleted) throw bad('فایل انتخاب‌شده پیدا نشد');
    input.location.neighborhood ||= p.neighborhood || '';
    input.location.address ||= p.address || '';
    input.details.area ||= p.area || null;
  }
  const plat = await loadPlatform();
  input.contact.name ||= u.name;
  input.contact.phone ||= u.phone;
  input.agency = plat.tenants[u.tenantId]?.name || '';
  return { order: await createOrder(input, { tenantId: u.tenantId, userId: u.id, source: 'app' }) };
});

on('GET', '/api/services/orders', async ({ req }) => {
  const u = await requireUser(req);
  requireTenant(u);
  const p = await loadPlatform();
  const orders = Object.values(p.orders).filter((o) => o.tenantId === u.tenantId).sort((a, b) => b.createdAt - a.createdAt);
  return { orders };
});

// Public (no login): buyers request an inspection, anyone can request content.
on('POST', '/api/public/orders', async ({ req }) => {
  const ip = clientIp(req);
  rateLimit('pub-ip:' + ip, 3, 60 * 60_000);
  rateLimit('pub-global', 40, 24 * 60 * 60_000);
  const body = await readJson(req, 8192);
  if (body.website) return { order: { code: 'MN-0000', status: 'new' } }; // honeypot: pretend success
  const startedAt = Number(body.startedAt || 0);
  if (!startedAt || Date.now() - startedAt < 3000) throw bad('لطفاً فرم را کامل پر کنید');
  let input;
  try {
    input = cleanOrderInput({ ...body, propertyId: null }, { publicForm: true });
  } catch (e) {
    throw bad(e.message);
  }
  const order = await createOrder(input, { source: 'public' });
  return { order: publicOrderView(order) };
}, { public: true });

on('GET', '/api/public/track', async ({ req, url }) => {
  rateLimit('track:' + clientIp(req), 20, 10 * 60_000);
  const code = oneLine(toEnDigits(url.searchParams.get('code') || ''), 20).toUpperCase();
  const phone = normPhone(url.searchParams.get('phone'));
  if (!code || !phone) throw bad('کد پیگیری و موبایل را وارد کنید');
  const p = await loadPlatform();
  const o = Object.values(p.orders).find((x) => x.code === code && x.contact?.phone === phone);
  if (!o) throw notFound('درخواستی با این مشخصات پیدا نشد');
  return { order: publicOrderView(o) };
}, { public: true });

// ------------------------------------------------------------------ admin (platform staff)
on('GET', '/api/admin/overview', async ({ req }) => {
  const u = await requireUser(req);
  requireStaff(u);
  const [users, p] = await Promise.all([loadUsers({maxAge:0}), loadPlatform({maxAge:0})]);
  const userList = Object.values(users.users).map((x) => ({ ...publicUser(x, p.tenants[x.tenantId]), active: x.active, lastLoginAt: x.lastLoginAt || null, createdAt: x.createdAt }));
  const orders = Object.values(p.orders).sort((a, b) => b.createdAt - a.createdAt);
  return {
    tenants: Object.values(p.tenants).sort((a, b) => b.createdAt - a.createdAt),
    users: userList,
    orders,
    bots: await botInfo(),
    notify: await notifyStatus(),
    system: { storage: storeStats(), ai: aiEnabled(), appUrl: config.appUrl },
  };
});

on('POST', '/api/admin/tenants', async ({ req }) => {
  const u = await requireUser(req);
  requireStaff(u);
  const body = await readJson(req, 4096);
  const name = oneLine(body.name, 80);
  if (!name) throw bad('نام دفتر را وارد کنید');
  const tenantId = id('t_');
  const owner = await createUser({ pending:u.staff!=='superadmin', name: body.ownerName, phone: body.ownerPhone, username: body.username, role: 'owner', tenantId });
  await mutatePlatform((p) => {
    p.tenants[tenantId] = { id: tenantId, name, city: oneLine(body.city || 'مشهد', 40), phone: normPhone(body.ownerPhone), active: true, createdAt: Date.now(), createdBy: u.id };
  });
  return { tenantId, ...owner };
});

on('PATCH', '/api/admin/tenants/:id', async ({ req, params }) => {
  const u = await requireUser(req);
  requireStaff(u);
  const body = await readJson(req, 4096);
  await mutatePlatform((p) => {
    const t = p.tenants[params.id];
    if (!t) throw notFound();
    if ('active' in body) t.active = Boolean(body.active);
    if ('name' in body && oneLine(body.name, 80)) t.name = oneLine(body.name, 80);
  });
  if ('active' in body) {
    await mutateUsers((d) => {
      for (const x of Object.values(d.users)) {
        if (x.tenantId === params.id && !x.staff) {
          if(!body.active && !x.tenantDisabled) x.beforeSuspend=x.active;
          x.tenantDisabled=!body.active;
          if(!body.active) x.active=false;
          else if(x.beforeSuspend && !x.pending && !x.blockedByPlatform) x.active=true;
          if(body.active) delete x.beforeSuspend;
          revokeSessions(x);
        }
      }
    });
  }
  return { ok: true };
});

on('PATCH', '/api/admin/orders/:id', async ({ req, params }) => {
  const u = await requireUser(req);
  requireStaff(u);
  const body = await readJson(req, 8192);
  let order;
  await mutatePlatform((p) => {
    const o = p.orders[params.id];
    if (!o) throw notFound();
    const note = oneLine(body.note, 300);
    if (body.status && ORDER_STATUS.includes(body.status) && body.status !== o.status) {
      o.status = body.status;
      o.history.push({ at: Date.now(), status: o.status, by: u.name, note });
    } else if (note) o.history.push({ at: Date.now(), status: o.status, by: u.name, note });
    if ('price' in body) o.price = body.price === null || body.price === '' ? null : Math.max(0, Number(toEnDigits(body.price)) || 0);
    if ('scheduledAt' in body) o.scheduledAt = oneLine(body.scheduledAt, 80);
    if ('assignee' in body) o.assignee = oneLine(body.assignee, 80);
    if ('deliveryLink' in body) {
      const link = oneLine(body.deliveryLink, 500);
      if (link && !/^https:\/\//.test(link)) throw bad('لینک تحویل باید با https شروع شود');
      o.deliveryLink = link;
    }
    o.updatedAt = Date.now();
    order = o;
  });
  return { order };
});

on('GET', '/api/admin/notify', async ({ req }) => {
  const u = await requireUser(req);
  requireStaff(u);
  return { recipients: await notifyStatus() };
});

on('PUT', '/api/admin/notify', async ({ req }) => {
  const u = await requireUser(req);
  requireStaff(u);
  const body = await readJson(req, 2048);
  return { recipients: await setNotifyUsernames(body.usernames) };
});

on('POST', '/api/admin/bots', async ({ req }) => {
  const u = await requireUser(req);
  requireStaff(u,'superadmin');
  if (!config.appUrl) throw bad('APP_URL تنظیم نشده است');
  const body = await readJson(req, 4096);
  const platform = pick(body.platform, ['telegram', 'bale'], null);
  if (!platform) throw bad();
  try {
    return await connectBot(platform, String(body.token || '').trim());
  } catch (e) {
    throw bad('اتصال ربات ناموفق بود: ' + String(e.message).slice(0, 160));
  }
});

on('DELETE', '/api/admin/bots/:platform', async ({ req, params }) => {
  const u = await requireUser(req);
  requireStaff(u,'superadmin');
  if (!['telegram', 'bale'].includes(params.platform)) throw bad();
  await disconnectBot(params.platform);
  return { ok: true };
});

on('POST', '/api/admin/users/:id/reset', async ({ req, params }) => {
  const u = await requireUser(req);
  requireStaff(u,'superadmin');
  return await resetPassword(u, params.id, (x) => x.id !== u.id && x.staff !== 'superadmin');
});

on('PATCH', '/api/admin/users/:id', async ({ req, params }) => {
  const u = await requireUser(req);
  requireStaff(u);
  const body = await readJson(req, 4096);
  await mutateUsers((d) => {
    const x = d.users[params.id];
    if (!x) throw notFound();
    if (x.id === u.id || x.staff==='superadmin') throw forbidden();
    requireStaff(u,'superadmin');
    if(typeof body.active!=='boolean')throw bad();
    if(body.active)checkSeat(d,x);
    changeAccess(x,x.pending?(body.active?'approve':'reject'):(body.active?'enable':'block'),u.id);
  });
  return { ok: true };
});

on('POST', '/api/admin/staff', async ({ req }) => {
  const u = await requireUser(req);
  requireStaff(u, 'superadmin');
  const body = await readJson(req, 4096);
  return await createUser({ name: body.name, phone: body.phone, username: body.username, role: 'owner', tenantId: null, staff: 'admin' });
});

// ------------------------------------------------------------------ health
import {existsSync} from 'node:fs';
on('GET', '/api/health', async () => ({ ok: true,
  mediaFiles:['models/fa.bin','models/decoder.br','scripts/recognize.cjs','node_modules/@fugood/node-whisper-linux-x64/index.node','node_modules/tesseract.js/src/index.js','node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm','node_modules/@tesseract.js-data/fas/4.0.0/fas.traineddata.gz'].every(f=>existsSync(f)), ai: aiEnabled(), storage: storeStats().backend || 'idle' }), { public: true });

export { checkPasswordPolicy, NO_WRITE };

on('POST', '/api/assign', async ({ req }) => {
  const u = await requireUser(req);
  requireOwner(u);
  const { propertyId, agentId, exclusive } = await readJson(req);
  const agent = (await loadUsers()).users[agentId];
  if (!agent?.active || agent.profile==='builder' || agent.tenantId !== u.tenantId || agent.id !== agentId) throw bad('مشاور نامعتبر');
  await mutateTenant(u.tenantId, t => {
    const p = t.properties[propertyId];
    if (!p?.id || p.deleted || p.id !== propertyId) throw notFound();
    Object.assign(p, { agentId, exclusive: exclusive === true, updatedAt: Date.now() });
  });
  return { ok: true };
});

// Keep thumbnails out of the frequently read ledger.
for (const method of ['GET','POST']) on(method, '/api/cover/:id', async ({req,params}) => {
  const u = await requireUser(req);
  requireOwner(u);
  const p = (await loadTenant(u.tenantId)).properties[params.id];
  if (!p?.id || p.id !== params.id || p.deleted) throw notFound();
  const key = 'cover:'+u.tenantId+':'+p.id;
  if (method === 'GET') return {photo:(await load(key))?.photo||''};
  const {photo} = await readJson(req, 180000);
  if (typeof photo !== 'string' || (photo && !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo)))
    throw bad('تصویر نامعتبر است');
  await mutate(key, doc => {doc.photo=photo});
  await mutateTenant(u.tenantId,t=>{
    const current=t.properties[params.id];
    if (!current || current.deleted) throw notFound();
    current.hasCover=!!photo;
    if(current.publicCard)current.publicCard.image=false;
  });
  return {ok:true};
});

on('POST', '/api/followup', async ({ req }) => {
  const u = await requireUser(req);
  requireOwner(u);
  const { propertyId, stage, visitId, index, outcome } = await readJson(req, 2048);
  await mutateTenant(u.tenantId, t => {
    const p = t.properties[propertyId];
    if (!p?.id || p.id !== propertyId || p.deleted) throw notFound();
    if (stage !== undefined) {
      if (!Number.isInteger(stage) || stage < 0 || stage > 3 || p.status !== 'active') throw bad('مرحله نامعتبر');
      p.stage = stage;
      p.updatedAt = Date.now();
      return;
    }
    const v = t.visits?.find(x => x.id === visitId && x.propertyId === propertyId);
    if (!v || !Number.isInteger(index) || !v.calls[index] ||
        !['missed','retry','confirmed','connected'].includes(outcome)) throw bad('نتیجه تماس نامعتبر');
    Object.assign(v.calls[index], { outcome, recordedBy:u.id, recordedAt:Date.now() });
  });
  return { ok:true };
});

on('POST', '/api/visit', async ({ req }) => {
  const u = await requireUser(req);
  requireTenant(u);
  const { propertyId, visitId, clientId, call } = await readJson(req, 2048);
  let result;
  await mutateTenant(u.tenantId, t => {
    const p = t.properties[propertyId];
    if (!p?.id || p.id !== propertyId || p.deleted || !canSee(u,t,p)) throw notFound();
    const visits = t.visits ||= [];
    if (!call) {
      result = id('v_');
      visits.unshift({ id: result, by: u.id, propertyId, no: p.no, at: Date.now(), calls: [] });
      visits.splice(2000);
      return;
    }
    const v = visits.find(x => x.id === visitId && x.by === u.id && x.propertyId === propertyId);
    if (!v || v.calls.length >= 100) throw bad('بازدید نامعتبر');
    const c = clientId ? t.clients[clientId] : null;
    if (clientId && (!c?.phone || c.deleted || !canSee(u,t,c))) throw notFound();
    if(!c&&t.settings?.privateOwners&&!u.staff&&u.role!=='owner'&&p.agentId!==u.id)throw forbidden();
    if (!c && !p.ownerPhone) throw bad('شماره مالک ثبت نشده');
    v.calls.push({ at: Date.now(), clientId: c?.id, name: c ? c.name || c.phone : 'مالک ' + (p.ownerName || '') });
    result = v.id;
  });
  return { visitId: result };
});
on('GET', '/api/visits', async ({ req }) => {
  const u = await requireUser(req);
  requireOwner(u);
  return { visits: (await loadTenant(u.tenantId)).visits || [] };
});

import {change} from './build.js';
on('GET','/api/projects',async ({req})=>{
  const u=await requireUser(req);
  requireBuilder(u);
  return {projects:(await loadTenant(u.tenantId)).projects||[]};
});
on('POST','/api/projects',async ({req})=>{
  const u=await requireUser(req);
  requireBuilder(u);
  const input=await readJson(req);
  let project;
  await mutateTenant(u.tenantId,t=>{project=change(t.projects||=[],input)});
  return {project};
});

import {load,mutate} from './store.js';
import {quotes} from './build.js';
on('GET','/api/market/sync',async({req})=>{
  const {CRON_SECRET,MARKET_FEED_URL}=process.env;
  if(!CRON_SECRET || req.headers.authorization!=='Bearer '+CRON_SECRET) throw forbidden();
  if(!MARKET_FEED_URL?.startsWith('https://')) throw bad('منبع بازار تنظیم نشده');
  const res=await fetch(MARKET_FEED_URL,{redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!res.ok) throw bad('خطای دریافت قیمت');
  const items=await res.json();
  await mutate('sys:prices',doc=>{
    doc.rows=quotes(doc.rows||[],items);
    doc.at=Date.now();
  },{init:()=>({})});
  return {received:items.length};
});
on('GET','/api/market',async({req})=>{
  requireBuilder(await requireUser(req));
  return await load('sys:prices')||{rows:[]};
});
import {planMaterials} from './ai.js';
on('POST','/api/materials',async({req})=>{
  const u=await requireUser(req);
  requireBuilder(u);
  rateLimit('materials:'+u.id,12,60000);
  const b=await readJson(req);
  const p=(await loadTenant(u.tenantId)).projects?.find(x=>x.id===b.project);
  if(!p) throw notFound();
  if(!aiEnabled()) throw bad('سرویس هوش مصنوعی فعال نیست. نیاز را دستی اضافه کنید.');
  return await planMaterials(oneLine(b.text,4000),p.area);
});

import {cleanProperty} from './domain.js';
import {amount} from './build.js';
on('POST','/api/offer',async({req})=>{
  const u=await requireUser(req);
  requireBuilder(u);
  rateLimit('offer:'+u.id,30,3600000);
  const b=await readJson(req);
  const target=(await loadPlatform()).tenants[b.target];
  if(!target?.active || target.id!==b.target || target.id===u.tenantId) throw bad('کد دفتر مقصد نامعتبر است');
  const project=(await loadTenant(u.tenantId)).projects?.find(p=>p.id===b.project);
  if(!project) throw notFound();
  const data=cleanProperty({title:b.title,deal:b.deal,area:b.area,price:b.price,neighborhood:b.neighborhood,
    ownerPhone:b.phone,ownerName:u.name,type:'apartment'});
  if(!data.title||!data.area||!data.price||!data.ownerPhone) throw bad('مشخصات یا شماره تماس نامعتبر است');
  await mutateTenant(target.id,t=>{
    const inbox=t.inbox||=[];
    if(inbox.length>=100) throw bad('صندوق مقصد پر است');
    inbox.push({id:id('offer_'),city:project.city,data});
  });
  return {ok:true};
});
on('GET','/api/inbox',async({req})=>{
  const u=await requireUser(req);
  requireOwner(u);
  return {code:u.tenantId,items:(await loadTenant(u.tenantId)).inbox||[]};
});
on('POST','/api/inbox',async({req})=>{
  const u=await requireUser(req);
  requireOwner(u);
  const b=await readJson(req);
  return await mutateTenant(u.tenantId,t=>{
    const item=t.inbox?.find(x=>x.id===b.id);
    if(!item) throw notFound();
    t.inbox=t.inbox.filter(x=>x!==item);
    if(b.accept!==true) return {ok:true};
    const pid=id('p_'),at=Date.now();
    t.properties[pid]={...item.data,id:pid,no:++t.seq,agentId:u.id,exclusive:true,
      createdAt:at,updatedAt:at,confirmedAt:at,source:'app',notes:item.city};
    return {propertyId:pid};
  });
});

// Each supplier link exposes only the requested line, never the books or competing bids.
on('POST','/api/rfq',async({req})=>{
  const u=await requireUser(req);
  requireBuilder(u);
  rateLimit('rfq:'+u.id,40,3600000);
  const b=await readJson(req);
  const p=(await loadTenant(u.tenantId)).projects?.find(x=>x.id===b.project);
  const n=p?.needs.find(x=>x.material===b.material&&x.unit===b.unit);
  if(!n||n.quantity<=n.bought) throw bad();
  const token=id('bid_');
  await mutate('rfq:'+token,doc=>Object.assign(doc,{tenant:u.tenantId,project:p.id,expires:Date.now()+7*86400000,
    offer:{city:p.city,material:n.material,unit:n.unit,quantity:n.quantity-n.bought,deadline:n.deadline}}));
  return {token};
});
async function requestDoc(token){
  if(!/^bid_[\w-]{16}$/.test(token)) throw notFound();
  const doc=await load('rfq:'+token);
  if(!doc||doc.expires<Date.now()) throw notFound('استعلام منقضی یا نامعتبر است');
  return doc;
}
on('GET','/api/bid/:token',async({params})=> (await requestDoc(params.token)).offer);
on('POST','/api/bid/:token',async({req,params})=>{
  rateLimit('bid:'+clientIp(req),20,3600000);
  const doc=await requestDoc(params.token);
  const b=await readJson(req,2048);
  const source=oneLine(b.source,80),price=amount(b.price);
  if(!source) throw bad();
  return await mutateTenant(doc.tenant,t=>{
    const p=t.projects?.find(x=>x.id===doc.project);
    if(!p) throw notFound();
    const bids=p.bids||=[];
    if(bids.length>=100 || bids.some(x=>x.token===params.token)) throw bad('پیشنهاد قبلاً ثبت شده یا صندوق پر است');
    bids.push({token:params.token,source,price,...doc.offer,date:new Date(Date.now()+12600000).toISOString().slice(0,10)});
    return {ok:true};
  });
});


// Existing platform chief can provision a private office without joining a customer tenant.
on('POST','/api/admin/workspace',async({req})=>{
  const u=await requireUser(req);
  requireStaff(u,'superadmin');
  if(!u.tenantId){
    const tenantId='personal_'+u.id;
    await mutatePlatform(p=>{
      p.tenants[tenantId] ||= {id:tenantId,name:'دفتر شخصی مدیرکل',active:true,createdAt:Date.now(),personal:true};
    });
    await mutateUsers(d=>{
      const x=d.users[u.id];
      if(!x.active||x.staff!=='superadmin'||x.sv!==u.sv)throw forbidden();
      x.tenantId ||= tenantId;
      x.role='owner';
    });
  }
  return {ok:true};
});

import {registerDesk} from './desk.js';
registerDesk(on);
import {security} from './desk.js'; security(on);
import {accounts} from './desk.js';accounts(on);
import {registerSites} from './sites.js';registerSites(on);

import {office as insightOwner} from './desk.js';
import {insights} from './insights.js';
on('GET','/api/insights',async({req})=>{
  const u=await insightOwner(req,true);
  const [t,d]=await Promise.all([loadTenant(u.tenantId,{maxAge:0}),loadUsers()]);
  return insights(t,Object.fromEntries(Object.entries(d.users).filter(([,x])=>x.tenantId===u.tenantId)));
});
import {network} from './network.js';
network(on);
