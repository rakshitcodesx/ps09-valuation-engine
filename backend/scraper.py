"""PS-09 Scraper & Normalization Pipeline — Real Indian Marketplace Listings.

Fetches used/renewed/refurbished smartphone listings directly from Amazon
India search results, extracts the real listed ₹ price, parses model name,
storage (GB), and condition grade from each listing title, computes
age_months from a verified model launch-date table, runs _normalise() and
_iqr_filter(), and persists to backend/data/scraped_sales.json.

Sources (all public, no login required)
----------------------------------------
  https://www.amazon.in/s?k=apple+iphone+renewed&i=electronics
  https://www.amazon.in/s?k=samsung+galaxy+renewed&i=electronics
  https://www.amazon.in/s?k=oneplus+refurbished&i=electronics
  https://www.amazon.in/s?k=apple+iphone+refurbished&i=electronics

Override with environment variable SCRAPER_SOURCE_URLS (comma-separated).

Failure policy
--------------
If all source URLs fail, or fewer than MIN_VALID_LISTINGS valid records
survive normalisation + IQR filtering, run_scrape_pipeline() raises
ScraperError with the real reason.  The cache is never written on error
and no synthetic data is ever substituted.
"""

from __future__ import annotations

import json
import math
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from bs4 import BeautifulSoup

# ---------------------------------------------------------------------------
# Paths & constants
# ---------------------------------------------------------------------------

DATA_DIR = Path(__file__).parent / "data"
CACHE_FILE = DATA_DIR / "scraped_sales.json"

MIN_VALID_LISTINGS = 5
_HTTP_TIMEOUT = 15  # seconds per request

# ---------------------------------------------------------------------------
# Source URLs
# ---------------------------------------------------------------------------

_DEFAULT_SOURCE_URLS: list[str] = [
    "https://www.amazon.in/s?k=apple+iphone+renewed&i=electronics",
    "https://www.amazon.in/s?k=samsung+galaxy+renewed&i=electronics",
    "https://www.amazon.in/s?k=oneplus+refurbished&i=electronics",
    "https://www.amazon.in/s?k=apple+iphone+refurbished&i=electronics",
]

SOURCE_URLS: list[str] = (
    [u.strip() for u in os.environ["SCRAPER_SOURCE_URLS"].split(",") if u.strip()]
    if os.environ.get("SCRAPER_SOURCE_URLS")
    else _DEFAULT_SOURCE_URLS
)

# ---------------------------------------------------------------------------
# Custom exception
# ---------------------------------------------------------------------------

class ScraperError(RuntimeError):
    """Raised when the pipeline cannot produce MIN_VALID_LISTINGS real listings."""


# ---------------------------------------------------------------------------
# HTTP client helpers
# ---------------------------------------------------------------------------

_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-IN,en;q=0.9",
    "Accept-Encoding": "gzip, deflate, br",
}


def _fetch_html(url: str, client: httpx.Client) -> str:
    """GET *url* and return the response body as a string.

    Raises ScraperError on any network, timeout, or HTTP error.
    """
    try:
        resp = client.get(url, timeout=_HTTP_TIMEOUT, follow_redirects=True)
    except httpx.TimeoutException as exc:
        raise ScraperError(f"Timeout fetching {url}: {exc}") from exc
    except httpx.RequestError as exc:
        raise ScraperError(f"Network error fetching {url}: {exc}") from exc

    if resp.status_code != 200:
        raise ScraperError(
            f"HTTP {resp.status_code} from {url}"
        )
    return resp.text


# ---------------------------------------------------------------------------
# Model launch-date table (title fragment → (year, month))
# Longest/most-specific fragments must come first so the first match wins.
# ---------------------------------------------------------------------------

