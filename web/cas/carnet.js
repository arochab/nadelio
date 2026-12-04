'use strict';
const byId = id => document.getElementById(id);
const notes = new Map();
let current;
function state() {
  if (!notes.has(current.id)) notes.set(current.id, {decision:'À vérifier', comment:'', observations:[]});
  return notes.get(current.id);
}
function available() {
  return cases.filter(c => !byId('filter').value || c.size === byId('filter').value);
}
function renderMenu() {
  const menu = byId('menu');
  menu.replaceChildren();
  const items = available();
  byId('mobile-case').replaceChildren(...items.map(c => new Option(c.name + ' · ' + c.sector, c.id, false, c.id === current.id)));
  byId('case-count').textContent = items.length + (items.length === 1 ? ' dossier' : ' dossiers');
  for (const c of items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-current', String(c.id === current.id));
    const name = document.createElement('strong');
    const sector = document.createElement('small');
    name.textContent = c.name; sector.textContent = c.sector;
    b.append(name, sector);
    b.addEventListener('click', () => select(c, true));
    menu.append(b);
  }
}
function sourceLink(name, label, url) {
  const el = document.createElement('a');
  el.className = 'source'; el.href = url; el.textContent = name + ' · ' + label + ' ↗';
  el.target = '_blank'; el.rel = 'noopener noreferrer'; return el;
}
function setMode() {
  const google = byId('kind').value === 'google';
  byId('google-fields').hidden = !google;
  byId('ai-fields').hidden = google;
  for (const id of ['position','result-url']) byId(id).disabled = !google;
  for (const id of ['model','ai-answer']) { byId(id).disabled = google; byId(id).required = !google; }
}
function renderMeasurements() {
  const list = byId('measurements'); list.replaceChildren();
  for (const observation of state().observations) {
    const item = document.createElement('li');item.textContent = observation;list.append(item);
  }
}
function select(c, jump = false) {
  current = c;
  const values = {category:c.sector + ' / ' + c.size,question:c.question,org:c.name + ' · ' + c.detail,
    left:c.left, right:c.right,leftCaption:c.leftCaption,rightCaption:c.rightCaption,
    answer:c.answer,test:c.test,coverage:c.collectionNote || 'Rang Google et réponse IA à relever. La référence ci-dessus provient de la page officielle.',owner:'Équipe concernée · ' + c.owner,action:c.action,feedback:''};
  for (const [id,text] of Object.entries(values)) byId(id).textContent = text;
  const sources = byId('sources');
  sources.replaceChildren(...c.sources.map(row => sourceLink(...row)));
  if (c.registry) sources.append(sourceLink('Annuaire des entreprises',c.detail,c.registry));
  byId('decision').value = state().decision;
  byId('comment').value = state().comment;
  byId('measurement-form').reset(); setMode();
  const now = new Date();
  const today = [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
  byId('observed').max = byId('observed').value = today;
  byId('capture').open = false; renderMeasurements(); renderMenu();
  if (jump) {
    const url = new URL(location.href); url.searchParams.set('cas',c.id);url.hash='dossier';
    try { history.replaceState(null,'',url); } catch { /* Local previews may restrict URL updates. */ }
    byId('dossier').focus();
    byId('dossier').scrollIntoView({block:'start'});
  }
}
byId('mobile-case').addEventListener('change', () => select(cases.find(c => c.id === byId('mobile-case').value), true));
byId('filter').addEventListener('change', () => {
  const items = available();
  select(items.find(c => c.id === current.id) || items[0]);
});
document.querySelectorAll('.quickcases a').forEach(a => a.addEventListener('click', e => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  byId('filter').value='';
  select(cases.find(c => c.id === new URL(a.href).searchParams.get('cas')),true);
}));
byId('open-cover').addEventListener('click', e => {
  e.preventDefault();byId('filter').value='';select(cases.find(c => c.id === 'sncf'),true);
});
byId('kind').addEventListener('change',setMode);
byId('decision').addEventListener('change', () => { state().decision = byId('decision').value; });
byId('comment').addEventListener('input', () => { state().comment = byId('comment').value; });
byId('measurement-form').addEventListener('submit', e => {
  e.preventDefault();
  const val = id => byId(id).value.trim();
  const isGoogle = val('kind') === 'google';
  const date = val('observed'), context = val('conditions');
  if (isGoogle && !/^https?:\/\//i.test(val('result-url'))) {
    byId('result-url').setCustomValidity('Indiquez une URL http ou https.');
    byId('result-url').reportValidity();return;
  }
  if (!context || (!isGoogle && (!val('model') || !val('ai-answer')))) return;
  const result = isGoogle ? 'Google · rang ' + val('position') + ' · ' + val('result-url') :
    'IA · ' + val('model') + '\n' + val('ai-answer');
  state().observations.push(date + ' · ' + context + '\n' + result);
  renderMeasurements();
  byId('measurement-form').reset();setMode();
  byId('observed').value=byId('observed').max;
  byId('measurements').lastElementChild.scrollIntoView({block:'nearest'});
});
byId('result-url').addEventListener('input', () => byId('result-url').setCustomValidity(''));
byId('download').addEventListener('click', () => {
  const c=current, s=state();
  const txt=['Nadelio | '+c.name,c.question,c.sector+' · '+c.detail,'',
    'Revue documentaire du 4 décembre 2026',c.answer,...c.sources.map(([n,,u])=>n+' : '+u),
    ...(c.registry ? ['Taille : '+c.registry] : []),'','Question à éprouver sur Google et dans une IA',c.test,c.collectionNote || 'Rang Google et réponse IA à relever.', '',
    'Relevés ajoutés manuellement par le lecteur',...(s.observations.length?s.observations:['Aucun relevé ajouté. Rang Google et réponse IA inconnus.']),
    '', 'Action proposée à '+c.owner,c.action,'','Décision du lecteur : '+s.decision,s.comment,
    '', 'Étude indépendante de sources publiques. Aucun mandat de la structure citée.'].join('\n');
  const href=URL.createObjectURL(new Blob([txt+'\n'],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=href;a.download='nadelio-'+c.id+'.txt';a.click();
  setTimeout(()=>URL.revokeObjectURL(href),3000);
  byId('feedback').textContent='Fiche préparée pour le téléchargement.';
});
select(cases.find(c=>c.id === new URL(location.href).searchParams.get('cas')) || cases.find(c => c.id === 'sncf'));
