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
