'use strict';

function brandMatches(brand, answer) {
  const escaped = brand.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&').split(/\s+/).join('\\s+');
  const pattern = new RegExp('(?<![\\p{L}\\p{M}\\p{N}])' + escaped + '(?![\\p{L}\\p{M}\\p{N}])', 'giu');
  return Array.from(answer.matchAll(pattern));
}

function showAnswer(quote, answer, matches) {
  quote.replaceChildren();
  quote.hidden = !answer;
  let start = 0;
  for (const match of matches) {
    quote.append(document.createTextNode(answer.slice(start, match.index)));
    const mark = document.createElement('mark');
    mark.textContent = match[0];
    quote.append(mark);
    start = match.index + match[0].length;
  }
  quote.append(document.createTextNode(answer.slice(start)));
}
