'use strict';
const el = id => document.getElementById(id);
const english = (new URLSearchParams(location.search).get('lang') || navigator.language).toLowerCase().startsWith('en');
const t = (fr, en) => english ? en : fr;
const params = new URLSearchParams(location.hash.slice(1));
const archive = new URLSearchParams(location.search).get('exemple') === 'blablacar';
const brand = archive ? 'BlaBlaCar' : (params.get('marque') || '').trim().slice(0,160);
let revision = 0;
const tavilyRequests = new Set();
const cancelTavily = () => tavilyRequests.forEach(request => request.abort());

let suggestion = '';
let discoveryQuery = '';
let discoveryPages = [];

if (english) {
  document.documentElement.lang = 'en';
  document.querySelectorAll('[data-en]').forEach(node => { node.textContent = node.dataset.en; });
}
el('back-home').href = '/?lang=' + (english ? 'en' : 'fr');
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  el('report-title').focus();
});
window.addEventListener('hashchange', () => {
  if (new URLSearchParams(location.hash.slice(1)).toString() !== params.toString()) location.reload();
});

function clearReading() {
  snapshot = null;
  el('save-live').disabled = true;
  el('observation').hidden = true;
  el('list-details').open = false;
  el('ai-sources').open = false;
  el('live-sources').replaceChildren();
  el('source-hint').textContent = t('Les pages apparaîtront ici avec la réponse.', 'Sources appear here with the answer.');
  el('record-meta').textContent = '';
}

async function searchTavily(question) {
  const request = new AbortController();
  tavilyRequests.add(request);
  const timer = setTimeout(() => request.abort(), 22000);
  try {
    const response = await fetch('https://api.tavily.com/search', {
      method:'POST', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', cache:'no-store',
      headers:{'Content-Type':'application/json','X-Tavily-Access-Mode':'keyless'},
      body:JSON.stringify({query:question,search_depth:'basic',max_results:5,include_answer:'basic'}),
      signal:request.signal
    });
    if (!response.ok) throw new Error([429,432,433,434].includes(response.status) ? 'quota' : 'service');
    const data = await response.json();
    if (!Array.isArray(data.results)) throw new Error('service');
    const pages = [];
    for (const result of data.results) {
      try {
        const url = new URL(result.url);
        if (!['https:','http:'].includes(url.protocol) || url.username || url.password) continue;
        pages.push({url:url.href, title:String(result.title || url.hostname), snippet:String(result.content || '')});
      } catch { /* A malformed link cannot support the answer. */ }
    }
    return {answer:typeof data.answer === 'string' ? data.answer.trim() : '', pages, id:String(data.request_id || '')};
  } finally {
    clearTimeout(timer);
    tavilyRequests.delete(request);
  }
}

function failure(error) {
  if (error.message === 'discovery-quota') return t('Question non envoyée : le quota gratuit de Tavily est atteint.', 'Question not sent: Tavily’s free quota has been reached.');
  return error.message === 'quota'
    ? t('Le quota gratuit de Tavily est atteint. Réessayez plus tard.', 'Tavily’s free quota has been reached. Try again later.')
    : t('Tavily n’a pas répondu à temps ou est indisponible. Vous pouvez relancer la question.', 'Tavily timed out or is unavailable. You can try the question again.');
}

