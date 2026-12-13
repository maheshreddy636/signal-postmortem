import {parse, audit, keepLast, report} from './audit.mjs';
import {cases} from './cases.mjs';

const $ = id => document.getElementById(id);
const put = (id,text) => $(id).textContent=text;
const names = {repeat:'Repeated time',rewind:'Clock reversal',gap:'Gap',missing:'Missing value',spike:'Spike',flatline:'Flatline'};
const size=5, fmt=n=>n.toLocaleString('en-US');
const pressed = (el,on) => el.setAttribute('aria-pressed',on);
let samples, sorted, events, stats, retained, selected, shown, page, cleaned, options;

function load(rows,opts={},key=null) {
  const result=audit(rows,opts);
  samples=rows; options=opts; sorted=keepLast(rows);
  retained=new Set(sorted.map(s=>s.row));
  ({events,stats}=result);
  document.querySelectorAll('[data-key]').forEach(b=>pressed(b,b.dataset.key===key));
  if (key) {
    const {file,first}=cases[key];
    $('origin').href='https://github.com/numenta/NAB/blob/ea702d75cc2258d9d7dd35ca8e5e2539d71f3140/data/realKnownCause/'+file+'#L'+first+'-L'+rows.at(-1).row;
    put('origin','NAB excerpt · lines '+first+'–'+rows.at(-1).row);
  } else {
    $('origin').removeAttribute('href');
    put('origin','Local CSV · processed on this device');
    history.replaceState(null,'',location.pathname);
  }
  for(const [k,v] of Object.entries({rows:stats.rows,groups:stats.repeats,lost:stats.discarded,back:stats.rewinds})) put(k,fmt(v));
  cleaned=false;
  $('filter').replaceChildren(new Option('All findings ('+events.length+')',''));
  for (const [k,v] of Object.entries(names)) {
    const n=events.filter(e=>e.type===k).length;
    if(n) $('filter').add(new Option(v+' ('+n+')',k));
  }
  shown=events;
  const best = shown.findIndex(e=>e.type==='rewind' || (key!=='machine' && e.type==='repeat'));
  showPage(Math.floor(Math.max(0,best)/size),shown[best]);
}

function showPage(n, item) {
  page=n;
  $('list').replaceChildren();
  const slice=shown.slice(page*size,(page+1)*size);
  selected=item??slice[0];
  for(const e of slice){
    const b=document.createElement('button'), line=document.createElement('span');
    b.textContent=names[e.type];
    line.textContent='L'+samples[e.from].row+(e.to===e.from?'':'–'+samples[e.to].row);
    b.append(line);
    pressed(b,e===selected);
    b.onclick=()=>{selected=e; for(const el of $('list').children) pressed(el,el===b); render()};
    $('list').append(b);
  }
  $('pages').hidden=shown.length<=size;
  $('prev').disabled=page===0;
  $('next').disabled=(page+1)*size>=shown.length;
  put('page',(page+1)+' / '+Math.ceil(shown.length/size));
  render();
}

function render() {
  pressed($('raw'),!cleaned); pressed($('clean'),cleaned);
  const e=selected;
  put('event',e?names[e.type]+' · line '+samples[e.from].row:'No findings');
  put('why',e?e.detail:'No rows matched the current checks. The first few readings are shown below.');
  const from=e?.from??0, to=e?.to??Math.min(samples.length-1,5);
  const ids=e?.indices??Array.from({length:to-from+1},(_,i)=>i+from);
  const truncated=ids.length>60;
  if(truncated) $('why').append(' Showing the first and last 30 matching rows.');
  const body=$('proof');
  body.replaceChildren();
  for(const i of truncated?[...ids.slice(0,30),...ids.slice(-30)]:ids){
    const {row,label,value}=samples[i], keep=retained.has(row);
    const tr=body.insertRow();
    for(const valueText of [row,label,value??'Missing',keep?'Keep':'Drop']) tr.insertCell().textContent=valueText;
    tr.lastChild.className=keep?'keep':'drop';
  }
  body.closest('.table').scrollTop=0;
  plot();
}

