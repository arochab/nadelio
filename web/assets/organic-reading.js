'use strict';

// The provider returns real positions, including any gaps. Never derive them from array indexes.
async function searchGoogle(question, market, language, signal) {
  const request = {q:question, gl:market, hl:language, device:'desktop', fast_mode:true, google_domain:market === 'fr' ? 'google.fr' : 'google.com',
    result_groups:['organic_results','search_parameters']};
  const response = await fetch('https://mcp.litescrape.com/mcp', {
    method:'POST', credentials:'omit', referrerPolicy:'no-referrer', redirect:'error', cache:'no-store',
    headers:{Accept:'application/json, text/event-stream','Content-Type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0', id:1, method:'tools/call',
      params:{name:'google_search',arguments:request}}), signal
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
    throw new Error(/429|quota|limit reached|allowance.*(used|exhausted)|daily limit/i.test(message) ? 'quota' : 'service');
  }
  const data = result?.structuredContent;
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
      }
    }
    return {position:row.position, url:href, domain, title:String(row.title || domain || url.hostname)};
  }).sort((a,b) => a.position - b.position);
  return {rows, time:data.search_metadata.created_at, id:data.search_metadata.id};
}

function domainOf(raw) {
  try {
    const url = new URL(raw.includes('://') ? raw : 'https://' + raw);
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.port) return '';
    const host = url.hostname.replace(/\.$/,'').replace(/^www\./,'');
    return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ? host : '';
  } catch { return ''; }
}

function suggestedDomain(name, pages, market) {
  const simple = s => s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const candidates = new Set();
  for (const page of pages) {
    const domain = page.domain ?? domainOf(page.url);
    const match = domain.match(/(?:^|\.)([a-z0-9-]+)\.(co\.uk|com\.au|co\.jp|com|org|net|edu|gov|[a-z]{2})$/);
    if (match && simple(match[1]) === simple(name)) candidates.add(match[1]+'.'+match[2]);
  }
  if (candidates.size === 1) return [...candidates][0];
  const local = [...candidates].filter(host => host.endsWith('.'+market));
  return local.length === 1 ? local[0] : '';
}

function domainRank(rows, domain) {
  if (!domain) return null;
  return rows.find(row => {
    const host = row.domain;
    return host === domain || host.endsWith('.' + domain);
  });
}
