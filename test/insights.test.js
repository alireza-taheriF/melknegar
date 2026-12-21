import {test} from 'node:test';
import assert from 'node:assert/strict';
import {insights} from '../lib/insights.js';
test('sales cohort only follows distinct clients with sequential evidence',()=>{
 const t={clients:[{id:'a'},{id:'b'}],properties:[1,2,2,2].map(price=>({price,area:90,deal:'sale',status:'active',neighborhood:'x'})),
 visits:[{calls:[{clientId:'a',at:1},{clientId:'a',at:2}]}],appointments:[{client:'a',done:3,result:'visited'}],
 contracts:[{client:'a',at:4},{client:'b',at:1}]};
 assert.deepEqual(insights(t).flow,[2,1,1,1]);
 assert.equal(insights(t).cheap.length,1);
});
