'use strict';

function publishedTitle(title) {
  const clean = title.replace(/\s+/gu,' ').trim();
  const match = clean.match(/^(.{12,300}?[?？])(?:\s*(?:[|·–—-].*)?)$/u);
  return match ? match[1] : '';
}

function siteForForum(host) {
  const aliases = {'stackoverflow.com':'stackoverflow','superuser.com':'superuser','askubuntu.com':'askubuntu','serverfault.com':'serverfault'};
  return aliases[host] || host.match(/^([a-z0-9-]+)\.stackexchange\.com$/)?.[1];
}

function decodeTitle(title) {
  const textarea = document.createElement('textarea');
  textarea.innerHTML = title;
  return textarea.value;
}

async function forumQuestions(brand, search) {
  const discovery = await search(brand + ' questions discussions', {
    include_domains:['stackexchange.com','superuser.com','askubuntu.com','stackoverflow.com','serverfault.com'],
    max_results:8,include_answer:false
  });
  const grouped = new Map();
  for (const page of discovery.pages) {
    const url = new URL(page.url), site = siteForForum(url.hostname);
    const id = url.pathname.match(/^\/(?:questions|q)\/(\d{1,12})(?:\/|$)/)?.[1];
    if (!site || !id || !brandMatches(brand,page.title).length) continue;
    if (!grouped.has(site)) grouped.set(site,new Set());
    grouped.get(site).add(id);
  }
  const collected = [];
  for (const [site,ids] of [...grouped].slice(0,2)) {
    const response = await fetch('https://api.stackexchange.com/2.3/questions/'+[...ids].join(';')+'?site='+encodeURIComponent(site),{credentials:'omit',signal:AbortSignal.timeout(8000)});
    if (!response.ok) continue;
    const packet = await response.json();
    for (const row of packet.items || []) {
      const original = decodeTitle(row.title);
      if (!brandMatches(brand,original).length || !row.content_license || !row.owner || !Number.isInteger(row.view_count)) continue;
      collected.push({original,url:row.link,author:decodeTitle(row.owner.display_name),authorUrl:row.owner.link,
        license:row.content_license,views:row.view_count,answers:row.answer_count,forum:new URL(row.link).hostname,checked:new Date().toISOString().slice(0,10)});
    }
    if (packet.backoff) break;
  }
  return collected.sort((a,b)=>b.views-a.views).slice(0,3);
}

function footwearProof(pages, site) {
  return pages.find(page => {
    const host=domainOf(page.url);
    if (!site || (host !== site && !host.endsWith('.'+site))) return false;
    const text=page.title+' '+page.snippet.slice(0,900);
    return /(?:chaussures?|shoes?|boots?|footwear)/i.test(text) && /(?:randonn[ée]e|trail.running|hiking|chaussures? de trail)/i.test(text);
  });
}

async function communityQuestions(brand, officialPages, site, search) {
  const proof=footwearProof(officialPages,site);
  if (!proof) return forumQuestions(brand,search);
  const response=await fetch('/assets/questions-outdoors.json');
  if (!response.ok) throw new Error('archive');
  const data=await response.json();
  return data.items.map(row=>({...row,forum:'The Great Outdoors',checked:data.retrieved.slice(0,10),productPage:proof.url}));
}

async function officialQuestions(brand, site, search, english, footwear) {
  if (!site) return [];
  const topic=footwear ? (english ? ' hiking trail shoes' : ' chaussures randonnée trail') : '';
  const query = brand+topic+(english ? ' buying guides frequently asked questions how to choose' : ' France guides d’achat comment choisir questions fréquentes');
  const results=await search(query,{include_domains:[site],max_results:8,include_answer:false});
  const found=new Map();
  for (const page of results.pages) {
    const host=domainOf(page.url);
    if (!(host===site || host.endsWith('.'+site))) continue;
    const titles=[publishedTitle(page.title)];
    for (const line of (page.snippet || '').split(/\r?\n/)) {
      const heading=line.trim().replace(/^#{1,6}\s+/,'');
      if (/^(Comment|Quel(?:le)?s?|Pourquoi|Combien|Où|Which|What|How|Why)\b/iu.test(heading) && heading.length <= 180) titles.push(publishedTitle(heading));
    }
    for (const title of titles) {
      if (!title || (footwear && !/chaussure|running shoe|hiking boot|trail shoe/i.test(title))) continue;
      if (!found.has(title.toLowerCase())) found.set(title.toLowerCase(),{original:title,url:page.url,official:true,checked:new Date().toISOString().slice(0,10)});
    }
  }
  return [...found.values()].slice(0,3);
}