_LAUNCH_DATES: list[tuple[str, int, int]] = [
    # ---- Catalog models (phoneCatalog.js) — must come first (most specific) ----
    # Apple iPhone catalog
    ("iphone 18 pro max",   2026, 9),
    ("iphone 18 pro",       2026, 9),
    ("iphone 17 pro max",   2025, 9),
    ("iphone 17 pro",       2025, 9),
    ("iphone 17",           2025, 9),
    # Samsung catalog
    ("galaxy s26 ultra",    2026, 3),
    ("galaxy s26+",         2026, 2),
    ("galaxy s26 plus",     2026, 2),
    ("galaxy s26",          2026, 2),
    ("galaxy z fold 8",     2026, 7),
    # Redmi catalog
    ("redmi note 17 pro max", 2026, 9),
    ("redmi note 17 pro",   2026, 9),
    ("redmi note 17",       2026, 8),
    ("redmi turbo 5",       2026, 6),
    ("redmi 17 5g",         2026, 9),
    ("redmi 17",            2026, 9),
    # OnePlus catalog (also covered below, but listed here for clarity)
    # Google Pixel catalog
    ("pixel 9 pro xl",      2024, 8),
    ("pixel 9 pro",         2024, 8),
    ("pixel 9",             2024, 8),
    ("pixel 8a",            2024, 5),
    ("pixel 8 pro",         2023, 10),
    # ---- Extended historical models ----
    # Apple iPhone
    ("iphone 16 pro max",   2024, 9),
    ("iphone 16 pro",       2024, 9),
    ("iphone 16 plus",      2024, 9),
    ("iphone 16",           2024, 9),
    ("iphone 15 pro max",   2023, 9),
    ("iphone 15 pro",       2023, 9),
    ("iphone 15 plus",      2023, 9),
    ("iphone 15",           2023, 9),
    ("iphone 14 pro max",   2022, 9),
    ("iphone 14 pro",       2022, 9),
    ("iphone 14 plus",      2022, 9),
    ("iphone 14",           2022, 9),
    ("iphone 13 pro max",   2021, 9),
    ("iphone 13 pro",       2021, 9),
    ("iphone 13 mini",      2021, 9),
    ("iphone 13",           2021, 9),
    ("iphone 12 pro max",   2020, 10),
    ("iphone 12 pro",       2020, 10),
    ("iphone 12 mini",      2020, 10),
    ("iphone 12",           2020, 10),
    ("iphone se 3",         2022, 3),
    ("iphone se 2",         2020, 4),
    ("iphone se",           2022, 3),   # most recent SE variant default
    ("iphone 11 pro max",   2019, 9),
    ("iphone 11 pro",       2019, 9),
    ("iphone 11",           2019, 9),
    ("iphone xs max",       2018, 9),
    ("iphone xs",           2018, 9),
    ("iphone xr",           2018, 10),
    ("iphone x",            2017, 11),
    ("iphone 8 plus",       2017, 9),
    ("iphone 8",            2017, 9),
    ("iphone 7 plus",       2016, 9),
    ("iphone 7",            2016, 9),
    # Samsung Galaxy S
    ("galaxy s25 ultra",    2025, 1),
    ("galaxy s25+",         2025, 1),
    ("galaxy s25 fe",       2025, 6),
    ("galaxy s25",          2025, 1),
    ("galaxy s24 ultra",    2024, 1),
    ("galaxy s24+",         2024, 1),
    ("galaxy s24 fe",       2024, 10),
    ("galaxy s24",          2024, 1),
    ("galaxy s23 ultra",    2023, 2),
    ("galaxy s23+",         2023, 2),
    ("galaxy s23 fe",       2023, 10),
    ("galaxy s23",          2023, 2),
    ("galaxy s22 ultra",    2022, 2),
    ("galaxy s22+",         2022, 2),
    ("galaxy s22",          2022, 2),
    ("galaxy s21 ultra",    2021, 1),
    ("galaxy s21+",         2021, 1),
    ("galaxy s21 fe",       2022, 1),
    ("galaxy s21",          2021, 1),
    ("galaxy s20 ultra",    2020, 3),
    ("galaxy s20+",         2020, 3),
    ("galaxy s20 fe",       2020, 10),
    ("galaxy s20",          2020, 3),
    # Samsung Galaxy A (popular India models)
    ("galaxy a56",          2025, 2),
    ("galaxy a55",          2024, 3),
    ("galaxy a54",          2023, 3),
    ("galaxy a53",          2022, 4),
    ("galaxy a52s",         2021, 9),
    ("galaxy a52",          2021, 3),
    ("galaxy a36",          2025, 3),
    ("galaxy a35",          2024, 3),
    ("galaxy a34",          2023, 3),
    ("galaxy a33",          2022, 3),
    ("galaxy a26",          2025, 3),
    ("galaxy a25",          2023, 12),
    ("galaxy a24",          2023, 4),
    ("galaxy a23",          2022, 4),
    ("galaxy a16",          2024, 11),
    ("galaxy a15",          2023, 12),
    ("galaxy a14",          2023, 1),
    ("galaxy f70",          2024, 10),
    ("galaxy f56",          2025, 2),
    ("galaxy f55",          2024, 7),
    ("galaxy f54",          2023, 6),
    # OnePlus
    ("oneplus 13r",         2025, 1),
    ("oneplus 13",          2025, 1),
    ("oneplus 12r",         2024, 2),
    ("oneplus 12",          2024, 1),
    ("oneplus 11r",         2023, 2),
    ("oneplus 11",          2023, 2),
    ("oneplus 10 pro",      2022, 1),
    ("oneplus 10r",         2022, 4),
    ("oneplus 10",          2022, 4),
    ("oneplus 9 pro",       2021, 3),
    ("oneplus 9r",          2021, 4),
    ("oneplus 9",           2021, 3),
    ("oneplus nord ce 4",   2024, 5),
    ("oneplus nord ce 3",   2023, 7),
    ("oneplus nord ce 2",   2022, 2),
    ("oneplus nord ce",     2021, 6),
    ("oneplus nord 4",      2024, 7),
    ("oneplus nord 3",      2023, 7),
    ("oneplus nord 2t",     2022, 5),
    ("oneplus nord 2",      2021, 7),
    ("oneplus nord n6",     2024, 10),
    ("oneplus nord",        2020, 7),
    # Pixel
    ("pixel 9 pro xl",      2024, 8),
    ("pixel 9 pro",         2024, 8),
    ("pixel 9",             2024, 8),
    ("pixel 8 pro",         2023, 10),
    ("pixel 8a",            2024, 5),
    ("pixel 8",             2023, 10),
    ("pixel 7 pro",         2022, 10),
    ("pixel 7a",            2023, 5),
    ("pixel 7",             2022, 10),
    ("pixel 6 pro",         2021, 10),
    ("pixel 6a",            2022, 7),
    ("pixel 6",             2021, 10),
]


