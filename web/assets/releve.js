'use strict';
const byId = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
const english = (query.get('lang') || navigator.language).toLowerCase().startsWith('en');
const t = (fr, en) => english ? en : fr;
const languageLink = new URL(location.href);
languageLink.searchParams.set('lang', english ? 'fr' : 'en');
byId('language').href = languageLink.href;
if (english) {
  document.documentElement.lang = 'en';
  document.title = 'Nadelio | Compare a Google result with an AI answer';
  byId('language').textContent = 'FR';
  byId('brand').placeholder = 'E.g. Fairphone';
  byId('question').placeholder = 'E.g. Which backpack should I buy for cycling to work?';
  byId('poster').href = '/atlas.html?lang=en';
  document.querySelectorAll('[data-en]').forEach(node => { node.textContent = node.dataset.en; });
}
const prefill = new URLSearchParams(location.hash.slice(1));
byId('brand').value = (prefill.get('marque') || '').slice(0, 160);
byId('domain').value = (prefill.get('site') || '').slice(0, 300);
byId('context').value = (prefill.get('marche') || '').slice(0, 200);
let note = '';
let activeBrand = '';
const manual = location.pathname === '/releve.html';
if (manual) {
  byId('entry-title').textContent = t('Comparer vos propres relevés', 'Compare your own observations');
  byId('continue-label').textContent = t('Commencer', 'Get started');
  byId('entry-hint').textContent = t('Collez vos résultats Google ou le texte d’une réponse IA.', 'Paste your Google results or the text of an AI answer.');
}
fetch('/exemple/example.json', {signal: window.AbortSignal?.timeout?.(6000)})
  .then(response => { if (!response.ok) throw new Error(); return response.json(); })
  .then(data => renderRankProof(data, t))
  .catch(() => { byId('proof-reading').textContent = t('Exemple indisponible.', 'Example unavailable.'); });

function openWorkspace(brand, moveFocus) {
  if (activeBrand && activeBrand !== brand) {
    byId('audit').reset();
    resetResult();
  }
  activeBrand = brand;
  byId('brand').value = brand;
  byId('work-brand').textContent = brand;
  byId('start').hidden = true;
  byId('work').hidden = false;
  document.querySelector('.skip').href = '#question';
  byId('language').hash = new URLSearchParams({marque: brand, site: byId('domain').value, marche: byId('context').value});
  syncQuestionTools();
  if (moveFocus) byId('question').focus();
}

byId('brand-start').addEventListener('submit', event => {
  event.preventDefault();
  const field = byId('brand');
  const name = field.value.trim();
  if (!name) {
    field.value = '';
    field.reportValidity();
    return;
  }
  if (!manual) {
    const target = new URL('/analyse.html', location.origin);
    target.searchParams.set('lang', english ? 'en' : 'fr');
    target.hash = new URLSearchParams({marque: name});
    location.assign(target);
    return;
  }
  openWorkspace(name, true);
});
byId('edit-brand').addEventListener('click', () => {
  byId('work').hidden = true;
  byId('start').hidden = false;
  document.querySelector('.skip').href = '#brand';
  byId('language').hash = '';
  byId('brand').focus();
  byId('brand').select();
});

function syncQuestionTools() {
  const question = byId('question').value.trim();
  const google = byId('open-google');
  google.hidden = byId('copy-question').hidden = !question;
  byId('copy-status').textContent = '';
  if (question) google.href = 'https://www.google.com/search?' + new URLSearchParams({q: question});
  else google.removeAttribute('href');
}
byId('question').addEventListener('input', syncQuestionTools);
byId('copy-question').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(byId('question').value.trim());
    byId('copy-status').textContent = t('Question copiée.', 'Question copied.');
  } catch {
    byId('question').select();
    byId('copy-status').textContent = t('Question sélectionnée. Utilisez la commande Copier.', 'Question selected. Use the Copy command.');
  }
});
byId('brand').disabled = false;
if (byId('brand').value.trim()) openWorkspace(byId('brand').value.trim(), false);

function readUrl(raw, allowBare) {
  const value = raw.trim();
  if (/\s/.test(value) || (!allowBare && !/^https?:\/\//i.test(value))) throw new Error();
  const url = new URL(allowBare && !/^[a-z][a-z0-9+.-]*:/i.test(value) ? 'https://' + value : value);
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || url.username || url.password) throw new Error();
  return url;
}

function googleEvidence(brandUrl, pasted) {
  if (!pasted) return { urls: [], rank: null };
  let host;
  try { host = readUrl(brandUrl, true).hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, ''); }
  catch { throw new Error(t('Indiquez le domaine officiel de la marque.', 'Enter the official brand domain.')); }
  const lines = pasted.split(/\r?\n/);
  const urls = lines.map((line, i) => {
    try { return readUrl(line, false); }
    catch { throw new Error(t('Adresse Google à vérifier, ligne ', 'Check the Google result URL on line ') + (i + 1) + '.'); }
  });
  const position = urls.findIndex(url => {
    const target = url.hostname.toLowerCase().replace(/\.$/, '');
    return target === host || target.endsWith('.' + host);
  });
  return { urls, rank: position < 0 ? null : position + 1 };
}

