'use strict';
const ui = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const en = (params.get('lang') || navigator.language).toLowerCase().startsWith('en');
if (en) {
  document.documentElement.lang = 'en';
  document.title = 'Nadelio | Your brand on Google and in AI answers';
  document.querySelectorAll('[data-en]').forEach(node => { node.textContent = node.dataset.en; });
}
ui('language').href = en ? '?lang=fr' : '?lang=en';
ui('language').textContent = en ? 'FR' : 'EN';
ui('language').lang = en ? 'fr' : 'en';
ui('entry').addEventListener('submit', event => {
  event.preventDefault();
  const brand = ui('ndl-input').value.trim();
  const address = new URL('/releve.html', location.origin);
  address.searchParams.set('lang', en ? 'en' : 'fr');
  if (brand) address.hash = new URLSearchParams({marque:brand}).toString();
  location.assign(address);
});

const canvas = ui('ranks');
const ctx = canvas.getContext('2d');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let previous = [3, 1], target = [3, 1], start = 0, frame;
function draw(now) {
  if (!ctx) return;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const progress = reduced.matches || !start ? 1 : Math.min((now-start)/420, 1);
  const ease = 1 - (1-progress) ** 3;
  const rank = i => ease === 1 ? target[i] : previous[i] + (target[i] - previous[i])*ease;
  // One sheet per recorded place. Each stack has its own origin and ink.
  function sheet(cx, cy, width, height, ink, alpha) {
    ctx.save(); ctx.globalAlpha=alpha;
    function project(u,v) {
      const curve=Math.sin(Math.PI*(u+.5));
      const fold=curve*(.37*Math.sin(2.6*(u+.5)+v*1.1)-.10);
      return [cx+width*(.79*u+.33*v),cy+height*(-.30*u+.57*v+fold)];
    }
    function edge(path) {
      path.forEach(([u,v],i)=>{const [x,y]=project(u,v); if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);});
    }
    const grid=Array.from({length:51},(_,i)=>i/50-.5);
    ctx.beginPath();
    edge([...grid.map(u=>[u,-.5]),...grid.map(v=>[.5,v]),...grid.slice().reverse().map(u=>[u,.5]),...grid.slice().reverse().map(v=>[-.5,v])]);
    ctx.closePath();ctx.fillStyle='#322940';ctx.fill();ctx.strokeStyle=ink;ctx.lineWidth=1.3;ctx.stroke();
    for(let i=0;i<64;i++){
      const v=i/63-.5;ctx.beginPath();
      grid.forEach((u,j)=>{
        const texture=.105*Math.sin(Math.PI*(u+.5))*Math.cos((u+.5)*5.5+v*5)*Math.cos(v*Math.PI);
        const [x,y]=project(u,v+texture); if(!j)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      });
      ctx.strokeStyle=ink;ctx.lineWidth=i%8===0?1.15:.57;ctx.stroke();
    }
    ctx.restore();
  }
  ctx.strokeStyle='#51465e';ctx.lineWidth=.8;ctx.beginPath();
  ctx.moveTo(w/2,h*.14);ctx.lineTo(w/2,h*.86);ctx.stroke();
  [0,1].forEach(side=>{
    if(!Number.isFinite(target[side]))return;
    const count=rank(side),cx=w*(side===0?.243:.757), step=h*.113;
    if(count>8) return;
    const n=Math.ceil(count);
    for(let layer=0;layer<n;layer++){
      const alpha=Math.min(1,Math.max(0,count-layer));
      const center=h*.48+(count-1)*step*.46-layer*step;
      sheet(cx,center,w*.39,h*.62,side===0?'#d9bcef':'#ffb99c',alpha);
    }
  });
  if(progress<1) frame=requestAnimationFrame(draw);
}
function repaint(){ cancelAnimationFrame(frame); frame=requestAnimationFrame(draw); }
new ResizeObserver(repaint).observe(canvas);
reduced.addEventListener('change', repaint);
const select=ui('query');
async function loadReport() {
  const response=await fetch('/exemple/example.json');
  if(!response.ok) throw new Error('archive');
  const data=await response.json();
  const brand=data.ranking.find(row=>row.brand===data.brand);
  if(!brand || !data.queries.length) throw new Error('archive');
  select.replaceChildren(...data.queries.map((q,i)=>new Option(q,String(i))));
  function selectQuestion(animate) {
    const index=select.selectedIndex, question=data.queries[index];
    const g=brand.cells?.[question]?.rank, a=brand.ai_cells?.[question]?.rank;
    const valid = value => Number.isInteger(value) && value>0;
    previous=target; target=[g,a].map(value=>valid(value)?value:NaN);
    start=animate && previous.every(Number.isFinite) ? performance.now() : 0;
    ui('g').textContent=valid(g) ? g : (en?'Unknown':'Inconnu');
    ui('a').textContent=valid(a) ? a : (en?'Unknown':'Inconnu');
    const preceding=new Map();
    for (const row of data.serp_landscape?.queries?.[question] || []) {
      if(valid(row.rank) && row.rank < g) preceding.set(row.rank,row.host);
    }
    for (const row of data.ranking) {
      const position=row.cells?.[question]?.rank;
      if(valid(position) && position < g) preceding.set(position,row.brand);
    }
    const names=[...preceding].sort((a,b)=>a[0]-b[0]).map(entry=>entry[1]);
    const joined=new Intl.ListFormat(en?'en':'fr').format(names);
    const name=data.brand;
    const googleReading=g===1
      ? (en?'In this example, '+name+' ranks first on Google.':'Dans cet exemple, '+name+' arrive en tête sur Google.')
      : (names.length ? (en?'In this example, '+joined+' rank ahead of '+name+' on Google.':'Dans cet exemple, '+joined+' précèdent '+name+' sur Google.') : '');
    const claudeReading=a===1
      ? (en?'Claude names '+name+' first.':'Claude cite '+name+' en premier.')
      : (valid(a) ? (en?'Its place in Claude’s list is ':'Sa place dans la liste de Claude est ')+a+'.' : '');
    ui('reading').textContent=[googleReading,claudeReading].filter(Boolean).join(' ') || (en?'No rankings were saved for this search.':'Aucun classement conservé pour cette recherche.');
    ui('instrument-note').textContent=Math.max(g||0,a||0)>8
      ? (en?'Stacks shown up to eight places. Collection date unknown.':'Piles dessinées jusqu’à huit places. Date de collecte inconnue.')
      : (en?'One sheet for each place. Collection date unknown.':'Une feuille par place. Date de collecte inconnue.');
    ui('ndl-demo-link').href='/exemple/?q='+index;
    repaint();
  }
  select.disabled=false;
  select.addEventListener('change',()=>selectQuestion(true));
  selectQuestion(false);
}
loadReport().catch(()=>{
  target=[NaN,NaN]; ui('g').textContent=ui('a').textContent='?';
  ui('instrument-note').textContent=en?'Archive unavailable. Open the report to check its source.':'Archive indisponible. Ouvrez le rapport pour consulter la source.';
  repaint();
});