def _age_months(title_lower: str) -> float | None:
    """Return age in months from known launch date, or None if unrecognised."""
    now = datetime.now(timezone.utc)
    for fragment, year, month in _LAUNCH_DATES:
        if fragment in title_lower:
            launch = datetime(year, month, 1, tzinfo=timezone.utc)
            delta_months = (now - launch).days / 30.44
            return max(1.0, round(delta_months, 1))
    return None


# ---------------------------------------------------------------------------
# Storage extraction
# ---------------------------------------------------------------------------

def _storage_gb(title: str) -> float | None:
    """Extract storage GB from title, or None if not found."""
    m = re.search(r'(\d+)\s*TB\b', title, re.IGNORECASE)
    if m:
        return float(int(m.group(1)) * 1024)

    # Handle "RAM+Storage" format: "4GB+64GB", "8GB+128GB"
    m = re.search(r'\d+\s*GB\s*\+\s*(\d+)\s*GB', title, re.IGNORECASE)
    if m:
        gb = int(m.group(1))
        if gb >= 32:
            return float(gb)

    # Match e.g. "128 GB", "256GB", "512 GB Storage"
    # Scan all GB mentions and pick the largest that looks like storage (≥32 GB)
    hits = [int(x) for x in re.findall(r'\b(\d+)\s*GB\b', title, re.IGNORECASE)]
    storage_hits = [h for h in hits if h >= 32]
    if storage_hits:
        return float(max(storage_hits))

    return None


