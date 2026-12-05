'use strict';

async function runPurchaseStudy() {
  const panel=el('purchase-study'), status=el('purchase-status'), list=el('purchase-readings'), action=el('purchase-action');
  document.querySelector('.report-head').hidden=true;
  panel.hidden=false;
  el('purchase-title').textContent=brand;
  document.querySelector('.skip').href='#purchase-title';
  const date=new Date().toISOString();
  const report={brand,started:date,site:'',discovery:[],readings:[],consumerAssistants:{ChatGPT:'not_measured',Gemini:'not_measured'},state:'loading'};
  const create=(tag,text)=>{const node=document.createElement(tag);node.textContent=text;return node;};
  const link=(row,label)=>sourceLink({url:row.url,title:label || row.title});
  function addLinks(parent,items) {
    const ul=document.createElement('ol');
    for (const item of items) {
      const li=document.createElement('li');
      if (item.position) li.value=item.position;
      li.append(item.url?link(item):document.createTextNode(item.title)); ul.append(li);
    }
    parent.append(ul);
  }
  function finish(state,message) {
    report.state=panel.dataset.state=state;
    report.finished=new Date().toISOString();
    status.textContent=message;
    el('purchase-export').hidden=false;
  }
  el('purchase-export').addEventListener('click',()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='nadelio-questions-achat.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  });
  const errors=new Set();
  const noteError=(service,err)=>{if(err?.message==='quota') errors.add(service);return err?.message==='quota'?'quota':'indisponible';};
  const google=q=>searchGoogle(q,'fr','fr',AbortSignal.timeout(70000));
  const engineLabel=row=>row.engine==='horde'?'Llama 3.2 · AI Horde':row.engine==='tavily'?'Tavily':'IA indépendante';
  const paired=(s,row)=>Boolean(s.total && s.text && row.horde?.finish!=='length');
  function startReading(row) {
    const article=create('article','');
    const metrics=create('div','');
    metrics.className='purchase-metrics';
    article.append(create('small',row.form),create('h3',row.question),metrics);
    list.append(article);

    function slot(id) {
      const section=create('div','');
      section.dataset.engine=id;
      metrics.append(section);
      return section;
    }
    const googleSlot=slot('google'), tavilySlot=slot('tavily'), llamaSlot=slot('horde'), overviewSlot=slot('overview');
    function entry(target,label,value,inspect,context) {
      const line=create(inspect?'summary':'div','');
      line.className='engine-line';
      const provider=create('span',label);
      if (context) provider.append(create('small',context));
      line.append(provider,create('strong',value));
      if (!inspect) {target.replaceChildren(line);return;}
      line.append(create('span',inspect));line.lastChild.className='sr-only';
      const details=create('details','');
      details.append(line);
      target.replaceChildren(details);
      return details;
    }
    function answer(target,label,packet,options={}) {
      const text=packet?.answer || '', pages=packet?.pages || [];
      if (!text && !pages.length) {
        entry(target,label,options.error==='quota'?'Quota gratuit atteint':'Aucune réponse reçue');
        return;
      }
      const signals=querySignals(row,brand,site,target.dataset.engine);
      const verdict=text?'Marque '+mentionText(signals).toLowerCase():'Pages seules';
      const context=target===llamaSlot?'Sans recherche web':pages.length?(pages.length===1?'1 page':pages.length+' pages'):'Sources non fournies';
      const details=entry(target,label,options.truncated?'Réponse interrompue':verdict,'Lire la réponse et les sources',context);
      if (text) details.append(create('blockquote',text));
      if (pages.length) {
        details.append(create('h4',options.sourceTitle+' ('+pages.length+')'));
        addLinks(details,pages);
      } else {
        details.append(create('p',target===llamaSlot?'Llama répond sans recherche web.':'Aucune page source reçue.'));
      }
      if (target===llamaSlot && packet?.model) details.append(create('small',packet.model+' / AI Horde'));
      if (target===tavilySlot && text) {
        const replay=create('a','Rejouer ces mots');
        replay.href='/analyse.html?lang=fr&mode=achat&moteur=tavily#'+new URLSearchParams({marque:brand,site,question:row.question});
        details.append(replay);
      }
      if (options.truncated) details.append(create('p','Le modèle a interrompu sa réponse. Ce texte est exclu du bilan.'));
      if (text) {
        const passage=text.length>380 && signals.bodyMatches.length ? sourcePassage(signals) : '';
        const visibleText=passage || text;
        const excerpt=visibleText.length>380 ? visibleText.slice(0,365).replace(/\s+\S*$/u,'')+'…' : visibleText;
        const preview=create('p',excerpt);
        preview.className='engine-excerpt';
        target.append(preview);
      }
    }
    entry(googleSlot,'Google France','Recherche en cours…');
    entry(tavilySlot,'Tavily','Recherche en cours…');
    return {
      googleReady() {
        const s=querySignals(row,brand,site,'tavily');
        if (s.total) {
          const rank=s.hit?signalRank(s):s.unknown?'Rang incertain':'Absent des '+s.total+' résultats';
          const details=entry(googleSlot,'Google France',rank,'Voir les pages classées',site);
          details.append(create('h4',site+' dans les résultats naturels'));
          if (s.unknown) details.append(create('p','Le domaine de '+s.unknown+' résultat(s) reste inconnu.'));
          addLinks(details,row.google.rows);
          const otherSites=new Map();
          for (const result of row.google.rows) {
            const domain=namedDomain(brand,result.domain);
            if (domain && !belongsToSite(result.domain,site) && !otherSites.has(domain)) otherSites.set(domain,{...result,domain});
          }
          row.otherNamedDomains=[...otherSites.values()];
          for (const result of row.otherNamedDomains) {
            const note=create('p','Autre domaine au nom de la marque : ');
            note.className='regional-rank';
            note.append(link(result,result.domain+' au rang '+result.position));
            googleSlot.append(note);
          }
        } else entry(googleSlot,'Google France',row.googleError==='quota'?'Quota gratuit atteint':'Résultats indisponibles');
        if (row.google?.overview?.answer) answer(overviewSlot,'Aperçu IA de Google',row.google.overview,{sourceTitle:'Sources de l’aperçu'});
      },
      tavilyReady() {
        answer(tavilySlot,'Tavily',row.ai,{error:row.aiError,sourceTitle:'Pages renvoyées par Tavily'});
      },
      llamaPending() {entry(llamaSlot,'Llama 3.2','Réponse en cours…');},
      llamaReady() {answer(llamaSlot,'Llama 3.2',row.horde,{error:row.hordeError,truncated:row.horde?.finish==='length'});}
    };
  }
  try {
    status.textContent='Recherche du site et de son offre…';
    const guideQuery=brand+' comment choisir guide achat France';
    const [documented,guides]=await Promise.all([buyingStudy.documentedOffer(brand).catch(()=>null),findGuidePages(guideQuery).catch(()=>[])]);
    if (guides.length) report.discovery.push({service:'DuckDuckGo',query:guideQuery,pages:guides.map(({url,title})=>({url,title}))});
    if (documented) {
      site=documented.site;
      report.discovery.push({service:'Wikidata',entity:documented.item,site,source:'https://www.wikidata.org/wiki/'+documented.item+'#P856'});
    } else {
      const entity=await buyingStudy.brandEntitySite(brand,guides).catch(()=>null);
      if (entity) {site=entity.domain;report.discovery.push({service:'Wikidata',entity:entity.entity,site,source:'https://www.wikidata.org/wiki/'+entity.entity+'#P856'});}
      else site=suggestedDomain(brand,guides,'fr') || '';
      if (!site && guides.length) {
        const lookup=brand+' France site officiel';
        try {const found=await findGuidePages(lookup);site=suggestedDomain(brand,found,'fr') || '';report.discovery.push({service:'DuckDuckGo',query:lookup,pages:found.map(({url,title})=>({url,title}))});} catch(e) {report.discovery.push({service:'DuckDuckGo',query:lookup,error:noteError('DuckDuckGo',e)});}
      }
      if (!site) await identifySite(revision);
    }
    if (identifyError==='quota') errors.add('Tavily');
    let catalogue={answer:'',pages:[]};
    if (!site && !errors.has('Tavily')) {
      const lookup=brand+' France site officiel catalogue boutique produits et services';
      const options={max_results:7};
      if (suggestedHosts.length) options.include_domains=suggestedHosts;
      try {
        catalogue=await searchTavily(lookup,options);
        const official=catalogue.pages.filter(p=>brandMatches(brand,p.title).length && namedDomain(brand,domainOf(p.url)));
        site=suggestedHosts.find(host=>official.some(p=>belongsToSite(domainOf(p.url),host))) || suggestedDomain(brand,official,'fr') || '';
        report.discovery.push({service:'Tavily',query:lookup,domains:suggestedHosts,pages:official.map(({title,url})=>({title,url}))});
      } catch(e) {report.discovery.push({service:'Tavily',query:lookup,error:noteError('Tavily',e)});}
    }
    if (!site) {
      const lookup=brand+' France site officiel catalogue';
      try {
        const found=await google(lookup);
        const pages=found.rows.filter(p=>p.url && brandMatches(brand,p.title).length && namedDomain(brand,p.domain));
        site=suggestedDomain(brand,pages,'fr') || '';
        sitePages=sitePages.concat(pages);
        report.discovery.push({service:'Google',query:lookup,pages:pages.map(({title,url})=>({title,url}))});
      } catch(e) {report.discovery.push({service:'Google',query:lookup,error:noteError('Google',e)});}
    }
    report.site=site;
    if (!site) {finish('empty','Le site officiel n’a pas pu être identifié. Impossible d’attribuer un rang à cette marque.');return;}
    const source=el('purchase-source');
    let topic,candidates=buyingStudy.guideQuestions(guides,brand,site);
    if (candidates.length) {
      topic={kind:'guide',seed:candidates[0].question,evidence:candidates[0].origin};
      report.topic={words:topic.seed,page:{url:topic.evidence.url,title:topic.evidence.title}};
    } else {
      const categoryQuery='Quels types de produits ou de services propose '+brand+' en France ? Reprenez en français les noms de catégories utilisés dans son catalogue.';
      if (!documented?.topic && !errors.has('Tavily') && !catalogue.pages.some(p=>belongsToSite(domainOf(p.url),site))) {
        try {catalogue=await searchTavily(categoryQuery,{include_domains:[site],max_results:6});}
        catch(e) {report.catalogueError=noteError('Tavily',e);}
      }
      const pages=[...new Map([...catalogue.pages,...sitePages].map(p=>[p.url,p])).values()];
      topic=documented?.topic || buyingStudy.topics(pages,catalogue.answer,brand,site);
      let catalogueQuestions=[];
      if (topic?.kind==='wikidata' && topic.keys.length===1) {
        const lookup=brand+' '+topic.seed+' comment choisir en France';
        let context=[];
        try {
          const found=await google(lookup);
          context=found.rows.filter(p=>p.url);
          const url='https://www.google.fr/search?'+new URLSearchParams({q:lookup,hl:'fr',gl:'fr'});
          topic=buyingStudy.narrow(topic,context,brand,site);
          catalogueQuestions=buyingStudy.collect({query:lookup,url,related:found.related,pages:context},topic,brand,site);
          report.discovery.push({service:'Google',query:lookup,related:found.related,pages:context.map(({title,url})=>({title,url})),count:catalogueQuestions.length});
        } catch(e) {report.discovery.push({service:'Google',query:lookup,error:noteError('Google',e)});}
        if (topic.kind==='wikidata' && !topic.anchors) topic=buyingStudy.narrow(topic,context,brand,site);
      }
      if (!topic && !errors.has('Google')) {
        const lookup='site:'+site+' (inurl:collections OR inurl:produits OR inurl:products OR inurl:services OR inurl:solutions OR inurl:catalogue) -inurl:/en/';
        try {
          const result=await google(lookup);
          const french=result.rows.filter(p=>p.url && belongsToSite(p.domain,site));
          topic=buyingStudy.topics(french,'',brand,site);
          report.discovery.push({service:'Google',query:lookup,pages:french.map(({title,url})=>({title,url}))});
        } catch(e) {report.discovery.push({service:'Google',query:lookup,error:noteError('Google',e)});}
      }
      if (!topic) {finish('empty','Le site identifié est '+site+'. Les pages reçues ne permettent pas de choisir une catégorie à tester.');return;}
      report.topic={words:topic.seed,page:{url:topic.evidence.url,title:topic.evidence.title}};
      source.append(create('p',topic.kind==='wikidata'?'Produit associé à '+brand+' sur Wikidata : '+topic.evidence.title+'. ':'Mots repérés sur '+site+' : '+topic.seed+'. '));
      source.lastChild.append(link(topic.evidence,topic.kind==='wikidata'?'Voir le produit documenté':'Voir la page du catalogue'));
      if (topic.anchors) source.append(create('p','Mots utilisés pour chercher une question dans cette catégorie : '+topic.seed+'. Les recherches et leurs sources figurent dans l’export.'));
      const queryText=topic.seed+' comment choisir guide d’achat';
      status.textContent='Recherche de questions publiées sur cette catégorie…';
      candidates=[];
      try {
        if (errors.has('Google')) throw Error('quota');
        const results=await google(queryText);
        const url='https://www.google.fr/search?'+new URLSearchParams({q:queryText,hl:'fr',gl:'fr'});
        candidates=buyingStudy.collect({query:queryText,url,related:results.related,pages:results.rows},topic,brand,site);
        report.discovery.push({service:'Google',query:queryText,observed:results.time,related:results.related,pages:results.rows.map(({title,url})=>({title,url})),count:candidates.length});
      } catch(e) {report.discovery.push({service:'Google',query:queryText,error:noteError('Google',e)});}
      if (!candidates.length) candidates=catalogueQuestions;
      if (!candidates.length && !errors.has('Tavily')) {
        const search='En France, '+topic.seed+' : quels critères comparer avant achat ? guides de choix, questions et discussions en français';
        try {
          const results=await searchTavily(search,{include_answer:false,max_results:8});
          candidates=buyingStudy.collect(results,topic,brand,site);
          report.discovery.push({service:'Tavily',query:search,pages:results.pages.map(({title,url})=>({title,url})),count:candidates.length});
        } catch(e) {report.discovery.push({service:'Tavily',query:search,error:noteError('Tavily',e)});}
      }
      if (!candidates.length) {
        finish('empty','Aucune question d’achat en français vérifiable dans les résultats reçus pour « '+topic.seed+' ». Aucun classement calculé.');
        return;
      }
    }
    const intents=buyingStudy.shortlist(candidates);
    report.originals=intents.map(item=>({question:item.question,...item.origin}));
    const tests=[];
    for (const [index,item] of intents.entries()) {
      source.append(create('p','Question '+(index+1)+' · '+item.question+' · '+item.origin.kind+' · '));
      source.lastChild.append(link(item.origin,'Voir la source'));
      if (item.origin.catalogue) source.lastChild.append(document.createTextNode(' / '),link(item.origin.catalogue,'Voir la catégorie sur le site de la marque'));
      const forms=buyingStudy.variants(item.question);
      if (new Set(forms).size!==2 || !forms.every(q=>buyingStudy.cleanTopic(q,brand,site))) throw Error('neutrality');
      tests.push(...forms.map((question,i)=>({question,intent:index+1,form:(i?'Reformulation':item.origin.kind)+' · '+(index+1)})));
    }
    const signals=[];
    for (const [i,test] of tests.entries()) {
      const q=test.question;
      status.textContent='Formulation '+(i+1)+' sur '+tests.length+' · Google et réponse IA…';
      const row={...test,observed:new Date().toISOString()};
      const view=startReading(row);
      async function receive(name,key,get) {
        if (errors.has(name)) {row[key+'Error']='quota';return;}
        try {row[key]=await get(q);}
        catch(e) {row[key+'Error']=noteError(name,e);}
      }
      async function independent() {
        await receive('Tavily','ai',searchTavily);
        view.tavilyReady();
        if (!row.ai?.answer) {
          view.llamaPending();
          await receive('AI Horde','horde',q=>askHorde(q,brand,site));
          view.llamaReady();
        }
      }
      await Promise.all([
        receive('Google','google',q=>searchGoogle(q,'fr','fr',AbortSignal.timeout(70000),true)).then(view.googleReady),
        independent()
      ]);
      row.engine=row.ai?.answer?'tavily':row.horde?.answer?'horde':'none';
      report.readings.push(row);
      signals.push(querySignals(row,brand,site,row.engine));
      if (errors.has('Google') && errors.has('Tavily') && errors.has('AI Horde')) break;
    }
    const complete=signals.filter((s,i)=>paired(s,report.readings[i])).length;
    const gap=signals.findIndex((s,i)=>paired(s,report.readings[i]) && !s.hit && !s.unknown && signals.some((peer,j)=>peer.hit?.url && report.readings[j].intent===report.readings[i].intent));
    const idx=gap>=0?gap:signals.findIndex((s,i)=>paired(s,report.readings[i]) && (!s.hit || !s.bodyMatches.length));
    const chosenIndex=idx>=0?idx:Math.max(0,signals.findIndex((s,i)=>paired(s,report.readings[i])));
    const row=report.readings[chosenIndex], s=signals[chosenIndex];
    const peerIndex=report.readings.findIndex((r,i)=>i!==chosenIndex && r.intent===row.intent);
    const peer=signals[peerIndex];
    const engine=engineLabel(row);
    const plan=comparisonPlan({...row,ai:row.engine==='horde'?row.horde:row.ai,engine},brand,site,false,'fr');
    const rival=row.google?.rows.find(r=>r.url && r.domain && !belongsToSite(r.domain,site));
    if (paired(s,row) && !s.hit && !s.unknown && !s.links.length && rival) {
      plan.title='Comparer votre offre à la page déjà visible';
      plan.target=!belongsToSite(domainOf(topic.evidence.url),site)?{url:'https://'+site,title:site}:topic.evidence;
      plan.comparison=rival;
      plan.action='Ouvrez « '+rival.title+' », au rang '+rival.position+' sur Google. Quel critère aide le lecteur à choisir ? Vérifiez si votre catalogue donne ce renseignement pour un produit précis. Si la réponse manque, ajoutez-la sur la fiche concernée et liez-la depuis le catalogue.';
      if (s.bodyMatches.length && s.sources.length) {
        plan.title='Relier la recommandation à une page trouvable';
        plan.passage=sourcePassage(s);
        plan.action=engine+' nomme '+brand+' dans le passage ci-dessous. Ouvrez la fiche de votre offre qui répond à ce besoin. Vérifiez le conseil sur cette fiche, puis comparez son titre et les critères qu’elle explique avec « '+rival.title+' », au rang '+rival.position+' sur Google.';
      }
    }
    if (s.hit?.url && s.bodyMatches.length && s.sharedPages.length && s.sharedPages.some(p=>comparablePage(p.url)===comparablePage(s.hit.url))) {
      plan.title='Mesurer ce que rapporte cette page';
      plan.action='« '+s.hit.title+' » ressort sur Google et figure dans les sources de la réponse IA. Dans Search Console, regardez quelles recherches envoient des visiteurs sur cette page. Mesurez ensuite combien poursuivent vers une offre ou une prise de contact avant de créer un autre guide.';
    }
    const unsupported=paired(s,row) && !s.sources.length;
    if (unsupported) {
      plan.passage='';
      if (s.hit?.url) {
        plan.title='Vérifier la page classée sur Google';
        plan.target=s.hit;
        plan.action='« '+s.hit.title+' » apparaît au rang '+s.hit.position+'. Vérifiez si cette page répond à « '+row.question+' ». Dans Search Console, filtrez sur cette page pour voir quelles recherches lui apportent déjà des visites.';
      } else if (s.unknown) {
        plan.title='Vérifier les domaines manquants';
        plan.action='Ouvrez les résultats Google de cette question. Certains domaines manquent au relevé. Vérifiez le site des pages concernées avant de conclure sur votre position.';
        plan.comparison=null;
      }
    }
    if (paired(s,row) && !s.hit && !s.unknown && peer?.hit?.url) {
      plan.title='Vérifier la page qui ressort déjà';
      plan.target=peer.hit;
      plan.action='« '+peer.hit.title+' » ressort au rang '+peer.hit.position+' pour « '+report.readings[peerIndex].question+' ». Son site est absent des '+s.total+' résultats reçus avec les autres mots. Dans Search Console, filtrez sur cette page et comparez ses impressions sur les deux expressions.';
    }
    if (!complete) {plan.title='Compléter la comparaison';plan.action=s.total?'Relancez la recherche pour obtenir une réponse complète d’un moteur indépendant.':'Relancez la recherche pour obtenir le rang du site sur Google France.';plan.target=null;plan.comparison=null;plan.passage='';}
    const alternate=row.otherNamedDomains?.[0];
    if (paired(s,row) && !s.hit && alternate) {
      plan.title='Confirmer le site à suivre en France';
      plan.target={url:'https://'+site,title:site};
      plan.comparison=alternate;
      plan.passage='';
      plan.action='Le relevé suit '+site+'. '+alternate.domain+' apparaît au rang '+alternate.position+' pour la même question. Si ce site est le vôtre, ouvrez la page classée et regardez dans Search Console quelles recherches lui apportent des clics.';
    }
    const evidenceNote=unsupported?'Cette réponse IA est fournie sans source. L’action proposée s’appuie sur les résultats Google.':'';
    report.action={question:row.question,title:plan.title,action:plan.action,passage:plan.passage,target:plan.target,comparison:plan.comparison,check:plan.check,evidenceNote};
    action.hidden=false;
    const counts=['tavily','horde'].map(id=>{
      const group=signals.filter((s,i)=>s.text && report.readings[i].engine===id && report.readings[i].horde?.finish!=='length');
      if (!group.length) return '';
      const name=id==='tavily'?'Tavily':'Llama', mentions=group.filter(s=>s.bodyMatches.length).length;
      if (group.length===1) return name+(mentions?' cite ':' ne cite pas ')+brand+' dans sa réponse.';
      return name+' cite '+brand+' dans '+mentions+' réponses sur '+group.length+'.';
    }).filter(Boolean);
    const conclusion=counts.join(' ') || (signals.some(v=>v.text)?'Seul un texte incomplet a été reçu.':'Aucune réponse IA indépendante reçue.');
    action.append(create('h2',complete ? 'Que faire ensuite ?' : 'Relevé à compléter'),create('p',conclusion),
      create('h3',plan.title),create('p',plan.action));
    if (complete) {
      if (evidenceNote) action.append(create('p',evidenceNote));
      if (plan.passage) action.append(create('blockquote',plan.passage));
      action.append(create('p','Question à examiner : '+row.question));
      if (peerIndex>=0 && paired(signals[peerIndex],report.readings[peerIndex]) && report.readings[peerIndex].engine===row.engine) {
        action.append(create('p','Pour l’autre formulation, '+site+' est '+(peer.hit?'au rang '+peer.hit.position:signalRank(peer).toLowerCase())+' sur '+peer.total+' résultats Google. La marque '+(peer.bodyMatches.length?'apparaît aussi':'n’apparaît pas')+' dans le texte de cette réponse.'));
      }
      if (plan.target?.url) action.append(link(plan.target,'Ouvrir la page de '+site));
      else action.append(link({url:'https://'+site},'Ouvrir le site de '+brand));
      if (plan.comparison?.url) action.append(link(plan.comparison,(plan.comparison===alternate?'Ouvrir ':'Comparer avec ')+domainOf(plan.comparison.url)));
      if (s.text && !unsupported) action.append(create('p','Après la vérification, rejouez les mêmes formulations et comparez séparément les rangs et les mentions.'));
    }
    finish(complete===tests.length?'complete':'partial',complete+' / '+tests.length+' formulations avec résultats Google et réponse IA indépendante · '+new Date(date).toLocaleDateString('fr-FR')+'.');
  } catch(e) {finish('partial',report.readings.length?'Recherche interrompue. Les relevés reçus restent consultables.':'La recherche n’a pas pu aboutir. Aucun résultat de visibilité établi.');}
}
