import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../public/js/demo.js';
import {forecast,flows} from '../public/js/flow.js';

test('demo reassignment is local and resettable',async()=>{
  const api=createDemo();
  const first=async request=>(await request('GET','/api/ledger')).properties[0];
  const p=await first(api);
  await api('POST','/api/assign',{propertyId:p.id,agentId:'a1',exclusive:true});
  assert.equal((await first(api)).agentId,'a1');
  assert.equal((await first(createDemo())).agentId,p.agentId);
  await assert.rejects(api('POST','/api/offer'));
});
test('sample cash flows, settlement and forecasts run offline',async()=>{
  const api=createDemo(Date.parse('2026-03-01T10:00:00Z'));
  const load=async()=> (await api('GET','/api/projects')).projects[0];
  const p=await load();
  const cheque=p.entries.find(x=>x.check);
  assert.ok(forecast(p.prices,'2026-03-01',14));
  await api('POST','/api/projects',{project:p.id,action:'clear',entry:cheque.id});
  const after=await load();
  assert.equal(flows(after.entries,'cash').balance,flows(p.entries,'cash').balance-cheque.check);
  assert.equal(flows(after.entries,'all').balance,flows(p.entries,'all').balance);
});