# ---------------------------------------------------------------------------
# Condition inference from title keywords
# ---------------------------------------------------------------------------

def _condition_from_title(
    title_lower: str,
    source_url: str = "",
) -> tuple[float, float] | None:
    """Return (condition_factor, battery_pct) for a genuine used listing.

    Returns None when the listing is brand-new retail and must be skipped.

    Used-marker gate
    ----------------
    Amazon's "Renewed" badge is JS-rendered and absent from server HTML, so
    the title itself will not contain "renewed" for phone listings.  The URL
    is the reliable signal: if the search query contains "renewed" or
    "refurbished" the whole page is a secondhand results page.

    Title keywords (when present) refine the condition tier:
      "renewed premium" / "certified renewed" -> Mint  (1.00, 93)
      "renewed" in title                      -> Good  (0.88, 87)
      any other used-URL page                 -> Good  (0.88, 87)  [default]
      "refurbished" / "open box" in title     -> Fair  (0.75, 80)
    """
    _URL_USED_MARKERS = ("renewed", "refurbished", "open+box", "pre-owned", "used")
    _TITLE_USED_MARKERS = (
        "renewed", "refurbished", "open box", "open-box",
        "unboxed", "pre-owned", "preowned", "certified",
        "secondhand", "second hand", "second-hand", "used",
    )
    source_lower = source_url.lower()
    url_is_used = any(m in source_lower for m in _URL_USED_MARKERS)
    title_is_used = any(m in title_lower for m in _TITLE_USED_MARKERS)

    if not url_is_used and not title_is_used:
        return None   # brand-new retail listing — exclude from used comps

    # Grade from title when available; fall back to URL-implied "Good"
    if "renewed premium" in title_lower or "certified renewed" in title_lower:
        return 1.00, 93.0
    if "renewed" in title_lower:
        return 0.88, 87.0
    if "refurbished" in title_lower or "open box" in title_lower or "open-box" in title_lower:
        return 0.75, 80.0
    if url_is_used and "refurbished" in source_lower:
        return 0.75, 80.0
    return 0.88, 87.0   # URL says renewed, no title override → Good

# ---------------------------------------------------------------------------
# INR price extraction from Amazon HTML
# ---------------------------------------------------------------------------

_PRICE_FLOOR = 2_000
_PRICE_CEILING = 500_000  # ₹5 lakh ceiling; above = new/accessory noise


def _extract_price_inr(item_soup: BeautifulSoup) -> int | None:
    """Extract INR price (integer rupees) from a single search result card."""
    whole_el = item_soup.select_one(".a-price-whole")
    if not whole_el:
        return None
    raw = whole_el.get_text(strip=True).replace(",", "").replace(".", "")
    try:
        price = int(raw)
    except ValueError:
        return None
    if price < _PRICE_FLOOR or price > _PRICE_CEILING:
        return None
    return price


# ---------------------------------------------------------------------------
# Full title extraction from an Amazon search card
# ---------------------------------------------------------------------------

def _extract_title(item_soup: BeautifulSoup) -> str:
    """Return the longest text node containing a phone model or storage mention."""
    best = ""
    for el in item_soup.find_all(string=True):
        t = el.strip()
        if re.search(
            r'(?:iPhone|Samsung|Galaxy|OnePlus|Renewed|Refurbished|\d+\s*GB)',
            t, re.IGNORECASE
        ) and len(t) > len(best):
            best = t
    return best.strip()


# ---------------------------------------------------------------------------
# Parse one Amazon search-results page
# ---------------------------------------------------------------------------

