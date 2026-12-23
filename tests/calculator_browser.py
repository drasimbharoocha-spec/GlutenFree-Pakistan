"""Browser-level regression checks for the standalone substitution calculator."""
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
URL = (ROOT / "client" / "calculator.html").as_uri()
errors = []

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(URL, wait_until="load")

    assert page.locator("#ingredient-grid .pill-btn").count() == 16, "expected 16 source ingredients"
    assert page.locator("#blend-parts .blend-part").count() > 0, "initial blend did not render"
    initial_hydration = page.locator("#hydration-ml").inner_text()

    # Run the calculator's own mathematical and persistence checks in a real browser.
    page.get_by_role("button", name="Reference & Tests").click()
    page.get_by_role("button", name="Run Tests").click()
    summary = page.locator("#test-summary").inner_text()
    rows = page.locator("#test-results .test-row").all_inner_texts()
    assert rows and all(row.startswith("PASS") for row in rows), f"calculator self-tests failed: {rows}"
    assert summary.startswith(f"{len(rows)} / {len(rows)}"), f"unexpected self-test summary: {summary}"

    # Ingredient selection must replace the available dish/blend and retain a valid result.
    page.get_by_role("button", name="Calculator").click()
    page.locator("#ingredient-grid .pill-btn").nth(1).click()
    assert page.locator("#dish-row .chip-btn").count() > 0, "dish options missing after ingredient change"
    page.locator("#amount-input").fill("400")
    page.locator("#unit-select").select_option("g")
    assert page.locator("#blend-parts .blend-part").count() > 0, "blend disappeared after amount change"
    assert page.locator("#hydration-ml").inner_text() != "", "hydration readout is empty"

    # Binder selection and recipe tray persistence.
    binder = page.locator("#binder-radios input[type=radio]").nth(1)
    binder.check()
    assert "0g" not in page.locator("#binder-readout").inner_text(), "binder selection did not recalculate"
    page.locator("#save-tray-btn").click()
    page.get_by_role("button", name="Recipe Tray").click()
    assert page.locator("#tray-list .tray-card").count() == 1, "saved recipe not rendered"
    page.get_by_role("button", name="Clear Tray").click()
    assert page.locator("#tray-list .tray-card").count() == 0, "clear tray did not clear saved recipe"

    assert not errors, "uncaught browser errors: " + "; ".join(errors)
    print(f"PASS: {len(rows)} calculator self-tests; ingredient, amount, binder, save and clear interactions; no browser errors.")
    browser.close()
