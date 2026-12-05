'use strict';

function brandMatches(brand, answer) {
  if (!brand.trim()) return [];
  const escaped = brand.trim().replace(/[.*+?^\${}()|[\]\\]/g, '\\$&').split(/\s+/).join('\\s+')
    .replace(/(?<=\p{L})['’ʼ](?=\p{L})/gu, "['’ʼ]?");
  const pattern = new RegExp('(?<![\\p{L}\\p{M}\\p{N}])' + escaped + '(?![\\p{L}\\p{M}\\p{N}])', 'giu');
  const urls = Array.from(answer.matchAll(/(?:https?:\/\/|www\.)[^\s<>]+|(?:[\p{L}\d-]+\.)+[\p{L}]{2,}(?:\/[^\s<>]*)?/giu));
  return Array.from(answer.matchAll(pattern)).filter(match =>
    !urls.some(url => match.index >= url.index && match.index < url.index + url[0].length));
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