def _parse_amazon_page(html: str, source_url: str) -> list[dict[str, Any]]:
    """Extract candidate listing dicts from one Amazon search result page."""
    soup = BeautifulSoup(html, "html.parser")
    cards = soup.select('[data-component-type="s-search-result"]')
    rows: list[dict[str, Any]] = []

    for card in cards:
        asin = card.get("data-asin", "")
        price = _extract_price_inr(card)
        if price is None:
            continue

        title = _extract_title(card)
        if not title:
            continue

        title_lower = title.lower()

        # Must recognise the model to compute age; skip accessories/cases/chargers
        age = _age_months(title_lower)
        if age is None:
            continue

        storage = _storage_gb(title)
        if storage is None:
            continue

        cond_result = _condition_from_title(title_lower, source_url)
        if cond_result is None:
            # No secondhand/refurbished marker — brand-new retail; skip
            continue
        cond_factor, battery = cond_result

        # Build a clean label: keep model + colour only, strip long spec sentences.
        # Amazon iPhone titles: "iPhone 16 128 GB: ... specs ...; Colour"
        # Amazon Samsung titles: "Galaxy S25 Ultra 5G AI Smartphone (Colour, ...)"
        # Strategy: take text before first colon, pipe, or semicolon; then trim.
        label = re.split(r'\s*[:;|]\s*', title)[0].strip()
        # Remove spec noise: "5G Mobile Phone", "AI Smartphone", "Smartphone", etc.
        label = re.sub(r'\b(?:5G\s+Mobile\s+Phone|AI\s+Smartphone|Smartphone)\b', '', label, flags=re.IGNORECASE)
        # Remove RAM mentions like "12GB RAM", "8 GB RAM", "RAM+storage" prefixes
        label = re.sub(r'\b\d+\s*GB\s*RAM\b', '', label, flags=re.IGNORECASE)
        label = re.sub(r'\b\d+\s*GB\s*\+\s*', '', label, flags=re.IGNORECASE)
        # Collapse extra whitespace and trailing punctuation
        label = re.sub(r'\s{2,}', ' ', label).strip(', ()')

        # Annotate condition in label if no grade keyword already present
        if not re.search(r'(?:Renewed|Refurbished|Open\s*[Bb]ox)', label):
            grade = "Mint" if cond_factor >= 0.95 else ("Good" if cond_factor >= 0.83 else "Fair")
            label = f"{label} ({grade})"

        rows.append({
            "id": f"AMZ-{asin}",
            "label": label,
            "age_months": age,
            "storage_gb": storage,
            "sale_price": float(price),
            "condition_factor": cond_factor,
            "battery_pct": battery,
            "source": source_url,
        })

    return rows


# ---------------------------------------------------------------------------
# IQR outlier filter
# ---------------------------------------------------------------------------

