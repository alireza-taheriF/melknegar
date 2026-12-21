import test from 'node:test';
import assert from 'node:assert/strict';
import {change} from '../lib/build.js';
test('project boundaries, payment split and single settlement',()=>{
  const list=[];
  const project=change(list,{action:'create',area:250,name:'برج',city:'کرج'});
  const b={project,action:'entry',date:'2026-01-01',party:'الف',category:'بتن',total:500,check:300,serial:'123',due:'2026-02-01'};
  for(const patch of [{project:'other'},{check:501},{due:'2026-02-30'}]) assert.throws(()=>change(list,{...b,...patch}));
  change(list,b);
  const clear={action:'clear',project,entry:list[0].entries[0].id};
  change(list,clear);
  assert.throws(()=>change(list,clear));
  assert.equal(list[0].entries.length,1);
});
import {flows} from '../public/js/flow.js';
test('Sankey conserves totals and separates commitments',()=>{
  const data=[{category:'capital',total:400,check:0,income:true},{category:'steel',total:500,check:300}];
  for(const [mode,expected] of [['cash',200],['all',-100],['due',-300]]){
    const {balance,total,rows}=flows(data,mode);
    assert.equal(balance,expected);
    for(const side of rows) assert.equal(side.reduce((s,x)=>s+x.value,0),total);
  }
  data[1].cleared=1;
  assert.equal(flows(data,'cash').balance,-100);
});
import {quotes} from '../lib/build.js';
test('daily import is idempotent and keeps suppliers distinct',()=>{
  const q={city:'کرج',material:'بتن',unit:'متر مکعب',date:'2025-01-01',price:10,source:'الف'};
  const rows=quotes([q],[{...q,price:20},{...q,source:'ب'}]);
  assert.equal(rows.length,2);
  assert.equal(rows[0].price,20);
  assert.throws(()=>quotes(rows,[{...q,price:-1}]));
});
import {forecast} from '../public/js/flow.js';
test('trend rejects sparse and stale observations and ignores future prices',()=>{
  const h=Array.from({length:8},(_,i)=>({date:'2025-01-0'+(i+1),price:100+i}));
  assert.equal(forecast(h,'2025-01-07',4).estimate,110);
  assert.equal(forecast(h,'2025-01-05',2),null);
  assert.equal(forecast(h,'2025-01-15',3),null);
});
import {purchasePlan} from '../public/js/flow.js';
test('reserve outgoing cheques and limit early purchase by storage and carry',()=>{
  const plan=(cost,storage)=>purchasePlan([{income:true,total:1000,check:0},
    {total:700,check:700,due:'2025-01-02'}],'2025-01-05',20,{last:100,estimate:130,spread:7},cost,storage);
  assert.equal(plan(0,10).qty,3);
  assert.equal(plan(0,2).benefit,60);
  assert.equal(plan(25,2).qty,0);
});

test('editing keeps the ledger identity and locks settled entries',()=>{
  const projects=[];
  const project=change(projects,{action:'create',area:250,name:'برج',city:'کرج'});
  const data={project,action:'entry',date:'2026-01-01',party:'الف',category:'بتن',total:500,check:300,serial:'123',due:'2026-02-01'};
  change(projects,data);
  const entries=projects[0].entries;
  const entry=entries[0].id;
  const edit={...data,entry,action:'edit',total:650};
  change(projects,edit);
  assert.equal(entries.length,1);
  assert.equal(entries[0].id,entry);
  assert.equal(flows(entries,'cash').balance,-350);
  assert.throws(()=>change(projects,{...edit,total:250}));
  change(projects,{project,action:'clear',entry});
  assert.throws(()=>change(projects,edit));
  assert.equal(flows(entries,'cash').balance,-650);
});

import {recipients} from '../public/js/views/finance.js';
test('each category splits into matching vendor totals, including partial cheques',()=>{
  const data=[{category:'capital',total:400,check:0,income:true},
    {party:'A',category:'steel',total:200,check:150},
    {party:'B',category:'steel',total:50,check:0},
    {party:'A',category:'steel',total:20,check:0}];
  const {rows}=flows(data,'cash');
  assert.deepEqual(recipients(rows[1][0]).map(r=>r.value),[70,50]);
  for(const mode of ['cash','due','all']){
    const {rows,total}=flows(data,mode);
    assert.equal(rows[1].flatMap(recipients).reduce((s,r)=>s+r.value,0),total);
  }
});
