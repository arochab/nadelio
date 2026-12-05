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
        for scenario in ("complete", "quota", "overview", "directory", "empty"):
            page = browser.new_page(locale="fr-FR", viewport={"width": 390, "height": 844})
            calls = {"Google": [], "Tavily": []}
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))

            def tavily(route):
                body = route.request.post_data_json
                q = body["query"]
                if "site officiel" in q:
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
                is_discovery = "guide d’achat" in q
                related = ["Quelles valises Dorémia choisir ?", "Quels vélos choisir ?", "Quel Game Valises acheter ?"]
                if scenario != "empty":
                    related.extend([original, "Quel est le prix des valises de cabine ?"])
                if not is_discovery:
                    calls["Google"].append(q)
                rows = [other] if is_discovery or len(calls["Google"]) != 1 else [other, owned]
                data = {"search_metadata": {"status": "Success"}, "search_parameters": params, "organic_results": rows,
                        "related_questions": [{"question": v} for v in related]}
                if scenario == "overview" and not is_discovery:
                    data["ai_overview"] = {"text_blocks":[{"type":"paragraph","snippet":"Alvia pour le train."}]}
                route.fulfill(json={"jsonrpc": "2.0", "id": 1, "result": {"structuredContent": data}})

            page.route("https://mcp.litescrape.com/**", google)
            page.route("https://api.tavily.com/**", tavily)
            page.route("https://www.wikidata.org/**", lambda route: route.fulfill(json={"search":[]}))
            page.goto(base + "/?lang=fr")
            page.locator("#brand").fill(brand)
            page.locator("#continue").click()
            state = {"quota":"partial", "directory":"complete", "overview":"complete"}.get(scenario, scenario)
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
                if scenario in ("quota", "overview"):
                    assert calls["Tavily"] == questions[:1] and all(r["aiError"] == "quota" for r in record["readings"])
                    assert ("0 / 4" if scenario=="quota" else "4 / 4") in page.locator("#purchase-status").inner_text()
                    if scenario=="overview":
                        assert all(r["engine"]=="overview" for r in record["readings"])
                else:
                    assert calls["Tavily"] == questions
                    first = page.locator("#purchase-readings article").first
                    assert "Nº 4" in first.inner_text() and "Non citée" in first.inner_text()
                    first.locator("summary").click()
                    assert first.locator("blockquote").inner_text() == "Alvia est recommandée."
                    assert record["action"]["question"] in questions
            assert not errors, errors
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
