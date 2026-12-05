'use strict';
const el = id => document.getElementById(id);
const english = (new URLSearchParams(location.search).get('lang') || navigator.language).toLowerCase().startsWith('en');
const t = (fr, en) => english ? en : fr;
const params = new URLSearchParams(location.hash.slice(1));
const query = new URLSearchParams(location.search);
const recordId = query.get('releve');
const archive = Boolean(recordId) || query.get('exemple') === 'blablacar';
let brand = archive ? (recordId ? '' : 'BlaBlaCar') : (params.get('marque') || '').trim().slice(0,160);
let revision = 0;
const tavilyRequests = new Set();
const cancelTavily = () => tavilyRequests.forEach(request => request.abort());


if (english) {
  document.documentElement.lang = 'en';
  document.querySelectorAll('[data-en]').forEach(node => { node.textContent = node.dataset.en; });
}
el('back-home').href = '/?lang=' + (english ? 'en' : 'fr');
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  (el('purchase-study').hidden ? el('report-title') : el('purchase-title')).focus();
});
window.addEventListener('hashchange', () => {
  if (new URLSearchParams(location.hash.slice(1)).toString() !== params.toString()) location.reload();
});

function clearReading() {
  el('peer').hidden=true;
  el('word-change').hidden=true;
  el('peer-result').textContent='';
  snapshot = null;
  el('saved-match').hidden=true;
  el('save-live').disabled = true;
  el('observation').hidden = true;
  el('list-details').open = false;
  el('ai-sources').open = false;
  el('live-sources').replaceChildren();
  el('source-hint').textContent = t('Les pages apparaîtront ici avec la réponse.', 'Sources appear here with the answer.');
  el('record-meta').textContent = '';
  el('observation').dataset.state = 'loading';
}

