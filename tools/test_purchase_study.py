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
        for scenario in ("complete", "quota", "overview", "directory", "catalogue", "documented", "empty"):
            page = browser.new_page(locale="fr-FR", viewport={"width": 390, "height": 844})
            calls = {"Google": [], "Tavily": []}
            errors = []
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
                    if scenario in ("quota", "overview"):
                        route.fulfill(status=429, json={})
                        return
                    payload = {"answer": "Alvia est recommandée." if len(calls["Tavily"]) == 1 else "Dorémia et Alvia.", "results": []}
                route.fulfill(json=payload)

            def google(route):
                params = route.request.post_data_json["params"]["arguments"]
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
                data = {"search_metadata": {"status": "Success"}, "search_parameters": params, "organic_results": rows,
                        "related_questions": [{"question": v} for v in related]}
                if scenario in ("overview", "catalogue") and not is_discovery:
                    data["ai_overview"] = {"text_blocks":[{"type":"paragraph","snippet":"Alvia pour le train."}]}
                route.fulfill(json={"jsonrpc": "2.0", "id": 1, "result": {"structuredContent": data}})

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
            state = {"quota":"partial", "directory":"complete", "overview":"complete", "catalogue":"complete", "documented":"complete"}.get(scenario, scenario)
            page.locator("#purchase-study[data-state=" + state + "]").wait_for(timeout=15000)
            with page.expect_download() as job:
                page.locator("#purchase-export").click()
            record = json.loads(job.value.path().read_text(encoding="utf-8"))
            assert record["state"] == state and record["site"] == domain, record
            if scenario == "empty":
                assert not any(calls.values()) and not record["readings"]
            else:
                questions = [r["question"] for r in record["readings"]]
                assert questions == calls["Google"] and len(set(questions)) == 4, questions
                assert all("doremia" not in q.lower() and "dorémia" not in q.lower() for q in questions)
                assert [r["intent"] for r in record["readings"]] == [1, 1, 2, 2]
                assert record["originals"][0]["question"] == original
                if scenario=="documented":
                    assert record["topic"]["page"]["url"].endswith("Q123#P1056")
                    assert record["discovery"][0]["entity"]=="Q123"
                if scenario in ("quota", "overview", "catalogue"):
                    assert calls["Tavily"] == ([] if scenario=="catalogue" else questions[:1]) and all(r["aiError"] == "quota" for r in record["readings"])
                    assert ("0 / 4" if scenario=="quota" else "4 / 4") in page.locator("#purchase-status").inner_text()
                    if scenario!="quota":
                        assert all(r["engine"]=="overview" for r in record["readings"])
                else:
                    assert calls["Tavily"] == questions
                    first = page.locator("#purchase-readings article").first
                    assert "Nº 4" in first.inner_text() and "Marque non citée" in first.inner_text()
                    first.locator("summary").click()
                    assert first.locator("blockquote").inner_text() == "Alvia est recommandée."
                    assert record["action"]["question"] in questions
                    assert record["action"]["target"]["url"] == owned["link"] and questions[0] in record["action"]["action"]
            assert not errors, errors
            if scenario=="documented":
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
            page.close()
            print(scenario + " OK")
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", required=True)
    parser.add_argument("--browser")
    args = parser.parse_args()
    verify(args.base.rstrip("/"), args.browser)