function plot(){
  if(!samples) return;
  const svg=$('chart'), w=svg.clientWidth,h=svg.clientHeight;
  svg.replaceChildren();
  const el=(kind,attrs,label)=>{
    const shape=document.createElementNS('http://www.w3.org/2000/svg',kind);
    for(const [k,v] of Object.entries(attrs))shape.setAttribute(k,v);
    if(label!==undefined) shape.textContent=label;
    svg.append(shape);return shape;
  };
  const data=cleaned?sorted:samples;
  const focus=selected?samples[selected.from]:samples[0];
  const idx=cleaned?data.findIndex(s=>s.time===focus.time):selected?.from??0;
  const start=Math.max(0,Math.min(idx-28,data.length-80));
  const window=data.slice(start,start+80);
  const values=window.map(d=>d.value).filter(v=>v!==null);
  let lo=values.length?Math.min(...values):0,hi=values.length?Math.max(...values):1;
  if(hi===lo){const pad=Math.max(1,Math.abs(lo)*0.1);hi+=pad;lo-=pad}
  const left=70,right=w-14;
  const x=i=>window.length===1?(left+right)/2:left+(right-left)*i/(window.length-1);
  const y=v=>14+(hi-v)/(hi-lo)*(h-48);
  const nfmt=v=>String(Number(v.toPrecision(4)));
  for(let i=0;i<5;i++){
    const v=hi-i*(hi-lo)/4, yy=y(v);
    el('line',{x1:left,x2:right,y1:yy,y2:yy,stroke:'#333b46'});
    el('text',{x:left-9,y:yy+4,'text-anchor':'end'},nfmt(v));
  }
  const indices=selected?.indices ? new Set(selected.indices) : null;
  let path='',connected=false;
  window.forEach(({row,value},i)=>{
    const index=row-samples[0].row;
    const hot=selected && (indices?indices.has(index):index>=selected.from && index<=selected.to);
    const gap=Math.max(3,(right-left)/window.length);
    if(hot)el('rect',{x:x(i)-gap/2,y:10,width:gap+0.4,height:h-39,fill:'#ff92611f'});
    if(value!==null) {
      path+=(connected?'L':'M')+x(i)+' '+y(value)+' ';
      const dot=el('circle',{cx:x(i),cy:y(value),r:hot?4:2.4,fill:hot?'#ff9261':'#95c2fc'});
      const title=document.createElementNS(svg.namespaceURI,'title');
      title.textContent='Line '+row+' · '+value;dot.append(title);
    }
    connected=value!==null;
    if(i===0||i===window.length-1)el('text',{x:x(i),y:h-8,'text-anchor':i?'end':'start'},'L'+row);
  });
  const line=el('path',{d:path,fill:'none',stroke:'#95c2fc','stroke-width':1.7});
  svg.prepend(line);
  put('mode',fmt(data.length)+' rows · '+(cleaned?fmt(stats.discarded)+' removed':'original order'));
  put('caption',(window.length<data.length?'Showing '+window.length+' nearby readings. ':'')+
    'Horizontal position follows row order in this view. '+(selected?'Orange marks the selected evidence. ':'')+
    (cleaned?'The original file is unchanged.':'L refers to the source line.'));
}
function sample(key) {
  const c=cases[key];
  load(parse(c.csv,undefined,undefined,c.first),{},key);
}
document.querySelectorAll('[data-key]').forEach(b=>b.onclick=()=>{
  history.replaceState(null,'','#'+b.dataset.key);
  sample(b.dataset.key);
});
$('filter').onchange=()=>{
  const type=$('filter').value;
  shown=type?events.filter(e=>e.type===type):events;
  showPage(0);
};
$('prev').onclick=()=>showPage(page-1);
$('next').onclick=()=>showPage(page+1);
$('raw').onclick=()=>{cleaned=false;render()};
$('clean').onclick=()=>{cleaned=true;render()};
$('import').onclick=()=>{put('error','');$('load').showModal()};
$('cancel').onclick=()=>$('load').close();
$('choose').onsubmit=async event=>{
  event.preventDefault();
  const file=$('file').files[0];
  try{
    if(file.size>8*1024**2) throw Error('Choose a CSV up to 8 MiB.');
    const bytes=await file.arrayBuffer();
    const csv=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    load(parse(csv,$('time').value.trim(),$('value').value.trim()),{
      interval:$('interval').value===''?null:Number($('interval').value)
    });
    $('load').close();$('file').value='';
  }catch(err){put('error',err.message)}
};
$('download').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(report(samples,options),null,2)],{type:'application/json'}));
  a.download='signal-report.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
new ResizeObserver(plot).observe($('chart'));
const key=location.hash.slice(1);
sample(Object.hasOwn(cases,key)?key:'server');
