'use strict';

// The provider returns real positions, including any gaps. Never derive them from array indexes.
async function searchGoogle(question, market, language, signal, organicOnly=false) {
  const request = {q:question, gl:market, hl:language, device:'desktop', google_domain:market === 'fr' ? 'google.fr' : 'google.com',
    result_groups:['organic_results','search_parameters','ai_overview','related_questions']};
  if (organicOnly) {delete request.result_groups;request.fast_mode=true;}
  return readGoogleList(await readSearchTool('google_search',request,signal),question,market,language);
}

async function readSearchTool(name,request,signal,retryBusy=true) {
  const response = await fetch('https://mcp.litescrape.com/mcp', {
    method:'POST', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error', cache:'no-store',
    headers:{Accept:'application/json, text/event-stream','Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0', id:1, method:'tools/call',
      params:{name,arguments:request}}), signal
  });
  if (!response.ok) throw new Error(response.status === 429 ? 'quota' : 'service');
  let envelope;
  if (response.headers.get('content-type')?.includes('text/event-stream')) {
    const events = (await response.text()).split(/\r?\n\r?\n/);
    for (const event of events) {
      const body = event.split(/\r?\n/).filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).trimStart()).join('\n');
      if (!body) continue;
      const message = JSON.parse(body);
      if (message.id === 1) { envelope = message; break; }
    }
  } else envelope = await response.json();
  const result = envelope?.result;
  if (result?.isError) {
    const message = result.content?.map(item => item.text).join(' ') || '';
    if (/concurrency_busy/i.test(message)) {
      if (!retryBusy) throw Error('busy');
      await new Promise(resolve=>setTimeout(resolve,4000));
      signal.throwIfAborted();
      return readSearchTool(name,request,signal,false);
    }
    throw new Error(/429|quota|limit reached|allowance.*(used|exhausted)|daily limit/i.test(message) ? 'quota' : 'service');
  }
  return result?.structuredContent;
}

async function findGuidePages(q) {
  const data=await readSearchTool('duckduckgo_search',{q,kl:'fr-fr',search_assist:false},AbortSignal.timeout(45000));
  if (data?.search_parameters?.q!==q || data.search_parameters.kl!=='fr-fr' || data?.search_metadata?.status!=='Success') throw Error('service');
  return (data.organic_results || []).filter(r=>r.link && domainOf(r.link)).map(r=>({url:r.link,title:String(r.title || ''),snippet:String(r.snippet || '')}));
}

