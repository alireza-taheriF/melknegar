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
    row.items.push({party:e.party,n,entry:e});
    side.set(e.category,row);
    balance+=e.income?n:-n;
  }
  const rows=sides.map(m=>[...m.values()].sort((a,b)=>b.value-a.value));
  if(balance) rows[balance>0?1:0].push({label:balance>0?'مازاد':'کسری',value:Math.abs(balance),items:[]});
  return {rows,balance,total:rows[0].reduce((s,r)=>s+r.value,0)};
}

// Median daily quotes, least squares trend and descriptive residual spread.
export function forecast(history,today,horizon){
  const days=new Map();
  for(const q of history){
    const x=(Date.parse(q.date)-Date.parse(today))/86400000;
    if(x>0||x< -60) continue;
    if(!days.has(x)) days.set(x,[]);
    days.get(x).push(q.price);
  }
  const points=[...days].sort(([x],[y])=>x-y).map(([x,a])=>{
    a.sort((a,b)=>a-b);
    return [x,(a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2];
  });
  const n=points.length;
  if(n<7||points.at(-1)[0]< -3||horizon<1||horizon>30||-points[0][0]<horizon) return null;
  const sum=f=>points.reduce((s,[x,y])=>s+f(x,y),0);
  const mx=sum(x=>x)/n,my=sum((x,y)=>y)/n;
  const slope=sum((x,y)=>(x-mx)*(y-my))/sum(x=>(x-mx)**2);
  const fit=x=>my+slope*(x-mx);
  const estimate=Math.round(fit(horizon));
  if(estimate<=0) return null;
  return {estimate,last:points.at(-1)[1],spread:Math.ceil(Math.sqrt(sum((x,y)=>(fit(x)-y)**2)/n)),n};
}

export function purchasePlan(entries,deadline,left,trend,holding,storage){
  const reserve=entries.reduce((s,e)=>s+(!e.income&&!e.cleared&&e.due<=deadline?e.check:0),0);
  const available=Math.max(0,flows(entries,'cash').balance-reserve);
  const cost=trend.last+holding;
  const max=Math.min(left,storage,Math.floor(available/cost));
  const benefit=trend.estimate-cost;
  const qty=benefit>trend.spread?max:0;
  return {available,reserve,qty,benefit:Math.round(benefit*qty)};
}
