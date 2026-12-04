"""Exercise the browser's two independent, credential-free providers. Real requests require --live."""
import argparse
import json
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright, expect


def exercise(base, output, browser_path, brand, live, counter_question):
    output.mkdir(parents=True, exist_ok=True)
    records, errors, requests = [], [], {"tavily": [], "google": []}
    mode = {"google": "ok", "tavily": "ok"}
    held_google = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=browser_path)
        p = browser.new_page(locale="fr-FR", viewport={"width": 1366, "height": 900}, reduced_motion="reduce")
        p.on("pageerror", lambda exc: errors.append(str(exc)))

        def protect(route):
            request = route.request
            url = urlparse(request.url)
            if url.netloc == urlparse(base).netloc and request.method == "GET" and not url.path.startswith("/api/"):
                return route.continue_()
            if url.hostname == "www.wikidata.org" and url.path == "/w/api.php" and request.method == "GET":
                params = parse_qs(url.query)
                assert params["action"][0] in ("wbsearchentities","wbgetclaims")
                if live:
                    return route.continue_()
                if mode["tavily"] == "unknown":
                    return route.fulfill(json={"search":[]})
                if params["action"] == ["wbsearchentities"]:
                    return route.fulfill(json={"search":[{"id":"Q123","label":"Orbe"}]})
                assert params["entity"] == ["Q123"] and params["property"] == ["P856"]
                return route.fulfill(json={"claims":{"P856":[{"rank":"normal","mainsnak":{"snaktype":"value","datavalue":{"value":"https://orbe.org/"}}}]}})
            if url.hostname == "api.stackexchange.com" and request.method == "GET":
                if live:
                    return route.continue_()
                assert mode["tavily"] == "forum" and url.path == "/2.3/questions/123"
                return route.fulfill(json={"items":[{"title":"Does Solenia support offline maps?","link":"https://superuser.com/questions/123","content_license":"CC BY-SA 4.0","owner":{"display_name":"Fixture"},"view_count":392,"answer_count":2}]})
            hosts = {"api.tavily.com": ("/search", "tavily"), "mcp.litescrape.com": ("/mcp", "google")}
            if url.hostname not in hosts or request.method != "POST" or url.path != hosts[url.hostname][0]:
                errors.append((request.method, url.netloc, url.path))
                return route.abort()
            provider = hosts[url.hostname][1]
            headers = request.all_headers()
            assert not any(key in headers for key in ("authorization", "cookie"))
            body = request.post_data_json
            if provider == "tavily":
                assert headers.get("x-tavily-access-mode") == "keyless"
                q = body["query"]
            else:
                assert body["method"] == "tools/call" and body["params"]["name"] == "google_search"
                args = body["params"]["arguments"]
                assert args["gl"] == "fr" and args["hl"] == "fr" and args["device"] == "desktop"
                q = args["q"]
            requests[provider].append(q)
            if live:
                return route.continue_()
            if provider == "tavily" and mode[provider] == "discovery-failed" and "site officiel" in q:
                return route.fulfill(status=503, json={"error":"service unavailable"})
            if mode[provider] == "quota":
                return route.fulfill(status=429, json={"error": "quota"})
            if provider == "tavily":
                domains = body.get("include_domains", [])
                if domains:
                    pages = []
                    if len(domains) == 1:
                        pages = [{"title":"Quelles marques choisir pour un vélo pliant ? | Guide","url":"https://"+domains[0]+"/guide"},
                                 {"title":"Un faux titre hors domaine ?","url":"https://other.example/guide"}]
                    elif mode[provider] == "forum":
                        pages = [{"title":"Does Solenia support offline maps?", "url":"https://superuser.com/questions/123"}]
                    return route.fulfill(json={"results":pages,"answer":"A generated question must not appear?"})
                answer = "Solenia propose des vélos. « Quelles marques choisir pour un vélo pliant ? »" if len(requests[provider]) == 1 else "Solenia propose des vélos pliants."
                pages = [{"title": "Solenia Cycles", "url": "https://solenia.com/bikes", "content": "Solenia"}]
                if mode[provider] == "directory":
                    pages = [{"title":"Solenia bicycles", "url":"https://directory.example/solenia", "content":"Solenia"}]
                    if "site officiel" in q:
                        pages.extend([{"title":"Headquarters", "url":"https://blog.solenia.fr/about"},
                                      {"title":"Branch", "url":"https://shop.solenia.be/about"}])
                        answer = "Plusieurs sites selon le marché."
                if mode[provider] == "wiki":
                    answer, pages = "Orbe", [{"title":"Orbe", "url":"https://directory.example/organisation"}]
                if mode[provider] == "missing":
                    answer = None
                if mode[provider] == "unknown":
                    answer, pages = "", []
                return route.fulfill(json={"answer": answer, "results": pages, "request_id": "test"})
            if mode[provider] == "slow":
                held_google.append(route)
                return
            rows = [{"position": 2, "title": "Other shop", "link": "https://solenia.com.example.org/bike"},
                    {"position": 4, "title": "Help centre", "link": "https://google.fr/goto?url=opaque", "displayed_link":"https://support.solenia.be › Support"},
                    {"position": 7, "title": "Solenia folding bicycle", "link": "https://fr.solenia.com/velo"}]
            if mode[provider] == "redirect":
                rows = [{"position":1,"title":"Google redirect","link":"https://google.fr/goto?url=opaque"}]
            data = {"search_metadata": {"status": "Success", "id": "test", "created_at": "fixture time"},
                    "search_parameters": args, "organic_results": rows}
            if mode[provider] == "mismatch":
                data["search_parameters"] = {**args, "q": "A different question"}
            packet = {"jsonrpc": "2.0", "id": 1, "result": {"structuredContent": data}}
            return route.fulfill(content_type="text/event-stream", body="event: message\ndata: "+json.dumps(packet)+"\n\n")

        p.route("**/*", protect)
        assert p.goto(base+"/?lang=fr").ok
        p.get_by_role("textbox", name="Nom de votre marque").fill(brand)
        p.locator("#continue").click()
        p.wait_for_url("**/analyse.html*")
        expect(p.locator("#live-brand")).to_have_text(brand)
        p.locator(".pick-question").first.wait_for(timeout=65000)
        assert not requests["google"]
        p.locator(".pick-question").first.click()

        def record(label):
            p.locator("#observation[data-state=complete]").wait_for(timeout=133000)
            q = p.locator("#live-question").input_value()
            p.locator("#open-proof").click()
            expect(p.locator("#response")).to_be_visible()
            answer = p.locator("#response").inner_text()
            domain = p.locator("#domain-label").text_content()
            p.locator("#close-proof").click()
            rank = p.locator("#rank").inner_text()
            assert requests["google"][-1] == requests["tavily"][-1] == q
            rows = p.locator("#google-links li").evaluate_all(
                "els => els.map(el => ({position:el.value, url:el.querySelector('a').href, title:el.querySelector('a').textContent, domain:el.querySelector('small').textContent}))")
            urls = p.locator("#live-sources a").evaluate_all("els=>els.map(e=>e.href)")
            assert answer and rows and urls, (rank, p.locator("#rank-detail").inner_text(),
                                              p.locator("#verdict").inner_text(), p.locator("#meaning").inner_text())
            with p.expect_download() as downloaded:
                p.locator("#save-live").click()
            file = output/(label+".txt")
            downloaded.value.save_as(file)
            saved = file.read_text(encoding="utf-8")
            assert all(value in saved for value in [q, answer, rank, *urls, *(r["url"] for r in rows)])
            p.evaluate("window.scrollTo(0,0)")
            p.screenshot(path=output/(label+".jpg"), quality=82)
            rec = {"brand":brand, "question":q, "google":rank, "domain":domain,
                   "google_rows":rows,"ai":p.locator("#verdict").inner_text(),"answer":answer,"sources":urls,
                   "replay":p.locator("#replay").get_attribute("href"), "export":file.name}
            records.append(rec)
            print(json.dumps({k:rec[k] for k in ("brand","question","google","domain","ai")}, ensure_ascii=False), flush=True)

        def submit(q):
            p.locator("#edit-question").click()
            p.locator("#live-question").fill(q)
            expect(p.locator("#observation")).to_be_hidden()
            p.locator("#run").click()
            p.locator("#observation[data-state=complete]").wait_for(timeout=110000)

        record("observation")
        if counter_question:
            submit(counter_question)
            record("contre-test")
        p.set_viewport_size({"width":390,"height":844})
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        p.screenshot(path=output/"mobile.jpg", quality=82, full_page=True)
        if not live:
            expect(p.locator("#rank")).to_have_text("Nº 7")
            expect(p.locator("#other-domains")).to_have_text("Nº 4 · support.solenia.be")
            counts = {k:len(v) for k,v in requests.items()}
            p.locator("#open-proof").click()
            p.locator("#domain-label").click()
            p.locator("#site").fill("another.org")
            p.locator("#site-form button").click()
            p.locator("#close-proof").click()
            expect(p.locator("#rank")).to_have_text("Aucun lien")
            assert counts == {k:len(v) for k,v in requests.items()}
            mode["google"] = "quota"
            submit("Un fournisseur atteint son quota ?")
            expect(p.locator("#rank-detail")).to_contain_text("Quota gratuit")
            expect(p.locator("#verdict")).to_have_text("Marque citée")
            mode.update(google="ok", tavily="quota")
            submit("Un autre fournisseur atteint son quota ?")
            expect(p.locator("#meaning")).to_contain_text("quota gratuit")
            expect(p.locator("#rank")).to_have_text("Aucun lien")
            mode["google"] = "redirect"
            submit("Un lien sans destination visible ?")
            expect(p.locator("#rank")).to_have_text("Position incertaine")
            mode.update(google="mismatch", tavily="missing")
            submit("Une question différente est renvoyée ?")
            expect(p.locator("#rank")).to_have_text("Indisponible")
            expect(p.locator("#verdict")).to_have_text("Indisponible")
            mode.update(google="ok", tavily="unknown")
            before = len(requests["google"])
            p.goto(base+"/analyse.html?lang=fr#marque=Absentia-723")
            expect(p.locator("#progress")).to_contain_text("Aucune question publiée")
            assert len(requests["google"]) == before and p.locator("#observation").is_hidden()
            mode["tavily"] = "forum"
            p.goto(base+"/?lang=fr")
            p.locator("#brand").fill("Solenia")
            p.locator("#continue").click()
            p.get_by_role("button", name="Does Solenia support offline maps?").click()
            p.locator("#observation[data-state=complete]").wait_for()
            expect(p.locator("#rank")).to_have_text("Nº 7")
            assert requests["google"][-1] == requests["tavily"][-1] == "Does Solenia support offline maps?"
            mode["tavily"] = "directory"
            p.goto(base+"/?lang=fr")
            p.goto(base+"/analyse.html?lang=fr#marque=Solenia")
            p.locator(".pick-question").first.click()
            p.locator("#observation[data-state=complete]").wait_for()
            expect(p.locator("#domain-label")).to_have_text("Site repéré · solenia.fr")
            expect(p.locator("#rank")).to_have_text("Aucun lien")
            assert any("site officiel" in q for q in requests["tavily"])
            mode["tavily"] = "wiki"
            p.goto(base+"/analyse.html?lang=fr#marque=Orbe")
            p.locator(".pick-question").first.click()
            expect(p.locator("#domain-label")).to_have_text("Site selon Wikidata · orbe.org")
            expect(p.locator("#rank")).to_have_text("Aucun lien")
            mode["tavily"] = "ok"
            p.goto(records[0]["replay"])
            expect(p.locator("#rank")).to_have_text("Nº 7")
            assert requests["google"][-1] == requests["tavily"][-1] == records[0]["question"]
            expect(p.locator("#edit-question")).to_be_visible()
            replay_count = len(requests["google"])
            with p.expect_navigation():
                p.locator("#replay").click()
            p.locator("#observation[data-state=complete]").wait_for()
            assert len(requests["google"]) == replay_count + 1
            counts = {k:len(v) for k,v in requests.items()}
            p.locator("#edit-question").click()
            p.locator("#live-question").fill("Une autre question ?")
            p.locator("#edit-question").click()
            expect(p.locator("#observation")).to_be_visible()
            assert p.locator("#live-question").input_value() == records[0]["question"]
            assert counts == {k:len(v) for k,v in requests.items()}
            p.goto(base+"/?lang=fr")
            q = "Quelle marque de vélo choisir ?"
            p.locator("#brand").fill("Solenia")
            p.locator("#own-question summary").click()
            p.locator("#entry-question").fill(q)
            p.locator("#entry-question").press("Escape")
            expect(p.locator("#question-mode")).to_have_text(q)
            p.locator("#continue").click()
            expect(p.locator("#rank")).to_have_text("Nº 7")
            assert requests["google"][-1] == requests["tavily"][-1] == q
            mode["tavily"] = "discovery-failed"
            p.goto(base+"/analyse.html?lang=fr#marque=Solenia")
            p.locator("#write-question").click()
            p.locator("#live-question").fill(q)
            p.locator("#run").click()
            p.locator("#observation[data-state=complete]").wait_for()
            expect(p.locator("#verdict")).to_have_text("Marque citée")
            assert requests["google"][-1] == requests["tavily"][-1] == p.locator("#live-question").input_value()
            mode.update(google="slow", tavily="ok")
            p.goto(records[0]["replay"])
            p.locator("#observation[data-state=partial]").wait_for()
            expect(p.locator("#replay")).to_be_hidden()
            expect(p.locator("#progress")).to_contain_text("La réponse IA est prête")
            with p.expect_download() as downloaded:
                p.get_by_role("button", name="Télécharger le relevé partiel").click()
            partial = downloaded.value.path().read_text(encoding="utf-8")
            assert "Relevé partiel" in partial and "Solenia propose des vélos pliants." in partial
            assert "En cours" in partial and "Aucun lien" not in partial
            p.get_by_role("button", name="Arrêter l’attente").click(timeout=15000)
            p.locator("#observation[data-state=complete]").wait_for()
            expect(p.locator("#rank")).to_have_text("Arrêté")
            expect(p.locator("#verdict")).to_have_text("Marque citée")
            assert len(held_google) == 1
            held_google.pop().abort()
            counts = {k:len(v) for k,v in requests.items()}
            mode["google"] = "ok"
            p.get_by_role("button", name="Relancer Google").click()
            p.locator("#observation[data-state=complete]").wait_for()
            expect(p.locator("#rank")).to_have_text("Nº 7")
            assert len(requests["tavily"]) == counts["tavily"]
            assert len(requests["google"]) == counts["google"] + 1
            assert requests["google"][-1] == records[0]["question"]
            counts = {k:len(v) for k,v in requests.items()}
            p.goto(base+"/?lang=fr")
            p.locator("#brand").fill("Salomon")
            p.get_by_role("button", name="Voir les questions").click()
            expect(p.locator("#question-list article")).to_have_count(6)
            assert counts == {k:len(v) for k,v in requests.items()}
            first = p.locator(".pick-question").first
            q = first.inner_text()
            first.click()
            p.locator("#observation[data-state=complete]").wait_for()
            assert q == requests["google"][-1] == requests["tavily"][-1]
            with p.expect_download() as downloaded:
                p.locator("#save-live").click()
            note = downloaded.value.path().read_text(encoding="utf-8")
            assert all(s in note for s in ["J. Musser","CC BY-SA 3.0","outdoors.stackexchange.com/questions/5695",q])
            p.locator("#back-questions").click()
            expect(p.locator("#question-list article")).to_have_count(6)
            p.get_by_role("button",name="Comment choisir ses chaussures de randonnée ?",exact=True).click()
            p.locator("#observation[data-state=complete]").wait_for()
            assert requests["google"][-1] == requests["tavily"][-1] == "Comment choisir ses chaussures de randonnée ?"
        assert not errors, errors
        (output/"recu.json").write_text(json.dumps({"base":base,"live":live,"readings":records,
            "requests":requests,"errors":errors}, ensure_ascii=False, indent=2), encoding="utf-8")
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--browser", required=True)
    parser.add_argument("--brand")
    parser.add_argument("--live", action="store_true")
    parser.add_argument("--counter-question")
    args = parser.parse_args()
    exercise(args.base.rstrip("/"), args.out, args.browser, args.brand or ("iFixit" if args.live else "Solenia"),
             args.live, args.counter_question)
