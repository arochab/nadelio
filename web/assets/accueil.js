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
document.getElementById('brand-start').addEventListener('submit', event => {
  event.preventDefault();
  const name = field.value.trim();
  if (!name) { field.value = ''; field.reportValidity(); return; }
  const fields = new URLSearchParams({marque:name});
  const question = document.getElementById('entry-question').value.trim();
  if (document.getElementById('own-question').open && question) fields.set('question',question);
  location.assign('/analyse.html?lang='+lang+'#'+fields);
});
