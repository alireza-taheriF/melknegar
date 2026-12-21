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
