'use strict';
const el = id => document.getElementById(id);
const english = (new URLSearchParams(location.search).get('lang') || navigator.language).toLowerCase().startsWith('en');
const t = (fr, en) => english ? en : fr;
const brand = (new URLSearchParams(location.hash.slice(1)).get('marque') || '').trim().slice(0,160);
let revision = 0;
let activeRequest;
let exportText = '';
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
  el('live-question').focus();
});
window.addEventListener('hashchange', () => {
  const next = new URLSearchParams(location.hash.slice(1)).get('marque')?.trim().slice(0,160);
  if (next && next !== brand) location.reload();
});

function clearReading() {
  exportText = '';
  el('observation').hidden = true;
  el('check-google').hidden = true;
  el('live-sources').replaceChildren();
  el('source-hint').textContent = t('Les pages apparaîtront ici avec la réponse.', 'Sources appear here with the answer.');
  el('record-meta').textContent = '';
}

async function searchTavily(question) {
  const request = new AbortController();
  activeRequest = request;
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
    if (activeRequest === request) activeRequest = null;
  }
}

function failure(error) {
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

async function measure(question, version) {
  clearReading();
  el('progress').textContent = t('Tavily cherche les pages et rédige sa réponse…', 'Tavily is finding sources and composing its answer…');
  const reading = await searchTavily(question);
  if (version !== revision) return;
  const observed = new Date();
  const search = new URLSearchParams({endpoint:'search',q:question,country:english?'us':'fr',language:english?'en':'fr'});
  const googleCheck = 'https://serpkite.com/playground?' + search;
  el('check-google').href = googleCheck;
  el('check-google').hidden = false;
  const matches = brandMatches(brand,reading.answer);
  const verdict = !reading.answer ? t('Réponse indisponible','Answer unavailable') :
    (matches.length ? t('Nom cité','Name mentioned') : t('Nom absent','Name absent'));
  const seeded = brandMatches(brand,question).length > 0;
  displayPages(reading.pages);
  showAnswer(el('response'),reading.answer,matches);
  el('verdict').textContent = verdict;
  const explanation = seeded
    ? t('Le nom figure déjà dans la question. Essayez une question qui ne le contient pas pour tester une citation spontanée.', 'The question already names the brand. Try a question without its name to test for an unprompted mention.')
    : t('Le nom de la marque ne figure pas dans la question envoyée. Ce relevé porte sur cette seule réponse.', 'The question sent does not name the brand. This reading covers one answer.');
  el('meaning').textContent = explanation;
  el('progress').textContent = t('Relevé du ', 'Observed ') + observed.toLocaleString(english ? 'en-GB':'fr-FR');
  el('record-meta').textContent = [t('Fournisseur : Tavily Search, accès sans clé.', 'Provider: Tavily Search, keyless access.'), observed.toISOString(), reading.id].filter(Boolean).join(' · ');
  exportText = [brand,el('record-meta').textContent,'',question,verdict,reading.answer,explanation,'',
    t('Pages trouvées par Tavily', 'Pages found by Tavily'),...reading.pages.map(p=>p.title+'\n'+p.url),'',
    t('Rang organique Google : non mesuré.', 'Google organic rank: unmeasured.'), googleCheck,
    discoveryQuery ? t('Préparation : ','Discovery: ')+discoveryQuery : '',
    ...discoveryPages.map(p=>p.title+'\n'+p.url),
    suggestion ? t('Question proposée : ','Suggested question: ')+suggestion : ''].join('\n');
  el('observation').hidden = false;
}

function finish(version) {
  if (revision === version) {
    el('run').disabled = false;
    el('ask').removeAttribute('aria-busy');
  }
}
function begin() {
  if (activeRequest) activeRequest.abort();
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
      displayPages(discovery.pages);
      el('source-hint').textContent = t('Pages de la recherche d’identification.', 'Pages from the brand identification search.');
      return;
    }
    suggestion = buyerQuestion(discovery.answer);
    el('live-question').value = suggestion || fallback;
    await measure(el('live-question').value, version);
  } catch (error) { if (version === revision) el('progress').textContent = failure(error); }
  finally { finish(version); }
}

el('ask').addEventListener('submit',async event => {
  event.preventDefault();
  const question = el('live-question').value.trim();
  if (!question || !brand) return;
  const version = begin();
  try { await measure(question,version); }
  catch (error) { if (version === revision) el('progress').textContent = failure(error); }
  finally { finish(version); }
});
el('live-question').addEventListener('input', () => {
  revision++;
  activeRequest?.abort();
  clearReading();
  el('ask').removeAttribute('aria-busy');
  el('run').disabled = !el('live-question').value.trim() || !brand;
  el('progress').textContent = t('Question modifiée. Lancez-la pour obtenir un nouveau relevé.', 'Question edited. Submit it to obtain a new reading.');
});
el('save-live').addEventListener('click', () => {
  if (!exportText) return;
  const url=URL.createObjectURL(new Blob([exportText],{type:'text/plain;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url; link.download='nadelio-observation.txt'; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
});
if (brand) {
  el('live-brand').textContent = brand;
  document.title = 'Nadelio | '+brand;
  discover();
} else {
  el('progress').textContent = t('Saisissez une marque sur l’accueil pour lancer la recherche.', 'Enter a brand on the homepage to start.');
  el('live-question').disabled = true;
}
