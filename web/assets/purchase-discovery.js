'use strict';

// Ground the discovery query in catalogue words before inspecting any brand ranks.
const buyingStudy = (() => {
  const fold = value => String(value || '').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/œ/g,'oe');
  const words = value => fold(value).match(/[a-z0-9]+/g) || [];
  const supportQuestion=text=>/\b(?:aides? (?:disponible|financiere|a l'achat)|subvention|remboursement|reparer|service apres.vente|demande de prise en charge)\b/.test(fold(text));
  async function documentedOffer(name) {
    const fetchJson=async url=>{
      const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6000)});
      if (!r.ok) throw Error('source');
      return r.json();
    };
    const wiki=args=>'https://www.wikidata.org/w/api.php?'+new URLSearchParams({...args,format:'json',origin:'*'});
    const intro=await fetchJson('https://fr.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(name));
    if (intro.type!=='standard' || !/^Q[1-9]\d*$/.test(intro.wikibase_item || '') ||
        words(intro.title.replace(/\s*\([^)]*\)$/,'')).join('')!==words(name).join('')) return null;
    const item=intro.wikibase_item;
    const claims=async property=>{
      const result=await fetchJson(wiki({action:'wbgetclaims',entity:item,property}));
      return (result.claims?.[property] || []).filter(c=>c.rank!=='deprecated' && c.mainsnak.snaktype==='value').map(c=>c.mainsnak.datavalue.value);
    };
    const [urls,products]=await Promise.all([claims('P856'),claims('P1056')]);
    const hosts=[...new Set(urls.filter(u=>typeof u==='string' && /^https?:\/\//.test(u)).map(domainOf).filter(Boolean))];
    const site=hosts.length===1?hosts[0]:suggestedDomain(name,hosts.map(domain=>({domain})),'fr');
    if (!site) return null;
    const record={site,item,topic:null};
    const ids=[...new Set(products.map(product=>product.id).filter(id=>/^Q[1-9]\d*$/.test(id)))].slice(0,12);
    if (!ids.length) return record;
    const packet=await fetchJson(wiki({action:'wbgetentities',ids:ids.join('|'),props:'labels|sitelinks',languages:'fr',sitefilter:'frwiki'}));
    const context=new Set(words(intro.extract+' '+intro.description).map(stem));
    const candidates=ids.map(id=>({id,label:packet.entities?.[id]?.labels?.fr?.value})).filter(p=>
      p.label && p.label.length<70 && cleanTopic(p.label,name,site) && !p.label.includes('(') && !words(p.label).every(w=>ignored.has(w)));
    const overlap=p=>words(p.label).filter(w=>context.has(stem(w))).length;
    candidates.sort((a,b)=>overlap(b)-overlap(a));
    const product=candidates[0];
    if (product) {
      const terms=words(product.label).filter(w=>!ignored.has(w));
      const article=packet.entities?.[product.id]?.sitelinks?.frwiki?.title || '';
      const qualifier=article.match(/\(([^()]+)\)\s*$/)?.[1] || '';
      record.topic={seed:product.label,keys:terms.map(stem),vocabulary:new Set(words(product.label+' '+intro.extract+' '+qualifier)),qualifier,kind:'wikidata',
        evidence:{title:product.label,url:'https://www.wikidata.org/wiki/'+item+'#P1056'},labelUrl:'https://www.wikidata.org/wiki/'+product.id};
    }
    return record;
  }
  const stem = word => word.length > 4 ? word.replace(/(?:aux|eux)$/,'al').replace(/s$/,'') : word;
  const ignored = new Set(words("a avec de du des le la les l d et en au aux nos votre vos son ses pour une un par plus tous toutes sur the of and to our for is fr en accueil découvrez découvrir retrouvez retrouve découvre meilleur meilleures meilleurs meilleure comment quel quelle quels quelles choisir achat acheter boutique guide magasin officiel officielle site marque france français française collection gamme produits produit services service prix ligne question questions shop conseils tous nouveautés offres offre suisse suisses international monde découvrez découvrir fabrique fabricant spécialiste vente propose proposent depuis livraison gratuit gratuite avis savoir histoire bien FAQ pourquoi concernant contact actualités informations maison grâce faire avons avez sont est nous vous que cette ces ce qui dont aussi sans très chez dans tout premier première première fois page home welcome website official frequently asked questions unsere und our with and suisse marques comparatif comparatifs comparaisons comparer best vos peut entre acheter vente"));
  function cleanTopic(text, name, domain) {
    if (!text || text.length>275 || /https?:|@/i.test(text)) return false;
    const tokens = words(text);
    const subject = words(name);
    if (!subject.length || !tokens.length || brandMatches(name,text).length) return false;
    const joined = subject.join('');
    const hostStem = (domain || '').split('.')[0].replace(/-/g,'');
    if (tokens.some(word=>word===joined || word===hostStem)) return false;
    // Match punctuation or spacing changes without rejecting short brand names inside common words.
    for (let i=0;i<tokens.length;i++) {
      let phrase='';
      for (let j=i;j<tokens.length && phrase.length<joined.length;j++) {
        phrase+=tokens[j];
        if (phrase===joined) return false;
      }
    }
    return true;
  }
  function topics(pages, answer, name, domain) {
    const found=new Map(), reply=new Set(words(answer).map(stem));
    const excluded=new Set([...words(name),...words(domain),...words('base gamme utilisation contenu condition politique besoin marques notre votre savoir découvrez partir côté propos type types produit disponible monde utilisation FAQ site page large catalogue général')]);
    const french=pages.filter(p=>{
      if (!belongsToSite(domainOf(p.url),domain)) return false;
      const path=new URL(p.url).pathname;
      if (/\/(?:en|de|it|es|ja)(?:[-_][a-z]{2})?(?:\/|$)/i.test(path) || /conditions.generales|mentions.legales|politique de|politique-de|general.terms|confidentialit|conditions de vente/i.test(fold(p.title)+' '+path)) return false;
      return /(?:^|\/)fr(?:[-_][a-z]{2})?(?:\/|$)/i.test(path) || /[àéèêôçœ]|\b(les|nos|aux|du|pour|des|une|avec|de)\b/i.test(p.title) || domain.endsWith('.fr');
    });
    const cataloguePath=p=>/\/(?:products?|produits?|collections?|categories?|catalog(?:ue)?|solutions?|services?|gammes?|shop|boutique)(?:\/|-|$)/i.test(new URL(p.url).pathname);
    const categoryPages=french.filter(cataloguePath);
    const selected=categoryPages.length?categoryPages:french.filter(p=>new URL(p.url).pathname.split('/').filter(s=>s && !/^fr(?:[-_]fr)?$/i.test(s)).length);
    if (!selected.length) return null;
    const vocabulary=new Set(selected.flatMap(p=>words(p.title+' '+(p.snippet || '').slice(0,600))));
    for (const p of selected) {
      const segments=p.title.split(/\s+[|·–—-]\s+|\s*[|]\s*/u);
      const content=segments.filter(s=>!(segments.length>1 && brandMatches(name,s).length && words(s).length<=3));
      const titleWords=words(content.join(' ')), seen=new Set();
      for (const [i,w] of titleWords.entries()) {
        const key=stem(w);
        if (w.length<3 || excluded.has(w) || ignored.has(w) || !/^[a-z]+$/.test(w) || seen.has(key)) continue;
        seen.add(key);
        const info=found.get(key) || {term:w,score:0,pages:[],stem:key};
        const pathWords=words(new URL(p.url).pathname).map(stem);
        info.score+=2+(reply.has(key)?4:0)+(i<4?1:0)+(pathWords.includes(key)?5:0);
        info.pages.push(p); found.set(key,info);
      }
    }
    const sorted=[...found.values()].sort((a,b)=>b.score-a.score);
    // Keep contextual words together only if they occur in the same catalogue title.
    const lead=sorted[0];
    if (!lead) return null;
    for (const evidence of lead.pages) {
      let context=evidence.title;
      for (const match of brandMatches(name,context).reverse()) context=context.slice(0,match.index)+context.slice(match.index+match[0].length);
      const matches=context.replace(/\s+/g,' ').matchAll(/([\p{L}]+)\s+(?:à base de|à|aux|au|de la|de|du|sans|pour)\s+([\p{L}]+)/giu);
      for (const match of matches) {
        const tail=fold(match[2]);
        if (stem(fold(match[1]))!==lead.stem || ignored.has(tail) || excluded.has(tail) || !cleanTopic(match[0],name,domain)) continue;
        return {seed:match[0].toLocaleLowerCase('fr'),keys:[lead.stem,stem(tail)],evidence,vocabulary};
      }
    }
    const companion=sorted.find(item=>item!==lead && reply.has(item.stem) && lead.pages.some(p=>item.pages.includes(p)));
    const evidence=(companion && lead.pages.find(p=>companion.pages.includes(p))) || lead.pages[0];
    const spelling=term=>evidence.title.match(/[\p{L}]+/gu)?.find(w=>stem(fold(w))===term.stem)?.toLocaleLowerCase('fr') || term.term;
    return {seed:[lead,companion].filter(Boolean).map(spelling).join(' '), keys:[lead.stem,...(companion?[companion.stem]:[])],evidence,vocabulary};
  }
  function collect(discovery, topic, name, domain) {
    const choices=new Map();
    function offer(text, origin) {
      const q=String(text || '').replace(/\s+/g,' ').trim();
      if (q.length<14 || q.length>200 || !q.endsWith('?') || !cleanTopic(q,name,domain)) return;
      const normal=fold(q);
      if (supportQuestion(q)) return;
      if (!/^(quel(?:le)?s?|comment|ou |combien|vaut.il|faut.il|que choisir|que vaut|lequel|laquelle|peut.on)\b/.test(normal)) return;
      if (!/\b(choisi\w*|achet\w*|compar\w*|meilleur\w*|conseill\w*|recommand\w*|prix|budget|privileg\w*|prefer\w*|opter|rapport qualite|plus adapt\w*|le moins cher|la moins chere)\b/.test(normal) &&
          !/^quel(?:le)?s?\b.{3,75}\bpour\b/.test(normal)) return;
      const tokens=words(q).map(stem);
      if (!tokens.includes(topic.keys[0])) return;
      if (topic.kind==='wikidata' && !topic.keys.every(k=>tokens.includes(k))) return;
      if (topic.anchors && !tokens.some(k=>topic.anchors.has(k))) return;
      const proper=q.split(/\s+/).slice(1).filter(w=>/^[A-ZÀ-Þ][\p{L}\d-]+/u.test(w));
      if (proper.some(w=>words(w).some(k=>!topic.vocabulary.has(k)))) return;
      const score=(topic.keys.length>1 && tokens.includes(topic.keys[1])?4:0)+(/\bpour\b|budget|moins de|\bsans\b/.test(normal)?3:0)+(origin.kind==='Page publiée'?2:0)+(/\b(?:choisir|acheter|comparer|privilegier|recommandez|conseillez)\b/.test(normal)?7:0);
      if (!choices.has(normal) || choices.get(normal).score<score) choices.set(normal,{question:q,origin,score});
    }
    for (const page of discovery.pages || []) {
      if (!domainOf(page.url)) continue;
      const origin={kind:'Page publiée',url:page.url,title:page.title};
      for (const line of [page.title,...(page.snippet || '').split(/\n|\[\.\.\.\]|(?:^|\s)#{1,6}\s+|(?<=[.!?])\s+(?=[A-ZÀ-Ü])/)].slice(0,100)) {
        const heading=line.trim().replace(/^[\s#*>\d.)-]+/,'');
        const q=heading.match(/^([^?!|<>]{12,200}\?)(?:\s|$)/u)?.[1];
        if (q) offer(q,origin);
        else if (line===page.title) {
          const title=heading.split(/\s+[|–—-]\s+|\|/u)[0].trim();
          if (/^comment (?:bien )?choisir [\p{L}][\p{L} ’'-]{3,110}$/iu.test(title)) {
            offer(title+' ?',{...origin,kind:'Question tirée d’un titre',original:page.title});
          }
        }
      }
    }
    for (const q of discovery.related || []) offer(q,{kind:'Question associée sur Google',url:discovery.url,title:discovery.query});
    return [...choices.values()].sort((a,b)=>b.score-a.score);
  }
  function variants(original) {
    const q=original.replace(/\s*\?$/u,'').trim();
    const category=q.match(/^Que me conseillez-vous pour l’achat (de |d’)(.+)$/u);
    if (category) return [original,'Comment choisir parmi les options de la catégorie « '+category[2]+' » ?'];
    if (/\bou quel(?:le)?s?\b/iu.test(q)) return [original,'Pour faire mon choix, '+q.charAt(0).toLowerCase()+q.slice(1)+' ?'];
    const prefix=q.match(/^comment (?:bien )?choisir (.+)$/iu);
    if (prefix) return [original,'Quels critères regarder pour choisir '+prefix[1]+' ?'];
    const best=q.match(/^quel(?:le)?s? (?:est|sont) (.+)$/iu);
    if (best && /meilleur|plus adapt|moins cher|plus recommand/i.test(best[1])) return [original,'Je cherche '+best[1]+'. Que me conseillez-vous ?'];
    if (best) return [original,'Pouvez-vous m’indiquer '+best[1]+' ?'];
    const select=q.match(/^(quels?|quelles?) (.+?) (?:faut-il |dois-je |devrais-je )?(choisir|acheter|privilégier)(.*)$/iu);
    if (select) {
      const forms={quel:['un','Lequel'],quelle:['une','Laquelle'],quels:['des','Lesquels'],quelles:['des','Lesquelles']};
      const [article,pronoun]=forms[select[1].toLocaleLowerCase('fr')];
      const objet=(select[2]+select[4]).replace(/\bvos\b/giu,'mes');
      return [original,'Je cherche '+article+' '+objet+'. '+pronoun+' me conseillez-vous ?'];
    }
    const need=q.match(/^(quels?|quelles?) (.+?) pour (.+)$/iu);
    if (need) return [original,'Pour '+need[3]+', '+need[1].toLocaleLowerCase('fr')+' '+need[2]+' me conseillez-vous ?'];
    return [original,'Je compare les options. '+q+' ?'];
  }
  function shortlist(candidates) {
    if (!candidates.length) return [];
    const first=candidates[0];
    const grammar=new Set(words('quelle quelles quel quels est sont les des une pour comment entre avant dans peut faut mieux choisir acheter'));
    const features=q=>new Set(words(q).filter(w=>w.length>2 && !grammar.has(w)).map(stem));
    const base=features(first.question);
    const next=candidates.slice(1).find(item=>{
      const keys=features(item.question);
      return [...keys].some(k=>!base.has(k)) && [...keys].filter(k=>base.has(k)).length/Math.max(1,new Set([...keys,...base]).size)<.75;
    });
    return next?[first,next]:[first];
  }
  function narrow(topic,pages,name,site) {
    const own=pages.filter(p=>p.url && belongsToSite(domainOf(p.url),site));
    const material=own.map(p=>p.title).join(' ');
    const stop=new Set(words('même nom suisse créée située ancienne entreprise française marque commerciale industrie société collection page nouvelle questions fréquentes aide livraison retours produit produits nom officielle officiel France comment choisir quand utilisation utilisations tous nos meilleur bien nouvelle grandes grands marques monde dans avec elles elle leurs entre avant quels quelles achat quelle quelles meilleures des plus prix propose marques après'));
    const usable=w=>w.length>=4 && !ignored.has(w) && !stop.has(w) && !words(name).includes(w);
    const witnesses=new Map();
    for (const p of pages.filter(p=>p.url && brandMatches(name,p.title).length)) {
      for (const w of new Set(words(p.title).filter(usable))) {
        const k=stem(w), domains=witnesses.get(k) || new Set();
        domains.add(domainOf(p.url));witnesses.set(k,domains);
      }
    }
    const repeated=[...witnesses].filter(([k,hosts])=>!topic.keys.includes(k) && hosts.size>=2).sort((a,b)=>b[1].size-a[1].size).map(([k])=>k);
    const confirmed=repeated.find(k=>own.some(p=>words(p.title).map(stem).includes(k)));
    const consistent=own.filter(p=>words(p.title).map(stem).includes(confirmed));
    const wordIn=(list,key)=>list.flatMap(p=>p.title.match(/[\p{L}]+/gu) || []).find(w=>stem(fold(w))===key);
    if (confirmed) {
      const vocabulary=new Set(words(consistent.map(p=>p.title).join(' ')));
      const category=topics(consistent,wordIn(consistent,confirmed),name,site);
      if (category?.keys[0]===confirmed) return category;
      return {seed:wordIn(consistent,confirmed),keys:[confirmed],vocabulary,evidence:consistent[0]};
    }
    const anchors=[...words(material+' '+topic.qualifier),...topic.vocabulary].filter(usable).map(stem).concat(repeated);
    return {...topic,anchors:new Set(anchors.filter(k=>!topic.keys.includes(k))),
      seed:[topic.seed,wordIn(pages,repeated[0]) || topic.qualifier].filter(Boolean).join(' ')};
  }
  function guideQuestions(pages,name,site) {
    const choices=[];
    const generic= new Set(words('comment quel quelle quelles quels idéal idéale idéals idéales bon bonne meilleur meilleure parfaitement bien parfait parfaite choisir acheter comparer préférer déterminer savoir trouver rechercher dimension dimensions taille tailles largeur longueur profondeur hauteur prix budget coût modèle gamme référence option critère qualité rapport adapté adaptée premier première selon parmi faut doit pour quand avant année choisir choix utilisation besoin besoins vous nous notre votre leurs').map(stem));
    for (const page of pages) {
      if (!belongsToSite(domainOf(page.url),site) && !brandMatches(name,page.title+' '+page.snippet).length) continue;
      const heading=page.title.replace(/\s+/g,' ').replace(/^[^\p{L}\d]+/u,'').trim();
      const parts=[heading,...heading.split(/\s+[|:–—-]\s+/u)];
      const withoutBrand=value=>{
        let text=value;
        for (const m of brandMatches(name,text).reverse()) {
          const tail=text.slice(m.index+m[0].length);
          let head=text.slice(0,m.index);
          if (!tail.trim()) head=head.replace(/\s+(?:ou|et)\s*$/iu,'');
          text=head+tail;
        }
        return text.replace(/\s+/g,' ').replace(/\s+([,.])/g,'$1').trim();
      };
      for (const part of parts) {
        const found=part.match(/^(quell?e?s?\b[^?!|:<>]{3,110}|comment (?:bien )?choisir\b[^?!|:<>]{3,110})\s*\?/iu) ||
          part.match(/^(comment (?:bien )?choisir [\p{L}][\p{L} ’'-]{3,100})$/iu) ||
          part.match(/^(choisir (?:son|sa|ses|un|une|des) [\p{L}][\p{L}\d ’'-]{3,95})$/iu);
        if (!found) continue;
        const bare=withoutBrand(found[1]).replace(/\s*\?$/,'').trim();
        const q=(/^choisir /iu.test(bare)?'Comment '+bare.charAt(0).toLowerCase()+bare.slice(1):bare)+' ?';
        const normal=fold(q);
        if (/\b(?:ou|et|pour|chez|avec|de|du|un|une|le|la|les)\s*\?$/iu.test(q) ||
            (/\bentre\b/u.test(normal) && !/\b(?:et|ou)\b/u.test(normal)) ||
            supportQuestion(q) || !/\b(?:choisir|acheter|privilegier|meilleur\w*|pour|budget)\b/.test(normal) ||
            !words(q).some(w=>/^[a-z]{4,}$/.test(w) && !ignored.has(w) && !generic.has(stem(w)) && !/^(modeles?|gammes?|references?|faut|doit|annees?|selon|selection|options?|depuis|compar\w*|critere[s]?)$/.test(w)) ||
            /\b(?:oublie|notice|panne|reparer|occasion de)\b/.test(normal) ||
            q.split(/\s+/).slice(1).some(w=>/^[A-ZÀ-Þ][\p{L}\d-]*/u.test(w)) || !cleanTopic(q,name,site)) continue;
        choices.push({question:q,origin:{kind:q===found[0]?'Question publiée':'Adaptation d’un titre publié',url:page.url,title:page.title,original:found[0]},score:4+Number(/\bpour\b/.test(normal))+Number(/\b(?:de [a-z]{4,}|pour|avec|sans|moins de)\b/.test(normal))});
      }
      // Product headings also identify an intent. Keep the published words and distinguish the generated question.
      for (const part of heading.split(/\s+[|–—-]\s+|\|/u)) {
        const phrase=part.match(/^(?:guide d['’]achat\s*(?:des?|du|pour les|pour|[:])?\s+|comparatif des?\s+)([\p{L}][\p{L}\s’'-]{3,90})/iu)?.[1] ||
          (brandMatches(name,part).length && /\b(?:guide|choisir|comparatif)\b/i.test(heading) ? part.match(/^(.{4,70}?)\s*:\s*/u)?.[1] : '');
        if (!phrase) continue;
        const noun=withoutBrand(phrase).replace(/^(?:guide (?:des|du|de la|de l[’']|de)|meilleur(?:e)?s?)\s*/iu,'').replace(/^(?:les|des|du|un|une|le|la)\s+/iu,'').replace(/\s+(?:en 20\d\d|pour tous les|dans ce guide).*$/iu,'').trim();
        const sentenceCase=pages.some(p=>(p.snippet || '').includes(noun.toLocaleLowerCase('fr')));
        const pluralCategory=/^meilleur(?:e)?s\s+/iu.test(phrase) && words(noun).length>=2 &&
          words(noun).every(w=>/[sx]$/.test(w) || ignored.has(w));
        if (!noun || /^(?:achat|vente|choisir|acheter)\b/iu.test(noun) || noun.split(/\s+/).length>8 || !words(noun).some(w=>w.length>=4 && !ignored.has(w)) ||
            (!sentenceCase && !pluralCategory && /[A-ZÀ-Þ][\p{L}-]+.*[A-ZÀ-Þ]/u.test(noun)) || /[0-9…|]|comment|meilleur|guide|d'achat|\btests?\b/iu.test(noun) ||
            !cleanTopic(noun,name,site)) continue;
        const join=/^[aeiouyàâéèêëîïôùûü]/iu.test(noun)?'d’':'de ';
        const q='Que me conseillez-vous pour l’achat '+join+noun.toLocaleLowerCase('fr')+' ?';
        const category=words(noun.split(/\s+(?:pour|avec|sans)\s+/iu)[0]).filter(w=>!ignored.has(w)).map(stem);
        const ownPage=pages.find(p=>{
          if (!category.length || !belongsToSite(domainOf(p.url),site)) return false;
          const titleWords=words(p.title).map(stem);
          return category.every(word=>titleWords.includes(word));
        });
        if (!ownPage && !belongsToSite(domainOf(page.url),site)) continue;
        const origin={kind:'Question construite depuis un guide',url:page.url,title:page.title,original:heading};
        if (ownPage && ownPage.url!==page.url) origin.catalogue={url:ownPage.url,title:ownPage.title};
        choices.push({question:q,origin,score:2+Number(Boolean(ownPage))});
      }
    }
    return choices.sort((a,b)=>b.score-a.score).slice(0,1);
  }
  async function brandEntitySite(name,pages) {
    const api=async args=>{
      const res=await fetch('https://www.wikidata.org/w/api.php?'+new URLSearchParams({...args,origin:'*',format:'json'}),
        {credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(7000)});
      if (!res.ok) throw Error('source');
      return res.json();
    };
    const search=await api({action:'wbsearchentities',language:'fr',uselang:'fr',search:name,limit:'12'});
    const candidates=(search.search || []).filter(r=>/^Q\d+$/.test(r.id) &&
      [r.label,r.match?.text].some(v=>fold(v).replace(/\s*\(.*?\)$/,'')===fold(name)) &&
      /\b(?:marque|societe|entreprise|fabricant|manufacture|compagnie|equipementier|manufacturier|groupe|constructeur|horlogerie|manufacturer|company|brand|corporation)\b/.test(fold(r.description)));
    if (!candidates.length) return;
    const packet=await api({action:'wbgetentities',ids:candidates.map(r=>r.id).join('|'),props:'claims'});
    const options=candidates.flatMap(r=>{
      const claims=packet.entities?.[r.id]?.claims?.P856 || [];
      return claims.filter(c=>c.rank!=='deprecated' && c.mainsnak.snaktype==='value').map(c=>({domain:domainOf(c.mainsnak.datavalue.value),entity:r.id})).filter(c=>c.domain);
    });
    const corroborated=options.filter(c=>pages.some(p=>belongsToSite(domainOf(p.url),c.domain)));
    const matches=corroborated.length?corroborated:options;
    if (new Set(matches.map(c=>c.domain)).size===1) return matches[0];
    if (new Set(matches.map(c=>c.entity)).size!==1) return null;
    const market=matches.filter(c=>c.domain.endsWith('.fr'));
    const global=matches.filter(c=>c.domain.endsWith('.com') && namedDomain(name,c.domain));
    const selected=market.length?market:global;
    return new Set(selected.map(c=>c.domain)).size===1?selected[0]:null;
  }
  return {topics,collect,variants,cleanTopic,shortlist,documentedOffer,narrow,guideQuestions,brandEntitySite};
})();
