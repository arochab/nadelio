'use strict';
const ui = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const en = (params.get('lang') || navigator.language).toLowerCase().startsWith('en');
if (en) {
  document.documentElement.lang = 'en';
  document.querySelectorAll('[data-en-label]').forEach(node => node.setAttribute('aria-label',node.dataset.enLabel));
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

const select = ui('query');
const viewButtons = [ui('view-google'), ui('view-claude')];
const viewNames = ['Google','Claude'];
let archive, brand, selectedView = 0;
const lenticular = window.createLenticularPrint(ui('ranks'), view => chooseView(view));
const valid = n => Number.isInteger(n) && n > 0;

function chooseView(view) {
  if (!archive) return;
  selectedView = view;
  const question = archive.queries[select.selectedIndex];
  const site = brand.cells?.[question];
  const positions = [site?.rank, brand.ai_cells?.[question]?.rank];
  const labels = positions.map(n => valid(n) ? String(n) : '?');
  ui('g').textContent = labels[0];
  ui('a').textContent = labels[1];
  ui('view-name').textContent = viewNames[view] + '.';
  document.body.dataset.view = viewNames[view].toLowerCase();
  viewButtons.forEach((button, index) => {
    button.disabled = false;
    button.setAttribute('aria-pressed',String(index === view));
  });
  ui('flat-rank').textContent = labels[view];
  lenticular.update(labels, view, archive.brand, question);
  const evidence = ui('evidence-items');
  evidence.replaceChildren();
  const name = archive.brand;
  if (view === 0) {
    const preceding = new Map();
    for (const result of archive.serp_landscape?.queries?.[question] || []) {
      if (valid(result.rank) && result.rank < site?.rank) preceding.set(result.rank, result.host);
    }
    for (const row of archive.ranking) {
      const position = row.cells?.[question]?.rank;
      if (valid(position) && position < site?.rank) preceding.set(position, row.brand);
    }
    const names = [...preceding].sort((a,b) => a[0]-b[0]).map(entry => entry[1]);
    const joined = new Intl.ListFormat(en ? 'en' : 'fr').format(names);
    ui('reading').textContent = names.length
      ? (en ? joined+' appear ahead of '+name+' in the saved Google results.' : 'Dans les résultats enregistrés, '+joined+' passent devant '+name+'.')
      : (site?.rank === 1 ? (en ? name+' is the first site in the saved results.' : name+' arrive en tête des résultats enregistrés.') : (en ? 'See the recorded position for this site.' : 'Consultez la position conservée pour ce site.'));
    ui('detail-heading').textContent = en ? 'The ranked page.' : 'La page classée.';
    if (site?.link && /^https?:\/\//i.test(site.link)) {
      const link = document.createElement('a');
      link.href = site.link;
      link.textContent = site.title || site.link;
      evidence.append(link);
      ui('evidence-note').textContent = site.link;
    } else {
      ui('evidence-note').textContent = en ? 'No page URL in this archive.' : 'Adresse de la page absente de l’archive.';
    }
  } else {
    const mentioned = archive.ranking.filter(row => valid(row.ai_cells?.[question]?.rank))
      .sort((a,b) => a.ai_cells[question].rank-b.ai_cells[question].rank);
    ui('reading').textContent = positions[1] === 1
      ? (en ? 'Claude names '+name+' first in this archived answer.' : 'Dans cette réponse archivée, Claude cite '+name+' en premier.')
      : (en ? 'The archive preserves the order of the names.' : 'L’archive conserve l’ordre dans lequel apparaissent les marques.');
    ui('detail-heading').textContent = en ? 'The names cited.' : 'Les marques citées.';
    const list = document.createElement('ol');
    for (const row of mentioned) {
      const item = document.createElement('li');
      item.value = row.ai_cells[question].rank;
      item.textContent = row.brand;
      list.append(item);
    }
    evidence.append(list);
    ui('evidence-note').textContent = en ? 'Order saved. Full answer unavailable.' : 'L’ordre est conservé. Le texte intégral de la réponse manque.';
  }
  ui('turn').disabled = false;
  ui('turn').querySelector('span').textContent = view === 0
    ? (en ? 'Turn to Claude' : 'Tourner vers Claude')
    : (en ? 'Turn to Google' : 'Tourner vers Google');
  ui('ndl-demo-link').href = '/exemple/?q='+select.selectedIndex;
  const url = new URL(location.href);
  if(select.selectedIndex) url.searchParams.set('q',String(select.selectedIndex));
  else url.searchParams.delete('q');
  if(view) url.searchParams.set('vue','claude');
  else if (url.pathname === '/') url.searchParams.set('vue','google');
  else url.searchParams.delete('vue');
  history.replaceState(null,'',url);
  url.searchParams.set('lang',en?'fr':'en');ui('language').href=url.href;
  ui('save-print').disabled = typeof lenticular.texture !== 'function';
  ui('print-status').textContent = '';
}
viewButtons.forEach((button,index) => button.addEventListener('click', () => chooseView(index)));
ui('turn').addEventListener('click', () => chooseView(1-selectedView));
select.addEventListener('change', () => chooseView(selectedView));
async function loadReport() {
  const response = await fetch('/exemple/example.json');
  if (!response.ok) throw new Error('archive');
  const data = await response.json();
  brand = data.ranking.find(row => row.brand === data.brand);
  if (!brand || !data.queries?.length) throw new Error('archive');
  archive = data;
  select.replaceChildren(...data.queries.map((q,i) => new Option(q,String(i))));
  select.disabled = false;
  const requested=Number(params.get('q'));
  select.selectedIndex=Number.isInteger(requested) && requested >= 0 && requested < data.queries.length ? requested : 0;
  chooseView(params.get('vue') === 'claude' ? 1 : 0);
}
loadReport().catch(() => {
  ui('flat-rank').textContent = ui('g').textContent = ui('a').textContent = '?';
  ui('reading').textContent = en ? 'The saved report could not be loaded.' : 'Le rapport enregistré n’a pas pu être chargé.';
  ui('instrument-note').textContent = en ? 'Archive unavailable. Open the source report.' : 'Archive indisponible. Ouvrez le rapport source.';
  ui('evidence-note').textContent = ui('reading').textContent;
});

ui('save-print').addEventListener('click', () => {
  if (!archive || !lenticular.texture) return;
  const side=selectedView, index=select.selectedIndex;
  const image=document.createElement('canvas');
  image.width=1440;image.height=1120;
  const ink=image.getContext('2d');
  if(!ink)return;
  ink.fillStyle='#1c1e19';ink.fillRect(0,0,image.width,image.height);
  ink.fillStyle='#f8f6e8';ink.font='40px ArchivoBlack, sans-serif';ink.fillText('nadelio.',80,74);
  ink.textAlign='right';ink.font='28px Archivo, sans-serif';
  ink.fillText(en?'Notion archive':'Archive Notion',1360,74);
  ink.drawImage(lenticular.texture(side),80,106,1280,760);
  ink.textAlign='left';ink.font='600 33px Archivo,sans-serif';
  const caption=side ? (en?'Mention order in Claude’s answer':'Ordre de citation dans la réponse de Claude') : (en?'Website rank on Google':'Rang du site dans les résultats Google');
  ink.fillText(caption,80,926);
  ink.font='26px Archivo,sans-serif';ink.fillStyle='#d5d7ca';
  ink.fillText(en?'Preloaded example. Collection date unknown.':'Exemple préchargé. Date de collecte inconnue.',80,974);
  if(side) ink.fillText(en?'Full transcript unavailable.':'Texte intégral de la réponse indisponible.',80,1013);
  ink.fillText('https://www.nadelio.com/exemple/?q='+index,80,1072);
  image.toBlob(blob=>{
    if(!blob){ui('print-status').textContent=en?'Image unavailable.':'Image indisponible.';return;}
    const url=URL.createObjectURL(blob), link=document.createElement('a');
    link.href=url;link.download='nadelio-notion-'+viewNames[side].toLowerCase()+'-'+(index+1)+'.png';
    link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
    ui('print-status').textContent=en?'Image ready.':'Image préparée.';
  },'image/png');
});
