import {h} from '../core.js';
import {flows} from '../flow.js';

const money=v=>v.toLocaleString('fa-IR');
const svg=(tag,attr,...children)=>h(tag,{svg:true,...attr},children);
const colors=['#3978c6','#159982','#8968c6','#d78836','#498997','#ba6484'];
const sum=rows=>rows.reduce((s,r)=>s+r.value,0);
export function recipients(row){
  if(!row.items.length)return [row];
  const parties=new Map();
  for(const item of row.items){
    const group=parties.get(item.party)||{label:item.party,value:0,items:[]};
    group.value+=item.n;
    group.items.push(item);
    parties.set(item.party,group);
  }
  return [...parties.values()];
}

function diagram([sources,costs],total,show){
  const groups=costs.map(recipients);
  const leaves=groups.flat();
  const length=Math.max(sources.length,leaves.length);
  const gap=46,band=250,height=gap*length+band;
  const scale=band/total;
  const chart=h('svg',{viewBox:'0 0 1200 '+height,class:'money-chart','aria-label':'جریان منابع از راست به چپ، مخارج و طرف حساب‌ها'});
  const labels=svg('g',{});
  const start=n=>(height-band-gap*(n-1))/2;
  function link(x,y,end,to,row,color){
    const mid=(x+end)/2,w=row.value*scale;
    const d='M'+x+' '+y+' C'+[mid,y,mid,to,end,to].join(' ')+' v'+w+' C'+[mid,to+w,mid,y+w,x,y+w].join(' ')+' Z';
    chart.append(svg('path',{d,fill:color,class:'ribbon',on:{click:()=>show(row)}},svg('title',{},row.label+' · '+money(row.value))));
  }
  function node(x,y,row,color,tx=x){
    const cy=y+row.value*scale/2;
    labels.append(svg('g',{role:'button',tabindex:'0','aria-label':row.label+' '+money(row.value),
      on:{click:()=>show(row),keydown:e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();show(row)}}}},
      svg('title',{},row.label),svg('rect',{x:x-5,y,width:10,height:row.value*scale,fill:color}),
      svg('text',{x:tx,y:cy-3},row.label.length>17?row.label.slice(0,16)+'…':row.label),
      svg('text',{x:tx,y:cy+16,class:'amount'},money(row.value))));
  }
  let y=start(sources.length),mid=start(1);
  sources.forEach((r,i)=>{
    const color=r.items.length?colors[i%colors.length]:'#ce5842';
    link(1010,y,724,mid,r,color);node(1010,y,r,color,1100);
    mid+=r.value*scale;y+=r.value*scale+gap;
  });
  mid=start(1);
  node(724,mid,{label:'گردش پروژه',value:total,items:[...sources,...costs].flatMap(r=>r.items)},'#718997');
  y=start(costs.length);
  let leaf=start(leaves.length);
  costs.forEach((r,i)=>{
    const color=r.items.length?colors[i%colors.length]:'#829596';
    link(724,mid,430,y,r,color);node(430,y,r,color);
    for(const party of groups[i]){
      link(430,y,190,leaf,party,color);node(190,leaf,party,color,96);
      y+=party.value*scale;leaf+=party.value*scale+gap;
    }
    y+=gap;mid+=r.value*scale;
  });
  chart.append(labels);return chart;
}

export function finance(p){
  const tabs=h('div',{class:'work-tabs'}),box=h('div',{class:'stack'}),details=h('div');
  function show(row){
    details.replaceChildren(h('strong',null,row.label+' · '+money(row.value)+' تومان'),
      ...row.items.map(({entry:e,n})=>h('p',null,new Date(e.date).toLocaleDateString('fa-IR')+' · '+e.category+' · '+e.party+' · '+money(n)+' تومان '+(e.serial?' · چک '+e.serial:''))),
      ...(!row.items.length?[h('p',null,'اختلاف بین منابع و مصارف این نماست و سند جداگانه ندارد.')]:[]));
    details.scrollIntoView({block:'nearest'});
  }
  function draw(mode){
    const {rows,balance,total}=flows(p.entries,mode);
    const [income,cost]=rows.map(side=>sum(side.filter(r=>r.items.length)));
    details.replaceChildren();
    tabs.replaceChildren(...[['cash','گردش نقدی'],['all','با تعهدات'],['due','فقط چک‌های باز']].map(([key,title])=>
      h('button',{class:key===mode?'current':'',on:{click:()=>draw(key)}},title)));
    box.replaceChildren(h('div',{class:'work-metrics'},[['ورودی',income],['خروجی',cost],['مانده',balance],['خروجی هر متر',Math.round(cost/p.area)]].map(([t,v])=>
      h('div',{class:'work-box work-pad'},t,h('b',null,money(v))))),
      h('section',{class:'work-box work-pad stack'},h('strong',null,'منابع و مصارف · تومان'),
        total?h('div',{class:'work-scroll'},diagram(rows,total,show)):'هنوز سندی در این نما وجود ندارد.',
        h('small',null,'از راست به چپ · ضخامت مسیر متناسب با مبلغ است. برای دیدن سندها روی مسیر بزنید. منابع در حساب مشترک جمع می‌شوند.'),details));
  }
  draw('cash');
  return h('div',{class:'stack'},h('div',{class:'work-head'},h('strong',null,p.city+' · '+money(p.area)+' متر مربع'),tabs),box);
}
