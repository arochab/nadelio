'use strict';
const english = (new URLSearchParams(location.search).get('lang') || navigator.language).toLowerCase().startsWith('en');
const lang = english ? 'en' : 'fr';
const field = document.getElementById('brand');
field.value = (new URLSearchParams(location.hash.slice(1)).get('marque') || '').slice(0,160);
if (english) {
  document.documentElement.lang = 'en';
  document.title = 'Nadelio | Your brand on Google and in AI answers';
  document.querySelectorAll('[data-en]').forEach(node => { node.textContent = node.dataset.en; });
  field.placeholder = 'E.g. Patagonia';
  const language = document.getElementById('language');
  language.href = '/?lang=fr'; language.lang = language.hreflang = 'fr'; language.textContent = 'FR';
}
document.getElementById('try-example').href = '/mots-cles.html';
const questionField = document.getElementById('entry-question');
const questionMode = document.getElementById('question-mode');
const questionToggle = document.getElementById('question-toggle');
function describeQuestion() {
  const question = questionField.value.trim();
  questionMode.textContent = question || (english ? 'One question for both channels' : 'Questions d’achat trouvées automatiquement');
  document.querySelector('#continue span').textContent = english ? 'Compare' : 'Comparer';
  questionMode.title = question;
  questionToggle.textContent = question
    ? (english ? 'Edit' : 'Modifier')
    : (english ? 'Choose my question' : 'Choisir ma question');
}
questionField.addEventListener('input', describeQuestion);
describeQuestion();
const cover = document.getElementById('cover-question');
function toggleCover() { cover.hidden = Boolean(field.value.trim()) || !cover.dataset.ready; }
field.addEventListener('input',toggleCover);
const sample=document.getElementById('cover-title');
sample.href='/analyse.html?lang='+lang+'&releve=ikea&serie=complet';
sample.textContent=english ? 'How do I choose my mattress?' : 'Comment choisir mon matelas ?';
document.getElementById('cover-source').textContent=english ? 'IKEA is missing from 8 Google results. Its site appears in the AI sources, but its name is absent from the answer. Read the evidence ↗' : 'IKEA est absente des 8 résultats Google. Son site figure dans les sources de l’IA, son nom est absent du texte. Voir le relevé ↗';
cover.dataset.ready='true'; toggleCover();
for (const popup of document.querySelectorAll('details')) {
  document.addEventListener('click', event => {
    if (popup.open && !popup.contains(event.target) &&
        !(popup.id === 'own-question' && event.target.closest('#brand-start'))) popup.open = false;
  });
  popup.addEventListener('keydown', event => {
    if (event.key === 'Escape' && popup.open) {
      popup.open = false;
      popup.querySelector('summary').focus();
    }
  });
}
document.getElementById('brand-start').addEventListener('submit', event => {
  event.preventDefault();
  const name = field.value.trim();
  if (!name) { field.value = ''; field.reportValidity(); return; }
  const fields = new URLSearchParams({marque:name});
  const question = questionField.value.trim();
  if (question) fields.set('question',question);
  const automatic=!question && !english && new URLSearchParams(location.search).get('mode')!=='sources';
  location.assign('/analyse.html?lang='+lang+(automatic?'&mode=achat':'')+'#'+fields);
});
