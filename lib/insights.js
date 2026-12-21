import {matchScore} from './domain.js';
const day=86400000;
export function insights(t,users={},now=Date.now()){
  const clients=Object.values(t.clients).filter(c=>!c.deleted);
  const props=Object.values(t.properties).filter(p=>!p.deleted&&p.status==='active');
  const history=new Map(clients.map(c=>[c.id,[]]));
  for(const v of t.visits||[])for(const c of v.calls||[])history.get(c.clientId)?.push([c.at,1,v.by]);
  for(const a of t.appointments||[])if(a.done&&['called','missed','visited'].includes(a.result))
    history.get(a.client)?.push([a.done,a.result==='visited'?2:1,a.agent]);
  for(const d of t.contracts||[])history.get(d.client)?.push([d.at,3,d.by]);
  const flow=[0,0,0,0],agents=new Map(),cold=[];
  for(const c of clients){
    const events=history.get(c.id).sort((a,b)=>a[0]-b[0]);
    const last=events.at(-1)?.[0]||c.createdAt;
    if(c.status==='active'&&now-last>=7*day&&!events.some(e=>e[1]===3))
      cold.push({id:c.id,name:c.name,days:Math.floor((now-last)/day)});
    const k=c.agentId||'';
    if(!agents.has(k))agents.set(k,{name:users[k]?.name||'بدون مسئول',count:0,sold:0,waiting:[],calls:0});
    const a=agents.get(k);
    a.count++;a.calls+=events.filter(e=>e[1]===1).length;
    if(events.some(e=>e[1]===3))a.sold++;
    const first=events.find(e=>e[1]===1&&e[0]>=c.createdAt);
    if(first)a.waiting.push(first[0]-c.createdAt);
    let step=0;
    flow[0]++;
    for(const [,n] of events)if(n===step+1)flow[++step]++;
  }
  const matches=[];
  for(const p of props.filter(p=>p.createdAt>=now-7*day).sort((a,b)=>b.createdAt-a.createdAt).slice(0,20)){
    let best;
    for(const c of clients){
      const score=matchScore(p,c);
      if(score>=80&&(!best||score>best.score)){
        const reasons=[p.neighborhood||'محله نامشخص',p.area?p.area+' متر':'متراژ نامشخص'];
        if(c.budgetMax)reasons.push(!p.price?'قیمت نامشخص':p.price<=c.budgetMax?'در سقف بودجه':'بالاتر از سقف بودجه');
        if(c.features?.length)reasons.push(c.features.filter(f=>p.features?.includes(f)).length+' از '+c.features.length+' امکان درخواستی');
        best={property:p.id,client:c.id,name:c.name,score,reasons};
      }
    }
    if(best)matches.push(best);
  }
  const groups=new Map(),cheap=[];
  for(const p of props)if(p.deal==='sale'&&p.price>0&&p.area>0&&p.neighborhood){
    const k=JSON.stringify([p.neighborhood,p.type,Math.floor(p.area/25)]);
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(p);
  }
  for(const rows of groups.values())if(rows.length>=4){
    const unit=p=>p.price/p.area;
    rows.sort((a,b)=>unit(a)-unit(b));
    const median=unit(rows[Math.floor(rows.length/2)]);
    for(const p of rows)if(unit(p)<median*.9)cheap.push({id:p.id,hood:p.neighborhood,n:rows.length,discount:Math.round(100*(1-unit(p)/median))});
  }
  const month=i=>(t.contracts||[]).filter(d=>d.at>now-(i+1)*30*day&&d.at<=now-i*30*day);
  return {flow,agents:[...agents.values()].map(({waiting,...a})=>({...a,hours:waiting.length?Math.round(waiting.reduce((x,y)=>x+y,0)/waiting.length/3600000):null})),
    cold:cold.sort((a,b)=>b.days-a.days),matches,cheap:cheap.slice(0,30),months:[0,1].map(i=>({count:month(i).length,fees:month(i).reduce((s,d)=>s+d.fee,0)})),
    late:(t.appointments||[]).filter(a=>!a.done&&a.due<now).length};
}
