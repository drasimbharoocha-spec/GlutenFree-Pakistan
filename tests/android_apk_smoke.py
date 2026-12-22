#!/usr/bin/env python3
"""Black-box smoke tests for the installed Android APK using adb + Android UIAutomator.

This intentionally tests the APK on a real Android emulator, not a desktop browser.
It uses only the Android SDK tools already present on the GitHub Actions emulator runner.
"""
from __future__ import annotations

import argparse
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from pathlib import Path


def run(*args: str, check: bool = True, timeout: int = 30) -> str:
    p = subprocess.run(args, text=True, capture_output=True, timeout=timeout)
    if check and p.returncode:
        raise RuntimeError(f"Command failed ({p.returncode}): {' '.join(args)}\n{p.stdout}\n{p.stderr}")
    return p.stdout


def dump_ui() -> tuple[str, ET.Element]:
    run("adb", "shell", "uiautomator", "dump", "/sdcard/window.xml", timeout=40)
    raw = run("adb", "shell", "cat", "/sdcard/window.xml")
    start = raw.find("<?xml")
    if start < 0:
        raise RuntimeError(f"UIAutomator did not return XML: {raw[:500]}")
    xml = raw[start:].strip()
    root = ET.fromstring(xml)
    return xml, root


def nodes(root: ET.Element) -> list[ET.Element]:
    return list(root.iter("node"))


def all_text(root: ET.Element) -> str:
    return " ".join((n.attrib.get("text", "") + " " + n.attrib.get("content-desc", "")) for n in nodes(root)).lower()


def find_node(root: ET.Element, *, text: str | None = None, resource_id: str | None = None) -> ET.Element | None:
    for n in nodes(root):
        if text and text.lower() in (n.attrib.get("text", "") + " " + n.attrib.get("content-desc", "")).lower():
            return n
        if resource_id and n.attrib.get("resource-id", "").endswith("/" + resource_id):
            return n
    return None