function buyerQuestion(text) {
  const questions = text.match(/[^.!?\n«»"“”]{12,350}\?/gu) || [];
  for (const raw of questions.reverse()) {
    const start = raw.search(english ? /\b(which|what|where|how)\b/i : /\b(quel(?:le)?s?|où|comment)\b/i);
    if (start < 0) continue;
    const candidate = raw.slice(start).trim();
    if (!brandMatches(brand,candidate).length &&
        !/\b(cette marque|ce site|cette entreprise|this brand|this company|this site)\b/i.test(candidate)) return candidate;
  }
  return '';
}

function displayPages(pages) {
  el('live-sources').replaceChildren(...pages.map(page => {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = page.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    const host = document.createElement('small');
    host.textContent = new URL(page.url).hostname.replace(/^www\./,'');
    link.append(host, document.createTextNode(page.title));
    item.append(link);
    return item;
  }));
  el('source-hint').textContent = pages.length
    ? t('Pages renvoyées pour cette question.', 'Pages returned for this question.')
    : t('Aucune page exploitable renvoyée.', 'No usable source pages returned.');
}

let site = '';
let siteEdited = false;
let siteSearch = '';
let siteSource = '';
let sitePages = [];
let lookupCompleted = false;
let snapshot = null;
let activeGoogle;

function renderRank() {
  const {google,googleError} = snapshot;
  const rows = google?.rows || [];
  const hit = domainRank(rows,site);
  const unresolved = rows.filter(row => !row.domain).length;
  el('rank').textContent = googleError ? t('Indisponible','Unavailable') :
    !google ? t('Recherche…','Searching…') : !site ? t('Site à préciser','Choose a site') :
    hit ? t('Nº ','No. ')+hit.position : unresolved ? t('Position incertaine','Rank uncertain') : t('Site absent','Site absent');
  el('rank').classList.toggle('big-rank', Boolean(hit && !googleError));
  el('domain-label').textContent = site ?
    (siteEdited ? t('Site choisi','Selected site') : siteSource ? t('Site selon Wikidata','Website on Wikidata') : t('Site repéré','Suggested site'))+' · '+site :
    t('Choisir le site de la marque','Choose the brand’s website');
  if (document.activeElement !== el('site')) el('site').value = site;
  const market = archive || !english ? 'France · FR' : 'US · EN';
  const context = market+' · '+t('ordinateur','desktop');
  el('rank-detail').textContent = googleError ? (googleError.message === 'quota' ?
    t('Quota gratuit atteint. Réessayez après minuit UTC.','Free quota reached. Try again after midnight UTC.') :
    t('Aucune liste Google vérifiable reçue.','No verifiable Google list was received.')) : !google ? context :
    !site ? t('Les positions sont disponibles. Indiquez le domaine de la marque pour retrouver sa page.','The positions are available. Choose the brand’s domain to locate its page.') :
    site+' · '+rows.length+t(' résultats observés',' observed results');
  if (google && unresolved) el('rank-detail').textContent += t(' · Destinations non identifiées : ',' · Unidentified destinations: ')+unresolved;
  el('rank-link').replaceChildren();
  const page = hit || rows.find(row=>row.position === 1);
  el('page-label').textContent = hit ? t('Page classée de la marque','Ranked brand page') : page ? t('Premier résultat Google','First Google result') : t('Pages sur Google','Pages on Google');
  if (page) {
    const host = document.createElement('small');
    host.textContent = page.domain;
    el('rank-link').append(sourceLink(page),host);
  }
  const others = new Map();
  for (const row of rows) {
    const domain = namedDomain(brand,row.domain);
    if (domain && domain !== site && !others.has(domain)) others.set(domain,row);
  }
  el('other-sites').hidden = !others.size;
  el('other-label').textContent = t('Autres domaines au nom de ','Other domains named ')+brand;
  el('other-domains').replaceChildren(...Array.from(others, ([domain,row]) => {
    const item = document.createElement('li');
    const link = sourceLink(row);
    link.textContent = t('Nº ','No. ')+row.position+' · '+row.domain;
    item.append(link);
    return item;
  }));
  const replay = new URL(location.pathname+location.search, location.origin);
  replay.searchParams.delete('exemple');
  const fields = new URLSearchParams({marque:brand,question:snapshot.question});
  if (site) fields.set('site',site);
  replay.hash = fields;
  el('replay').href = replay.href;
  el('list-details').hidden = !rows.length;
  el('list-label').textContent = t('Voir les ','See all ')+rows.length+t(' résultats Google',' Google results');
  el('google-links').replaceChildren(...rows.map(row => {
    const item = document.createElement('li');
    item.value = row.position;
    if (row === hit) item.className = 'chosen';
    const entry = document.createElement('span');
    const host = document.createElement('small');
    host.textContent = row.domain || t('Destination non identifiée','Unidentified destination');
    entry.append(sourceLink(row),host);
    item.append(entry);
    return item;
  }));
}

function sourceLink(row) {
  if (!row.url) {
    const title = document.createElement('span');
    title.textContent = row.title;
    return title;
  }
  const link = document.createElement('a');
  link.href = row.url; link.textContent = row.title; link.target = '_blank'; link.rel = 'noopener noreferrer';
  return link;
}

function renderAnswer() {
  const {ai,aiError,question} = snapshot;
  const answer = ai?.answer || '';
  const matches = brandMatches(brand,answer);
  const questionNamesBrand = brandMatches(brand,question).length > 0;
  el('verdict').textContent = aiError || (ai && !answer) ? t('Indisponible','Unavailable') :
    !ai ? t('Recherche…','Searching…') : matches.length ? t('Marque citée','Brand mentioned') : t('Nom absent','Name absent');
  showAnswer(el('response'),answer,matches);
  const sentences = answer && typeof Intl.Segmenter === 'function' ?
    Array.from(new Intl.Segmenter(english?'en':'fr',{granularity:'sentence'}).segment(answer),s=>s.segment.trim()) : [];
  const passage = answer.length <= 260 ? answer :
    sentences.find(s=>brandMatches(brand,s).length) || sentences[0] || answer;
  const excerpt = passage.length > 420 ? passage.slice(0,400).replace(/\s+\S*$/,'')+'…' : passage;
  showAnswer(el('excerpt'),excerpt,brandMatches(brand,excerpt));
  el('answer-label').textContent = excerpt === answer ? t('Réponse de Tavily','Tavily’s answer') : t('Extrait de la réponse','From the answer');
  el('full-reading').hidden = !answer;
  el('no-answer').hidden = Boolean(answer);
  el('no-answer').textContent = aiError ? failure(aiError) : ai ? t('Aucune réponse reçue.','No answer received.') : t('En attente de Tavily…','Waiting for Tavily…');
  el('ai-sources').hidden = !ai?.pages.length;
  el('ai-source-label').textContent = t('Pages sources','Source pages')+' ('+(ai?.pages.length || 0)+')';
  displayPages(ai?.pages || []);
  el('meaning').classList.toggle('prompted', Boolean(answer && questionNamesBrand && !aiError));
  el('meaning').textContent = aiError ? failure(aiError) : !ai ? '' :
    !answer ? t('Tavily n’a fourni aucun texte.','Tavily returned no answer text.') :
    questionNamesBrand ?
      t('La question nommait déjà '+brand+'.','The question already named '+brand+'.') :
      t('Le nom de la marque ne figurait pas dans la question.','The question did not name this brand.');
}

function updateProgress() {
  const {google,googleError,ai,aiError} = snapshot;
  if ((ai || aiError) && !(google || googleError)) {
    el('progress').textContent = t('En attente des résultats Google…','Waiting for Google results…');
  } else if ((google || googleError) && !(ai || aiError)) {
    el('progress').textContent = t('En attente de la réponse de Tavily…','Waiting for Tavily’s answer…');
  } else if ((google || googleError) && (ai || aiError) && !site) {
    el('progress').textContent = t('Vérification du site de la marque…','Checking the brand’s website…');
  }
}

function noteText() {
  const {question,ai,google} = snapshot;
  return [brand,question,el('record-meta').textContent,'',
    'Google · Litescrape',el('rank').textContent,el('domain-label').textContent,el('rank-detail').textContent,
    siteSource,
    ...(el('other-sites').hidden ? [] : [el('other-label').textContent,...Array.from(el('other-domains').children,li=>li.textContent)]),
    google?.time || '',google?.id || '',...(google?.rows || []).map(r => r.position+'. '+r.title+' ['+(r.domain || '?')+']'+(r.url ? '\n'+r.url : '')),'',
    'Tavily',el('verdict').textContent, ai?.answer || '',el('meaning').textContent,ai?.id || '',
    ...(ai?.pages || []).map(p=>p.title+'\n'+p.url),'',siteSearch,...sitePages.map(p=>p.title+'\n'+p.url),'',discoveryQuery,...discoveryPages.map(p=>p.title+'\n'+p.url)].join('\n');
}

async function measure(question, version, discoveryError) {
  clearReading();
  snapshot = {question};
  showQuestion(question);
  el('edit-question').hidden = true;
  el('report-type').textContent = t('Recherche en direct','Live search');
  const region = english ? 'us' : 'fr', language = english ? 'en' : 'fr';
  const request = new AbortController();
  activeGoogle = request;
  const timer = setTimeout(()=>request.abort(), 95000);
  el('observation').hidden = false;
  el('progress').textContent = t('La même question est envoyée à Google et à Tavily…','Sending the same question to Google and Tavily…');
  renderRank(); renderAnswer();
  const identity = site || lookupCompleted || discoveryError ? Promise.resolve() : (async () => {
    siteSearch = t('Quel est le site officiel de la marque '+brand+' ? Donnez l’URL de sa page d’accueil.',
      'What is the official website of '+brand+'? Give its homepage URL.');
    try {
      const result = await searchTavily(siteSearch);
      if (revision !== version || siteEdited) return;
      lookupCompleted = true;
      sitePages = result.pages;
      const named = result.answer.match(/(?:https?:\/\/|www\.)[^\s<>"()[\]]+/giu) || [];
      const cited = named.map(s => domainOf(s.replace(/[.,]+$/,''))).find(host =>
        host && result.pages.some(p => domainOf(p.url) === host) &&
        (suggestedDomain(brand,[{url:'https://'+host}]) ||
         result.pages.some(p => domainOf(p.url) === host && new URL(p.url).pathname === '/' && brandMatches(brand,p.title).length)));
      site = cited || suggestedDomain(brand,result.pages,region) || site;
      renderRank();
    } catch { /* The ranked list is independent of the domain lookup. */ }
    if (site || siteEdited || revision !== version) return;
    try {
      const known = await wikidataSite(brand,language,region,AbortSignal.any([request.signal,AbortSignal.timeout(8500)]));
      if (!known || siteEdited || revision !== version) return;
      site = known.domain; siteSource = known.source;
      const item = document.createElement('li');
      item.append(sourceLink({url:siteSource,title:t('Site officiel selon Wikidata','Official site on Wikidata')}));
      el('discovery-links').append(item);
      el('discovery-log').hidden = false;
      renderRank();
    } catch { /* An unresolved domain can be chosen in the report. */ }
  })();
  const google = searchGoogle(question, region, language, request.signal).then(result => {
    if (revision !== version) return;
    snapshot.google = result;
    if (!site && !siteEdited) site = suggestedDomain(brand,result.rows,region);
  }, error => { if (revision === version) snapshot.googleError = error; })
    .finally(() => {
      clearTimeout(timer);
      if (request === activeGoogle) activeGoogle = null;
      if (revision === version) { renderRank(); updateProgress(); }
    });
  const quotaReached = discoveryError?.message === 'quota';
  const ai = (quotaReached ? Promise.reject(new Error('discovery-quota')) : searchTavily(question)).then(result => {
    if (revision === version) snapshot.ai = result;
  }, error => { if (revision === version) snapshot.aiError = error; })
    .finally(() => { if (revision === version) { renderAnswer(); updateProgress(); } });
  await Promise.all([google,ai,identity]);
  if (version !== revision) return;
  const now = new Date();
  el('report-type').textContent = t('Relevé du ','Observed ')+now.toLocaleString(english?'en-GB':'fr-FR',{dateStyle:'short',timeStyle:'short'});
  el('progress').textContent = '';
  el('record-meta').textContent = [now.toISOString(), 'Google / Litescrape · '+region.toUpperCase()+' · '+language+' · desktop', 'Tavily Search'].join(' | ');
  el('save-live').disabled = false;
  el('edit-question').hidden = false;
}

el('site-form').addEventListener('submit', event => {
  event.preventDefault();
  const value = domainOf(el('site').value.trim());
  if (!value) {
    el('site').setCustomValidity(t('Saisissez un domaine, par exemple exemple.fr.','Enter a domain, for example example.com.'));
    el('site').reportValidity();
    return;
  }
  site = value; siteEdited = true; siteSource = '';
  renderRank();
  el('site-editor').open = false;
  el('domain-label').focus();
});
el('site').addEventListener('input', () => el('site').setCustomValidity(''));

el('open-proof').addEventListener('click', () => {
  el('proof').showModal();
  el('proof').scrollTop = 0;
});
el('proof').addEventListener('click', event => {
  if (event.target !== el('proof')) return;
  const box = el('proof').getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) el('proof').close();
});

el('replay').addEventListener('click', event => {
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || el('replay').href !== location.href) return;
  event.preventDefault();
  location.reload();
});

function finish(version) {
  if (revision === version) {
    el('run').disabled = false;
    el('ask').removeAttribute('aria-busy');
  }
}
function begin() {
  activeGoogle?.abort();
  cancelTavily();
  clearReading();
  el('run').disabled = true;
  el('ask').setAttribute('aria-busy','true');
  return ++revision;
}

async function discover() {
  const version = begin();
  const fallback = t('Quelles sont les alternatives à '+brand+' et à quels usages conviennent-elles ?', 'What are the alternatives to '+brand+' and who are they for?');
  el('live-question').value = fallback;
  el('progress').textContent = t('Recherche de l’offre de la marque et préparation d’une question d’achat…', 'Looking up the brand’s offer and preparing a buyer’s question…');
  discoveryQuery = t('Quel produit ou service propose la marque « '+brand+' » ? À partir de son secteur, donne une question d’achat autonome entre guillemets, du type « Quelles marques de … choisir pour … ? ». La question doit appeler plusieurs marques, sans en nommer aucune.',
    'What product or service does the brand "'+brand+'" offer? Based on its sector, give one standalone buyer question in quotes beginning with "Which brands of". The question should invite competing brands and name none.');
  try {
    const discovery = await searchTavily(discoveryQuery);
    if (version !== revision) return;
    discoveryPages = discovery.pages;
    site = suggestedDomain(brand, discoveryPages, english ? 'us' : 'fr');
    el('discovery-links').replaceChildren(...discoveryPages.map(page => {
      const item=document.createElement('li');
      const link=document.createElement('a');
      link.href=page.url; link.textContent=page.title; link.target='_blank'; link.rel='noopener noreferrer';
      item.append(link);
      return item;
    }));
    el('discovery-log').hidden = !discoveryPages.length;
    if (!discovery.pages.some(p => brandMatches(brand, p.title+' '+p.snippet).length)) {
      el('progress').textContent = t('Les pages trouvées ne permettent pas d’identifier cette marque. Précisez le produit dans la question ci-dessus.', 'The sources did not identify this brand. Add its product or sector to the question above.');
      showQuestion(fallback);
      editQuestion(true);
      el('edit-question').hidden = true;
      displayPages(discovery.pages);
      el('source-hint').textContent = t('Pages de la recherche d’identification.', 'Pages from the brand identification search.');
      return;
    }
    suggestion = buyerQuestion(discovery.answer);
    el('live-question').value = suggestion || fallback;
    await measure(el('live-question').value, version);
  } catch (error) { if (version === revision) await measure(fallback, version, error); }
  finally { finish(version); }
}

function editQuestion(open) {
  el('ask').hidden = !open;
  el('edit-question').setAttribute('aria-expanded',String(open));
  el('edit-question').textContent = open ? t('Annuler','Cancel') : t('Modifier la question','Edit the question');
  if (open) el('live-question').focus();
}
function showQuestion(question) {
  const ending = question.match(/(?:^|\s)(\S{1,20}\s+[?!])$/u);
  if (ending) {
    const tail = document.createElement('span');
    tail.className = 'question-ending'; tail.textContent = ending[1];
    el('report-title').replaceChildren(document.createTextNode(question.slice(0,-ending[1].length)),tail);
  } else el('report-title').textContent = question;
  el('edit-question').hidden = archive;
  editQuestion(false);
}
el('edit-question').addEventListener('click',()=>{
  if (!el('ask').hidden && snapshot && !el('save-live').disabled) {
    el('live-question').value = snapshot.question;
    el('run').disabled = false;
    el('observation').hidden = false;
    el('progress').textContent = '';
  }
  editQuestion(el('ask').hidden);
});
el('ask').addEventListener('submit',async event => {
  event.preventDefault();
  const question = el('live-question').value.trim();
  if (!question || !brand) return;
  const version = begin();
  el('report-title').focus({preventScroll:true});
  try { await measure(question,version); }
  catch (error) { if (version === revision) el('progress').textContent = failure(error); }
  finally { finish(version); }
});
el('live-question').addEventListener('input', () => {
  revision++;
  activeGoogle?.abort();
  cancelTavily();
  el('observation').hidden = true;
  el('ask').removeAttribute('aria-busy');
  el('run').disabled = !el('live-question').value.trim() || !brand;
  el('progress').textContent = t('Question modifiée. Lancez la recherche pour la tester.', 'Question edited. Run the search to test it.');
});
el('save-live').addEventListener('click', () => {
  if (!snapshot || el('save-live').disabled) return;
  const exportText = noteText();
  const url=URL.createObjectURL(new Blob([exportText],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url; link.download='nadelio-observation.txt'; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
});
async function openArchive() {
  el('live-brand').textContent = brand;
  document.title = 'Nadelio | '+brand;
  el('report-type').textContent = t('Relevé enregistré · 4 déc. 2026','Saved reading · 4 Dec 2026');
  try {
    const res = await fetch('/exemple/blablacar-20261204.json');
    if (!res.ok) throw Error();
    const data = await res.json();
    site = data.site;
    siteEdited = true;
    snapshot = data;
    showQuestion(data.question);
    el('live-question').value = data.question;
    el('observation').hidden = false;
    el('site-editor').hidden = true;
    renderRank(); renderAnswer();
    el('record-meta').textContent = [data.observed,'Google / Litescrape · FR · fr · desktop','Tavily Search'].join(' | ');
    el('save-live').disabled = false;
  } catch {
    el('report-title').textContent = t('Relevé indisponible','Reading unavailable');
    el('progress').textContent = t('Rechargez la page ou lancez une nouvelle recherche.','Reload the page or start a new search.');
  }
}
if (archive) openArchive();
else if (brand) {
  el('live-brand').textContent = brand;
  document.title = 'Nadelio | '+brand;
  const sharedQuestion = (params.get('question') || '').trim().slice(0,400);
  if (sharedQuestion) {
    site = domainOf(params.get('site') || '');
    siteEdited = Boolean(site);
    el('live-question').value = sharedQuestion;
    const version = begin();
    measure(sharedQuestion,version).finally(()=>finish(version));
  } else discover();
} else {
  el('progress').textContent = t('Saisissez une marque sur l’accueil pour lancer la recherche.', 'Enter a brand on the homepage to start.');
  el('live-question').disabled = true;
  el('report-title').textContent = t('Quelle marque voulez-vous tester ?','Which brand would you like to test?');
}
