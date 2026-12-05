'use strict';

// Each domain is scored against the original provider positions and the selected answer.
function comparablePage(url) {
  if (!url) return '';
  try {
    const u=new URL(url);
    for (const key of [...u.searchParams.keys()]) if (/^(?:utm_|gclid$|fbclid$|srsltid$)/i.test(key)) u.searchParams.delete(key);
    u.searchParams.sort();
    return u.origin+u.pathname+u.search;
  } catch { return ''; }
}

function querySignals(reading, name, domain, engine) {
  const rows=reading?.google?.rows || [];
  const hit=domainRank(rows,domain);
  const unknown=rows.filter(row=>!row.domain);
  const ai=engine==='overview' ? reading?.google?.overview : engine==='horde' ? reading?.horde : reading?.ai;
  const text=ai?.answer || '';
  const matches=text ? brandMatches(name,text) : [];
  const prompt=reading?.question?.trim();
  const leading=text.trimStart();
  const echoed=prompt && leading.startsWith(prompt) ? text.length-leading.length+prompt.length : 0;
  const bodyMatches=matches.filter(match=>match.index>=echoed);
  const sources=ai?.pages || [];
  const links=sources.filter(page=>belongsToSite(domainOf(page.url),domain));
  const organicUrls=new Set(rows.filter(row=>row.url && belongsToSite(row.domain,domain)).map(row=>comparablePage(row.url)));
  const sharedPages=links.filter(page=>organicUrls.has(comparablePage(page.url)));
  return {hit, total:rows.length, unknown:unknown.length, earlierUnknown:!!hit && unknown.some(row=>row.position<hit.position),
    text, matches, bodyMatches, echoOnly:matches.length>0 && !bodyMatches.length, named:text ? matches.length>0 : null, sources, links, sharedPages,
    prompted:brandMatches(name,reading?.question || '').length>0};
}

function signalRank(s, english=false) {
  if (!s.total) return english ? 'Unavailable' : 'Indisponible';
  if (s.hit) return (english?'No. ':'Nº ')+s.hit.position+(s.earlierUnknown?'*':'');
  if (s.unknown) return english ? 'Uncertain' : 'Incertain';
  return english ? 'No match' : 'Absent';
}

function mentionText(s, english=false) {
  if (s.named===null) return english ? 'No answer' : 'Sans réponse';
  if (s.echoOnly) return english ? 'Question echoed only' : 'Question reprise seulement';
  return s.named ? (english ? 'Named' : 'Citée') : (english ? 'Not named' : 'Non citée');
}

function signalSummary(s, english=false) {
  const rank=signalRank(s,english)+(s.total ? ' / '+s.total : '');
  const references=s.sources.length ? s.links.length+'/'+s.sources.length+(english?' source links':' liens sources') : (english?'no source list':'aucune liste de sources');
  return ['Google · '+rank,mentionText(s,english),references].join(' · ');
}

function sourcePassage(s) {
  if (!s.bodyMatches.length) return '';
  const at=s.bodyMatches[0].index;
  const sentences=typeof Intl.Segmenter==='function' ?
    Array.from(new Intl.Segmenter('fr',{granularity:'sentence'}).segment(s.text)) : [];
  const part=sentences.find(row=>at>=row.index && at<row.index+row.segment.length);
  return part ? part.segment.trim() : s.text;
}

function panelReading(packet, key, domain) {
  const record=Object.hasOwn(packet.readings,key) ? packet.readings[key] : null;
  if (!record) return null;
  const panel=packet.panels.find(p=>p.id===record.panel);
  const subject=panel?.brands.find(b=>b.site===domain);
  if (!subject || record.question!==panel.queries[record.angle]) return null;
  return {...record,brand:subject.name,site:subject.site};
}
