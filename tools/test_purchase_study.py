"""Exercise the brand-only French entry point with controlled provider responses."""
import argparse
import json

from playwright.sync_api import sync_playwright


def verify(base, browser_path):
    brand = "Dorémia"
    domain = "doremia.fr"
    category = "Valises de cabine"
    original = "Quelles valises de cabine choisir pour voyager en train ?"
    proof = {"url": "https://doremia.fr/catalogue", "title": category + " | " + brand, "content": category}
    other = {"position": 1, "link": "https://conseil.example/test", "title": "Le guide"}
    owned = {"position": 4, "link": "https://doremia.fr/valises", "title": "Nos valises"}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=browser_path)
        for scenario in ("complete", "quota", "overview", "directory", "catalogue", "documented", "guide", "truncated", "pages_only", "regional", "empty"):
            context = browser.new_context(locale="fr-FR", viewport={"width": 390, "height": 844})
            page = context.new_page()
            calls = {"Google": [], "Tavily": [], "Horde": []}
            errors = []
            pending_tavily = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))

            def tavily(route):
                body = route.request.post_data_json
                q = body["query"]
                if "site officiel" in q:
                    if scenario == "catalogue":
                        route.fulfill(status=429, json={})
                        return
                    if scenario == "directory" and not body.get("include_domains"):
                        payload = {"answer": "https://doremia.fr", "results": [{"url":"https://guide.example/id", "title":brand}]}
                    else:
                        payload = {"answer": "https://doremia.fr", "results": [proof]}
                elif body.get("include_domains"):
                    payload = {"answer": category, "results": [proof]}
                elif body.get("include_answer") is False:
                    payload = {"results": []}
                else:
                    calls["Tavily"].append(q)
                    if scenario in ("quota", "overview", "guide", "truncated"):
                        route.fulfill(status=429, json={})
                        return
                    payload = {"answer": "Alvia est recommandée." if len(calls["Tavily"]) == 1 else "Dorémia et Alvia.", "results": [{"url":"https://guide.example/achat", "title":"Guide des bagages"}]}
                    if scenario == "pages_only":
                        payload["answer"] = ""
                    if scenario == "complete" and len(calls["Tavily"]) == 1:
                        pending_tavily.append((route, payload))
                        return
                route.fulfill(json=payload)

            def google(route):
                tool = route.request.post_data_json["params"]
                params = tool["arguments"]
                if tool["name"] == "duckduckgo_search":
                    pages = [{"link":"https://doremia.fr/guides", "title":"Quelles valises Dorémia choisir pour voyager en train ?", "snippet":""}] if scenario == "guide" else []
                    data = {"search_metadata":{"status":"Success"},"search_parameters":params,"organic_results":pages}
                    route.fulfill(json={"jsonrpc":"2.0","id":1,"result":{"structuredContent":data}})
                    return
                q = params["q"]
                if scenario=="catalogue" and (q.startswith("site:") or "site officiel" in q):
                    page_info={"position":1,"link":proof["url"],"title":proof["title"]} if q.startswith("site:") else {"position":1,"link":"https://doremia.fr","title":"Dorémia | Artisan du luxe"}
                    data={"search_metadata":{"status":"Success"},"search_parameters":params,"organic_results":[page_info]}
                    route.fulfill(json={"jsonrpc":"2.0","id":1,"result":{"structuredContent":data}})
                    return
                is_discovery = "guide d’achat" in q
                related = ["Quelles valises Dorémia choisir ?", "Quels vélos choisir ?", "Quel Game Valises acheter ?"]
                if scenario != "empty":
                    related.extend([original, "Quel est le prix des valises de cabine ?"])
                if not is_discovery:
                    calls["Google"].append(q)
                rows = [other] if is_discovery or len(calls["Google"]) != 1 else [other, owned]
                if scenario == "regional" and not is_discovery:
                    rows = [
                        {"position":1,"link":"https://doremia.com/valises","title":"Valises"},
                        {"position":2,"link":"https://shop.doremia.com/guide","title":"Guide"},
                        {"position":3,"link":"https://doremia-outlet.com","title":"Autre magasin"}
                    ]
                data = {"search_metadata": {"status": "Success"}, "search_parameters": params, "organic_results": rows,
                        "related_questions": [{"question": v} for v in related]}
                if scenario in ("overview", "catalogue") and not is_discovery:
                    data["ai_overview"] = {"text_blocks":[{"type":"paragraph","snippet":"Alvia pour le train."}],"references":[{"link":"https://rail.example/valises","title":"Bagages à bord"}]}
                route.fulfill(json={"jsonrpc": "2.0", "id": 1, "result": {"structuredContent": data}})

            def horde(route):
                body = route.request.post_data_json
                assert [m["role"] for m in body["messages"]] == ["system", "user"]
                q = body["messages"][1]["content"]
                calls["Horde"].append(q)
                assert brand.casefold() not in json.dumps(body,ensure_ascii=False).casefold() and "doremia" not in str(body)
                if scenario in ("quota", "overview"):
                    route.fulfill(status=503, json={})
                else:
                    route.fulfill(json={"model":body["model"],"choices":[{"message":{"role":"assistant","content":"Alvia convient aux trajets en train."},"finish_reason":"length" if scenario=="truncated" else "stop"}]})
            page.route("https://oai.aihorde.net/**", horde)
            page.route("https://mcp.litescrape.com/**", google)
            page.route("https://api.tavily.com/**", tavily)
            def wikidata(route):
                if scenario!="documented":
                    route.fulfill(json={"search":[]})
                    return
                from urllib.parse import parse_qs, urlparse
                params=parse_qs(urlparse(route.request.url).query)
                prop=params.get("property", [""])[0]
                if prop:
                    value="https://doremia.fr" if prop=="P856" else {"id":"Q456"}
                    route.fulfill(json={"claims":{prop:[{"rank":"normal","mainsnak":{"snaktype":"value","datavalue":{"value":value}}}]}})
                else:
                    route.fulfill(json={"entities":{"Q456":{"labels":{"fr":{"value":category}}}}})
            page.route("https://www.wikidata.org/**", wikidata)
            page.route("https://fr.wikipedia.org/**", lambda r: r.fulfill(json={"type":"standard","title":brand,"wikibase_item":"Q123","extract":category}) if scenario=="documented" else r.fulfill(status=404,json={}))
            page.goto(base + "/?lang=fr")
            page.locator("#brand").fill(brand)
            page.locator("#continue").click()
            first = page.locator("#purchase-readings article").first
            google_result = first.locator('[data-engine="google"]')
            if scenario == "complete":
                google_result.locator("summary").wait_for()
                google_result.locator("summary").press("Enter")
                assert google_result.get_by_text("Nos valises").is_visible()
                assert "Recherche en cours" in first.locator('[data-engine="tavily"]').inner_text()
                for _ in range(50):
                    if pending_tavily:
                        break
                    page.wait_for_timeout(50)
                assert pending_tavily, "Tavily request never reached the test"
                waiting, payload = pending_tavily.pop()
                waiting.fulfill(json=payload)
            state = {"quota":"partial", "directory":"complete", "overview":"partial", "guide":"complete", "truncated":"partial", "regional":"complete", "pages_only":"complete", "catalogue":"complete", "documented":"complete"}.get(scenario, scenario)
            page.locator("#purchase-study[data-state=" + state + "]").wait_for(timeout=15000)
            with page.expect_download() as job:
                page.locator("#purchase-export").click()
            record = json.loads(job.value.path().read_text(encoding="utf-8"))
            assert record["state"] == state and record["site"] == domain, record
            assert record["consumerAssistants"]=={"ChatGPT":"not_measured","Gemini":"not_measured"}
            if scenario == "empty":
                assert not any(calls.values()) and not record["readings"]
            else:
                questions = [r["question"] for r in record["readings"]]
                assert questions == calls["Google"] and len(set(questions)) == (2 if scenario=="guide" else 4), questions
                assert all("doremia" not in q.lower() and "dorémia" not in q.lower() for q in questions)
                assert [r["intent"] for r in record["readings"]] == ([1, 1] if scenario=="guide" else [1, 1, 2, 2])
                assert record["originals"][0]["question"] == ("Quelles valises choisir pour voyager en train ?" if scenario=="guide" else original)
                if scenario=="documented":
                    assert record["topic"]["page"]["url"].endswith("Q123#P1056")
                    assert record["discovery"][0]["entity"]=="Q123"
                if scenario == "regional":
                    assert "Absent des 3 résultats" in google_result.inner_text()
                    assert google_result.get_by_text("doremia.com au rang 1").is_visible()
                    assert [p["domain"] for p in record["readings"][0]["otherNamedDomains"]] == ["doremia.com"]
                    assert record["action"]["title"] == "Confirmer le site à suivre en France"
                elif scenario == "pages_only":
                    assert calls["Tavily"] == calls["Horde"] == questions
                    assert record["action"]["passage"] == ""
                    assert "résultats Google" in record["action"]["evidenceNote"]
                    assert page.locator("#purchase-action").get_by_text(record["action"]["evidenceNote"]).is_visible()
                    links = first.locator('[data-engine="tavily"]')
                    links.locator("summary").press("Enter")
                    assert "Pages seules" in links.inner_text()
                    assert links.get_by_role("link", name="Guide des bagages").is_visible()
                    assert links.locator("blockquote").count() == 0
                    llama = first.locator('[data-engine="horde"]')
                    llama.locator("summary").press("Enter")
                    assert llama.locator("blockquote").text_content() == record["readings"][0]["horde"]["answer"]
                    assert llama.locator("a").count() == 0
                elif scenario in ("quota", "overview", "catalogue", "guide", "truncated"):
                    assert calls["Tavily"] == ([] if scenario=="catalogue" else questions[:1]) and all(r["aiError"] == "quota" for r in record["readings"])
                    assert calls["Horde"]==questions
                    n=len(questions)
                    none=scenario in ("quota","overview")
                    assert f"{0 if none or scenario=='truncated' else n} / {n}" in page.locator("#purchase-status").inner_text()
                    assert all(r["engine"]==("none" if none else "horde") for r in record["readings"])
                    if scenario=="guide":
                        assert "Dorémia" in record["originals"][0]["title"]
                        assert "Adaptation" in record["originals"][0]["kind"]
                        assert record["readings"][0]["horde"]["answer"]=="Alvia convient aux trajets en train."
                    if scenario=="overview":
                        overview = first.locator('[data-engine="overview"]')
                        overview.locator("summary").press("Enter")
                        assert overview.locator("blockquote").inner_text() == record["readings"][0]["google"]["overview"]["answer"]
                        assert overview.get_by_role("link", name="Bagages à bord").is_visible()
                        assert not first.locator('[data-engine="horde"] summary').count()
                    if not none:
                        llama = first.locator('[data-engine="horde"]')
                        llama.locator("summary").press("Enter")
                        assert llama.locator("blockquote").inner_text() == record["readings"][0]["horde"]["answer"]
                        assert llama.get_by_text("Llama répond sans recherche web.").is_visible()
                        assert llama.locator("a").count() == 0
                else:
                    assert not calls["Horde"]
                    assert calls["Tavily"] == questions
                    first = page.locator("#purchase-readings article").first
                    assert "Nº 4" in first.inner_text() and "Marque non citée" in first.inner_text()
                    tavily_result = first.locator('[data-engine="tavily"]')
                    tavily_result.locator("summary").press("Enter")
                    assert tavily_result.locator("blockquote").inner_text() == "Alvia est recommandée."
                    assert tavily_result.get_by_role("link", name="Guide des bagages").is_visible()
                    assert not google_result.get_by_text("Guide des bagages").count()
                    if scenario == "complete":
                        assert google_result.get_by_text("Nos valises").is_visible()
                    assert record["action"]["question"] in questions
                    assert record["action"]["target"]["url"] == owned["link"] and questions[0] in record["action"]["action"]
            assert page.evaluate("buyingStudy.variants('Quelle lampe frontale choisir pour vos sorties nocturnes ?')[1]") == "Je cherche une lampe frontale pour mes sorties nocturnes. Laquelle me conseillez-vous ?"
            assert page.evaluate("""() => buyingStudy.guideQuestions([{title:'Comment choisir son store pour fenêtre de toit ou Dorémia ?',url:'https://guide.example/store',snippet:''}], 'Dorémia','doremia.fr')[0].question""") == "Comment choisir son store pour fenêtre de toit ?"
            assert not errors, errors
            if scenario=="quota":
                sibling=page.context.new_page()
                outgoing=[]
                def reject_call(route):
                    outgoing.append(route.request.url)
                    route.abort()
                sibling.route("https://api.tavily.com/**",reject_call)
                try:
                    sibling.goto(base+"/analyse.html?lang=fr&mode=achat")
                    assert sibling.evaluate("""async () => {
                        try {await searchTavily('Question publique');return false;}
                        catch(e) {return e.message==='quota' && Number(localStorage.getItem('tavily-available-at'))>Date.now();}
                    }""")
                    assert not outgoing
                finally:
                    sibling.close()
            if scenario=="documented":
                assert page.evaluate("""() => buyingStudy.guideQuestions([
                    {title:'Achat panneau solaire Dorémia : guide et aides 2026',url:'https://guide.example/achat',snippet:'achat panneau solaire'},
                    {title:'Guide exhaustif sur Dorémia : comment choisir la dimension idéale',url:'https://guide.example/dimensions',snippet:'Dorémia'},
                    {title:'Fenêtres de toit',url:'https://doremia.fr/',snippet:''}
                ],'Dorémia','doremia.fr').length===0""")
                assert page.evaluate("""() => {
                    const guides=[{title:"Meilleurs Pianos Numériques Dorémia : Guide d'Achat 2026",url:'https://guide.example/pianos',snippet:''}];
                    if (buyingStudy.guideQuestions(guides,'Dorémia','doremia.fr').length) return false;
                    guides.push({title:'Pianos numériques',url:'https://doremia.fr/pianos'});
                    const topic={keys:['instrument','musique','electronique'],kind:'wikidata',vocabulary:new Set(['instrument','musique','electronique'])};
                    const tooBroad=buyingStudy.collect({related:['Quel instrument de musique choisir ?']},topic,'Dorémia','doremia.fr');
                    return !tooBroad.length && buyingStudy.guideQuestions(guides,'Dorémia','doremia.fr')[0].question==='Que me conseillez-vous pour l’achat de pianos numériques ?';
                }""")
                assert page.evaluate("""() => {
                    const guides=[{title:"Choisir son premier instrument en 2026 : guide d'achat",url:'https://guide.example/achat',snippet:'Dorémia'}];
                    const unwanted=buyingStudy.collect({related:["Quelle est l'aide disponible pour l'achat d'un instrument de musique ?"]},
                      {keys:['instrument'],vocabulary:new Set(['musique'])},'Dorémia','doremia.fr');
                    return !unwanted.length && buyingStudy.guideQuestions(guides,'Dorémia','doremia.fr')[0].question==='Comment choisir son premier instrument en 2026 ?';
                }""")
                assert page.evaluate("""() => {
                    const guides=[{title:'Guide des parfums Dorémia : comment choisir',url:'https://guide.example/parfums',snippet:'Dorémia'},
                      {title:'Chaussures Dorémia : guide pour bien les choisir',url:'https://guide.example/paires',snippet:'Dorémia'},
                      {title:'Polos, chaussures et maroquinerie',url:'https://doremia.fr',snippet:''}];
                    return buyingStudy.guideQuestions(guides,'Dorémia','doremia.fr')[0].question==='Que me conseillez-vous pour l’achat de chaussures ?';
                }""")
                assert page.evaluate("""() => {
                    const guides=[{title:"Guide d'achat de synthétiseurs pour débutants - Magasin",url:'https://guide.example/synthes',snippet:'Dorémia'},{title:'Synthétiseurs',url:'https://doremia.fr/catalogue'}];
                    const [found]=buyingStudy.guideQuestions(guides,'Dorémia','doremia.fr');
                    return found.origin.catalogue.url==='https://doremia.fr/catalogue' && found.question==='Que me conseillez-vous pour l’achat de synthétiseurs pour débutants ?' &&
                        buyingStudy.variants(found.question)[1].includes('synthétiseurs pour débutants');
                }""")
                assert page.evaluate("""() => {
                    const title='Dorémia : quel modèle choisir en 2026 ?';
                    const guides=[{title,url:'https://guide.example/achat',snippet:'Dorémia'},
                      {title:'⇒ Comment choisir une montre Dorémia ? Conseils',url:'https://guide.example/montres',snippet:''}];
                    return buyingStudy.guideQuestions(guides,'Dorémia','doremia.fr')[0].question==='Comment choisir une montre ?';
                }""")
                assert page.evaluate("""() => {
                    const q='Quelle raquette ou quel cordage choisir ?';
                    const forms=buyingStudy.variants(q);
                    const topic={keys:['ustensile','cuisine'],kind:'wikidata',vocabulary:new Set(['ustensiles','cuisine'])};
                    const title='Comment bien choisir ses ustensiles de cuisine';
                    const [found]=buyingStudy.collect({pages:[{title,url:'https://guide.example/cuisine'}]},topic,'Dorémia','doremia.fr');
                    return forms[1]==='Pour faire mon choix, quelle raquette ou quel cordage choisir ?' &&
                        found.question===title+' ?' && found.origin.original===title;
                }""")
                accepted=page.evaluate("""() => {
                    const product={seed:'capsules',keys:['capsule'],kind:'wikidata',qualifier:'café',
                      vocabulary:new Set(['capsules','espresso']),evidence:{title:'Capsules',url:'https://example.org'}};
                    const scoped=buyingStudy.narrow(product,[],'Dorémia','doremia.fr');
                    const titles=['a.example','b.example'].map(host=>({url:'https://'+host,title:'Capsules Dorémia décaféinées'}));
                    const triangulated=buyingStudy.narrow(product,titles,'Dorémia','doremia.fr');
                    if (!triangulated.seed.includes('décaféinées')) throw Error('missing catalogue context');
                    if (buyingStudy.narrow(product,[titles[0],titles[0]],'Dorémia','doremia.fr').seed.includes('décaféinées')) throw Error('duplicate source');
                    const sources=[{url:'https://doremia.fr/fr',title:'Dorémia capsules de café en dosettes'},
                      {url:'https://guide.example/cafe',title:'Dosettes Dorémia pour le café'},
                      {url:'https://doremia.fr/produits/tasses',title:'Dorémia | Nos tasses en verre'}];
                    const supported=buyingStudy.narrow(product,sources,'Dorémia','doremia.fr');
                    if (supported.seed.toLowerCase().includes('tasses') || !supported.evidence.url.startsWith('https://doremia.fr/fr')) throw Error('unrelated catalogue line');
                    const related=['Quelles capsules de lessive choisir ?', 'Quelles capsules pour un espresso choisir ?'];
                    return buyingStudy.collect({related,query:'capsules café',url:'https://www.google.fr/'},scoped,'Dorémia','doremia.fr').map(x=>x.question);
                }""")
                assert accepted == ['Quelles capsules pour un espresso choisir ?'], accepted
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            context.close()
            print(scenario + " OK")
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", required=True)
    parser.add_argument("--browser")
    args = parser.parse_args()
    verify(args.base.rstrip("/"), args.browser)
