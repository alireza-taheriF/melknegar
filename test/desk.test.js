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