def _iqr_filter(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Remove records whose sale_price is beyond 1.5 × IQR from the quartiles."""
    if len(records) < 6:
        return records
    prices = sorted(r["sale_price"] for r in records)
    n = len(prices)

    def _q(ratio: float) -> float:
        pos = ratio * (n - 1)
        lo, hi = int(math.floor(pos)), int(math.ceil(pos))
        return prices[lo] * (1.0 - (pos - lo)) + prices[hi] * (pos - lo)

    q1, q3 = _q(0.25), _q(0.75)
    iqr = q3 - q1
    lo_bound = q1 - 1.5 * iqr
    hi_bound = q3 + 1.5 * iqr
    return [r for r in records if lo_bound <= r["sale_price"] <= hi_bound]


# ---------------------------------------------------------------------------
# Normalise raw row → estimator-compatible SaleRecord dict
# ---------------------------------------------------------------------------

def _normalise(
    record: dict[str, Any],
    idx: int,
    brand: str | None = None,
    model: str | None = None,
) -> dict[str, Any]:
    item: dict[str, Any] = {
        "id": str(record.get("id", f"SCR-{idx + 1:03d}")),
        "label": str(record.get("label", f"Scraped #{idx + 1}")).strip(),
        "age_months": max(0, int(round(float(record["age_months"])))),
        "storage_gb": max(1.0, float(record["storage_gb"])),
        "sale_price": max(1.0, float(record["sale_price"])),
        "condition_factor": max(0.1, min(2.0, float(record.get("condition_factor", 1.0)))),
        "battery_pct": max(0.0, min(100.0, float(record.get("battery_pct", 90.0)))),
        "source": str(record.get("source", "")),
    }
    rec_brand = record.get("brand") or brand
    rec_model = record.get("model") or model
    if rec_brand:
        item["brand"] = str(rec_brand)
    if rec_model:
        item["model"] = str(rec_model)
    return item


def _is_valid_raw(record: dict[str, Any]) -> bool:
    for key in ("age_months", "storage_gb", "sale_price"):
        v = record.get(key)
        if not isinstance(v, (int, float)) or not math.isfinite(float(v)):
            return False
        if key != "age_months" and float(v) <= 0:
            return False
    return True


# ---------------------------------------------------------------------------
# Deduplication — keep the lower-priced listing when ASIN repeats
# ---------------------------------------------------------------------------

def _deduplicate(records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: dict[str, dict[str, Any]] = {}
    for rec in records:
        key = rec["id"]
        if key not in seen or rec["sale_price"] < seen[key]["sale_price"]:
            seen[key] = rec
    return list(seen.values())


# ---------------------------------------------------------------------------
# Targeted URL builder
# ---------------------------------------------------------------------------

# Maps brand display names (from phoneCatalog.js) to their Amazon search terms.
_BRAND_SEARCH_TERMS: dict[str, list[str]] = {
    "Apple (iPhone)": ["apple iphone"],
    "Samsung":        ["samsung galaxy"],
    "Redmi":          ["redmi"],
    "OnePlus":        ["oneplus"],
    "Google Pixel":   ["google pixel"],
}

_RENEWAL_SUFFIXES = ["renewed", "refurbished"]


def build_search_urls(brand: str | None, model: str | None) -> list[str]:
    """Return ordered Amazon India search URLs for the given brand/model.

    Strategy
    --------
    1. If both brand and model are given, produce two exact-model URLs
       (one per renewal suffix) so we get real ₹ comps for that specific
       phone.  Add two brand-level fallback URLs in case the model has
       very few listings.
    2. If only brand is given, produce brand-level URLs.
    3. If neither is given, return DEFAULT_SOURCE_URLS.
    """
    base = "https://www.amazon.in/s?k={query}&i=electronics"

    if brand and model:
        # Normalise model name for URL: lowercase, collapse spaces
        model_slug = model.lower().strip()
        # Remove brand prefix if present (e.g. "Apple (iPhone)" → keep model as-is)
        # Build exact-model queries first
        urls: list[str] = []
        for suffix in _RENEWAL_SUFFIXES:
            query = f"{model_slug} {suffix}".replace(" ", "+")
            urls.append(base.format(query=query))
        # Brand-level fallback
        brand_terms = _BRAND_SEARCH_TERMS.get(brand, [brand.lower()])
        for bt in brand_terms:
            for suffix in _RENEWAL_SUFFIXES[:1]:   # just "renewed" for fallback
                query = f"{bt} {suffix}".replace(" ", "+")
                urls.append(base.format(query=query))
        return urls

    if brand:
        brand_terms = _BRAND_SEARCH_TERMS.get(brand, [brand.lower()])
        urls = []
        for bt in brand_terms:
            for suffix in _RENEWAL_SUFFIXES:
                query = f"{bt} {suffix}".replace(" ", "+")
                urls.append(base.format(query=query))
        return urls

    return list(SOURCE_URLS)


def _merge_with_existing_cache(new_records: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Merge newly scraped records with existing cached comps by ID without wiping other brands."""
    existing = load_cached_sales()
    existing_sales = existing.get("sales", []) if isinstance(existing, dict) else []
    merged_by_id: dict[str, dict[str, Any]] = {}
    for rec in existing_sales:
        rec_id = rec.get("id")
        if rec_id:
            merged_by_id[str(rec_id)] = rec
    for rec in new_records:
        rec_id = rec.get("id")
        if rec_id:
            merged_by_id[str(rec_id)] = rec
    return list(merged_by_id.values())


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def run_scrape_pipeline(
    brand: str | None = None,
    model: str | None = None,
) -> dict[str, Any]:
    """Fetch → parse → deduplicate → normalise → IQR-filter → persist.

    When *brand* and/or *model* are supplied, the scrape is targeted at
    Amazon India listings for that phone family instead of the default
    broad search URLs.

    Raises ScraperError if fewer than MIN_VALID_LISTINGS valid real listings
    survive the full pipeline.  Never writes synthetic data to the cache.
    """
    urls = build_search_urls(brand, model)
    all_raw: list[dict[str, Any]] = []
    fetch_errors: list[str] = []
    domains_hit: list[str] = []

    with httpx.Client(headers=_HEADERS) as client:
        for url in urls:
            try:
                html = _fetch_html(url, client)
                rows = _parse_amazon_page(html, url)
                all_raw.extend(rows)
                if rows:
                    # polite delay between pages
                    time.sleep(0.8)
                    domain = re.sub(r'^https?://([^/]+).*', r'\1', url)
                    if domain not in domains_hit:
                        domains_hit.append(domain)
            except ScraperError as exc:
                fetch_errors.append(str(exc))

    if not all_raw:
        detail = (" | ".join(fetch_errors)) if fetch_errors else "No listings parsed from any URL."
        raise ScraperError(
            f"Scrape returned 0 candidate listings across {len(urls)} URL(s). "
            f"Errors: {detail}"
        )

    # Deduplicate by ASIN
    deduped = _deduplicate(all_raw)

    # Validate & normalise
    normalised: list[dict[str, Any]] = []
    for i, row in enumerate(deduped):
        if _is_valid_raw(row):
            normalised.append(_normalise(row, i, brand=brand, model=model))

    if len(normalised) < MIN_VALID_LISTINGS:
        raise ScraperError(
            f"Only {len(normalised)} of {len(deduped)} candidate listings passed "
            f"validation (minimum required: {MIN_VALID_LISTINGS}). "
            f"Fetch errors: {'; '.join(fetch_errors) or 'none'}"
        )

    # IQR outlier filter
    filtered = _iqr_filter(normalised)

    if len(filtered) < MIN_VALID_LISTINGS:
        raise ScraperError(
            f"IQR filter reduced {len(normalised)} listings to {len(filtered)}, "
            f"below the minimum of {MIN_VALID_LISTINGS}. "
            "The price distribution may be too sparse or skewed."
        )

    source_label = ", ".join(domains_hit) if domains_hit else "amazon.in"
    merged_sales = _merge_with_existing_cache(filtered)
    payload: dict[str, Any] = {
        "scraped_at": datetime.now(timezone.utc).isoformat(),
        "source": source_label,
        "record_count": len(merged_sales),
        "sales": merged_sales,
    }
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_FILE.write_text(json.dumps(payload, indent=2, ensure_ascii=False))
    return payload


def load_cached_sales() -> dict[str, Any] | None:
    """Return the cached payload dict, or None if no valid cache exists."""
    if not CACHE_FILE.exists():
        return None
    try:
        return json.loads(CACHE_FILE.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return None


def get_or_refresh_sales(
    max_age_seconds: int = 3600,
    brand: str | None = None,
    model: str | None = None,
) -> dict[str, Any]:
    """Return cached sales if fresh enough (and no brand/model filter is active),
    otherwise run a live scrape.

    When brand or model is specified the cache is always bypassed so the
    scrape targets the requested phone family.

    Raises ScraperError (from run_scrape_pipeline) when no valid cache
    exists and the live scrape fails.
    """
    if not brand and not model:
        cached = load_cached_sales()
        if cached:
            try:
                scraped_at = datetime.fromisoformat(cached["scraped_at"])
                if (datetime.now(timezone.utc) - scraped_at).total_seconds() < max_age_seconds:
                    return cached
            except (KeyError, ValueError):
                pass
    return run_scrape_pipeline(brand=brand, model=model)
