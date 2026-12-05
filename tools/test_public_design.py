"""Exercise the public design without sending observations to a provider."""
import argparse
import json
import struct
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright


def exercise(base, output, executable):
    errors, unexpected = [], []
    widths = [320, 390, 768, 1366]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=executable)
        page = browser.new_page(reduced_motion="reduce", locale="fr-FR")
        page.on("pageerror", lambda error: errors.append(str(error)))

        def protect(route):
            url = urlparse(route.request.url)
            path = url.path
            if url.netloc != urlparse(base).netloc or route.request.method != "GET" or path.startswith("/api/"):
                unexpected.append(path)
                route.abort()
            else:
                route.continue_()
        page.route("**/*", protect)
        for width in widths:
            page.set_viewport_size({"width":width,"height":768 if width == 1366 else 844})
            for path in ["/?lang=fr","/atlas.html?lang=fr","/exemple/","/releve.html?lang=fr","/cas/","/avant-apres.html"]:
                assert page.goto(base+path).ok
                page.evaluate("document.fonts.ready")
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, path)
                if path == "/?lang=fr":
                    assert page.evaluate("document.scrollingElement.scrollHeight === innerHeight"), width
                    for selector in ("#brand", "#continue"):
                        box = page.locator(selector).bounding_box()
                        assert box and 0 <= box["y"] and box["y"]+box["height"] <= page.viewport_size["height"], (width, selector, box)
                    assert page.locator("#try-example").get_attribute("href") == "/mots-cles.html"
                    assert "releve=ikea&serie=complet" in page.locator("#cover-title").get_attribute("href")
                if path == "/atlas.html?lang=fr":
                    page.locator("#query:enabled").wait_for()
                    assert page.locator("#a").inner_text() == "1"
                    if width in (390,1366):
                        assert page.locator("#instrument-note").bounding_box()["y"] < page.viewport_size["height"]-18
        page.set_viewport_size({"width":390,"height":844})
        page.goto(base+"/?lang=fr")
        page.locator(".type-field.painted").wait_for()
        page.locator(".type-field").click()
        assert page.locator("#brand").evaluate("el => el === document.activeElement")
        # Compare actual pixels without sending the canvas image out of the browser.
        page.evaluate("window.originalImprint = document.querySelector('#imprint').toDataURL()")
        page.locator("#brand").fill("Éclat")
        page.wait_for_function("document.querySelector('#imprint').toDataURL() !== window.originalImprint")
        assert page.locator(".type-fallback").text_content() == "Éclat"
        page.locator("#menu summary").focus()
        page.keyboard.press("Enter")
        assert page.get_by_role("link", name="Études de cas").is_visible()
        page.keyboard.press("Escape")
        assert not page.locator("#menu").evaluate("el=>el.open")
        page.goto(base+"/analyse.html?lang=fr&exemple=blablacar")
        page.locator("#save-live:enabled").wait_for()
        assert page.locator("#rank").inner_text() == "Nº 4"
        assert page.locator("#verdict").inner_text() == "Marque citée"
        assert page.locator("#meaning.prompted").inner_text() == "La question nommait déjà BlaBlaCar."
        for width, height in [(320,568), (375,667), (844,390), (1366,650), (1440,900)]:
            page.set_viewport_size({"width":width,"height":height})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, height)
            for selector in ("#source-insight > h3", "#save-live"):
                control = page.locator(selector)
                control.scroll_into_view_if_needed()
                rect = control.bounding_box()
                assert rect and rect["y"] >= -1 and rect["y"] + rect["height"] <= height + 1, (width, height, selector, rect)
        page.set_viewport_size({"width":390,"height":844})
        page.locator("#meaning").scroll_into_view_if_needed()
        assert 0 <= page.locator("#meaning").bounding_box()["y"] < 844
        page.locator("#open-proof").focus()
        page.keyboard.press("Enter")
        assert page.get_by_role("dialog").is_visible()
        answer = page.locator("#response").inner_text()
        page.locator("#list-label").click()
        assert page.locator("#google-links li").count() == 9
        page.keyboard.press("Escape")
        assert page.locator("#open-proof").evaluate("el=>el===document.activeElement")
        with page.expect_download() as downloaded:
            page.locator("#save-live").click()
        assert answer and answer in downloaded.value.path().read_text(encoding="utf-8")
        page.goto(base+"/releve.html?lang=fr")
        page.locator("#proof-query").wait_for()
        assert page.locator("#proof-google .focused .place").inner_text() == "3"
        assert page.locator("#proof-ai .focused .place").inner_text() == "1"
        page.locator("#proof-query").select_option(index=1)
        assert page.locator("#proof-google .focused .place").inner_text() == "1"
        assert "Obsidian" in page.locator("#proof-ai").inner_text()
        page.locator("#try-example").click()
        page.locator("#questions input:checked").wait_for(state="attached")
        assert page.locator("#questions input:checked").input_value() == "notion alternative"
        page.goto(base+"/atlas.html?lang=fr")
        page.locator("#query:enabled").wait_for()
        plate = page.locator("#plate").bounding_box()
        x, y = plate["x"]+plate["width"]*.7, plate["y"]+plate["height"]*.5
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x-plate["width"]*.45, y, steps=8)
        page.mouse.up()
        assert page.locator("#view-claude").get_attribute("aria-pressed") == "true"
        assert page.locator("#evidence-items li").all_inner_texts() == ["Notion","Asana","ClickUp"]
        page.locator("#query").select_option("1")
        page.reload()
        assert page.locator("#query:enabled").input_value() == "1"
        assert page.locator("#view-name").inner_text() == "Claude."
        assert "Obsidian" in page.locator("#evidence-items li").all_inner_texts()
        images = []
        for side in ["claude", "google"]:
            page.locator("#view-" + side).press("Enter")
            with page.expect_download() as downloaded_image:
                page.locator("#save-print").click()
            image = downloaded_image.value
            assert image.suggested_filename == "nadelio-notion-"+side+"-2.png"
            data = image.path().read_bytes()
            assert data[:8] == b"\x89PNG\r\n\x1a\n" and struct.unpack(">II", data[16:24]) == (1440,1120)
            images.append(data)
        assert images[0] != images[1]
        assert page.locator("#evidence-items a").get_attribute("href") == "https://notion.so/compare"
        page.goto(base+"/atlas.html?lang=fr")
        for _ in range(12):
            page.keyboard.press("Tab")
            if page.locator("#ndl-demo-link").evaluate("el=>el===document.activeElement"):
                break
        assert page.locator("#ndl-demo-link").evaluate("el=>el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'")
        page.keyboard.press("Enter")
        page.wait_for_url("**/exemple/**")
        first = page.locator("#questions input").first
        first.focus()
        page.keyboard.press("ArrowRight")
        assert page.locator("#google-rank").inner_text()=="Rang 1"
        page.reload()
        assert page.locator("#questions input:checked").input_value()=="notion alternative"
        assert page.locator("#google-link").get_attribute("href")=="https://notion.so/compare"
        assert not page.locator("#cloud-panel").evaluate("el=>el.open")
        page.locator("#cloud-panel summary").click()
        assert page.locator("#cloud-caption").is_visible()
        assert "Notion" in page.locator("#cloud-caption").inner_text()
        with page.expect_download() as downloaded:
            page.locator("#export").click()
        note=downloaded.value.path().read_text(encoding="utf-8")
        assert "notion alternative" in note and "Obsidian" in note and "Transcription indisponible" in note
        page.goto(base+"/cas/")
        page.locator("#open-cover").click()
        assert "SNCF" in page.locator("#org").inner_text()
        assert page.locator("#sources a").first.get_attribute("href").startswith("https://www.sncf-connect.com/")
        page.locator("#decision").select_option(label="Préparer une correction")
        with page.expect_download() as casefile:
            page.locator("#download").click()
        assert "Préparer une correction" in casefile.value.path().read_text(encoding="utf-8")
        page.goto(base+"/avant-apres.html")
        for view in ["accueil","telephone","rapport","releve","cas"]:
            page.locator('.tabs a[href="#'+view+'"]').click()
            imgs=page.locator("#"+view+" img")
            for img in imgs.all():
                img.scroll_into_view_if_needed()
                assert img.evaluate("el=>el.decode().then(()=>el.naturalWidth>0)")
        assert page.locator("#references tbody tr").count()==11
        page.route("**/exemple/example.json", lambda route: route.fulfill(status=503,body=""))
        page.goto(base+"/?lang=en&vue=google")
        page.get_by_text("Archive unavailable.",exact=False).wait_for()
        assert page.locator("#g").inner_text()=="?" and page.locator("#query").is_disabled()
        assert not errors and not unexpected, (errors,unexpected)
        browser.close()
    result={"site":base,"widths":widths,"surfaces":6,"brand_input_and_submit_visible_at":widths,
            "keyboard_report_export":True,"question_survives_reload":True,"sncf_export":True,
            "print_drag":True,"view_and_query_survive_reload":True,"different_pngs_1440x1120":2,
            "paired_images":10,"references":11,"archive_failure_in_browser":True,
            "homepage_links_ikea_and_field_notes":True,"manual_page_compares_two_archived_questions":True,
            "unexpected_requests":unexpected,"js_errors":errors}
    output.write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding="utf-8")
    print(json.dumps(result))


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base",required=True)
    parser.add_argument("--browser",required=True)
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args()
    exercise(args.base.rstrip("/"),args.out,args.browser)
