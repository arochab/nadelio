'use strict';

const $ = id=>document.getElementById(id);
let packet;
const angles={besoin:'Besoin seul',precision:'Besoin précisé',comparaison:'Deux marques nommées'};
const engines={tavily:'Tavily',overview:'Aperçu IA Google'};
const node=(tag,text)=>{const item=document.createElement(tag); if (text!==undefined) item.textContent=text; return item;};

function readingUrl(record,subject,engine) {
  return '/analyse.html?'+new URLSearchParams({lang:'fr',serie:'intentions',releve:record.panel+'-'+record.angle,domaine:subject.site,moteur:engine});
}

function disclosure(label) {
  const block=node('details');block.append(node('summary',label));return block;
}

function rankedExamples(engine) {
  const box=node('div');
  box.append(node('p','Pour chaque domaine, première position trouvée dans cet ordre : besoin seul, besoin précisé, marques nommées, puis contrôle nominatif. La question et le moteur sont indiqués à chaque fois.'));
  for (const group of packet.panels) for (const brand of group.brands) {
    const section=node('section');
    const records=Object.keys(group.queries).map(angle=>packet.readings[group.id+'-'+angle]);
    const r=records.find(rec=>domainRank(rec?.google?.rows || [],brand.site));
    section.append(node('p',brand.name+' · '+brand.site));
    if (!r) { section.append(node('h2','Aucune position identifiée'));box.append(section);continue; }
    const s=querySignals(r,brand.name,brand.site,engine);
    section.append(node('h2',r.question));
    const proof=node('a','Google '+signalRank(s)+' sur '+s.total+' · '+engines[engine]+' : '+mentionText(s));
    proof.href=readingUrl(r,brand,engine);section.append(proof);
    section.append(node('p',s.prompted ? 'La question nomme déjà la marque.' : 'La question ne nomme pas la marque.'));
    if (s.text) {
      const sentence=sourcePassage(s);
      if (sentence) section.append(node('p','« '+(sentence.length>260 ? sentence.slice(0,250).replace(/\s+\S*$/,'')+'…' : sentence)+' »'));
      const read=disclosure('Lire la réponse exacte de '+engines[engine]);
      read.append(node('blockquote',s.text));section.append(read);
    }
    box.append(section);
  }
  return box;
}

function viewPanel(group, angle, engine) {
  const item=node('section');item.id=group.id;
  const question=group.queries[angle],record=packet.readings[group.id+'-'+angle];
  item.append(node('p',group.sector),node('h2',question));item.firstChild.className='topic';
  const table=node('table'), cols=node('tr');
  for (const label of ['Marque','Google','Nom dans la réponse','Liens vers le site']) {const th=node('th',label);th.scope='col';cols.append(th);}
  table.createTHead().append(cols);
  const body=table.createTBody();
  for (const subject of group.brands) {
    const s=querySignals(record,subject.name,subject.site,engine);
    const tr=node('tr'),lead=node('th');lead.scope='row';
    const link=node('a',subject.name);link.href=readingUrl(record,subject,engine);
    lead.append(link);const rank=node('td',signalRank(s));
    if (s.total) rank.append(node('small','sur '+s.total+' résultats'));
    tr.append(lead,rank,node('td',mentionText(s)),node('td',s.sources.length ? s.links.length+' / '+s.sources.length : 'Indisponible'));
    body.append(tr);
  }
  item.append(table);
  const result=engine==='overview' ? record.google?.overview : record.ai;
  if (result?.answer) {
    const proof=disclosure('Lire la réponse exacte de '+engines[engine]);
    proof.append(node('blockquote',result.answer));
    const links=node('ol');
    for (const page of result.pages) {
      const row=node('li'),link=node('a',page.title);link.href=page.url;row.append(link);links.append(row);
    }
    proof.append(links);item.append(proof);
  } else item.append(node('p',engine==='overview' ? 'Aucun aperçu IA exploitable reçu de Google pour cette question.' : 'Aucune réponse Tavily reçue pour cette question.'));
  const change=disclosure('Que change « '+group.focus+' » ?');
  const before=packet.readings[group.id+'-besoin'],after=packet.readings[group.id+'-precision'];
  change.append(node('p','Du besoin seul au besoin précisé :'));
  for (const subject of group.brands) {
    const a=querySignals(before,subject.name,subject.site,engine),b=querySignals(after,subject.name,subject.site,engine);
    change.append(node('p',subject.name+' · Google : '+signalRank(a)+' ('+a.total+') → '+signalRank(b)+' ('+b.total+'). '+engines[engine]+' : '+mentionText(a)+' → '+mentionText(b)+'.'));
    if(b.sharedPages.length){
      const link=node('a','Page de '+subject.name+' classée sur Google et liée par '+engines[engine]);link.href=b.sharedPages[0].url;change.append(link);
    } else if(b.links.length && !b.hit && !b.unknown && b.total){
      const link=node('a','Page de '+subject.name+' liée par '+engines[engine]+' malgré son absence des résultats Google reçus');link.href=b.links[0].url;change.append(link);
    }
  }
  if (group.check) change.append(node('p',group.check));
  item.append(change);
  if(record.google?.related?.length) {
    const related=disclosure('Questions associées affichées par Google');
    const list=node('ul');
    for (const q of record.google.related) {
      const li=node('li',q);
      for (const subject of group.brands) {
        const href=new URL('/analyse.html?lang=fr',location.origin);
        href.searchParams.set('moteur',engine);
        href.hash=new URLSearchParams({marque:subject.name,site:subject.site,question:q,depuis:record.panel+'-'+record.angle,serie:'intentions'});
        const link=node('a','Tester pour '+subject.name);link.href=href.href;li.append(' · ',link);
      }
      list.append(li);
    }
    related.append(list);item.append(related);
  }
  return item;
}