async function searchTavily(question, options = {}) {
  const frenchStudy=query.get('mode')==='achat' && !english;
  let availableAt=0;
  if (frenchStudy) {try {availableAt=Number(localStorage.getItem('tavily-available-at'));} catch { /* Storage is optional. */ }}
  if (availableAt>Date.now()) throw Error('quota');
  const request = new AbortController();
  if (!options.include_domains) tavilyRequests.add(request);
  const timer = setTimeout(() => request.abort(), 22000);
  try {
    const response = await fetch('https://api.tavily.com/search', {
      method:'POST', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', cache:'no-store',
      headers:{'Content-Type':'application/json','X-Tavily-Access-Mode':'keyless'},
      body:JSON.stringify({query:question,search_depth:'basic',max_results:5,include_answer:'basic',...(frenchStudy ? {language:'fr',filter_by_language:true,country:'france'} : {}),...options}),
      signal:request.signal
    });
    if (!response.ok) {
      const delay=response.headers.get('Retry-After');
      if (frenchStudy && response.status===429) {
        const seconds=delay && /^\d+$/.test(delay)?Number(delay):60;
        try {localStorage.setItem('tavily-available-at',String(Date.now()+seconds*1000));} catch { /* This study still stops querying the provider. */ }
      }
      const code=await response.json().then(body=>body.error?.code).catch(()=>'');
      throw new Error([429,432,433,434].includes(response.status) || code==='daily_cap_reached' ? 'quota' : 'service');
    }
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
  if (error.message==='no-overview') return t('Google n’a renvoyé aucun aperçu IA pour cette recherche.','Google returned no AI Overview for this search.');
  if (error.message==='overview-unavailable') return t('La page de résultats Google est indisponible.','The Google search results are unavailable.');
  if (error.message==='not-requested') return t('Tavily n’a pas été interrogé pour ce relevé.','Tavily was not queried for this reading.');
  return error.message === 'quota'
    ? t('Le quota gratuit de Tavily est atteint. Réessayez plus tard.', 'Tavily’s free quota has been reached. Try again later.')
    : t('Tavily n’a pas répondu à temps ou est indisponible. Vous pouvez relancer la question.', 'Tavily timed out or is unavailable. You can try the question again.');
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
let identifyError = '';
let suggestedHosts = [];
let sitePages = [];
let lookupCompleted = false;
let snapshot = null;
let activeGoogle;
let enginePreference = ['overview','tavily'].includes(query.get('moteur')) ? query.get('moteur') : '';
function currentEngine() {
  if (enginePreference) return enginePreference;
  if (!snapshot?.google?.overview?.answer) return 'tavily';
  return enginePreference || (snapshot.ai?.answer ? 'tavily' : 'overview');
}
function engineName() { return currentEngine()==='overview' ? t('Aperçu IA Google','Google AI Overview') : 'Tavily'; }
function engineAnswer() { return currentEngine()==='overview' ? snapshot.google?.overview : snapshot.ai; }
function engineError() {
  if (currentEngine()!=='overview') return snapshot.aiError;
  if (snapshot.googleError) return new Error('overview-unavailable');
  return snapshot.google && !snapshot.google.overview?.answer ? new Error('no-overview') : null;
}
el('engine').addEventListener('change',()=>{
  enginePreference=el('engine').value;
  renderRank(); renderAnswer(); updateProgress();
});

function renderRank() {
  const {google,googleError} = snapshot;
  const rows = google?.rows || [];
  const hit = domainRank(rows,site);
  const unresolved = rows.filter(row => !row.domain).length;
  el('rank').textContent = googleError?.message === 'not-requested' ? t('Non interrogé','Not queried') :
    googleError?.message === 'stopped' ? t('Arrêté','Stopped') : googleError ? t('Indisponible','Unavailable') :
    !google ? t('En cours','Searching') : !site ? t('Site à préciser','Choose a site') :
    hit ? t('Nº ','No. ')+hit.position : unresolved ? t('Position incertaine','Rank uncertain') : t('Aucun lien','No match');
  el('rank').classList.toggle('big-rank', Boolean(hit && !googleError));
  el('domain-label').textContent = site ?
    (siteEdited ? t('Site choisi','Selected site') : siteSource.startsWith('https://www.wikidata.org/') ? t('Site selon Wikidata','Website on Wikidata') : t('Site repéré','Suggested site'))+' · '+site :
    t('Choisir le site de la marque','Choose the brand’s website');
  if (document.activeElement !== el('site')) el('site').value = site;
  const market = archive || !english ? 'France · FR' : 'US · EN';
  const context = market+' · '+t('ordinateur','desktop');
  el('rank-detail').textContent = googleError ? (googleError.message === 'quota' ?
    t('Quota gratuit atteint. Réessayez après minuit UTC.','Free quota reached. Try again after midnight UTC.') :
    googleError.message === 'not-requested' ? t('Aucun appel effectué après épuisement du quota.','No request made after the allowance ran out.') :
    googleError.message === 'stopped' ? t('Vous avez arrêté la recherche Google.','You stopped the Google search.') :
    googleError.message === 'timeout' ? t('Le service de résultats Google n’a pas répondu dans le délai prévu.','The Google results service timed out.') :
    t('Le service n’a renvoyé aucune liste Google vérifiable.','The service returned no verifiable Google list.')) : !google ?
    (site ? t('Recherche de '+site+' dans les résultats Google.','Looking for '+site+' in the Google results.') : context) :
    !site ? t('Les positions sont disponibles. Indiquez le domaine de la marque pour retrouver sa page.','The positions are available. Choose the brand’s domain to locate its page.') :
    !hit && !unresolved ? (rows.length === 1 ?
      t('L’unique résultat reçu ne renvoie pas à '+site+'.','The only returned result does not link to '+site+'.') :
      t('Aucun des '+rows.length+' résultats reçus ne renvoie à '+site+'.','None of the '+rows.length+' returned results links to '+site+'.')) :
    (siteEdited || siteSource ? site : t('Site proposé · ','Suggested site · ')+site)+' · '+rows.length+t(' résultats observés',' observed results');
  if (google && unresolved) el('rank-detail').textContent += t(' · Destinations non identifiées : ',' · Unidentified destinations: ')+unresolved;
  el('rank-link').replaceChildren();
  const page = hit || rows.find(row=>row.position === 1);
  el('page-label').textContent = hit ? t('Page classée de la marque','Ranked brand page') : page ? t('Premier résultat Google','First Google result') : t('Pages sur Google','Pages on Google');
  if (page) {
    const host = document.createElement('small');
    host.textContent = page.domain;
    el('rank-link').append(sourceLink(page),host);
  }
  if (!page) el('rank-link').textContent = el('rank-detail').textContent;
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
  replay.searchParams.delete('releve');
  replay.searchParams.delete('serie');
  replay.searchParams.delete('domaine');
  if (enginePreference) replay.searchParams.set('moteur',enginePreference);
  if (archive) replay.searchParams.set('lang','fr');
  const fields = new URLSearchParams({marque:brand,question:snapshot.question});
  if (site) fields.set('site',site);
  replay.hash = fields;
  el('replay').href = replay.href;
  const related=google?.related || [];
  el('google-related').hidden=!related.length;
  el('related-links').replaceChildren(...related.map(question=>{
    const item=document.createElement('li');
    item.append(relatedLink(question,question));
    return item;
  }));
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

function googleQuestion(text,parent,date) {
  const search=new URL(archive || !english ? 'https://www.google.fr/search' : 'https://www.google.com/search');
  search.search=new URLSearchParams({q:parent,hl:archive || !english ? 'fr' : 'en'});
  return {original:text,url:search.href,google:true,checked:date.slice(0,10)};
}

function relatedLink(question,label) {
  const url=new URL(el('replay').href);
  const fields=new URLSearchParams(url.hash.slice(1)); fields.set('question',question);
  if (archive && recordId) {
    fields.set('depuis',recordId);
    fields.set('serie',query.get('serie') || '');
  }
  url.hash=fields;
  const link=document.createElement('a');
  link.href=url.href;
  link.textContent=label;
  if (!archive) link.addEventListener('click',event=>{
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    el('proof').close();
    runChoice(googleQuestion(question,snapshot.question,new Date().toISOString()));
  });
  return link;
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
  const {question}=snapshot;
  const ai=engineAnswer(), aiError=engineError(), engine=engineName();
  el('engine-choice').hidden=!snapshot.google?.overview?.answer && currentEngine()!=='overview';
  el('engine').value=currentEngine();
  const options=el('engine').options;
  options[0].textContent=t('Aperçu IA Google','Google AI Overview');
  options[1].textContent=snapshot.aiError?.message==='not-requested' ? 'Tavily · '+t('non interrogé','not queried') :
    snapshot.aiError ? 'Tavily · '+t('indisponible','unavailable') : 'Tavily';
  el('ai-title').textContent=el('engine-choice').hidden ? t('Réponse IA · ','AI answer · ')+engine : t('Réponse IA','AI answer');
  el('answer-engine').textContent=engine;
  const answer = ai?.answer || '';
  const matches = brandMatches(brand,answer);
  const echoOnly=querySignals(snapshot,brand,site,currentEngine()).echoOnly;
  const questionNamesBrand = brandMatches(brand,question).length > 0;
  el('verdict').textContent = aiError?.message==='not-requested' ? t('Non interrogé','Not queried') :
    aiError || (ai && !answer) ? t('Indisponible','Unavailable') :
    !ai ? t('Recherche…','Searching…') : matches.length ? t('Marque citée','Brand mentioned') : t('Non citée','Not mentioned');
  if (echoOnly && !aiError) el('verdict').textContent=t('Question reprise','Question echoed');
  showAnswer(el('response'),answer,matches);
  const sentences = answer && typeof Intl.Segmenter === 'function' ?
    Array.from(new Intl.Segmenter(english?'en':'fr',{granularity:'sentence'}).segment(answer),s=>s.segment.trim()) : [];
  const passage = answer.length <= 260 ? answer :
    sentences.find(s=>brandMatches(brand,s).length) || sentences[0] || answer;
  const excerpt = passage.length > 420 ? passage.slice(0,400).replace(/\s+\S*$/,'')+'…' : passage;
  showAnswer(el('excerpt'),excerpt,brandMatches(brand,excerpt));
  el('answer-label').textContent = (excerpt === answer ? t('Réponse de ','Answer from ') : t('Extrait de ','Excerpt from '))+engine;
  el('full-reading').hidden = !answer;
  el('no-answer').hidden = Boolean(answer);
  el('no-answer').textContent = aiError ? failure(aiError) : ai ? t('Aucune réponse reçue.','No answer received.') : t('En attente du texte…','Waiting for the answer…');
  el('ai-sources').hidden = !ai?.pages.length;
  el('ai-source-label').textContent = t('Pages sources','Source pages')+' ('+(ai?.pages.length || 0)+')';
  displayPages(ai?.pages || []);
  el('meaning').classList.toggle('prompted', Boolean(answer && questionNamesBrand && !aiError));
  el('meaning').textContent = aiError ? failure(aiError) : !ai ? '' :
    !answer ? t('Aucun texte fourni.','No answer text returned.') :
    questionNamesBrand ?
      t('La question nommait déjà '+brand+'.','The question already named '+brand+'.') :
      matches.length ? t(brand+' figure dans le texte de la réponse.',brand+' appears in the answer text.') :
        t(brand+' ne figure pas dans le texte.',brand+' does not appear in the text.');
  if (answer && !aiError && !questionNamesBrand && site && ai.pages.length) {
    const count=ai.pages.filter(page=>belongsToSite(domainOf(page.url),site)).length;
    el('meaning').textContent=count+' / '+ai.pages.length+t(' sources vers ',' sources linking to ')+site;
  }
}

function updateProgress() {
  const {google,googleError,ai,aiError} = snapshot;
  const canRead = Boolean(google || ai?.answer || ai?.pages.length);
  const complete = Boolean(snapshot.complete);
  el('observation').dataset.state = complete ? 'complete' : canRead ? 'partial' : 'loading';
  el('open-proof').disabled = !complete && !canRead;
  el('save-live').disabled = !complete && !canRead;
  el('save-live').textContent = !complete && canRead ? t('Télécharger le relevé partiel','Download partial reading') : t('Télécharger','Download');
  el('replay').hidden = !complete;
  el('google-action').hidden = true;
  if (complete && !archive && googleError && googleError.message !== 'quota') {
    el('google-action').hidden = false;
    el('google-action').textContent = t('Relancer Google','Retry Google');
  } else if (complete && !archive && google && !site) {
    el('google-action').hidden = false;
    el('google-action').textContent = t('Indiquer le site','Choose the website');
  }
  if (complete) {
    el('progress').textContent = '';
    renderInsight();
    renderPeer();
    el('word-change').hidden=!baseline || !site || archive || baseline.question===snapshot.question;
    el('word-result').textContent=wordNotes().join('\n');
    return;
  }
  if ((ai || aiError) && !(google || googleError)) {
    el('progress').textContent = ai?.answer
      ? t('La réponse IA est prête. Vous pouvez la lire pendant la recherche Google.','The AI answer is ready to read while Google results load.')
      : t('En attente des résultats Google…','Waiting for Google results…');
  } else if ((google || googleError) && !(ai || aiError)) {
    el('progress').textContent = t('En attente de la réponse de Tavily…','Waiting for Tavily’s answer…');
  } else if ((google || googleError) && (ai || aiError) && !site) {
    el('progress').textContent = t('Vérification du site de la marque…','Checking the brand’s website…');
  }
}

const adsMethod = {url:'https://openai.com/index/building-chatgpt-ad-stack/',title:'OpenAI · ChatGPT Ads'};
const adsMeasure = {url:'https://help.openai.com/fr-fr/articles/20001214-measure-results',title:t('Mesurer les conversions','Measure conversions')};
const searchConsole = {url:'https://developers.google.com/search/docs/monitor-debug/search-console-start', title:'Google Search Console'};
function plan() {
  return comparisonPlan({...snapshot,ai:engineAnswer(),engine:engineName()}, brand, site, siteEdited || !!siteSource, english ? 'en' : 'fr');
}
function renderInsight() {
  const box=el('source-insight');
  const decision=plan();
  const heading=document.createElement('h3');
  heading.id='decision-title'; heading.textContent=decision.title;
  const action=document.createElement('p');
  action.textContent=decision.action;
  const links=document.createElement('div');
  links.className='decision-links';
  for (const [prefix,page] of [
    [t('Votre page','Your page'),decision.target],
    [decision.echo ? t('Sur les deux canaux','On both channels') : t('Sur Google','On Google'),decision.comparison]
  ]) {
    if (!page?.url) continue;
    const link=sourceLink(page);
    link.textContent=prefix+' · '+domainOf(page.url);
    link.title=page.title;
    links.append(link);
  }
  const candidates=(snapshot.google?.related || []).filter(q=>q!==snapshot.question && !brandMatches(brand,q).length);
  const next=candidates.find(q=>/\b(marques?|brands?)\b/i.test(q)) || (decision.named ? candidates[0] : '');
  if (next) {
    links.append(relatedLink(next,t('Tester sur Google et en IA · ','Test on Google and AI · ')+next));
  }
  const details=document.createElement('details');
  const summary=document.createElement('summary'); summary.textContent=t('Vérifier cette piste','Verify this finding');
  const procedure=document.createElement('p');
  procedure.textContent=[decision.caution,decision.facts,decision.check].filter(Boolean).join(' ');
  details.append(summary,procedure);
  if (decision.passage) {
    const quote=document.createElement('blockquote');
    quote.textContent='« '+decision.passage+' »';
    const credit=document.createElement('small'); credit.textContent=decision.engine;
    details.append(quote,credit);
    if (decision.namedSource) {
      const source=sourceLink(decision.namedSource);
      source.textContent=domainOf(decision.namedSource.url);
      details.append(' · ',source);
    }
  }
  if (decision.seo) details.append(sourceLink(searchConsole));
  const ads=document.createElement('details');
  const adTitle=document.createElement('summary'); adTitle.textContent=t('Et ChatGPT Ads ?','What about ChatGPT Ads?');
  const adText=document.createElement('p');
  adText.textContent=t('Aucune annonce mesurée. Acheter une publicité ne change pas la réponse de ChatGPT. ','No ads measured. Buying an ad does not change ChatGPT’s answer. ')+decision.ad;
  ads.append(adTitle,adText,sourceLink(adsMethod),' · ',sourceLink(adsMeasure));
  const more=document.createElement('div'); more.className='decision-more'; more.append(details,ads);
  box.replaceChildren(heading,action,links,more);
  box.hidden=false;
}

function decisionNotes() {
  if (!snapshot.complete) return [];
  const d=plan();
  return [d.title,d.action,d.caution,d.facts,d.target?.url,d.comparison?.url,d.check,d.passage,d.namedSource?.url,
    ...Array.from(el('source-insight').querySelectorAll('a[href*="analyse.html"]'),link=>link.textContent+'\n'+link.href),
    ...(d.seo ? [searchConsole.url] : []),'ChatGPT Ads · '+t('aucune annonce mesurée','no ads measured'),d.ad,adsMethod.url,adsMeasure.url].filter(Boolean);
}

function stampReading() {
  const now = new Date();
  const region = english ? 'US · en' : 'FR · fr';
  el('record-meta').textContent = [now.toISOString(), 'Google / Litescrape · '+region+' · desktop', 'Tavily Search'].join(' | ');
  return now;
}

let lastPair=null, baseline=null;
function wordNotes() {
  if (!baseline || !snapshot?.complete || !site || archive || baseline.question===snapshot.question) return [];
  return [t('Comparaison des formulations','Search wording comparison')+' · '+engineName(),
    ...[baseline,snapshot].map(r=>r.question+'\n'+signalSummary(querySignals(r,brand,site,currentEngine()),english)+' · '+r.finished),
    t('Un essai par formulation. Le pays, l’appareil, le domaine et le moteur comparés sont identiques.',
      'One reading per query, comparing the same country, device, domain and engine.')];
}
function completeReading() {
  snapshot.complete = true;
  const now = stampReading();
  snapshot.finished=now.toISOString();
  if (lastPair && lastPair.question!==snapshot.question) baseline=lastPair;
  if (snapshot.google?.rows?.length && (snapshot.ai?.answer || snapshot.google.overview?.answer)) lastPair=snapshot;
  el('report-type').textContent = t('Relevé du ','Observed ')+now.toLocaleString(english?'en-GB':'fr-FR',{dateStyle:'short',timeStyle:'short'});
  el('edit-question').hidden = false;
  updateProgress();
  if (!english && (!snapshot.google?.rows?.length || !engineAnswer()?.answer)) offerSavedReading(snapshot);
}

async function offerSavedReading(current) {
  const slug=brand.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  if (!slug) return;
  try {
    const response=await fetch(archiveFile('intentions'));
    if (snapshot!==current) return;
    if (response.ok) {
      const packet=await response.json();
      if (snapshot!==current) return;
      const entry=Object.entries(packet.readings).find(([key,record])=>
        record.question===current.question && panelReading(packet,key,site));
      if (entry) {
        const link=el('saved-match');
        link.href='/analyse.html?'+new URLSearchParams({lang:'fr',serie:'intentions',releve:entry[0],domaine:site,moteur:currentEngine()});
        link.textContent=t('Ouvrir le relevé vérifié du 5 décembre','Read the verified 5 December observation');
        link.hidden=false;
        return;
      }
    }
  } catch { /* Older observations may still be available. */ }
  const sets=[['comparaisons','complet'],['lecture','http'],['terrain','']];
  for (const [file,series] of sets) {
    try {
      const response=await fetch('/exemple/'+file+'-20261204.json');
      if (!response.ok || snapshot!==current) return;
      const data=await response.json();
      if (snapshot!==current || !Object.hasOwn(data,slug)) continue;
      const record=data[slug];
      if (record.question!==current.question || record.site!==site || !record.google?.rows?.length ||
          !(record.google.overview?.answer || record.ai?.answer)) continue;
      const link=el('saved-match');
      link.href='/analyse.html?lang=fr&releve='+encodeURIComponent(slug)+(series ? '&serie='+series : '');
      link.textContent='Relire le relevé du 4 décembre pour cette question';
      link.hidden=false;
      return;
    } catch { return; }
  }
}

async function loadGoogle(question, version) {
  const request = new AbortController();
  activeGoogle = request;
  const start = performance.now();
  const clock = el('google-clock');
  const tick = () => {
    if (version !== revision || activeGoogle !== request) return;
    const seconds = Math.floor((performance.now() - start) / 1000);
    clock.hidden = false;
    clock.textContent = t('Attente · ','Waiting · ') + seconds + ' s';
    if (seconds >= 8) {
      el('google-action').hidden = false;
      el('google-action').textContent = t('Arrêter l’attente','Stop waiting');
    }
  };
  tick();
  const interval = setInterval(tick, 1000);
  const timer = setTimeout(() => request.abort('timeout'), 95000);
  try {
    const region = english ? 'us' : 'fr';
    const result = await searchGoogle(question,region,english ? 'en' : 'fr',request.signal);
    if (version !== revision) return;
    snapshot.google = result;
    showRelated(result.related,question);
    if (!site && !siteEdited) site = suggestedDomain(brand,result.rows,region);
  } catch (error) {
    if (version === revision) snapshot.googleError = request.signal.aborted ? new Error(request.signal.reason) : error;
  } finally {
    clearTimeout(timer);
    clearInterval(interval);
    if (request === activeGoogle) {
      activeGoogle = null;
      clock.hidden = true;
    }
    if (version === revision) { renderRank(); renderAnswer(); updateProgress(); }
  }
}

function channelNotes(label, result, error) {
  return [label, result?.answer || (error?.message==='not-requested' ? t('Non interrogé','Not queried') :
    error ? failure(error) : t('Aucun texte reçu','No text received')),
    ...(result?.pages || []).map(page=>page.title+'\n'+page.url)];
}
let peer=null;
function peerNotes() {
  if (!peer || !snapshot?.complete) return [];
  return [engineName()+' · '+snapshot.question,...[{name:brand,site},peer].map(subject=>{
    const signals=querySignals(snapshot,subject.name,subject.site,currentEngine());
    return subject.name+' ('+subject.site+') · '+signalSummary(signals,english);
  })];
}
function renderPeer() {
  el('peer').hidden=!(site && (snapshot?.google?.rows?.length || engineAnswer()?.answer));
  el('peer-result').textContent=peerNotes().join('\n');
}
el('peer-form').addEventListener('submit',event=>{
  event.preventDefault();
  const field=el('peer-domain');
  const domain=domainOf(field.value.trim()), name=el('peer-brand').value.trim();
  if (!domain || !name) {
    const invalid=domain ? el('peer-brand') : field;
    invalid.setCustomValidity(t('Précisez la marque et son domaine.','Enter a brand and its domain.'));
    invalid.reportValidity(); return;
  }
  peer={name,site:domain};
  renderPeer();
});
for (const id of ['peer-brand','peer-domain']) el(id).addEventListener('input',()=>el(id).setCustomValidity(''));

function noteText() {
  const {question,ai,google} = snapshot;
  return [brand,question,...(snapshot.complete ? [] : [t('Relevé partiel','Partial reading')]),el('record-meta').textContent,'',
    'Google · Litescrape',el('rank').textContent,el('domain-label').textContent,el('rank-detail').textContent,
    siteSource,
    ...(el('other-sites').hidden ? [] : [el('other-label').textContent,...Array.from(el('other-domains').children,li=>li.textContent)]),
    google?.time || '',google?.id || '',...(google?.rows || []).map(r => r.position+'. '+r.title+' ['+(r.domain || '?')+']'+(r.url ? '\n'+r.url : '')),'',
    engineName(),el('verdict').textContent,el('meaning').textContent,
    ...channelNotes('Tavily',ai,snapshot.aiError),ai?.observedAt || '',ai?.id || '',
    ...(google && Object.hasOwn(google,'overview') ? channelNotes(t('Aperçu IA Google','Google AI Overview'),google.overview) : []),
    ...(google?.related?.length ? ['',t('Questions associées sur Google','Related questions on Google'),...google.related] : []),
    '',...decisionNotes(),'',...peerNotes(),'',...wordNotes(),'',
    ...(snapshot.origin ? [t('Origine de la question','Question source'),snapshot.origin.original,snapshot.origin.url,
      citation(snapshot.origin).credit,citation(snapshot.origin).meta,citation(snapshot.origin).date,snapshot.origin.productPage || ''] : []),
    siteSearch,...sitePages.map(p=>p.title+'\n'+p.url)].join('\n');
}

async function identifySite(version) {
  if (site || lookupCompleted) return;
  const region = english ? 'us' : 'fr', language = english ? 'en' : 'fr';
  siteSearch = t('Quel est le site officiel de la marque '+brand+' ? Donnez l’URL de sa page d’accueil.',
    'What is the official website of '+brand+'? Give its homepage URL.');
  try {
    const result = await searchTavily(siteSearch,{max_results:8});
    if (revision !== version || siteEdited) return;
    lookupCompleted = true;
    sitePages = result.pages;
    const named = result.answer.match(/(?:https?:\/\/|www\.)[^\s<>"()[\]]+/giu) || [];
    suggestedHosts=[...new Set(named.map(s=>domainOf(s.replace(/[.,]+$/,''))).filter(host=>host && namedDomain(brand,host)))].slice(0,3);
    const cited = named.map(s => domainOf(s.replace(/[.,]+$/,''))).find(host =>
      host && result.pages.some(p => domainOf(p.url) === host) &&
      (suggestedDomain(brand,[{url:'https://'+host}]) ||
       result.pages.some(p => domainOf(p.url) === host && new URL(p.url).pathname === '/' && brandMatches(brand,p.title).length)));
    site = cited || suggestedDomain(brand,result.pages,region) || site;
    if (site) {
      const officialPage = result.pages.find(page => {
        const host = domainOf(page.url);
        return host === site || host.endsWith('.' + site);
      });
      if (officialPage) {
        const item = document.createElement('li');
        item.append(sourceLink(officialPage));
        el('discovery-links').append(item);
        el('discovery-log').hidden = false;
      }
    }
    if (snapshot) renderRank();
  } catch (error) { identifyError=error.message; }
  if (site || siteEdited || revision !== version) return;
  try {
    const known = await wikidataSite(brand,language,region,AbortSignal.timeout(8500));
    if (!known || siteEdited || revision !== version) return;
    site = known.domain; siteSource = known.source;
    const item = document.createElement('li');
    item.append(sourceLink({url:siteSource,title:t('Site officiel selon Wikidata','Official site on Wikidata')}));
    el('discovery-links').append(item);
    el('discovery-log').hidden = false;
    if (snapshot) renderRank();
  } catch { /* An unresolved domain can be chosen in the report. */ }
}

async function measure(question, version) {
  clearReading();
  snapshot = {question,origin:selectedSource};
  el('source-insight').hidden=true;
  el('source-insight').replaceChildren();
  if (el('question-drawer').open) el('question-drawer').close();
  el('back-questions').hidden=!hasPicker;
  el('question-credit').hidden=false;
  el('question-credit').textContent = question === brand ? t('Recherche du nom seul','Brand name search') : t('Question saisie','Your question');
  if (selectedSource) {
    const label=selectedSource.panel ? t('Question testée par Nadelio · ','Question tested by Nadelio · ')+selectedSource.checked : selectedSource.google ? t('Question associée sur Google','Related question on Google') : selectedSource.official ? t('Question publiée par ','Question published by ')+domainOf(selectedSource.url) :
      (selectedSource.fr && !english ? t('Question traduite de ','Question translated from ') : t('Question de ','Question from '))+selectedSource.forum;
    const reader=selectedSource.author && !selectedSource.fr ? selectedSource.author+' · '+selectedSource.forum+(selectedSource.posted ? ' · '+selectedSource.posted : '') : '';
    el('question-credit').replaceChildren(sourceLink({url:selectedSource.url,title:reader ? t('Question de ','Question by ')+reader : label}));
  }
  showQuestion(question);
  el('edit-question').hidden = true;
  el('report-type').textContent = t('Recherche en direct','Live search');
  if (selectedSource?.panel) {
    const saved=el('saved-match');
    saved.href=selectedSource.url;saved.textContent=t('Lire le relevé du 5 décembre','Read the 5 December observation');saved.hidden=false;
  }
  stampReading();
  el('observation').hidden = false;
  el('progress').textContent = t('La même question est envoyée à Google et à Tavily…','Sending the same question to Google and Tavily…');
  renderRank(); renderAnswer(); updateProgress();
  const identity = identifySite(version);
  const google = loadGoogle(question, version);
  const ai = searchTavily(question).then(result => {
    if (revision === version) snapshot.ai = {...result, observedAt:new Date().toISOString()};
  }, error => { if (revision === version) snapshot.aiError = error; })
    .finally(() => { if (revision === version) { renderAnswer(); updateProgress(); } });
  await Promise.all([google,ai,identity]);
  if (version !== revision) return;
  completeReading();
}

el('google-action').addEventListener('click', async () => {
  if (activeGoogle) { activeGoogle.abort('stopped'); return; }
  if (!snapshot?.complete) return;
  if (snapshot.google && !site) {
    el('proof').showModal();
    el('site-editor').open = true;
    el('site').focus();
    return;
  }
  if (!snapshot.googleError || snapshot.googleError.message === 'quota') return;
  const version = revision;
  snapshot.complete = false;
  delete snapshot.googleError;
  editQuestion(false);
  el('edit-question').hidden = true;
  el('report-type').textContent = t('Recherche Google en cours','Checking Google');
  renderRank(); updateProgress();
  await loadGoogle(snapshot.question,version);
  if (version === revision) completeReading();
});

el('site-form').addEventListener('submit', event => {
  event.preventDefault();
  const value = domainOf(el('site').value.trim());
  if (!value) {
    el('site').setCustomValidity(t('Saisissez un domaine, par exemple exemple.fr.','Enter a domain, for example example.com.'));
    el('site').reportValidity();
    return;
  }
  site = value; siteEdited = true; siteSource = '';
  el('saved-match').hidden=true;
  renderRank();
  updateProgress();
  if (!english && snapshot.complete && (!snapshot.google || !(snapshot.ai?.answer || snapshot.google?.overview))) offerSavedReading(snapshot);
  el('site-editor').open = false;
  el('domain-label').focus();
});
el('site').addEventListener('input', () => el('site').setCustomValidity(''));

el('open-proof').addEventListener('click', () => {
  const rows = snapshot?.google?.rows || [];
  if (rows.length && site && !domainRank(rows,site)) el('list-details').open = true;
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
    el('run').disabled = !brand || !el('live-question').value.trim();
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

let selectedSource = null;
let hasPicker = false;
const questionChoices = [];

function citation(row) {
  const title = english || !row.fr ? row.original : row.fr;
  if (row.panel) return {title,meta:t('Formulation du test de mots-clés','Wording from the keyword study'),credit:'Nadelio',date:row.checked};
  if (row.google) return {title,meta:t('Question associée dans les résultats Google','Related question in Google results'),credit:'Google',date:row.checked};
  const source = row.official ? domainOf(row.url) : row.forum;
  const date = row.checked;
  const meta = row.official ? t('Titre publié sur le site de la marque','Title published by the brand') :
    row.views.toLocaleString(english ? 'en-GB' : 'fr-FR') + t(' lectures du fil · ',' thread views · ')+row.answers+t(' réponses',' answers');
  const credit = row.official ? source : row.author+' · '+source+' · '+row.license;
  return {title,meta,credit,date};
}

function sourceDetails(row) {
  const {meta,credit,date} = citation(row);
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = t('Vérifier la source','Check the source');
  const context = document.createElement('p');
  context.textContent = meta+' · '+date;
  const original = sourceLink({url:row.url,title:row.original});
  const by = document.createElement('p');
  by.textContent = credit;
  if (!row.official && row.authorUrl) by.append(' · ',sourceLink({url:row.authorUrl,title:t('Profil','Profile')}));
  const version = /^CC BY-SA (2\.5|3\.0|4\.0)$/.exec(row.license || '');
  if (version) by.append(' · ',sourceLink({url:'https://creativecommons.org/licenses/by-sa/'+version[1]+'/',title:t('Licence','License')}));
  details.append(summary,original,by,context);
  if (row.productPage) {
    const link=document.createElement('p');
    link.append(sourceLink({url:row.productPage,title:t('Le produit sur le site de la marque','Product on the brand’s website')}));
    details.append(link);
  }
  return details;
}

function showRelated(questions,queryText) {
  el('question-list').querySelector('[data-google]')?.remove();
  if (!questions?.length || archive) return;
  const rows=questions.filter(q=>q!==queryText).map(q=>googleQuestion(q,queryText,new Date().toISOString()));
  addQuestionGroup(rows,t('Questions associées sur Google','Related questions on Google'),
    t('Affichées avec les résultats de la question testée.','Shown with results for the tested question.'));
  hasPicker=Boolean(el('question-list').childElementCount);
  el('back-questions').hidden=!hasPicker;
}
function addQuestionGroup(rows, label, caption) {
  if (!rows.length) return;
  if (!rows[0].google) questionChoices.push(...rows);
  const group=document.createElement('section');
  if (rows[0].google) group.dataset.google='true';
  const heading=document.createElement('h3');
  heading.textContent=label;
  const note=document.createElement('p');
  note.textContent=caption;
  group.append(heading,note);
  const more=document.createElement('details');
  const moreLabel=document.createElement('summary');
  moreLabel.textContent=t('Voir les autres questions','See more questions')+' ('+(rows.length-2)+')';
  more.append(moreLabel);
  for (const [index,row] of rows.entries()) {
    const {title,meta}=citation(row);
    const card=document.createElement('article');
    const choose=document.createElement('button');
    choose.type='button'; choose.className='pick-question';
    choose.textContent=title;
    choose.setAttribute('aria-label',title);
    choose.addEventListener('click',()=>runChoice(row));
    card.append(choose);
    const detail=document.createElement('div');
    detail.className='source-line';
    const statistic=document.createElement('span');
    statistic.textContent=row.panel ? 'Nadelio' : row.official ? site : meta;
    detail.append(statistic,sourceDetails(row));
    card.append(detail);
    (index < 2 ? group : more).append(card);
  }
  if (rows.length>2) group.append(more);
  el('question-list').append(group);
}

async function runChoice(row) {
  selectedSource=row;
  if (el('question-drawer').open) el('question-drawer').close();
  const question=citation(row).title;
  el('live-question').value=question;
  const version=begin();
  el('report-title').focus({preventScroll:true});
  try { await measure(question,version); } finally { finish(version); }
}

async function discover() {
  hasPicker=true;
  const version=begin();
  el('report-title').textContent=t('Quelle question les clients se posent-ils ?','Which question are customers asking?');
  el('progress').textContent=t('Identification du site de '+brand+'…','Looking up the website for '+brand+'…');
  let verified;
  try {
    const res=await fetch('/assets/brand-evidence.json');
    if (res.ok) {
      const records=await res.json(), key=brand.normalize('NFC').toLowerCase();
      if (!english && Object.hasOwn(records,key)) verified=records[key];
    }
  } catch { /* Live identification remains available. */ }
  if (version!==revision) return;
  if (verified?.panel) {
    site=verified.site;
    siteSource='https://'+site;
    el('brand-evidence').textContent=site;
    const rows=Object.entries(verified.questions).map(([angle,original])=>({
      original,panel:verified.panel,checked:verified.checked,
      url:new URL('/analyse.html?'+new URLSearchParams({lang:'fr',serie:'intentions',releve:verified.panel+'-'+angle,domaine:site}),location.origin).href
    }));
    addQuestionGroup(rows,t('Formulations du test','Study queries'),t('Besoin seul, besoin précisé ou marques nommées.','Need only, specific need, or named brands.'));
    await runChoice(rows[0]); return;
  }
  if (verified) {
    site=verified.site;
    sitePages=[{...verified.product,snippet:''}];
    siteSource=verified.product.url;
  } else await identifySite(version);
  if (version!==revision) return;
  const own=sitePages.filter(page => {
    const host=domainOf(page.url);
    return site && (host===site || host.endsWith('.'+site));
  });
  const product=footwearProof(own,site);
  const identity=el('brand-evidence');
  if (site) {
    identity.replaceChildren();
    if (product) identity.append(t('Chaussures de plein air · ','Outdoor footwear · '));
    identity.append(sourceLink({url:product?.url || own[0]?.url || 'https://'+site,title:site}));
    if (!product && own[0]?.title) identity.append(' · '+own[0].title);
  } else identity.textContent=t('Site de la marque à confirmer.','Brand website unconfirmed.');
  el('progress').textContent=t('Recherche de questions publiées…','Finding published questions…');
  const failures=[];
  const community=(verified && !product ? Promise.resolve([]) : communityQuestions(brand,own,site,searchTavily)).then(rows=>addQuestionGroup(rows,
      t('Questions de lecteurs','Reader questions'), product ?
      t('Randonnée et trail. Quatre discussions classées par lectures sur The Great Outdoors.','Hiking and trail shoes. Four discussions ordered by views on The Great Outdoors.') :
      t('Discussions qui nomment la marque, par nombre de lectures sur le forum.','Discussions naming the brand, ordered by views on the forum.'))).catch(()=>failures.push('forum'));
  const guides=(verified ? community.then(()=>verified.guides.map(guide=>({...guide,official:true,checked:verified.checked}))) :
      officialQuestions(brand,site,searchTavily,english,product)).then(rows=>addQuestionGroup(rows,
      t('Questions du site de la marque','Questions on the brand site'),
      t('Questions relevées dans les guides et pages d’aide de la marque.','Questions found in the brand’s guides and help pages.'))).catch(()=>failures.push(t('site de la marque','brand site')));
  await Promise.all([community,guides]);
  if (revision !== version) return;
  const score=row=>{
    const title=citation(row).title;
    return (row.author && !row.productPage && publishedTitle(title) ? 16 : 0) + (brandMatches(brand,title).length ? 0 : 8) + (row.official ? 2 : 0) +
      (/choisir|compar|alternativ|choose|which|meilleur|best/i.test(title) ? 4 : 0);
  };
  questionChoices.sort((a,b)=>score(b)-score(a));
  if (questionChoices.length) { await runChoice(questionChoices[0]); return; }
  const info=document.createElement('p');
  info.textContent=failures.length ? t('Une source de questions est indisponible.','A question source is unavailable.') :
    t('Aucune question publiée trouvée.','No published question found.');
  el('question-list').append(info);
  el('live-question').value=brand;
  try { await measure(brand,version); } finally { finish(version); }
}

el('back-questions').addEventListener('click',()=>el('question-drawer').showModal());
el('write-question').addEventListener('click',()=>{
  el('question-drawer').close();
  el('live-question').value='';
  editQuestion(true);
  el('run').disabled=true;
});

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
  if (selectedSource && citation(selectedSource).title !== question) selectedSource=null;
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
function archiveFile(series) {
  if (series==='intentions') return '/exemple/intentions-20261205.json';
  if (series==='complet') return '/exemple/comparaisons-20261204.json';
  if (series==='http') return '/exemple/lecture-20261204.json';
  return '/exemple/terrain-20261204.json';
}
async function sharedOrigin(question) {
  const key=params.get('depuis');
  if (!key || english) return null;
  try {
    const response=await fetch(archiveFile(params.get('serie')));
    if (!response.ok) return null;
    const data=await response.json();
    const prior=params.get('serie')==='intentions' ? panelReading(data,key,site) : Object.hasOwn(data,key) && data[key];
    if (prior && prior.brand===brand && prior.site===site && prior.google?.related?.includes(question)) {
      return googleQuestion(question,prior.question,prior.observed);
    }
  } catch { /* The same question can still be measured without an archived source. */ }
  return null;
}
async function openArchive() {
  el('live-brand').textContent = brand;
  document.title = 'Nadelio | '+brand;
  el('report-type').textContent = t('Relevé enregistré · 4 déc. 2026','Saved reading · 4 Dec 2026');
  try {
    const res = await fetch(recordId ? archiveFile(query.get('serie')) : '/exemple/blablacar-20261204.json');
    if (!res.ok) throw Error();
    const contents = await res.json();
    const panel=query.get('serie')==='intentions';
    const data=panel ? panelReading(contents,recordId,query.get('domaine')) :
      recordId ? (Object.hasOwn(contents,recordId) && contents[recordId]) : contents;
    if (!data) throw Error('record');
    if (panel) {
      el('report-type').textContent=t('Relevé enregistré · ','Saved reading · ')+new Date(data.observed).toLocaleDateString(english?'en-GB':'fr-FR',{timeZone:'Europe/Paris'});
      enginePreference=query.get('moteur')==='overview' ? 'overview' : 'tavily';
      el('back-home').insertAdjacentElement('beforebegin',sourceLink({url:'/mots-cles.html#'+data.panel,title:t('Comparer les formulations','Compare queries')}));
    }
    if (recordId) brand=data.brand;
    el('live-brand').textContent=brand;
    document.title='Nadelio | '+brand;
    site = data.site;
    siteEdited = true;
    snapshot = {...data, complete:true};
    for (const key of ['googleError','aiError']) if (snapshot[key]) snapshot[key]=new Error(snapshot[key]);
    if (recordId) {
      el('question-credit').hidden=false;
      el('question-credit').textContent=panel ? t('Question du protocole Nadelio · France','Nadelio test question · France') : data.question===brand ? t('Recherche du nom seul','Brand name search') : '';
      if (data.origin) el('question-credit').replaceChildren(sourceLink({url:data.origin.url,title:t('Question publiée sur ','Question published on ')+domainOf(data.origin.url)}));
    }
    showQuestion(data.question);
    el('live-question').value = data.question;
    el('observation').hidden = false;
    el('site-editor').hidden = true;
    renderRank(); renderAnswer();
    el('record-meta').textContent = [data.observed,'Google / Litescrape · FR · fr · desktop',data.method==='http' ? t('Lecture par client HTTP','HTTP client reading') : '',
      data.google?.overview ? t('Aperçu IA Google reçu','Google AI Overview received') : '',
      data.aiError==='not-requested' ? t('Tavily non interrogé','Tavily not queried') : 'Tavily Search'].filter(Boolean).join(' | ');
    updateProgress();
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
    sharedOrigin(sharedQuestion).then(origin=>{
      if (version!==revision) return;
      selectedSource=origin;
      return measure(sharedQuestion,version);
    }).finally(()=>finish(version));
  } else if (query.get('mode')==='achat' && !english) runPurchaseStudy();
  else discover();
} else {
  el('progress').textContent = t('Saisissez une marque sur l’accueil pour lancer la recherche.', 'Enter a brand on the homepage to start.');
  el('live-question').disabled = true;
  el('report-title').textContent = t('Quelle marque voulez-vous tester ?','Which brand would you like to test?');
}
