import {test} from 'node:test';
import assert from 'node:assert/strict';
import {order,review,checkHost,subdomain,checkSeat} from '../lib/subscriptions.js';

test('paid agency addresses are exclusive and tenant-bound',()=>{
  const d={prices:{seat:10,domain:20},users:{}};
  const u={tenantId:'a'};
  const req={headers:{host:'shahed.pelaknegar.ir'}};
  const o={seats:0,slug:'Shahed',amount:20,receipt:'12345'};
  assert.equal(subdomain(req.headers.host),'shahed');
  for(const slug of ['www','a.b','bad/','admin'])assert.throws(()=>order(d,u,{...o,slug},'bad'));
  order(d,u,o,'1');
  assert.throws(()=>checkHost(req,d,u));
  review(d,{id:'1',approve:true},'chief');
  checkHost(req,d,u);
  assert.throws(()=>checkHost(req,d,{tenantId:'other'}));
  assert.throws(()=>order(d,{tenantId:'other'},{...o,receipt:'9999'},'2'));
});
test('inactive accounts cannot bypass seat limit through reactivation',()=>{
  const x={tenantId:'a',role:'agent'};
  const d={users:{one:{...x,pending:true},two:{...x,active:true},three:x}};
  assert.throws(()=>checkSeat(d,x));
  d.users.two.active=false;
  checkSeat(d,x);
});
import {capacity,trial} from '../lib/subscriptions.js';
test('trial, purchased seats and referral bonus survive manual renewal',()=>{
  const d={prices:{pro30:10},users:{a:{tenantId:'a',active:true,role:'owner'}},plans:{b:{extra:1}}};
  trial(d,'b');
  assert.throws(()=>trial(d,'b'));
  const before=d.plans.b.until;
  order(d,{tenantId:'b'},{term:'pro30',invite:'a',amount:10,seats:0,receipt:'4455'},'buy');
  review(d,{id:'buy',approve:true},'chief');
  assert.equal(d.plans.b.until-before,30*86400000);
  assert.equal(capacity(d,'a').limit,5);
  d.plans.b.until=1;
  assert.equal(capacity(d,'b').limit,3);
});