function paint() {
  const angle=$('angle').value, engine=$('engine').value;
  if(angle==='rangs') {
    $('panels').replaceChildren(rankedExamples(engine));
    $('coverage').textContent='10 domaines · France, ordinateur · Relevés enregistrés';
    return;
  }
  $('panels').replaceChildren(...packet.panels.map(group=>viewPanel(group,angle,engine)));
  const matched=packet.panels.filter(group=>{
    const row=packet.readings[group.id+'-'+angle];
    return row?.google?.rows?.length && (engine==='overview' ? row.google.overview?.answer : row.ai?.answer);
  });
  const count=matched.reduce((n,group)=>n+group.brands.length,0);
  $('coverage').textContent=count+' marques sur 10 avec une liste Google et une réponse de '+engines[engine]+' · '+matched.length+' questions communes aux cinq duos.';
}
function csvCell(value) {
  let s=String(value??'');
  if (/^[=+@\-\t\r]/.test(s)) s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
function exportRows() {
  const csv=[['marque','domaine','secteur','formulation','question','observé_UTC','moteur','rang_Google','état_rang','résultats_reçus','destinations_inconnues','mention_texte','références_domaine','références_reçues','réponse_exacte','relevé']];
  for (const group of packet.panels) for (const angle of Object.keys(group.queries)) {
    const r=packet.readings[group.id+'-'+angle];
    for (const b of group.brands) for (const [engine,label] of Object.entries(engines)) {
      const s=querySignals(r,b.name,b.site,engine);
      if(angle==='controle' && !s.prompted) continue;
      csv.push([b.name,b.site,group.sector,angles[angle] || 'Contrôle nominatif',r.question,r.observed,label,s.hit?.position,signalRank(s),s.total,s.unknown,mentionText(s),s.sources.length?s.links.length:'',s.sources.length,s.text,location.origin+readingUrl(r,b,engine)]);
    }
  }
  const url=URL.createObjectURL(new Blob(['\ufeff'+csv.map(r=>r.map(csvCell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const link=node('a');link.href=url;link.download='nadelio-mots-cles-2026-12-05.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}

async function start() {
  try {
    const res=await fetch('/exemple/intentions-20261205.json');
    if (!res.ok) throw Error('archive');
    packet=await res.json();
    const p=new URLSearchParams(location.search);
    if(p.get('angle')==='rangs' || Object.hasOwn(angles,p.get('angle'))) $('angle').value=p.get('angle');
    if(Object.hasOwn(engines,p.get('moteur'))) $('engine').value=p.get('moteur');
    for(const id of ['angle','engine']) $(id).addEventListener('change',()=>{
      const u=new URL(location.href);u.searchParams.set('angle',$('angle').value);u.searchParams.set('moteur',$('engine').value);
      history.replaceState(null,'',u);paint();
    });
    paint();
    $('export').disabled=false;$('export').addEventListener('click',exportRows);
    const target=document.getElementById(location.hash.slice(1));
    if (target?.matches('#panels section')) { const proof=target.querySelector('details');if(proof) proof.open=true;target.scrollIntoView(); }
  } catch { $('coverage').textContent='Les relevés ne sont pas disponibles. Rechargez la page pour réessayer.'; }
}
start();
