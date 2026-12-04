"""Exercise the browser-only path. Block provider requests even against production."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright


def exercise(base, output, browser_path, paused):
    output.mkdir(parents=True, exist_ok=True)
    attempted, errors = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=browser_path)
        p = browser.new_page(viewport={"width": 1366, "height": 900}, locale="fr-FR")
        p.on("pageerror", lambda exc: errors.append(str(exc)))

        def keep_free(route):
            path = urlparse(route.request.url).path
            if path in {"/api/event", "/api/track"}:
                route.fulfill(status=204, body="")
            elif route.request.method != "GET" or (path.startswith("/api/") and path != "/api/providers"):
                attempted.append(path)
                route.abort()
            else:
                route.continue_()
        p.route("**/*", keep_free)
        assert p.goto(base + "/?lang=fr").ok
        if paused:
            p.get_by_role("button", name="Comparer sans frais").wait_for()
            assert p.get_by_text("La collecte automatique est en pause.", exact=False).is_visible()
            assert p.locator(".ndl-run, .ndl-deep-cta").count() == 0
            p.locator("#query").select_option("1")
            assert p.locator("#g").inner_text() == "1" and p.locator("#a").inner_text() == "1"
            p.locator("#ndl-demo-link").click()
            assert p.locator("#questions input:checked").input_value() == "notion alternative"
            assert p.locator("#google-rank").inner_text() == "Rang 1"
            with p.expect_download() as second_question:
                p.locator("#export").click()
            second_note = second_question.value.path().read_text(encoding="utf-8")
            assert "notion alternative" in second_note and "rang 1 sur Google" in second_note
            assert p.goto(base + "/?lang=fr").ok
            p.locator("#query").select_option("0")
            assert p.locator("#g").inner_text() == "3" and p.locator("#a").inner_text() == "1"
        else:
            p.get_by_role("link", name="Comparer sans frais").wait_for()
            assert p.get_by_role("button", name="Audit automatique").is_visible()
        p.screenshot(path=output / "accueil.jpg", quality=78)
        p.locator("#ndl-input").fill("Éclat+")
        p.locator("#ndl-input").press("Enter")
        p.wait_for_url("**/releve.html*")
        assert p.locator("#brand").input_value() == "Éclat+"
        p.locator("#domain").fill("eclat.example")
        p.locator("#question").fill("Quelle offre comparer ?")
        p.locator("#urls").fill("https://faux-eclat.example/a\nhttps://catalogue.eclat.example/offre")
        p.locator("#answer").fill("Éclat+ est cité. Ici éclatant désigne autre chose.")
        p.locator("#assistant").fill("Réponse synthétique de recette")
        p.locator("#context").fill("France, test synthétique")
        submit = p.get_by_role("button", name="Comparer mes observations")
        submit.click()
        assert p.locator("#rank").inner_text() == "#2" and p.locator("#mention").inner_text() == "Marque citée"
        assert p.locator("#quote mark").all_text_contents() == ["Éclat+"]
        assert p.locator("#result-url").get_attribute("href") == "https://catalogue.eclat.example/offre"
        with p.expect_download() as download:
            p.locator("#download").click()
        dest = output / "note-releve.txt"
        download.value.save_as(dest)
        note = dest.read_text(encoding="utf-8")
        assert all(w in note for w in ["Éclat+", "Quelle offre", "Google · #2", "https://catalogue.eclat.example/offre", "France, test synthétique"])
        assert "Ici éclatant désigne autre chose." in note
        p.locator("#report").screenshot(path=output / "releve.jpg", quality=78)
        p.locator("#answer").fill("")
        assert p.locator("#report").is_hidden()
        submit.click()
        assert p.locator("#mention").inner_text() == "Non renseigné"
        p.locator("#urls").fill("")
        p.locator("#answer").fill("Éclatant. Aucun nom de marque.")
        submit.click()
        assert p.locator("#rank").inner_text() == "Non renseigné" and p.locator("#mention").inner_text() == "Nom absent"
        p.locator("#urls").fill("https://eclat.example.evil.example/")
        submit.click()
        assert p.locator("#rank").inner_text() == "Site absent"
        p.locator("#urls").fill("https://eclat.example/\nLien invalide")
        submit.click()
        assert "ligne 2" in p.locator("#error").inner_text() and p.locator("#report").is_hidden()
        p.locator("#urls").fill("")
        p.locator("#answer").fill("")
        submit.click()
        assert "au moins un relevé" in p.locator("#error").inner_text()
        p.set_viewport_size({"width": 360, "height": 780})
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert p.goto(base + "/releve.html?lang=en").ok
        assert p.get_by_role("button", name="Compare my observations").is_visible()
        assert p.goto(base + "/cas/?cas=sncf#dossier").ok
        assert p.locator("#menu button").count() == 12
        assert "SNCF" in p.locator("#org").inner_text()
        assert p.goto(base + "/exemple/").ok
        p.locator("#questions label").filter(has_text="best project management tool").click()
        assert "Rang 3" == p.locator("#google-rank").inner_text()
        assert "Mention 1" == p.locator("#claude-rank").inner_text()
        with p.expect_download() as example:
            p.locator("#export").click()
        example.value.save_as(output / "note-notion.txt")
        assert "Google" in (output / "note-notion.txt").read_text(encoding="utf-8")
        assert not errors, errors
        assert not attempted, attempted
        browser.close()
    result = {"url": base, "free_review": "rank 2, one literal mention, full note downloaded",
              "missing_input": True, "invalid_url": True, "wrong_domain": True,
              "layout_360": True, "english": True, "gallery": 12,
              "preloaded_notion": "Google 3, Claude 1, note downloaded",
              "automatic_home_paused": paused, "provider_requests": attempted, "javascript_errors": errors}
    (output / "recette.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--browser")
    parser.add_argument("--paused", action="store_true", help="Expect the public paused-collection notice")
    args = parser.parse_args()
    exercise(args.base.rstrip("/"), args.out, args.browser, args.paused)
