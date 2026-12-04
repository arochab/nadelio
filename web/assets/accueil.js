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
document.getElementById('try-example').href = '/analyse.html?lang='+lang+'&exemple=blablacar';
const questionField = document.getElementById('entry-question');
const questionMode = document.getElementById('question-mode');
const questionToggle = document.getElementById('question-toggle');
function describeQuestion() {
  const question = questionField.value.trim();
  questionMode.textContent = question || (english ? 'Nadelio picks the question' : 'Nadelio choisit la question');
  questionMode.title = question;
  questionToggle.textContent = question
    ? (english ? 'Edit' : 'Modifier')
    : (english ? 'Write my own' : 'Écrire la mienne');
}
questionField.addEventListener('input', describeQuestion);
describeQuestion();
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
  location.assign('/analyse.html?lang='+lang+'#'+fields);
});
