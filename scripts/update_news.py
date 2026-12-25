#!/usr/bin/env python3
"""Refresh the curated Gluten Free Pakistan news feed.

Only public RSS/Atom and PubMed citation metadata are imported. Full articles are
never copied. A failed source does not erase its previous entries.
"""
from __future__ import annotations

import datetime as dt
import email.utils
import hashlib
import html
import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE_FILE = ROOT / "data" / "news_sources.json"
NEWS_FILE = ROOT / "data" / "news.json"
USER_AGENT = "GlutenFreePakistanNewsBot/1.0 (+https://github.com/drasimbharoocha-spec/GlutenFree-Pakistan)"
TIMEOUT = 25
MAX_FEED_ITEMS = 18
MAX_TOTAL_ITEMS = 100
RELEVANT_ALERT = re.compile(
    r"\b(gluten|wheat|barley|rye|oats?|undeclared allergen|allergen|"
    r"food allergy|mislabel(?:ed|led|ling)?|label(?:ling|ing) error|"
    r"incorrect label|wrong label)\b", re.I
)


class TextOnly(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data)

    def text(self):
        return re.sub(r"\s+", " ", html.unescape(" ".join(self.parts))).strip()


def strip_html(value: str, limit: int = 420) -> str:
    parser = TextOnly()
    try:
        parser.feed(value or "")
        result = parser.text()
    except Exception:
        result = re.sub(r"<[^>]*>", " ", value or "")
    result = re.sub(r"\s+", " ", html.unescape(result)).strip()
    if len(result) > limit:
        result = result[:limit].rsplit(" ", 1)[0].rstrip(" ,;:") + "…"
    return result


