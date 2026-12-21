import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mn-'));
const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}`;
const seed = execFileSync('node', ['scripts/make_seed.js', JSON.stringify({ tenant: { name: 'املاک تست' }, demo: true, users: [
  { name: 'علی', username: 'ali', phone: '09358595056', staff: 'superadmin', role: 'owner', password: 'Sup3r-secret-pw' },
  { name: 'شریک', username: 'partner', staff: 'admin', role: 'owner', password: 'Temp-pass-123', mustChange: true },
  { name:'سازنده',username:'builder',role:'owner',profile:'builder',password:'Build-pass-1405' },
  { name: 'مشاور دمو', username: 'demo', role: 'owner', password: 'Demo-pass-1405' },
] })]).toString();
let srv;
test.before(async () => {
  srv = spawn('node', ['scripts/dev.js'], { env: { ...process.env, PORT: String(PORT), LOCAL_DATA_DIR: dir, SEED_DATA: seed, MASTER_KEY: Buffer.alloc(32, 3).toString('base64') }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => srv.stdout.once('data', r));
});
test.after(() => srv.kill());

function client() {
  let cookie = '';
  return async (method, p, body, headers = {}) => {
    const res = await fetch(BASE + p, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'x-mn': '1', origin: BASE, cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.get('set-cookie');
    if (sc) cookie = sc.split(';')[0];
    const json = await res.json().catch(() => null);
    return { status: res.status, json, headers: res.headers };
  };
}

test('auth, ledger, capture, services, admin', async () => {
  const a = client();
  assert.equal((await a('GET', '/api/auth/me')).status, 401);
  assert.equal((await a('POST', '/api/auth/login', { identifier: 'ali', password: 'wrong-password' })).status, 400);
  const login = await a('POST', '/api/auth/login', { identifier: '۰۹۳۵۸۵۹۵۰۵۶', password: 'Sup3r-secret-pw' });
  assert.equal(login.status, 200, JSON.stringify(login.json));
  assert.equal(login.json.user.staff, 'superadmin');
  // platform staff do not belong to any agency: no ledger, no agency orders
  assert.equal((await a('GET', '/api/auth/me')).json.user.tenantId, null);
  assert.equal((await a('GET', '/api/ledger')).status, 403);
  assert.equal((await a('GET', '/api/services/orders')).status, 403);
  const admin = a;

  // the demo agency owner works with the ledger
  const d = client();
  const builder=client();
  assert.equal((await d('POST', '/api/auth/login', { identifier: 'demo', password: 'Demo-pass-1405' })).status, 200);
  {
  const a = d;
  const led = await a('GET', '/api/ledger');
  assert.equal(led.status, 200);
  assert.ok(led.json.properties.length >= 8);
  assert.ok(led.json.summary.stale >= 1);
  assert.equal((await a("GET","/api/market/sync")).status,403);
  assert.equal((await a('GET','/api/projects')).status,403);
  const credentialsBuilder={identifier:'builder',password:'Build-pass-1405'};
  assert.equal((await builder('POST','/api/auth/login',{...credentialsBuilder,portal:'agency'})).status,403);
  assert.equal((await builder('POST','/api/auth/login',{...credentialsBuilder,portal:'builder'})).status,200);
  for(const path of ['/api/ledger','/api/shop','/api/visits'])assert.equal((await builder('GET',path)).status,403);
  assert.deepEqual((await builder("GET","/api/market")).json.rows,[]);
  assert.ok((await builder("POST","/api/projects",{action:"create",city:"کرج",name:"یک",area:500})).json.project);
  const propertyId = led.json.properties[0].id;
  const view = await a("POST","/api/visit",{propertyId});
  assert.ok(view.json.visitId);
  assert.equal((await a("GET","/api/visits")).json.visits[0].id,view.json.visitId);
  assert.equal((await a("POST","/api/visit",{propertyId,call:true,visitId:"fake"})).status,400);

  // CSRF: missing header is refused
  const noHdr = await fetch(BASE + '/api/properties', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(noHdr.status, 403);
  const evil = await a('POST', '/api/properties', { area: 1 }, { origin: 'https://evil.example' });
  assert.equal(evil.status, 403);

  const image=fs.readFileSync('test/fixtures/persian.png').toString('base64');
  const ocr=await a('POST','/api/capture/image',{data:image,mime:'image/png'});
  assert.equal(ocr.json.engine,'local');
  assert.equal(ocr.json.items[0].data.area,120);
  assert.equal(ocr.json.items[0].data.price,9000000000);
  const cap = await a('POST', '/api/capture/text', { text: 'فروش آپارتمان الهیه ۱۲۰ متر ۳ خواب طبقه ۲ پارکینگ آسانسور انباری قیمت ۹ میلیارد و ۵۰۰ آقای رضایی ۰۹۱۵۱۲۳۴۵۶۷' });
  assert.equal(cap.status, 200);
  const it = cap.json.items[0];
  assert.equal(it.kind, 'property');
  assert.equal(it.data.area, 120);
  assert.equal(it.data.rooms, 3);
  assert.equal(it.data.price, 9_500_000_000);
  assert.equal(it.data.neighborhood, 'الهیه');
  assert.equal(it.data.ownerPhone, '09151234567');
  assert.deepEqual(it.data.features.sort(), ['elevator', 'parking', 'storage']);
  const saved = await a('POST', '/api/capture/save', { items: cap.json.items });
  assert.equal(saved.status, 200);
  const pid = saved.json.properties[0].id;
  const upd = await a('PATCH', '/api/properties/' + pid, { status: 'sold' });
  assert.equal(upd.json.property.status, 'sold');

  const rent = await a('POST', '/api/capture/text', { text: 'رهن و اجاره خیام ۹۰ متری دو خواب رهن ۵۰۰ میلیون اجاره ۱۲ میلیون' });
  assert.equal(rent.json.items[0].data.deal, 'rent');
  assert.equal(rent.json.items[0].data.deposit, 500_000_000);
  assert.equal(rent.json.items[0].data.rent, 12_000_000);
  const cl = await a('POST', '/api/capture/text', { text: 'مشتری خریدار آقای مرادی دنبال آپارتمان ۳ خواب الهیه تا ۱۵ میلیارد ۰۹۱۲۱۱۱۲۲۳۳' });
  assert.equal(cl.json.items[0].kind, 'client');
  assert.equal(cl.json.items[0].data.budgetMax, 15_000_000_000);

  const ord = await a('POST', '/api/services/orders', { kind: 'content', package: 'reels', propertyId: pid });
  assert.equal(ord.status, 200, JSON.stringify(ord.json));
  assert.match(ord.json.order.code, /^MN-\d+$/);

  }
  const pid = (await d('GET', '/api/ledger')).json.properties.find((x) => x.status === 'sold').id;
  // public inspection request + tracking
  const pub = client();
  const tooFast = await pub('POST', '/api/public/orders', { kind: 'inspection', name: 'سارا', phone: '09121234567', address: 'سجاد', startedAt: Date.now() });
  assert.equal(tooFast.status, 400);
  const po = await pub('POST', '/api/public/orders', { kind: 'inspection', package: 'medium', name: 'سارا', phone: '09121234567', address: 'سجاد ۱۰', area: 150, startedAt: Date.now() - 20000 });
  assert.equal(po.status, 200, JSON.stringify(po.json));
  const tr = await pub('GET', `/api/public/track?code=${po.json.order.code}&phone=09121234567`);
  assert.equal(tr.json.order.status, 'new');
  assert.equal((await pub('GET', `/api/public/track?code=${po.json.order.code}&phone=09120000000`)).status, 404);
  assert.equal((await pub('GET', '/api/ledger')).status, 401);
  assert.equal((await pub('GET', '/api/admin/overview')).status, 401);

  // self-signup: a brand-new agency sees nothing from any other agency
  const sg = client();
  assert.equal((await sg('POST', '/api/auth/signup', { profile:'agency',agency: 'املاک نو', name: 'رضا نوری', phone: '09157778899', username: 'noori', password: 'Noori-pass-1405', startedAt: Date.now() })).status, 400); // too fast
  const su = await sg('POST', '/api/auth/signup', { profile:'agency',agency: 'املاک نو', name: 'رضا نوری', phone: '09157778899', username: 'noori', city: 'مشهد', password: 'Noori-pass-1405', startedAt: Date.now() - 20000 });
  assert.equal(su.status, 200, JSON.stringify(su.json));
  assert.deepEqual(su.json,{pending:true});
  assert.equal(su.headers.get('set-cookie'),null);
  const credentials={identifier:'noori',password:'Noori-pass-1405'};
  assert.equal((await sg('POST','/api/auth/login',credentials)).status,400);
  const request=(await admin('GET','/api/admin/overview')).json.users.find(x=>x.username==='noori');
  assert.equal(request.pending,true);
  assert.equal((await d('PATCH','/api/admin/users/'+request.id,{active:true})).status,403);
  assert.equal((await admin('PATCH','/api/admin/users/'+request.id,{active:true})).status,200);
  assert.equal((await sg('POST','/api/auth/login',credentials)).status,200);
  assert.equal((await client()('POST', '/api/auth/signup', { profile:'agency',agency: 'x', name: 'تکراری', phone: '09157778899', username: 'another', password: 'Another-pass-1', startedAt: Date.now() - 20000 })).status, 400); // phone taken
  assert.equal((await client()('POST', '/api/auth/signup', { profile:'agency',agency: 'y', name: 'تکراری دو', phone: '09157778800', username: 'Noori', password: 'Another-pass-1', startedAt: Date.now() - 20000 })).status, 400); // username taken (case-insensitive)
  assert.equal((await client()('POST', '/api/auth/signup', { profile:'agency',agency: 'z', name: 'بی نام', phone: '09157778801', username: 'ab', password: 'Another-pass-1', startedAt: Date.now() - 20000 })).status, 400); // bad username
  const byName = client();
  assert.equal((await byName('POST', '/api/auth/login', { identifier: 'noori', password: 'Noori-pass-1405' })).status, 200); // logs in with the chosen username
  assert.equal((await byName('GET', '/api/ledger')).json.properties.length, 0);
  const sl = await sg('GET', '/api/ledger');
  assert.equal(sl.status, 200);
  assert.equal(sl.json.properties.length, 0);
  assert.equal(sl.json.clients.length, 0);
  assert.equal((await sg('GET','/api/projects')).status,403);
  const project=(await builder('GET','/api/projects')).json.projects[0].id;
  const offer={project,target:request.tenantId,area:90,price:2000000000,title:'واحد یک',phone:'09151234567'};
  assert.equal((await builder('POST','/api/offer',offer)).status,200);
  const item=(await sg('GET','/api/inbox')).json.items[0];
  assert.ok(!item.project);
  assert.equal((await d('POST','/api/inbox',{id:item.id,accept:true})).status,404);
  assert.ok((await sg('POST','/api/inbox',{id:item.id,accept:true})).json.propertyId);
  assert.equal((await sg('POST','/api/inbox',{id:item.id,accept:true})).status,404);
  const need={project,material:'بتن',unit:'متر',quantity:100,bought:20,deadline:'2029-03-01'};
  assert.equal((await builder('POST','/api/projects',{...need,action:'need'})).status,200);
  const {token}=(await builder('POST','/api/rfq',need)).json;
  const bidPath='/api/bid/'+token;
  const info=(await pub('GET',bidPath)).json;
  assert.equal(info.quantity,80);
  assert.ok(!info.project&&!info.tenant);
  const bid={price:30000,source:'نمونه'};
  assert.equal((await pub('POST',bidPath,bid)).status,200);
  assert.equal((await pub('POST',bidPath,bid)).status,400);
  assert.equal((await builder('POST','/api/projects',{project,token,action:'review',accept:true})).status,200);
  assert.equal((await sg('GET', '/api/services/orders')).json.orders.length, 0);
  assert.equal((await sg('PATCH', '/api/properties/' + pid, { status: 'active' })).status, 404);
  assert.equal((await sg('GET', '/api/admin/overview')).status, 403);
  const so = await sg('POST', '/api/services/orders', { kind: 'inspection', package: 'small', address: 'سجاد ۵' });
  assert.equal(so.status, 200);
  // and the demo agency does not see the new agency's order
  assert.ok(!(await d('GET', '/api/services/orders')).json.orders.some((o) => o.id === so.json.order.id));
  assert.equal((await d('GET', '/api/services/orders')).json.orders.length, 1);

  // admin: create agency, its owner must change password, isolation between tenants
  const ov = await a('GET', '/api/admin/overview');
  assert.equal(ov.status, 200);
  assert.ok(ov.json.orders.length >= 2);
  const nt = await a('POST', '/api/admin/tenants', { name: 'املاک پارسا', ownerName: 'حمید پارسا', ownerPhone: '09150000001' });
  assert.equal(nt.status, 200, JSON.stringify(nt.json));
  const b = client();
  const bl = await b('POST', '/api/auth/login', { identifier: '09150000001', password: nt.json.tempPassword });
  assert.equal(bl.status, 200);
  assert.equal(bl.json.user.mustChange, true);
  assert.equal((await b('GET', '/api/ledger')).status, 403);
  assert.equal((await b('POST', '/api/auth/password', { next: '12345678' })).status, 400);
  assert.equal((await b('POST', '/api/auth/password', { next: 'Parsa-strong-1405' })).status, 200);
  const bled = await b('GET', '/api/ledger');
  assert.equal(bled.status, 200);
  assert.equal(bled.json.properties.length, 0);
  assert.equal((await b('PATCH', '/api/properties/' + pid, { status: 'active' })).status, 404); // other tenant's record
  assert.equal((await b('GET', '/api/admin/overview')).status, 403);
  // team member
  const tm = await b('POST', '/api/team', { name: 'مشاور یک', username: 'agent.one' });
  assert.equal(tm.status, 200, JSON.stringify(tm.json));
  assert.ok(tm.json.user.pending);
  assert.equal((await b('PATCH','/api/team/'+tm.json.user.id,{active:true})).status,403);
  assert.equal((await admin('PATCH','/api/admin/users/'+tm.json.user.id,{active:true})).status,200);
  const team=(username)=>b('POST','/api/team',{name:'مشاور',username,role:'owner'});
  assert.equal((await team('agent.two')).json.user.role,'agent');
  assert.equal((await team('agent.three')).status,400);
  const prices={action:'prices',card:'1111222233334444',holder:'نمونه',seat:50000,domain:200000};
  assert.equal((await b('POST','/api/admin/shop',prices)).status,403);
  assert.equal((await admin('POST','/api/admin/shop',prices)).status,200);
  assert.equal((await admin('GET','/api/rates')).json.seat,0);
  const {revision}=(await admin('GET','/api/admin/shop')).json.draft;
  assert.equal((await admin('POST','/api/admin/shop',{action:'publish',revision:'wrong'})).status,400);
  assert.equal((await admin('POST','/api/admin/shop',{action:'publish',revision})).status,200);
  assert.equal((await b('GET','/api/rates')).json.card,undefined);
  const receipt={seats:1,receipt:'12345',amount:50000};
  assert.equal((await b('POST','/api/shop',{...receipt,amount:10})).status,400);
  assert.equal((await b('POST','/api/shop',receipt)).status,200);
  assert.equal((await b('GET','/api/shop')).json.limit,2);
  assert.equal((await sg('GET','/api/shop')).json.orders.length,0);
  const purchase=(await admin('GET','/api/admin/shop')).json.orders[0];
  const approval={id:purchase.id,approve:true};
  assert.equal((await admin('POST','/api/admin/shop',approval)).status,200);
  assert.equal((await admin('POST','/api/admin/shop',approval)).status,400);
  assert.equal((await b('GET','/api/shop')).json.limit,3);
  assert.equal((await team('agent.three')).json.user.tenantId,tm.json.user.tenantId);
  const member=client();
  assert.equal((await member('POST','/api/auth/login',{identifier:'agent.one',password:tm.json.tempPassword})).status,200);
  assert.equal((await member('POST','/api/auth/password',{next:'Advisor-strong-1405'})).status,200);
  const listing=(await b('POST','/api/properties',{area:132,ownerPhone:'09154565678'})).json.property;
  const buyer=(await b('POST','/api/clients',{name:'خریدار',phone:'09151231234'})).json.client;
  const assignment={propertyId:listing.id,agentId:tm.json.user.id,exclusive:true};
  assert.equal((await member('POST','/api/assign',assignment)).status,403);
  assert.equal((await b('POST','/api/assign',assignment)).status,200);
  for(const path of ['/api/visits','/api/projects','/api/inbox']) assert.equal((await member('GET',path)).status,403);
  const visit=(await member('POST','/api/visit',{propertyId:listing.id})).json;
  const call={propertyId:listing.id,call:true,visitId:visit.visitId,clientId:buyer.id};
  assert.equal((await member('POST','/api/visit',call)).status,200);
  assert.equal((await b('POST','/api/visit',call)).status,400);
  const report=(await b('GET','/api/visits')).json.visits[0];
  assert.equal(report.by,tm.json.user.id);
  assert.equal(report.calls[0].clientId,buyer.id);
  const cover='/api/cover/'+listing.id;
  const photo='data:image/jpeg;base64,'+fs.readFileSync('public/img/sample0.jpg').toString('base64');
  assert.equal((await member('GET',cover)).status,403);
  assert.equal((await b('POST',cover,{photo:'invalid'})).status,400);
  assert.equal((await b('POST',cover,{photo})).status,200);
  assert.equal((await b('GET',cover)).json.photo,photo);
  assert.equal((await b('POST',cover,{photo:''})).status,200);
  assert.equal((await b('GET',cover)).json.photo,'');
  const move={propertyId:listing.id,stage:2};
  assert.equal((await member('POST','/api/followup',move)).status,403);
  assert.equal((await b('POST','/api/followup',{...move,stage:4})).status,400);
  assert.equal((await b('POST','/api/followup',move)).status,200);
  assert.equal((await b('GET','/api/ledger')).json.properties.find(p=>p.id===listing.id).stage,2);
  const outcome={propertyId:listing.id,visitId:visit.visitId,index:0,outcome:'confirmed'};
  assert.equal((await b('POST','/api/followup',{...outcome,index:2})).status,400);
  assert.equal((await b('POST','/api/followup',outcome)).status,200);
  const updated=(await b('GET','/api/visits')).json.visits[0];
  assert.equal(updated.by,report.by);
  assert.equal(updated.calls[0].outcome,'confirmed');
  const ownerId=(await b('GET','/api/auth/me')).json.user.id;
  assert.equal((await b('POST','/api/assign',{...assignment,agentId:ownerId})).status,200);
  assert.equal((await member('POST','/api/visit',call)).status,404);
  assert.ok(!(await member('GET','/api/ledger')).json.properties.some(x=>x.id===listing.id));

  assert.equal((await admin('PATCH','/api/admin/users/'+tm.json.user.id,{active:false})).status,200);
  assert.equal((await member('GET','/api/ledger')).status,401);
  assert.equal((await b('PATCH','/api/team/'+tm.json.user.id,{active:true})).status,403);
  assert.equal((await d('POST','/api/admin/workspace')).status,403);
  assert.equal((await admin('POST','/api/admin/workspace')).status,200);
  for(const path of ['/api/ledger','/api/visits','/api/projects','/api/admin/overview'])
    assert.equal((await admin('GET',path)).status,200,path);
  // data at rest is encrypted
  const files = fs.readdirSync(dir);
  for (const f of files) {
    const txt = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.ok(!txt.includes('الهیه') && !txt.includes('09358595056'), 'plaintext leaked in ' + f);
  }
  // logout
  await a('POST', '/api/auth/logout');
  assert.equal((await a('GET', '/api/auth/me')).status, 401);
});

test('public roles are isolated and cannot self-grant staff privileges',async()=>{
  const chief=client();
  assert.equal((await chief('POST','/api/auth/login',{identifier:'ali',password:'Sup3r-secret-pw'})).status,200);
  for(const [i,profile] of ['superadmin','builder','consultant'].entries()){
    const c=client(),username='applicant'+i,password='Test-strong-1405';
    const result=await c('POST','/api/auth/signup',{name:'کاربر آزمایش',profile,username,password,phone:'0915000012'+i,staff:'superadmin',role:'owner',startedAt:Date.now()-10000},{'x-forwarded-for':'192.0.2.2'});
    if(i===0){assert.equal(result.status,400); continue}
    assert.deepEqual(result.json,{pending:true});
    const u=(await chief('GET','/api/admin/overview')).json.users.find(x=>x.username===username);
    assert.ok(!u.staff && u.pending);
    const path='/api/admin/users/'+u.id;
    assert.equal((await chief('PATCH',path,{active:false})).status,200);
    assert.equal((await c('POST','/api/auth/login',{identifier:username,password})).status,400);
    assert.equal((await chief('PATCH',path,{active:true})).status,200);
    assert.equal((await c('POST','/api/auth/login',{identifier:username,password})).status,200);
    assert.equal((await c('GET','/api/admin/overview')).status,403);
    assert.equal((await c('GET','/api/visits')).status,403);
    assert.equal((await c('GET','/api/projects')).status,profile==='builder'?200:403);
  }
});
