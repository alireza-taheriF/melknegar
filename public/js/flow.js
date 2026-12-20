export function flows(entries,mode){
  const sides=[new Map(),new Map()];
  let balance=0;
  for(const e of entries){
    const open=e.cleared?0:e.check;
    const n=mode==='due'?open:mode==='cash'?e.total-open:e.total;
    if(!n) continue;
    const side=sides[e.income?0:1];
    const row=side.get(e.category)||{label:e.category,value:0,items:[]};
    row.value+=n;
    row.items.push({party:e.party,n});
    side.set(e.category,row);
    balance+=e.income?n:-n;
  }
  const rows=sides.map(m=>[...m.values()].sort((a,b)=>b.value-a.value));
  if(balance) rows[balance>0?1:0].push({label:balance>0?'مازاد':'کسری',value:Math.abs(balance),items:[]});
  return {rows,balance,total:rows[0].reduce((s,r)=>s+r.value,0)};
}
