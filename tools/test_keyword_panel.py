"""Verify the ten-brand study, its full answers, links and exports without provider calls."""
import argparse
import csv
import io
import json
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


def verify(base, executable):
    packet = json.loads((Path(__file__).resolve().parents[1] / "web/exemple/intentions-20261205.json").read_text(encoding="utf-8"))
    readings = packet["readings"]
    assert len(packet["panels"]) == 5
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=executable)
        page = browser.new_page(locale="fr-FR", viewport={"width": 390, "height": 844})
        errors, subjects = [], []
        page.on("pageerror", lambda exc: errors.append(str(exc)))

        def protect(route):
            request = route.request
            if request.method == "GET" and urlparse(request.url).netloc == urlparse(base).netloc:
                return route.continue_()
            errors.append(request.method + " " + urlparse(request.url).netloc)
            route.abort()

        page.route("**/*", protect)
        page.goto(base + "/?lang=fr")
        page.locator("#try-example").click()
        page.locator("#export:enabled").wait_for()
        for angle in ("besoin", "precision", "comparaison"):
            page.locator("#angle").select_option(angle)
            for engine in ("tavily", "overview"):
                page.locator("#engine").select_option(engine)
                assert "10 marques sur 10" in page.locator("#coverage").inner_text()
                for panel in packet["panels"]:
                    receipt = readings[panel["id"] + "-" + angle]
                    group = page.locator("#" + panel["id"])
                    assert group.locator("h2").inner_text() == receipt["question"] == panel["queries"][angle]
                    answer = receipt["ai"] if engine == "tavily" else receipt["google"]["overview"]
                    assert group.locator("blockquote").text_content() == answer["answer"]
                    for subject, row in zip(panel["brands"], group.locator("tbody tr").all(), strict=True):
                        hit = next((r for r in receipt["google"]["rows"] if r["domain"] == subject["site"] or
                                    r["domain"].endswith("." + subject["site"])), None)
                        assert row.locator("th").inner_text() == subject["name"]
                        if hit:
                            assert row.locator("td").first.inner_text().startswith("Nº " + str(hit["position"]) + "\n")
        page.locator("#angle").select_option("rangs")
        page.locator("#engine").select_option("tavily")
        with page.expect_download() as downloaded:
            page.locator("#export").click()
        data = downloaded.value.path().read_text(encoding="utf-8-sig")
        records = list(csv.DictReader(io.StringIO(data)))
        assert len(records) == 62 and all(row["question"] and row["réponse_exacte"] for row in records)
        for row in records:
            original = next(r for r in readings.values() if r["question"] == row["question"])
            engine = original["ai"] if row["moteur"] == "Tavily" else original["google"]["overview"]
            assert row["réponse_exacte"] == engine["answer"]
        for width in (320, 390, 1366):
            page.set_viewport_size({"width":width, "height":844})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        links = page.locator("#panels section a").evaluate_all("links=>links.map(a=>a.href)")
        assert len(links) == 10
        for href in links:
            page.goto(href)
            page.locator("#observation[data-state=complete]").wait_for()
            name, question = page.locator("#live-brand").inner_text(), page.locator("#report-title").text_content()
            original = next(r for r in readings.values() if r["question"] == question)
            page.locator("#open-proof").click()
            assert page.locator("#response").text_content() == original["ai"]["answer"]
            page.locator("#close-proof").click()
            assert page.locator("#rank").inner_text().startswith("Nº ")
            with page.expect_download() as note:
                page.locator("#save-live").click()
            saved = note.value.path().read_text(encoding="utf-8")
            assert question in saved and name in saved and original["ai"]["answer"] in saved
            subjects.append(name)
        page.goto(base+"/analyse.html?lang=fr&serie=intentions&releve=mobilite-besoin&domaine=citiz.coop")
        page.locator("#peer summary").click()
        page.locator("#peer-brand").fill("Getaround")
        page.locator("#peer-domain").fill("getaround.com")
        page.locator("#peer-form button").click()
        text = page.locator("#peer-result").inner_text()
        assert "Citiz (citiz.coop) · Google · Nº 1 / 9" in text and "Getaround (getaround.com) · Google · Absent / 9" in text
        page.locator("#engine").select_option("overview")
        assert "Aperçu IA Google" in page.locator("#peer-result").inner_text()
        # A rephrased live query can still compare AI answers when Google is unavailable.
        page.route("https://mcp.litescrape.com/**", lambda route: route.fulfill(status=429, json={"error":"quota"}))
        page.route("https://api.tavily.com/**", lambda route: route.fulfill(json={"answer":"Getaround.", "results":[]}))
        page.goto(base + "/?lang=fr&mode=sources")
        page.locator("#brand").fill("Citiz")
        page.locator("#continue").click()
        page.locator("#observation[data-state=complete]").wait_for()
        page.locator("#edit-question").click()
        page.locator("#live-question").fill(readings["mobilite-precision"]["question"])
        page.locator("#run").click()
        page.locator("#observation[data-state=complete]").wait_for()
        page.locator("#peer summary").click()
        page.locator("#peer-brand").fill("Getaround")
        page.locator("#peer-domain").fill("getaround.com")
        page.locator("#peer-form button").click()
        partial = page.locator("#peer-result").inner_text()
        assert "Getaround (getaround.com) · Google · Indisponible · Citée" in partial
        page.locator("#saved-match").click()
        page.locator("#observation[data-state=complete]").wait_for()
        assert "releve=mobilite-precision" in page.url and page.locator("#rank").inner_text() == "Nº 1"
        assert not errors, errors
        browser.close()
        print(json.dumps({"base":base,"brands":subjects,"complete_numeric_reports":len(subjects),"csv_rows":len(records),"source_combinations":30,"errors":errors},ensure_ascii=False))


if __name__ == "__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base",required=True)
    parser.add_argument("--browser")
    args=parser.parse_args()
    verify(args.base.rstrip("/"),args.browser)