function resetResult() {
  byId('report').hidden = true;
  byId('saved').textContent = '';
  byId('error').textContent = '';
  note = '';
}
byId('audit').addEventListener('input', resetResult);

byId('audit').addEventListener('submit', event => {
  event.preventDefault();
  resetResult();
  const value = id => byId(id).value.trim();
  const brand = value('brand').normalize('NFC');
  const question = value('question');
  const rawAnswer = value('answer');
  const answer = rawAnswer.normalize('NFC');
  const pasted = value('urls');
  if (!brand || !question || (!pasted && !answer)) {
    byId('error').textContent = t('Renseignez la marque, la question et au moins un relevé.', 'Enter a brand, a question and at least one observation.');
    return;
  }
  let google;
  try { google = googleEvidence(value('domain'), pasted); }
  catch (error) { byId('error').textContent = error.message; return; }
  const matches = brandMatches(brand, answer);
  const missing = t('Non renseigné', 'Not provided');
  const rank = google.urls.length ? (google.rank ? '#' + google.rank : t('Site absent', 'Site absent')) : missing;
  const mention = answer ? (matches.length ? t('Marque citée', 'Mentioned') : t('Nom absent', 'Name absent')) : missing;
  byId('report-title').textContent = question;
  byId('rank').textContent = rank;
  byId('google-detail').textContent = google.urls.length
    ? t('Adresses fournies dans l’ordre : ', 'URLs supplied in order: ') + google.urls.length + '.'
    : t('Ajoutez les résultats pour situer le site.', 'Add results to locate the website.');
  const link = byId('result-url');
  link.hidden = !google.rank;
  link.removeAttribute('href');
  link.textContent = '';
  if (google.rank) {
    link.href = google.urls[google.rank - 1].href;
    link.textContent = google.urls[google.rank - 1].hostname + ' ↗';
  }
  byId('mention').textContent = mention;
  byId('ai-detail').textContent = answer
    ? t('Occurrences dans la réponse fournie : ', 'Occurrences in the supplied answer: ') + matches.length + '.'
    : t('Aucune réponse à examiner.', 'No answer to inspect.');
  showAnswer(byId('quote'), answer, matches);
  const next = !answer || !google.urls.length
    ? t('Pour comparer les deux canaux, complétez le relevé manquant pour cette même question.', 'Complete the missing observation for the same question to compare both channels.')
    : google.rank && !matches.length
      ? t('Votre site ressort dans la liste Google. Relevez les alternatives que l’assistant cite et vérifiez quels critères les distinguent de votre offre.', 'Your website appears in the Google list. Identify the alternatives in the answer and check which criteria distinguish them from your offer.')
      : !google.rank && matches.length
        ? t('La marque est citée. Vérifiez vers quelle page l’assistant oriente le lecteur, puis cherchez si le site officiel apparaît plus loin sur Google.', 'The brand is mentioned. Check where the assistant directs the reader, then look for the official site further down the Google results.')
        : matches.length
          ? t('Relisez la mention surlignée et la page classée. L’acheteur y trouve-t-il la même réponse à sa question ?', 'Read the highlighted mention and the ranked page. Do they give the buyer the same answer?')
          : t('Vérifiez quelles marques apparaissent dans ces deux relevés et répétez la même question avant de conclure.', 'Check which brands appear in these observations and repeat the same question before drawing conclusions.');
  byId('decision').textContent = next;
  note = [brand, question, value('context') || t('Date et marché non précisés', 'Date and market unspecified'), '',
    'Google · ' + rank, ...google.urls.map((url,i) => (i+1) + '. ' + url.href), '',
    (value('assistant') || t('Assistant non précisé', 'Assistant unspecified')) + ' · ' + mention, rawAnswer, '',
    next, '', t('Source : relevés fournis par le visiteur. Une seule question.', 'Source: observations provided by the visitor. One question.')].join('\n');
  byId('report').hidden = false;
  byId('report').focus();
});
byId('download').addEventListener('click', () => {
  if (!note) return;
  const url = URL.createObjectURL(new Blob([note], {type:'text/plain;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'nadelio-releve.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  byId('saved').textContent = t(' Note préparée.', ' Note prepared.');
});