def tap(node: ET.Element) -> None:
    bounds = node.attrib.get("bounds", "")
    # Format: [left,top][right,bottom]
    try:
        left_top, right_bottom = bounds.split("][")
        x1, y1 = map(int, left_top.strip("[]").split(","))
        x2, y2 = map(int, right_bottom.strip("[]").split(","))
    except Exception as e:
        raise RuntimeError(f"Cannot read UI bounds for node: {bounds}") from e
    run("adb", "shell", "input", "tap", str((x1 + x2) // 2), str((y1 + y2) // 2))


def type_text(value: str) -> None:
    safe = value.replace(" ", "%s")
    run("adb", "shell", "input", "text", safe)


def wait_for(predicate, *, seconds: int = 25, description: str = "condition"):
    deadline = time.time() + seconds
    last = None
    while time.time() < deadline:
        try:
            xml, root = dump_ui()
            if predicate(root):
                return xml, root
            last = all_text(root)
        except Exception as e:
            last = str(e)
        time.sleep(1)
    raise AssertionError(f"Timed out waiting for {description}. Last visible UI text: {last}")


def screenshot(out: Path, name: str) -> None:
    run("adb", "shell", "screencap", "-p", f"/sdcard/{name}.png")
    run("adb", "pull", f"/sdcard/{name}.png", str(out / f"{name}.png"))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--package", default="pk.glutencheck.app.test")
    ap.add_argument("--output", default="e2e-results")
    args = ap.parse_args()
    out = Path(args.output)
    out.mkdir(parents=True, exist_ok=True)
    checks: list[tuple[str, bool, str]] = []

    def check(name: str, ok: bool, detail: str = "") -> None:
        checks.append((name, ok, detail))
        print(f"{'PASS' if ok else 'FAIL'}: {name}" + (f" — {detail}" if detail else ""), flush=True)
        if not ok:
            raise AssertionError(name + (": " + detail if detail else ""))

    # Launch and first-run acknowledgement.
    run("adb", "shell", "am", "force-stop", args.package)
    run("adb", "shell", "monkey", "-p", args.package, "1")
    _, root = wait_for(lambda r: find_node(r, text="I understand") is not None or find_node(r, text="I have read") is not None,
                       seconds=30, description="first-run acknowledgement")
    screenshot(out, "01-first-launch")
    text = all_text(root)
    ack = find_node(root, text="I understand") or find_node(root, text="I have read")
    check("APK launches and displays first-run acknowledgement", ack is not None, text[:250])

    # Tap the acknowledgement in the app's current English copy.
    tap(ack)
    time.sleep(2)
    _, root = wait_for(lambda r: find_node(r, text="Products") is not None or find_node(r, text="Food & Grocery Products") is not None,
                       seconds=30, description="home screen after acknowledgement")
    screenshot(out, "02-home")
    text = all_text(root)
    check("home screen renders inside Android WebView", "gluten free pakistan" in text or "gluten-free" in text, text[:300])
    check("obsolete real-packs heading is absent", "real packs, not stock photos" not in text and "real packs" not in text, text[:400])

    # Open More then the converter. Test that the real calculator screen is present.
    more = find_node(root, text="More")
    if more:
        tap(more)
        time.sleep(1)
    _, root = wait_for(lambda r: find_node(r, text="More") is not None, seconds=10, description="navigation visible")
    converter = find_node(root, text="Kitchen Converter") or find_node(root, text="GF Kitchen Converter")
    if converter is None:
        # The web UI may label the tile "Kitchen tools" depending on screen size.
        converter = find_node(root, text="Kitchen tools")
    check("converter navigation entry is visible", converter is not None, all_text(root)[:500])
    if converter:
        tap(converter)
        time.sleep(3)
        screenshot(out, "03-converter")
        _, root = dump_ui()
        converter_text = all_text(root)
        check("converter opens in the installed APK", "convert" in converter_text or "ingredient" in converter_text, converter_text[:500])

    # Open scanner through the primary navigation or More.
    _, root = dump_ui()
    scan = find_node(root, text="Scan") or find_node(root, text="Product Scanner")
    if scan is None:
        more = find_node(root, text="More")
        if more:
            tap(more)
            time.sleep(1)
            _, root = dump_ui()
            scan = find_node(root, text="Scan") or find_node(root, text="Product Scanner")
    check("scanner navigation entry is visible", scan is not None, all_text(root)[:500])
    if scan:
        tap(scan)
        time.sleep(2)
        screenshot(out, "04-scanner")
        _, root = dump_ui()
        scan_text = all_text(root)
        check("scanner page opens inside Android APK", "barcode" in scan_text or "scan" in scan_text, scan_text[:500])

        # Submit a syntactically valid but deliberately unknown barcode.
        # Either an API miss or an online API error must lead to useful wider-web links,
        # never a false gluten-free verdict.
        barcode_input = None
        for node in nodes(root):
            hint = (node.attrib.get("text", "") + " " + node.attrib.get("content-desc", "") + " " + node.attrib.get("hint", "")).lower()
            if "barcode number" in hint or (node.attrib.get("class", "").endswith("EditText") and "barcode" in hint):
                barcode_input = node
                break
        check("manual barcode field is exposed to Android accessibility", barcode_input is not None, scan_text[:500])
        if barcode_input:
            tap(barcode_input)
            run("adb", "shell", "input", "text", "9999999999999")
            _, root = dump_ui()
            lookup_button = find_node(root, text="Look up") or find_node(root, text="Search")
            check("manual barcode lookup button is visible", lookup_button is not None, all_text(root)[:400])
            if lookup_button:
                tap(lookup_button)
                _, root = wait_for(lambda r: "search google" in all_text(r) or "search the wider web" in all_text(r)
                                   or "view open food facts record" in all_text(r),
                                   seconds=35, description="online barcode lookup result or web-search fallback")
                result_text = all_text(root)
                screenshot(out, "05-barcode-result")
                check("unknown barcode produces an external lookup result or web-search fallback",
                      "search google" in result_text or "search the wider web" in result_text
                      or "view open food facts record" in result_text,
                      result_text[:700])
                check("external barcode result is not presented as verified gluten-free",
                      "unverified" in result_text or "not been assessed" in result_text or "not a gluten-free verdict" in result_text,
                      result_text[:700])

    # Verify app process remains alive and capture diagnostics.
    pid = run("adb", "shell", "pidof", args.package, check=False).strip()
    check("Android app process remains alive after navigation", bool(pid), "pid=" + pid)
    screenshot(out, "06-final-screen")

    (out / "summary.txt").write_text(
        "\n".join(f"{'PASS' if ok else 'FAIL'} {name} {detail}" for name, ok, detail in checks) + "\n",
        encoding="utf-8",
    )
    print(f"\n{sum(ok for _, ok, _ in checks)}/{len(checks)} Android APK smoke checks passed.", flush=True)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"ANDROID APK E2E FAILED: {exc}", file=sys.stderr, flush=True)
        raise
