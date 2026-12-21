import test from 'node:test';
import assert from 'node:assert/strict';
import {event} from '../lib/desk.js';
test('tasks enforce tenant, calendar conflicts and one completion',()=>{
 const u={tenantId:'a',id:'u',role:'owner',active:true},t={clients:{c:{id:'c'}},activity:[]},team={u,v:{...u,id:'v',tenantId:'b'}};
 const b={client:'c',kind:'visit',due:Date.now()};
 assert.throws(()=>event(t,u,{...b,agent:'v'},team));
 event(t,u,b,team);
 assert.throws(()=>event(t,u,b,team));
 const done={id:t.appointments[0].id,result:'visited'};
 event(t,u,done,team);
 assert.throws(()=>event(t,u,done,team));
});
import {transfer} from '../lib/desk.js';
import {viewProperty} from '../lib/agency.js';
test('private contacts and transfer preserve historic attribution',()=>{
 const t={properties:{a:{agentId:'a',id:'a',ownerPhone:'123',notes:'private'}},clients:{},appointments:[{agent:'a'},{agent:'a',done:1}],settings:{privateOwners:true}};
 const team={a:{tenantId:'1',id:'a',role:'agent'},b:{id:'b',tenantId:'1',active:true}};
 assert.equal(viewProperty(team.b,t,t.properties.a).ownerPhone,undefined);
 assert.throws(()=>transfer(t,team,'2','a','b'));
 transfer(t,team,'1','a','b');
 assert.equal(viewProperty(team.b,t,t.properties.a).ownerPhone,'123');
 assert.deepEqual(t.appointments.map(r=>r.agent),['b','a']);
});
import {contract} from '../lib/desk.js';
test('commission splits, insufficient cash, duplicate payments and overpayments',()=>{
 const t={properties:{p:{id:'p'}},clients:{c:{id:'c'}},activity:[]},u={id:'a',tenantId:'t',active:true};
 const add=b=>contract(t,u,b,{a:u});
 const b={number:'1',client:'c',property:'p',price:10000,fee:100,cost:10,seller:{agent:'a',value:60},buyer:{value:0},referrer:{value:0}};
 assert.throws(()=>add({...b,cost:50}));add(b);
 const {id,officeShare}=t.contracts[0];assert.equal(officeShare,30);
 const row={id,key:'seller',ref:'r',value:60};
 assert.throws(()=>add(row));add({...row,key:'in',ref:'a'});add(row);
 assert.throws(()=>add(row));assert.throws(()=>add({...row,ref:'b'}));
});
import {published} from '../lib/sites.js';
test('public cards require opt in and never expose private fields',()=>{
 const x={id:'p',no:1,status:'active',ownerPhone:'secret',notes:'secret',publicCard:{summary:'yes'}};
 const cards=published({properties:[x,{...x,exclusive:true},{...x,deleted:true},{...x,publicCard:null},{...x,status:'sold'}]});
 assert.equal(cards.length,1);assert.ok(!JSON.stringify(cards).includes('secret'));
});
