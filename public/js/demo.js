// One disposable data set per tab. No cookies, storage or network calls.
export function createDemo(now = Date.now()) {
  const day = offset => new Date(now + 12600000 + offset * 86400000).toISOString().slice(0,10);
  const team = ['سارا توکلی','امیر یوسفی','بهار کیانی'].map((name,i)=>({name,id:'a'+i,active:true}));
  const properties = ['سعادت‌آباد • ۱۲۰ متر','یوسف‌آباد • ۸۵ متر','پاسداران • ۱۴۰ متر','دروس • ۱۶۰ متر','جردن • ۹۰ متر','الهیه • ۲۴۰ متر','ولنجک • ۱۳۰ متر','زعفرانیه • ۲۱۰ متر'].map((neighborhood,i)=>({
    id:'p'+i, no:301+i, neighborhood, stage:i%4,status:"active",photo:"/img/sample"+i+".jpg",price:[24,12,29,44,21,80,31,67][i]*1e9,agentId:team[i%3].id, exclusive:i===0
  }));
  const visits=Array.from({length:44},(_,i)=>{
    const p=properties[(i+Math.floor(i/7))%8],at=now-(i+1)*2300000;
    return {id:"v"+i,propertyId:p.id,no:p.no,at,by:team[(i+Math.floor(i/4))%3].id,
      calls:i%4===0?[]:[{at:at+75000,name:['مالک','خانم راد','آقای نوری'][i%3]}]};
  });
  const entries=[
    ['سرمایه','آورده شرکا',2200,0],['اسکلت','فولاد نمونه',560,160],
    ['بتن','بتن البرز',310,0],['دستمزد','تیم اجرا',180,60],['حمل','باربری',40,0]
  ].map(([category,party,total,check],i)=>({id:'e'+i,category,party,income:!i,total:total*1e6,
    check:check*1e6,date:day(i-25),due:day(i+1),serial:'۴۴۰'+i,note:''}));
  const steel={material:'میلگرد ۱۶',unit:'کیلوگرم'};
  const prices=Array.from({length:24},(_,i)=>({...steel,source:'بازار فرضی',date:day(-i),price:45000-120*i+50*(i%3)}));
  const projects=[{id:'sample',name:'مجتمع نارون',city:'کرج',area:1450,entries,prices,
    needs:[{...steel,quantity:32000,bought:14000,deadline:day(14)}]}];
  let seq=0;
  async function api(method,path,b={}){
    if(method==='GET'){
      const records={'/api/visits':{visits},'/api/inbox':{items:[],code:'DEMO'},
        '/api/projects':{projects},'/api/market':{rows:[]},'/api/ledger':{team,properties}};
      if(Object.hasOwn(records,path))return structuredClone(records[path]);
    }
    if(method==='POST'&&path==='/api/followup'){
      if(b.stage!==undefined) properties.find(p=>p.id===b.propertyId).stage=b.stage;
      else visits.find(v=>v.id===b.visitId).calls[b.index].outcome=b.outcome;
      return {ok:true};
    }
    if(method==='POST'&&path==='/api/assign'){
      const p=properties.find(x=>x.id===b.propertyId);
      if(!p||!team.some(t=>t.id===b.agentId))throw Error('مشاور را انتخاب کنید');
      Object.assign(p,{agentId:b.agentId,exclusive:b.exclusive});
      return {ok:true};
    }
    if(method!=='POST'||path!=='/api/projects')throw Error('این قابلیت به حساب واقعی نیاز دارد');
    const id='demo'+(++seq);
    if(b.action==='create'&&b.area>0){
      projects.push({id,name:b.name,area:b.area,city:b.city,entries:[],prices:[],needs:[]});
      return {project:id};
    }
    const p=projects.find(x=>x.id===b.project);
    if(!p)throw Error('مشخصات پروژه را بررسی کنید');
    if(b.action==='clear')p.entries.find(e=>e.id===b.entry).cleared=Date.now();
    else if(['entry','edit'].includes(b.action)&&b.total>0&&b.check>=0&&b.check<=b.total&&(!b.check||(b.serial&&b.due))){
      if(b.action==='edit')Object.assign(p.entries.find(e=>e.id===b.entry&&!e.cleared),b);
      else p.entries.unshift({...b,id});
    }
    else if(b.action==='quote'&&b.price>0&&b.date<=day(0))p.prices.unshift({...b});
    else if(b.action==='need'&&b.quantity>0){
      const old=p.needs.find(x=>x.material===b.material&&x.unit===b.unit);
      if(old)Object.assign(old,b);else p.needs.push({...b});
    }else throw Error('مقادیر و تاریخ را بررسی کنید');
    return {project:p.id};
  }
  return api;
}
