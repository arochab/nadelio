'use strict';

// A reading compares one search result list and one answer to exactly the same wording.
function comparisonPlan(reading, brandName, domain, confirmed, language) {
  const local = (fr,en) => language === 'en' ? en : fr;
  const rows = reading.google?.rows || [];
  const answer = reading.ai?.answer || '';
  const pages = reading.ai?.pages || [];
  const owns = host => belongsToSite(host,domain);
  const hit = rows.find(row=>owns(row.domain));
  const engine=reading.engine || 'Tavily';
  const owned = pages.filter(page=>owns(domainOf(page.url)));
  const echoes = pages.find(page=>!owns(domainOf(page.url)) && rows.some(row=>row.domain===domainOf(page.url)));
  const firstExternal = rows.find(row=>row.domain && !owns(row.domain) && row.url);
  const comparison = echoes || firstExternal;
  const ownGuide = reading.origin?.official && owns(domainOf(reading.origin.url)) ? {url:reading.origin.url,title:reading.origin.original} : null;
  const mentioned = Boolean(answer && brandMatches(brandName,answer).length);
  const target = owned.length && !mentioned ? owned[0] : hit?.url ? hit : ownGuide || owned[0];
  const sentences=typeof Intl.Segmenter==='function' ?
    Array.from(new Intl.Segmenter(language,{granularity:'sentence'}).segment(answer),s=>s.segment.trim()) : answer.split(/\n+/);
  const namedSource = pages.find(page=>{
    const host=domainOf(page.url);
    const stem=host.match(/(?:^|\.)([a-z][a-z-]{3,})\.(?:co\.uk|com\.au|[a-z]{2,6})$/i)?.[1];
    return stem && !owns(host) && brandMatches(stem,answer).length;
  });
  const stem=namedSource && domainOf(namedSource.url).match(/(?:^|\.)([a-z][a-z-]{3,})\.(?:co\.uk|com\.au|[a-z]{2,6})$/i)?.[1];
  const passage=(stem && sentences.find(s=>brandMatches(stem,s).length)) ||
    sentences.find(s=>s.length>=45 && /terrain|poids|support|compatib|batter|dur[ée]e|choix|dimension|usage|condition|budget|before|consider/i.test(s)) ||
    sentences.find(s=>s.length>=36);
  const named = Boolean(brandMatches(brandName,reading.question).length);
  const commercial = /choisir|compar(?:er|atif)|alternativ|acheter|meilleur|quel(?:le)?s?\s+(?:offre|modèle|outil)|which|best|compar(?:e|ison)|buy|choos/i.test(reading.question);
  const facts = answer && pages.length && domain ? local(
    `Liens vers ${domain} parmi les pages renvoyées : ${owned.length} sur ${pages.length}.`,
    `${owned.length} of the ${pages.length} pages returned with the answer belong to ${domain}.`) : '';
  let title, action, check;
  const repeat = local('Rejouez les mêmes mots, en gardant le pays et l’appareil. Comparez le rang du site, le nom dans le texte et les liens vers le site.',
    'Repeat the same wording, country and device. Check the site rank, the name in the text and links to the site.');
  if (!rows.length || !answer || !domain || (!hit && rows.some(row=>!row.domain))) {
    title=local('Compléter le relevé','Complete this reading');
    action=!domain ? local('Indiquez le domaine officiel dans les sources pour calculer son rang sur la liste reçue.','Choose the official website in Sources to match it against the returned list.') :
      !rows.length ? local('Relevez à nouveau Google sur cette question. La réponse IA reste consultable si elle a été reçue.','Run Google again for this question. Any AI answer received is still available.') :
      !answer ? local('Rejouez cette question pour obtenir le texte de Tavily avant de décider quoi modifier.','Repeat this question to obtain Tavily’s text before deciding what to edit.') :
      local('Vérifiez les destinations Google non identifiées avant de conclure que le site est absent.','Check the unidentified Google destinations before concluding the site is missing.');
    check=local('Gardez la question et le domaine identiques au prochain essai.','Keep the same question and domain on the next attempt.');
    if (rows.length && !answer && domain && !rows.some(row=>!row.domain)) {
      action=hit?.url && target?.url ? local('La page classée ci-dessous peut déjà être vérifiée dans Search Console. Rejouez la question pour obtenir le texte IA avant de modifier cette page.',
        'Check the ranked page below in Search Console now. Repeat the question to get an AI answer before editing the page.') :
        local(`Dans la propriété ${domain} de Search Console, filtrez sur cette recherche pour identifier la page qui reçoit des impressions. Rejouez ensuite la question pour compléter la partie IA.`,
        `In the ${domain} Search Console property, filter by this query to identify the page that gets impressions. Repeat the question to complete the AI reading.`);
    }
  } else if (named && !commercial && reading.origin?.author && target?.url) {
    title=local('Vérifier le conseil donné à cet utilisateur','Check the advice given to this user');
    const linked=owned.length ? local(`La réponse renvoie vers ${domain} (${owned.length} lien${owned.length>1?'s':''} sur ${pages.length}).`,
      `The answer links to ${domain} (${owned.length} of ${pages.length} links).`) :
      pages.length ? local(`Aucun des ${pages.length} liens ne renvoie vers ${domain}.`,`None of the ${pages.length} links point to ${domain}.`) : '';
    action=[linked,local('Ouvrez votre page et suivez le conseil de l’IA comme le ferait ce lecteur. Si une étape manque ou a changé, corrigez-la dans le guide et indiquez la version concernée.',
      'Open your page and follow the AI’s advice as this reader would. If a step has changed or is missing, update the guide and state the version it covers.')].filter(Boolean).join(' ');
    check=local('La personne nomme déjà la marque. Ce test porte sur l’aide qu’elle reçoit après avoir identifié le produit.', 'The reader already names the brand. This checks the guidance they receive after identifying the product.');
  } else if (named) {
    title=local('Tester si la marque ressort spontanément','Test whether the brand appears unprompted');
    action=local(`La recherche contient déjà « ${brandName} ». Essayez les mots d’un client qui connaît son besoin mais hésite encore entre plusieurs marques.`,
      `The search already names ${brandName}. Try the words of a customer who knows what they need but hasn’t chosen a brand yet.`);
    check=local('Gardez les deux relevés. Une mention sur la question sans marque révèle une autre occasion d’être découvert.','Save both readings. A mention on the unbranded question shows another way customers can find you.');
  } else if (owned.length && !mentioned) {
    title=local('Un lien vers votre site, sans mention de la marque','Your site is linked. Your name is missing from the answer.');
    action=local(`Sur la page de ${domain} donnée en source, le lecteur peut-il passer du conseil à un produit ou service précis ? Mesurez les clics vers cette offre avant de réécrire la page.`,
      `Open the ${domain} page returned by ${engine}. Check whether the advice names its author and points readers to a specific product or service.`);
    check=local('Suivez séparément la présence du lien et celle du nom dans le texte. Dans vos statistiques, regardez aussi où vont les lecteurs arrivés sur cette page.',
      'Track the link and the name in the answer separately. In analytics, check where visitors go after landing on this page.');
  } else if (!hit) {
    title=mentioned ? local('Retrouver la page qui répond déjà à cette demande','Find the page that meets this need') : local('Vérifier la page qui devrait ressortir','Check the page that should rank');
    action=local(target ? 'Dans Google Search Console, inspectez la page ci-dessous et filtrez ses impressions sur cette question. Comparez ensuite sa réponse à celle du site visible sur Google.' :
      'Identifiez sur votre site la page qui répond à cette question. Dans Google Search Console, vérifiez son indexation et ses impressions sur ces mots avant de la réécrire.',
      target ? 'Inspect the page below in Google Search Console and filter its impressions by this query. Compare its answer with the site visible on Google.' :
      'Find the page on your site that answers this question. Check indexing and query impressions in Google Search Console before editing it.');
    check=repeat;
  } else if (!mentioned) {
    title=local('Comprendre ce que l’IA retient','See what the AI picks up');
    action=local('Votre page ressort sur Google. Ouvrez la réponse IA, relevez un critère de choix qu’elle avance et vérifiez si votre page apporte une preuve concrète sur ce point.',
      'Your page ranks on Google. Read the AI answer, pick one buying criterion it uses and check whether your ranked page provides specific evidence for it.');
    check=repeat;
  } else if (!owned.length && pages.length) {
    title=local('Donner une source directe au lecteur','Give readers a first-party source');
    action=local('La réponse IA nomme la marque. Comparez les affirmations de la réponse avec votre page classée. Rendez les caractéristiques vérifiables et datées sur cette page.',
      'The AI answer names the brand. Check the claims in the answer against your ranked page. Give readers dated, verifiable specifications on that page.');
    check=repeat;
  } else {
    title=local('Vérifier si cette visibilité apporte des visites','Check whether this visibility brings visits');
    action=local('Dans Search Console, regardez les clics de cette question vers votre page. Dans vos statistiques, vérifiez les demandes ou achats sur cette page avant de produire un autre guide.',
      'Check clicks from this query to your page in Search Console. Look for enquiries or purchases on that page in analytics before creating another guide.');
    check=repeat;
  }
  const ad = commercial && !named && rows.length && answer ? local(
    'Si vous testez une annonce, reprenez le besoin exprimé dans la question et dirigez-la vers la page qui y répond. Fixez à l’avance un coût maximal par vente ou contact qualifié. Mesurez les conversions après clic séparément des conversions après affichage.',
    'For an ad test, use the need expressed in this question and send visitors to the page addressing it. Set an affordable cost per sale or qualified lead in advance. Separate click-through and view-through conversions.') :
    local('Ce relevé seul ne justifie pas une campagne. Commencez par une question de choix ou d’achat et choisissez la conversion que vous souhaitez mesurer.',
      'This reading alone does not establish an ad opportunity. Start with a buying question and choose a conversion to measure.');
  const caution=!confirmed && domain ? local('Domaine proposé à vérifier : ','Check the suggested domain: ')+domain+'.' : '';
  return {title,action,check,facts,target,comparison,echo:Boolean(echoes),ad,caution,engine,passage,namedSource,seo:!!rows.length && (!named || !answer) && (!hit || mentioned || !answer),named};
}