function readGoogleList(data, question, market, language) {
  const params = data?.search_parameters;
  if (data?.search_metadata?.status !== 'Success' || params?.q !== question ||
      params.gl !== market || params.hl !== language || params.device !== 'desktop' ||
      !Array.isArray(data.organic_results) || !data.organic_results.length) throw new Error('service');
  const positions = new Set();
  const rows = data.organic_results.map(row => {
    const url = new URL(row.link);
    if (!Number.isSafeInteger(row.position) || row.position < 1 || positions.has(row.position) ||
        !['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('service');
    positions.add(row.position);
    let domain = domainOf(url.href);
    let href = url.href;
    if (/^google\.(?:[a-z]{2,6}|co\.[a-z]{2}|com\.[a-z]{2})$/.test(domain) && /^\/(?:goto|url|aclk)(?:\/|$)/.test(url.pathname)) {
      const target = url.searchParams.get('q') || url.searchParams.get('url') || '';
      if (/^https?:\/\//i.test(target) && domainOf(target)) {
        href = target;
        domain = domainOf(target);
      } else {
        const displayed = String(row.displayed_link || '').trim().split(/[\s›]/u)[0];
        domain = domainOf(displayed);
        if (domain === domainOf(url.href)) domain = '';
        href = '';
      }
    }
    return {position:row.position, url:href, domain, title:String(row.title || domain || url.hostname)};
  }).sort((a,b) => a.position - b.position);
  const related = Array.isArray(data.related_questions) ? data.related_questions.map(row=>row?.question)
    .filter(q=>typeof q === 'string' && q.length>3 && q.length<=400).slice(0,8) : [];
  return {rows, time:data.search_metadata.created_at, id:data.search_metadata.id,
    overview:googleOverview(data.ai_overview),related};
}

function googleOverview(raw) {
  if (!Array.isArray(raw?.text_blocks)) return null;
  const paragraphs=[];
  const clean=s=>typeof s==='string' ? s.replace(/\[(?:Début|Fin) de la mise en surbrillance\]\s*/gu,'').trim() : '';
  for (const block of raw.text_blocks) {
    if (block?.type === 'paragraph' || block?.type === 'heading') paragraphs.push(clean(block.snippet));
    if (block?.type === 'list' && Array.isArray(block.list)) {
      paragraphs.push(block.list.map(item=>[clean(item?.title),clean(item?.snippet)].filter(Boolean).join(' ')).filter(Boolean).join('\n'));
    }
  }
  if (!raw.text_blocks.some(block=>block?.type==='paragraph' && clean(block.snippet) ||
      block?.type==='list' && Array.isArray(block.list) && block.list.some(item=>clean(item?.snippet)))) return null;
  const pages=[];
  for (const ref of Array.isArray(raw.references) ? raw.references : []) {
    if (!ref || typeof ref.link!=='string' || !/^https?:\/\//i.test(ref.link) || !domainOf(ref.link)) continue;
    pages.push({url:ref.link,title:typeof ref.title==='string' ? ref.title : domainOf(ref.link)});
  }
  return {answer:paragraphs.filter(Boolean).join('\n\n'),pages};
}

function domainOf(raw) {
  try {
    const url = new URL(raw.includes('://') ? raw : 'https://' + raw);
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.port) return '';
    const host = url.hostname.replace(/\.$/,'').replace(/^www\./,'');
    return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ? host : '';
  } catch { return ''; }
}

function namedDomain(name, domain) {
  const simple = s => s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const match = domain.match(/(?:^|\.)([a-z0-9-]+)\.(co\.uk|com\.au|co\.jp|com|org|net|edu|gov|[a-z]{2})$/);
  return match && simple(match[1]) === simple(name) ? match[1]+'.'+match[2] : '';
}

function suggestedDomain(name, pages, market) {
  const candidates = new Set();
  for (const page of pages) {
    const candidate = namedDomain(name,page.domain ?? domainOf(page.url));
    if (candidate) candidates.add(candidate);
  }
  if (candidates.size === 1) return [...candidates][0];
  const local = [...candidates].filter(host => host.endsWith('.'+market));
  return local.length === 1 ? local[0] : '';
}

async function wikidataSite(name, language, market, signal) {
  const api = async params => {
    const url = new URL('https://www.wikidata.org/w/api.php');
    url.search = new URLSearchParams({...params,origin:'*',format:'json'});
    const response = await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal});
    if (!response.ok) throw new Error('service');
    return response.json();
  };
  const entities = await api({action:'wbsearchentities',search:name,language,limit:'6'});
  const exact = text => typeof text === 'string' && text.normalize('NFC').toLowerCase() === name.normalize('NFC').toLowerCase();
  const matches = (entities.search || []).filter(e => exact(e.label) || exact(e.match?.text));
  if (matches.length !== 1 || !/^Q[1-9]\d*$/.test(matches[0].id)) return;
  const id = matches[0].id;
  const data = await api({action:'wbgetclaims',entity:id,property:'P856'});
  const claims = (data.claims?.P856 || []).filter(c => c.rank !== 'deprecated' && c.mainsnak.snaktype === 'value');
  const preferred = claims.filter(c => c.rank === 'preferred');
  const domains = [...new Set((preferred.length ? preferred : claims).map(c => {
    const url = new URL(c.mainsnak.datavalue.value);
    return url.pathname === '/' && !url.search ? domainOf(url.href) : '';
  }).filter(Boolean))];
  const domain = domains.length === 1 ? domains[0] : suggestedDomain(name,domains.map(domain => ({domain})),market);
  if (domain) return {domain,source:'https://www.wikidata.org/wiki/'+id+'#P856'};
}

function domainRank(rows, domain) {
  if (!domain) return null;
  return rows.find(row => belongsToSite(row.domain,domain));
}

function belongsToSite(host, domain) {
  return Boolean(domain && (host === domain || host.endsWith('.'+domain)));
}
