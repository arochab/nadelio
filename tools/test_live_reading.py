"""Exercise the free public brand flow. Real requests require --live."""
import argparse
import json
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright, expect


def exercise(base, output, browser_path, brand, live, counter_question):
    output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=browser_path)
        p = browser.new_page(locale="fr-FR", viewport={"width": 1366,"height": 900}, reduced_motion="reduce")
        sent, errors, forbidden = [], [], []
        p.on("pageerror", lambda exc: errors.append(str(exc)))

        def protect(route):
            request = route.request
            url = urlparse(request.url)
            if url.netloc == urlparse(base).netloc and request.method == "GET" and not url.path.startswith("/api/"):
                return route.continue_()
            if url.hostname == "api.tavily.com" and url.path == "/search" and request.method == "POST":
                headers = request.all_headers()
                assert headers.get("x-tavily-access-mode") == "keyless"
                assert not any(key in headers for key in ("authorization","cookie"))
                payload=request.post_data_json
                sent.append(payload["query"])
                if live:
                    return route.continue_()
                answer = ('Ce fabricant propose des vélos. « Quelles marques choisir pour un vélo pliant ? »' if len(sent)==1 else brand+" propose des vélos pliants.")
                return route.fulfill(json={"answer":answer,"results":[{"title":brand+" Cycles","url":"https://cycles.example/bikes","content":brand}],"request_id":"fixture"})
            forbidden.append((request.method,url.netloc,url.path))
            route.abort()

        p.route("**/*", protect)
        assert p.goto(base+"/?lang=fr").ok
        p.get_by_role("textbox",name="Nom de votre marque").fill(brand)
        p.locator("#continue").click()
        p.wait_for_url("**/analyse.html*")
        expect(p.locator("#live-brand")).to_have_text(brand)
        p.locator("#save-live").wait_for(timeout=65000)
        q=p.locator("#live-question").input_value()
        answer=p.locator("#response").inner_text()
        check=urlparse(p.locator("#check-google").get_attribute("href"))
        assert check.hostname=="serpkite.com" and parse_qs(check.query)=={"endpoint":["search"],"q":[q],"country":["fr"],"language":["fr"]}
        urls=p.locator("#live-sources a").evaluate_all("els=>els.map(e=>e.href)")
        assert len(sent)==2 and sent[1]==q and len(answer)>10 and urls
        with p.expect_download() as downloaded:
            p.locator("#save-live").click()
        note=output/"observation.txt"
        downloaded.value.save_as(note)
        saved=note.read_text(encoding="utf-8")
        assert answer in saved and q in saved and all(url in saved for url in urls) and "Google : non mesuré" in saved
        verdict=p.locator("#verdict").inner_text()
        p.evaluate("window.scrollTo(0,0)")
        p.screenshot(path=output/"resultat.jpg",quality=82)
        counter = None
        if counter_question:
            p.locator("#live-question").fill(counter_question)
            p.locator("#run").click()
            p.locator("#save-live").wait_for(timeout=30000)
            counter = {"question":counter_question,"answer":p.locator("#response").inner_text(),"verdict":p.locator("#verdict").inner_text()}
            assert sent[-1] == counter_question and counter["answer"]
            with p.expect_download() as second_note:
                p.locator("#save-live").click()
            second_note.value.save_as(output/"contre-test.txt")
            assert counter["answer"] in (output/"contre-test.txt").read_text(encoding="utf-8")
        p.set_viewport_size({"width":390,"height":844})
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        p.locator("#live-question").fill("Quelles marques choisir pour une question différente ?")
        assert p.locator("#observation").is_hidden()
        p.route("https://api.tavily.com/search",lambda route:route.fulfill(status=429,json={"detail":"limit"}))
        p.locator("#run").click()
        expect(p.locator("#progress")).to_contain_text("quota gratuit")
        assert p.locator("#observation").is_hidden()
        p.unroute("https://api.tavily.com/search")
        p.route("https://api.tavily.com/search",lambda route:route.fulfill(json={"results":[],"answer":None}))
        p.locator("#run").click()
        expect(p.locator("#verdict")).to_have_text("Réponse indisponible")
        # A failed identification must not turn into an unsolicited mention test.
        p.unroute("https://api.tavily.com/search")
        identity_calls=[]
        def unknown(route):
            identity_calls.append(route.request.post_data_json["query"])
            route.fulfill(json={"answer":"Unrelated result","results":[{"title":"Another business","url":"https://other.example/","content":"unrelated"}]})
        p.route("https://api.tavily.com/search",unknown)
        p.goto(base+"/analyse.html?lang=fr#marque=Absentia-723")
        expect(p.locator("#progress")).to_contain_text("ne permettent pas d’identifier")
        assert len(identity_calls)==1 and p.locator("#observation").is_hidden()
        assert not errors and not forbidden,(errors,forbidden)
        receipt={"url":base,"brand":brand,"real":live,"question":q,"verdict":verdict,"answer":answer,
                 "pages":urls,"free_requests":len(sent),"export_read_back":True,"simulated_quota_and_missing_answer":True,
                 "unknown_brand_stopped_after_one_call":True,"unexpected":forbidden,"js_errors":errors,"note":str(note),"counter":counter}
        (output/"recu.json").write_text(json.dumps(receipt,indent=2,ensure_ascii=False),encoding="utf-8")
        print(json.dumps({k:v for k,v in receipt.items() if k not in ("answer","pages","note","counter")},ensure_ascii=False))
        if counter: print("Second observation:",counter["verdict"])
        browser.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base",required=True)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--browser",required=True)
    parser.add_argument("--brand",default="Fairphone")
    parser.add_argument("--live",action="store_true")
    parser.add_argument("--counter-question")
    args=parser.parse_args()
    exercise(args.base.rstrip("/"),args.out,args.browser,args.brand,args.live,args.counter_question)