def request_bytes(url: str) -> bytes:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, application/json, */*",
        },
    )
    with urllib.request.urlopen(req, timeout=TIMEOUT) as response:
        return response.read(4_000_000)


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower()


def first_text(node: ET.Element, names: set[str]) -> str:
    for child in node.iter():
        if child is node:
            continue
        if local_name(child.tag) in names and child.text:
            value = child.text.strip()
            if value:
                return value
    return ""


def parse_date(value: str | None) -> str | None:
    if not value:
        return None
    value = value.strip()
    try:
        date = email.utils.parsedate_to_datetime(value)
        if date.tzinfo is None:
            date = date.replace(tzinfo=dt.timezone.utc)
        return date.astimezone(dt.timezone.utc).date().isoformat()
    except (TypeError, ValueError, OverflowError):
        pass
    try:
        date = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        if date.tzinfo is None:
            date = date.replace(tzinfo=dt.timezone.utc)
        return date.astimezone(dt.timezone.utc).date().isoformat()
    except ValueError:
        pass
    try:
        return dt.date.fromisoformat(value[:10]).isoformat()
    except ValueError:
        return None


def region_key(source: dict) -> str:
    if source.get("region_key"):
        return source["region_key"]
    region = str(source.get("region", "")).lower()
    if "pakistan" in region:
        return "PK"
    if "united states" in region:
        return "US"
    if "kingdom" in region:
        return "UK"
    return "INTL"


def article_id(source_id: str, url: str) -> str:
    return hashlib.sha256((source_id + "|" + url).encode("utf-8")).hexdigest()[:20]


def normalise_article(source: dict, title: str, url: str, summary: str, date_value: str | None) -> dict | None:
    title = strip_html(title, 220)
    summary = strip_html(summary, 420)
    url = html.unescape((url or "").strip())
    if not title or not url.startswith(("https://", "http://")):
        return None
    if source.get("filter_relevant_alerts") and not RELEVANT_ALERT.search(title + " " + summary):
        return None
    return {
        "id": article_id(source["id"], url),
        "source_id": source["id"],
        "source_name": source["name"],
        "category": source.get("category", "general"),
        "region": source.get("region", "International"),
        "region_key": region_key(source),
        "date": parse_date(date_value),
        "title_en": title,
        "summary_en": summary,
        "url": url,
    }


def parse_feed(source: dict) -> list[dict]:
    raw = request_bytes(source["feed_url"])
    try:
        root = ET.fromstring(raw)
    except ET.ParseError as exc:
        raise ValueError("response was not valid RSS/Atom XML") from exc
    root_name = local_name(root.tag)
    if root_name not in {"rss", "feed", "rdf"}:
        raise ValueError(f"unexpected feed root: {root_name}")
    nodes = [node for node in root.iter() if local_name(node.tag) in {"item", "entry"}]
    results = []
    for node in nodes[:MAX_FEED_ITEMS * 3]:
        title = first_text(node, {"title"})
        summary = first_text(node, {"description", "summary", "content", "encoded"})
        date_value = first_text(node, {"pubdate", "published", "updated", "date", "issued"})
        url = ""
        for child in node:
            name = local_name(child.tag)
            if name == "link":
                url = child.attrib.get("href") or (child.text or "").strip()
                if url:
                    break
        if not url:
            url = first_text(node, {"guid", "id"})
        if url and url.startswith("urn:"):
            url = ""
        article = normalise_article(source, title, url, summary, date_value)
        if article:
            results.append(article)
        if len(results) >= MAX_FEED_ITEMS:
            break
    return results


def fetch_pubmed(source: dict) -> list[dict]:
    term = '("Celiac Disease"[Mesh] OR celiac[Title/Abstract] OR coeliac[Title/Abstract]) AND ("Gluten-Free Diet"[Mesh] OR "gluten-free"[Title/Abstract] OR "gluten free"[Title/Abstract])'
    query = urllib.parse.urlencode({
        "db": "pubmed", "term": term, "sort": "date", "retmax": "20",
        "retmode": "json", "tool": "GlutenFreePakistan",
        "email": "dr.asimbharoocha@gmail.com",
    })
    data = json.loads(request_bytes("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?" + query))
    ids = data.get("esearchresult", {}).get("idlist", [])
    if not ids:
        return []
    summary_query = urllib.parse.urlencode({
        "db": "pubmed", "id": ",".join(ids), "retmode": "json",
        "tool": "GlutenFreePakistan", "email": "dr.asimbharoocha@gmail.com",
    })
    summaries = json.loads(request_bytes("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?" + summary_query))
    result = summaries.get("result", {})
    articles = []
    for uid in ids:
        entry = result.get(uid)
        if not isinstance(entry, dict):
            continue
        title = strip_html(entry.get("title", ""), 220)
        if not title:
            continue
        url = f"https://pubmed.ncbi.nlm.nih.gov/{uid}/"
        pubdate = entry.get("pubdate") or entry.get("sortpubdate") or ""
        article = normalise_article(
            source, title, url,
            "PubMed citation. Open the original record for the abstract, authors and publication details.",
            pubdate,
        )
        if article:
            articles.append(article)
    return articles[:MAX_FEED_ITEMS]


def main() -> int:
    if not SOURCE_FILE.exists():
        print(f"Missing source registry: {SOURCE_FILE}", file=sys.stderr)
        return 1
    sources_doc = json.loads(SOURCE_FILE.read_text(encoding="utf-8"))
    old_doc = json.loads(NEWS_FILE.read_text(encoding="utf-8")) if NEWS_FILE.exists() else {"items": []}
    old_items = old_doc.get("items", [])
    fresh_by_source: dict[str, list[dict]] = {}
    successes = 0

    for source in sources_doc.get("sources", []):
        source_id = source.get("id")
        if not source_id or source.get("delivery") != "feed":
            continue
        try:
            if source_id == "pubmed":
                items = fetch_pubmed(source)
            else:
                items = parse_feed(source)
            fresh_by_source[source_id] = items
            successes += 1
            print(f"OK {source_id}: {len(items)} item(s)")
        except Exception as exc:
            print(f"WARN {source_id}: {type(exc).__name__}: {exc}; keeping previous items")

    if successes == 0:
        print("No feed source could be refreshed; previous news data left unchanged.")
        return 0

    failed_sources = {
        source["id"] for source in sources_doc.get("sources", [])
        if source.get("delivery") == "feed" and source.get("id") not in fresh_by_source
    }
    manual_sources = {
        source.get("id") for source in sources_doc.get("sources", [])
        if source.get("delivery") != "feed"
    }
    # Keep curated local items as well as cached items from temporarily failed feeds.
    merged = {
        item.get("id"): item for item in old_items
        if item.get("id") and (
            item.get("source_id") in failed_sources
            or item.get("source_id") in manual_sources
        )
    }
    for items in fresh_by_source.values():
        for item in items:
            merged[item["id"]] = item

    ordered = sorted(
        merged.values(),
        key=lambda item: (item.get("date") or "", item.get("title_en") or ""),
        reverse=True,
    )[:MAX_TOTAL_ITEMS]
    payload = {
        "schema_version": 1,
        "updated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "items": ordered,
    }
    NEWS_FILE.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Updated news feed: {len(ordered)} item(s) from {successes} refreshed source(s).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
