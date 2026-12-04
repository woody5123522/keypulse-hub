#!/usr/bin/env python3
"""
KeyPulse Hub — 客製化機械鍵盤新品情報自動爬蟲與分類腳本
====================================================================
資料來源：
  1. Geekhack 原生 SMF RSS Feed：
     - Interest Checks (IC): https://geekhack.org/index.php?action=.xml;type=rss;board=132
     - Group Buys (GB):      https://geekhack.org/index.php?action=.xml;type=rss;board=70
     並對單篇討論串進行輕量 HTML 解析，補抓首圖與更精確摘要。
  2. zFrontier (裝備前線)：
     - 透過公開社群列表端點與網頁 HTML 雙重備援，抓取鍵盤情報與團購動態。

自動分類規則（三大核心焦點類別，其餘雜談/桌墊/航插線過濾排除）：
  - kit    : 套件（必填 layout：60% / 65% / 75% / 80% (TKL) / Alice / Ergo / 100% / 98% / Pad / Macro / 其他配列）
  - keycap : 鍵帽（嚴格聚焦 GMK 與 DCS 兩大體系；必填 keycap_type："GMK" | "DCS"）
  - switch : 軸體（線性軸 / 段落軸 / 有聲軸 / 各大軸廠新品）
  並預留可選 LLM 輔助分類接口（設定環境變數 GEMINI_API_KEY 即可啟用）。

用法：
  python scraper/fetch_keyboard_news.py               # 抓取並寫入 Firestore
  python scraper/fetch_keyboard_news.py --dry-run     # 僅抓取分類並印出結果，不寫入資料庫
  python scraper/fetch_keyboard_news.py --self-test   # 執行內建分類器單元測試
"""

from __future__ import annotations

import argparse
import email.utils
import hashlib
import html
import json
import logging
import os
import re
import sys
import time
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from typing import Any, Optional
from urllib.parse import urljoin, urlparse, urlunparse, parse_qs, urlencode

import feedparser
import requests
from bs4 import BeautifulSoup

# ---------------------------------------------------------------------------
# Logging 設定
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("keypulse.scraper")

# ---------------------------------------------------------------------------
# 爬蟲常數與請求設定
# ---------------------------------------------------------------------------
USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 KeyPulseHubBot/1.0"
)
REQUEST_TIMEOUT = 15
POLITE_DELAY_SECONDS = 1.2
MAX_ITEMS_PER_SOURCE = 25

GEEKHACK_FEEDS = [
    ("IC", "https://geekhack.org/index.php?action=.xml;type=rss;board=132"),
    ("GB", "https://geekhack.org/index.php?action=.xml;type=rss;board=70"),
]

ZFRONTIER_API_ENDPOINTS = [
    # 公開列表端點（裝備前線鍵盤 / 客製化 / 裝備情報流）
    ("POST", "https://www.zfrontier.com/v2/flow/list", {"cid": 1, "page": 1, "sort": "new"}),
    ("GET", "https://www.zfrontier.com/api/v2/flow/list?cid=1&page=1", None),
]

ZFRONTIER_HTML_URLS = [
    "https://www.zfrontier.com/app/circle/1",
    "https://www.zfrontier.com/app",
]

# ---------------------------------------------------------------------------
# 分類規則關鍵字定義
# ---------------------------------------------------------------------------
EXCLUDE_TITLE_PATTERNS = [
    r"\bdeskmat(s)?\b",
    r"\bdesk\s*pad(s)?\b",
    r"\bmouse\s*pad(s)?\b",
    r"\bcoiled\s+cable\b",
    r"\baviator\s+cable\b",
    r"\bwrist\s*rest(s)?\b",
    r"\bartisan(s)?\b(?!.*\b(kit|keyboard|gmk|dcs)\b)",
    r"\bcarrying\s+case\b",
    r"\bkeyboard\s+bag\b",
    r"桌墊|滑鼠墊|鼠標墊|航插線|數據線|螺旋線|手托|腕托|鍵盤包|收納包|拔鍵器|衛星軸潤滑|水貼|貼紙",
]

# 嚴格聚焦 GMK 與 DCS (Signature Plastics)
GMK_PATTERNS = [
    r"\bgmk\b",
    r"\bgmk\s+cyl\b",
    r"\bgmk\s+mtnu\b",
    r"\bmtnu\b",
]

DCS_PATTERNS = [
    r"\bdcs\b",
    r"\bsp\s+dcs\b",
    r"\bsignature\s+plastics\s+dcs\b",
]

# 軸體關鍵字
SWITCH_TITLE_PATTERNS = [
    r"\bswitch(es)?\b",
    r"\blinear\s+switch\b",
    r"\btactile\s+switch\b",
    r"\bclicky\s+switch\b",
    r"\b(hmx|ktt|gateron|cherry\s+mx|ttc|bsun|jwk|kailh|keygeek|swk|lichicx)\b.*\b(switch|linear|tactile|clicky|軸|轴)\b",
    r"線性軸|线性轴|段落軸|段落轴|有聲軸|有声轴|靜音軸|静音轴|磁軸|磁轴|軸體|轴体|新軸|新轴",
]

SWITCH_BRAND_KEYWORDS = [
    "hmx", "ktt", "gateron", "佳達隆", "佳达隆", "cherry", "櫻桃", "樱桃",
    "ttc", "bsun", "jwk", "kailh", "凱華", "凯华", "keygeek", "swk", "lichicx",
    "linear", "tactile", "clicky", "軸體", "轴体", "線性軸", "线性轴", "段落軸", "段落轴",
]

# 套件關鍵字
KIT_PATTERNS = [
    r"\bkit\b",
    r"\bkeyboard\b",
    r"\bbarebone(s)?\b",
    r"\btkl\b",
    r"(?<!\d)60%(?!\d)",
    r"(?<!\d)65%(?!\d)",
    r"(?<!\d)75%(?!\d)",
    r"(?<!\d)80%(?!\d)",
    r"(?<!\d)98%(?!\d)",
    r"(?<!\d)100%(?!\d)",
    r"\b1800\b",
    r"(?<!\d)40%(?!\d)",
    r"\balice\b",
    r"\bergo\b",
    r"\bhhkb\b",
    r"\bwkl\b",
    r"\bf13\b",
    r"\bnumpad\b",
    r"\bmacropad\b",
    r"\bmacro\s*pad\b",
    r"\bpad\b",
    r"套件|客製化鍵盤|客制化键盘|機械鍵盤|机械键盘|陽極|阳极|電泳|电泳|噴塗|喷涂|鋁坨坨|铝坨坨|配重",
]

# 配列標準化規則（順序重要：較精確的語意優先）
LAYOUT_RULES: list[tuple[str, list[str]]] = [
    ("Alice / Ergo", [r"\balice\b", r"\barisu\b", r"\bergo\b", r"\bsplit\b", r"人體工學|人体工学|愛麗絲|爱丽丝|分體|分体"]),
    ("Pad / Macro", [r"\bnumpad\b", r"\bmacropad\b", r"\bmacro\s*pad\b", r"(?<!\d)20%(?!\d)", r"\bkeypad\b", r"\bpad\b", r"小鍵盤|小键盘|數字鍵盤|数字键盘"]),
    ("80% (TKL)", [r"(?<!\d)80%(?!\d)", r"\btkl\b", r"\bf13\b", r"\btenkeyless\b", r"80配列|87鍵|87键|88鍵|88键", r"(?<!\d)80(?=\s*(?:套件|客製化|客制化|layout|keyboard|kit))"]),
    ("75%", [r"(?<!\d)75%(?!\d)", r"\b75\s*layout\b", r"75配列|80鍵|81鍵|82鍵|84鍵|75鍵|75键", r"(?<!\d)75(?=\s*(?:套件|客製化|客制化|layout|keyboard|kit))"]),
    ("65%", [r"(?<!\d)65%(?!\d)", r"\b65\s*layout\b", r"65配列|67鍵|68鍵|65鍵|65键", r"(?<!\d)65(?=\s*(?:套件|客製化|客制化|layout|keyboard|kit))"]),
    ("60%", [r"(?<!\d)60%(?!\d)", r"\bhhkb\b", r"\b60\s*layout\b", r"60配列|61鍵|64鍵|60鍵|60键", r"(?<!\d)60(?=\s*(?:套件|客製化|客制化|layout|keyboard|kit))"]),
    ("100% / 98%", [r"(?<!\d)100%(?!\d)", r"(?<!\d)98%(?!\d)", r"(?<!\d)96%(?!\d)", r"\b1800\b", r"\bfull[\s-]?size\b", r"98配列|100配列|全尺寸|104鍵|108鍵"]),
]


@dataclass
class NewsItem:
    doc_id: str
    title: str
    category: str                  # "kit" | "keycap" | "switch"
    layout: Optional[str]          # 僅 category == "kit" 時填寫
    keycap_type: Optional[str]     # 僅 category == "keycap" 時填寫："GMK" | "DCS"
    keycap_subtag: Optional[str]   # 選填子標籤："Cyl" | "MTNU" | "SP DCS"
    source: str                    # "Geekhack" | "zFrontier"
    url: str
    thumbnail: str
    summary: str
    published_at: datetime
    fetched_at: datetime
    hidden: bool = False


# ---------------------------------------------------------------------------
# 工具函式
# ---------------------------------------------------------------------------
def create_http_session() -> requests.Session:
    session = requests.Session()
    session.headers.update({
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7",
        "Accept-Language": "zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7",
    })
    return session


def canonicalize_url(raw_url: str) -> str:
    """移除追蹤參數與雜湊，產生穩定一致的標準 URL 以便去重。"""
    parsed = urlparse(raw_url.strip())
    # Geekhack 保留 topic=xxxx.0 格式
    if "geekhack.org" in parsed.netloc.lower():
        qs = parse_qs(parsed.query)
        if "topic" in qs and qs["topic"]:
            topic_id = qs["topic"][0].split(".")[0]
            return f"https://geekhack.org/index.php?topic={topic_id}.0"
    clean_query = {
        k: v for k, v in parse_qs(parsed.query).items()
        if not k.lower().startswith(("utm_", "ref", "fbclid", "gclid", "phpsessid"))
    }
    return urlunparse((
        parsed.scheme or "https",
        parsed.netloc.lower(),
        parsed.path.rstrip("/") or "/",
        "",
        urlencode(clean_query, doseq=True),
        "",
    ))


def make_doc_id(url: str) -> str:
    """以標準化 URL 的 SHA-256 前 24 碼作為 Firestore 文件 ID，防止重複寫入。"""
    return hashlib.sha256(canonicalize_url(url).encode("utf-8")).hexdigest()[:24]


def clean_text(raw: str, max_len: int = 240) -> str:
    if not raw:
        return ""
    text = html.unescape(raw)
    text = BeautifulSoup(text, "html.parser").get_text(" ", strip=True)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > max_len:
        text = text[: max_len - 1].rstrip() + "…"
    return text


def parse_datetime_utc(value: Any) -> datetime:
    """將 RSS 時間、ISO 字串或 Unix timestamp 統一轉為 UTC aware datetime。"""
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)

    if isinstance(value, (int, float)):
        ts = value / 1000.0 if value > 1e12 else float(value)
        return datetime.fromtimestamp(ts, tz=timezone.utc)

    if isinstance(value, time.struct_time):
        return datetime(*value[:6], tzinfo=timezone.utc)

    if isinstance(value, str) and value.strip():
        text = value.strip()
        # 嘗試 RFC 2822 (RSS pubDate)
        try:
            dt = email.utils.parsedate_to_datetime(text)
            if dt is not None:
                return dt.astimezone(timezone.utc) if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except Exception:
            pass
        # 嘗試 ISO 8601
        try:
            dt = datetime.fromisoformat(text.replace("Z", "+00:00"))
            return dt.astimezone(timezone.utc) if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
        except Exception:
            pass
        # 嘗試常見 YYYY-MM-DD HH:MM 格式
        for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y/%m/%d %H:%M", "%Y-%m-%d"):
            try:
                dt = datetime.strptime(text, fmt)
                return dt.replace(tzinfo=timezone.utc)
            except ValueError:
                continue

    return datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# 核心分類引擎（關鍵字規則 + 可選 LLM API 輔助介面）
# ---------------------------------------------------------------------------
def _matches_any(text: str, patterns: list[str]) -> bool:
    return any(re.search(pat, text, flags=re.IGNORECASE) for pat in patterns)


def detect_layout(title: str, summary: str) -> str:
    """優先從標題判斷套件配列，若標題未標註則從內文摘要輔助判斷。"""
    for layout_label, patterns in LAYOUT_RULES:
        if _matches_any(title, patterns):
            return layout_label
    for layout_label, patterns in LAYOUT_RULES:
        if _matches_any(summary, patterns):
            return layout_label
    return "其他配列"


def classify_with_llm(title: str, summary: str) -> Optional[dict[str, Optional[str]]]:
    """
    可選的 LLM 輔助分類介面（透過環境變數 GEMINI_API_KEY 啟用）。
    當關鍵字規則無法明確歸類或使用者開啟進階分類時呼叫。
    回傳範例：
      {"category": "kit", "layout": "65%", "keycap_type": None, "keycap_subtag": None}
      或 {"category": "irrelevant", ...}
    """
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        return None

    endpoint = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.0-flash:generateContent?key={api_key}"
    )
    prompt = (
        "You are a custom mechanical keyboard product classifier. Classify the following post "
        "strictly into ONE of: 'kit', 'keycap' (ONLY GMK or Signature Plastics DCS; reject all "
        "other keycap brands as 'irrelevant'), 'switch', or 'irrelevant' (deskmats, cables, "
        "wrist rests, casual chat, non-GMK/DCS keycaps).\n"
        "Respond ONLY with valid JSON matching:\n"
        '{"category":"kit|keycap|switch|irrelevant","layout":null|"60%"|"65%"|"75%"|"80% (TKL)"|'
        '"Alice / Ergo"|"100% / 98%"|"Pad / Macro"|"其他配列","keycap_type":null|"GMK"|"DCS",'
        '"keycap_subtag":null|"Cyl"|"MTNU"|"SP DCS"}\n\n'
        f"Title: {title}\nSummary: {summary[:400]}"
    )

    try:
        resp = requests.post(
            endpoint,
            json={
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
            },
            timeout=12,
        )
        resp.raise_for_status()
        data = resp.json()
        raw_text = data["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(raw_text)
        if parsed.get("category") in {"kit", "keycap", "switch", "irrelevant"}:
            return parsed
    except Exception as exc:
        logger.debug("LLM 輔助分類略過 (%s): %s", title[:40], exc)
    return None


def classify_article(title: str, summary: str) -> Optional[dict[str, Optional[str]]]:
    """
    將文章歸類為三大焦點類別之一：kit / keycap (GMK or DCS) / switch。
    不屬於這三類的雜談、桌墊、航插線、非 GMK/DCS 鍵帽回傳 None 予以過濾。
    """
    title_clean = title.strip()
    combined = f"{title_clean} {summary}"

    # 1. 排除明顯非三大核心類別的周邊/雜談
    if _matches_any(title_clean, EXCLUDE_TITLE_PATTERNS):
        return None

    # 2. 鍵帽（嚴格聚焦 GMK 與 DCS 兩大體系）
    is_gmk_title = _matches_any(title_clean, GMK_PATTERNS)
    is_dcs_title = _matches_any(title_clean, DCS_PATTERNS)
    if is_gmk_title or is_dcs_title:
        keycap_type = "GMK" if is_gmk_title else "DCS"
        subtag = None
        if keycap_type == "GMK":
            if re.search(r"\bmtnu\b", combined, re.IGNORECASE):
                subtag = "MTNU"
            elif re.search(r"\bcyl\b", combined, re.IGNORECASE):
                subtag = "Cyl"
        else:
            subtag = "SP DCS"
        return {
            "category": "keycap",
            "layout": None,
            "keycap_type": keycap_type,
            "keycap_subtag": subtag,
        }

    # 若標題明確是其他品牌鍵帽（非 GMK/DCS），直接過濾避免誤判成套件
    if re.search(r"\b(keycap(s)?|pbtfans|epbt|jtk|domikey|kkb|keykobo|sa\s+|kat\s+|kam\s+|xda\s+)\b|鍵帽|键帽", title_clean, re.IGNORECASE):
        if not _matches_any(title_clean, KIT_PATTERNS):
            return None

    # 3. 軸體（Switches）
    is_switch_title = _matches_any(title_clean, SWITCH_TITLE_PATTERNS)
    has_switch_brand_in_title = any(b in title_clean.lower() for b in SWITCH_BRAND_KEYWORDS)
    is_kit_title = _matches_any(title_clean, KIT_PATTERNS)

    if is_switch_title or (has_switch_brand_in_title and not is_kit_title):
        return {
            "category": "switch",
            "layout": None,
            "keycap_type": None,
            "keycap_subtag": None,
        }

    # 4. 套件（Kits）
    if is_kit_title:
        return {
            "category": "kit",
            "layout": detect_layout(title_clean, summary),
            "keycap_type": None,
            "keycap_subtag": None,
        }

    # 5. 摘要補充檢查（僅針對 GMK / DCS 或明確軸體/套件）
    if _matches_any(summary, GMK_PATTERNS) and re.search(r"keycap|鍵帽|键帽|base\s*kit", summary, re.IGNORECASE):
        return {"category": "keycap", "layout": None, "keycap_type": "GMK", "keycap_subtag": None}
    if _matches_any(summary, DCS_PATTERNS) and re.search(r"keycap|鍵帽|键帽|signature\s+plastics", summary, re.IGNORECASE):
        return {"category": "keycap", "layout": None, "keycap_type": "DCS", "keycap_subtag": "SP DCS"}

    # 6. 可選 LLM 輔助分類（僅當設定 GEMINI_API_KEY 時執行）
    llm_result = classify_with_llm(title_clean, summary)
    if llm_result and llm_result.get("category") in {"kit", "keycap", "switch"}:
        return llm_result

    return None


# ---------------------------------------------------------------------------
# Geekhack 爬蟲（SMF RSS + 輕量單頁首圖補抓）
# ---------------------------------------------------------------------------
def _is_valid_product_image(src: str) -> bool:
    if not src or src.startswith("data:"):
        return False
    lowered = src.lower()
    ignored_tokens = (
        "smileys", "smiley", "avatar", "themes/default/images",
        "geekhack.org/Themes", "/icons/", "gravatar.com",
        "blank.gif", "pixel.gif", "badge", "emoji",
    )
    if any(tok.lower() in lowered for tok in ignored_tokens):
        return False
    return lowered.startswith(("http://", "https://"))


def enrich_geekhack_thread(session: requests.Session, thread_url: str) -> tuple[str, str]:
    """對單篇 Geekhack 討論串進行輕量 HTML 解析，抓取第一張實拍/渲染圖與摘要。"""
    try:
        resp = session.get(thread_url, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
        post_inner = soup.select_one("div.post div.inner") or soup.select_one("div.inner")
        if not post_inner:
            return "", ""

        thumbnail = ""
        for img in post_inner.find_all("img"):
            src = img.get("src") or img.get("data-src") or ""
            abs_src = urljoin(thread_url, src)
            if _is_valid_product_image(abs_src):
                thumbnail = abs_src
                break

        summary = clean_text(post_inner.get_text(" ", strip=True), max_len=240)
        return thumbnail, summary
    except Exception as exc:
        logger.debug("Geekhack 討論串補抓失敗 (%s): %s", thread_url, exc)
        return "", ""


def fetch_geekhack_items(session: requests.Session, enrich_pages: bool = True) -> list[NewsItem]:
    items: list[NewsItem] = []
    seen_urls: set[str] = set()
    now_utc = datetime.now(timezone.utc)

    for board_tag, feed_url in GEEKHACK_FEEDS:
        logger.info("抓取 Geekhack %s RSS: %s", board_tag, feed_url)
        try:
            resp = session.get(feed_url, timeout=REQUEST_TIMEOUT)
            resp.raise_for_status()
            parsed = feedparser.parse(resp.content)
        except Exception as exc:
            logger.warning("Geekhack RSS 讀取失敗 (%s): %s", feed_url, exc)
            continue

        for entry in parsed.entries[:MAX_ITEMS_PER_SOURCE]:
            raw_url = entry.get("link", "").strip()
            if not raw_url:
                continue
            canon_url = canonicalize_url(raw_url)
            if canon_url in seen_urls:
                continue
            seen_urls.add(canon_url)

            raw_title = clean_text(entry.get("title", ""), max_len=160)
            if not raw_title:
                continue

            rss_summary_html = entry.get("summary") or entry.get("description") or ""
            summary = clean_text(rss_summary_html, max_len=240)

            # 從 RSS HTML 先嘗試取圖
            thumbnail = ""
            if rss_summary_html:
                rss_soup = BeautifulSoup(rss_summary_html, "html.parser")
                for img in rss_soup.find_all("img"):
                    candidate = urljoin(canon_url, img.get("src", ""))
                    if _is_valid_product_image(candidate):
                        thumbnail = candidate
                        break

            # 先執行初步分類；若非三大核心類別就不浪費請求去爬單頁
            classification = classify_article(raw_title, summary)
            if classification is None:
                continue

            # 補抓首圖與更完整摘要
            if enrich_pages and (not thumbnail or len(summary) < 40):
                time.sleep(POLITE_DELAY_SECONDS)
                page_thumb, page_summary = enrich_geekhack_thread(session, canon_url)
                if page_thumb:
                    thumbnail = page_thumb
                if len(page_summary) > len(summary):
                    summary = page_summary
                # 取得更完整摘要後再確認一次 layout / keycap_subtag
                refined = classify_article(raw_title, summary)
                if refined:
                    classification = refined

            pub_raw = entry.get("published_parsed") or entry.get("published") or entry.get("updated")
            published_at = parse_datetime_utc(pub_raw)

            items.append(NewsItem(
                doc_id=make_doc_id(canon_url),
                title=raw_title,
                category=classification["category"] or "kit",
                layout=classification.get("layout"),
                keycap_type=classification.get("keycap_type"),
                keycap_subtag=classification.get("keycap_subtag"),
                source="Geekhack",
                url=canon_url,
                thumbnail=thumbnail,
                summary=summary or f"Geekhack {board_tag} 最新討論串，點擊查看完整規格、配重細節與團購排程。",
                published_at=published_at,
                fetched_at=now_utc,
            ))

    logger.info("Geekhack 完成：共保留 %d 筆符合三大核心分類的情報", len(items))
    return items


# ---------------------------------------------------------------------------
# zFrontier (裝備前線) 爬蟲（API + HTML 雙重備援）
# ---------------------------------------------------------------------------
def _extract_zfrontier_records_from_json(payload: Any) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    if not isinstance(payload, dict):
        return records

    # 支援常見 data.list / data.items / list 結構
    data = payload.get("data", payload)
    raw_list = []
    if isinstance(data, list):
        raw_list = data
    elif isinstance(data, dict):
        for key in ("list", "items", "flows", "posts", "articles"):
            if isinstance(data.get(key), list):
                raw_list = data[key]
                break

    for row in raw_list:
        if not isinstance(row, dict):
            continue
        title = row.get("title") or row.get("subject") or ""
        post_id = row.get("id") or row.get("flow_id") or row.get("post_id")
        raw_url = row.get("url") or row.get("link") or (f"https://www.zfrontier.com/app/flow/{post_id}" if post_id else "")
        if not title or not raw_url:
            continue

        thumb = ""
        for img_key in ("cover", "cover_url", "thumb", "thumbnail", "image", "pic"):
            val = row.get(img_key)
            if isinstance(val, str) and val.startswith(("http://", "https://")):
                thumb = val
                break
        if not thumb and isinstance(row.get("images"), list) and row["images"]:
            first_img = row["images"][0]
            if isinstance(first_img, str):
                thumb = first_img
            elif isinstance(first_img, dict):
                thumb = first_img.get("url") or first_img.get("src") or ""

        pub_val = row.get("ctime") or row.get("created_at") or row.get("publish_time") or row.get("time")
        summary = row.get("summary") or row.get("desc") or row.get("content") or ""
        records.append({
            "title": str(title),
            "url": urljoin("https://www.zfrontier.com/", str(raw_url)),
            "thumbnail": thumb,
            "summary": str(summary),
            "published_at": pub_val,
        })
    return records


def _extract_zfrontier_records_from_html(html_text: str, base_url: str) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    soup = BeautifulSoup(html_text, "html.parser")

    # 1. 嘗試解析內嵌 __INITIAL_STATE__ / __NUXT__ / application/ld+json
    for script in soup.find_all("script"):
        text = script.string or ""
        if not text:
            continue
        if script.get("type") == "application/ld+json":
            try:
                ld = json.loads(text)
                ld_items = ld if isinstance(ld, list) else ld.get("itemListElement", [])
                for entry in ld_items:
                    if isinstance(entry, dict) and entry.get("name") and entry.get("url"):
                        records.append({
                            "title": entry["name"],
                            "url": urljoin(base_url, entry["url"]),
                            "thumbnail": entry.get("image", ""),
                            "summary": entry.get("description", ""),
                            "published_at": entry.get("datePublished"),
                        })
            except Exception:
                pass

    # 2. 解析頁面中指向 /app/flow/ 或 /post/detail/ 的文章卡片連結
    seen_links: set[str] = set()
    for anchor in soup.find_all("a", href=True):
        href = anchor["href"]
        if not re.search(r"/(app/flow|post/detail)/\w+", href):
            continue
        abs_url = urljoin(base_url, href)
        if abs_url in seen_links:
            continue
        seen_links.add(abs_url)

        card = anchor.find_parent(["article", "li", "div"]) or anchor
        title_el = card.find(["h1", "h2", "h3", "h4"]) or anchor
        title = clean_text(title_el.get_text(" ", strip=True), max_len=160)
        if len(title) < 4:
            continue

        img_el = card.find("img")
        thumb = ""
        if img_el:
            src = img_el.get("data-src") or img_el.get("src") or ""
            if src.startswith("//"):
                src = "https:" + src
            if src.startswith(("http://", "https://")):
                thumb = src

        summary_el = card.find("p")
        summary = clean_text(summary_el.get_text(" ", strip=True), max_len=240) if summary_el else ""

        time_el = card.find("time")
        pub_raw = (time_el.get("datetime") or time_el.get_text(strip=True)) if time_el else None

        records.append({
            "title": title,
            "url": abs_url,
            "thumbnail": thumb,
            "summary": summary,
            "published_at": pub_raw,
        })

    return records


def fetch_zfrontier_items(session: requests.Session) -> list[NewsItem]:
    raw_records: list[dict[str, Any]] = []
    now_utc = datetime.now(timezone.utc)

    # 先嘗試公開 API 端點
    for method, endpoint, payload in ZFRONTIER_API_ENDPOINTS:
        try:
            logger.info("嘗試抓取 zFrontier API: %s", endpoint)
            if method == "POST":
                resp = session.post(
                    endpoint,
                    json=payload,
                    headers={"Referer": "https://www.zfrontier.com/app/circle/1", "X-Requested-With": "XMLHttpRequest"},
                    timeout=REQUEST_TIMEOUT,
                )
            else:
                resp = session.get(
                    endpoint,
                    headers={"Referer": "https://www.zfrontier.com/app/circle/1", "X-Requested-With": "XMLHttpRequest"},
                    timeout=REQUEST_TIMEOUT,
                )
            if resp.ok and "json" in resp.headers.get("Content-Type", "").lower():
                extracted = _extract_zfrontier_records_from_json(resp.json())
                if extracted:
                    raw_records.extend(extracted)
                    break
        except Exception as exc:
            logger.debug("zFrontier API 端點略過 (%s): %s", endpoint, exc)

    # 若 API 無資料，改用 HTML 解析備援
    if not raw_records:
        for html_url in ZFRONTIER_HTML_URLS:
            try:
                logger.info("改用 HTML 解析 zFrontier: %s", html_url)
                resp = session.get(html_url, timeout=REQUEST_TIMEOUT)
                if resp.ok:
                    extracted = _extract_zfrontier_records_from_html(resp.text, html_url)
                    raw_records.extend(extracted)
                time.sleep(POLITE_DELAY_SECONDS)
            except Exception as exc:
                logger.warning("zFrontier HTML 抓取失敗 (%s): %s", html_url, exc)

    items: list[NewsItem] = []
    seen_urls: set[str] = set()

    for rec in raw_records[: MAX_ITEMS_PER_SOURCE * 2]:
        canon_url = canonicalize_url(rec["url"])
        if canon_url in seen_urls:
            continue
        seen_urls.add(canon_url)

        title = clean_text(rec.get("title", ""), max_len=160)
        summary = clean_text(rec.get("summary", ""), max_len=240)
        if not title:
            continue

        classification = classify_article(title, summary)
        if classification is None:
            continue

        items.append(NewsItem(
            doc_id=make_doc_id(canon_url),
            title=title,
            category=classification["category"] or "kit",
            layout=classification.get("layout"),
            keycap_type=classification.get("keycap_type"),
            keycap_subtag=classification.get("keycap_subtag"),
            source="zFrontier",
            url=canon_url,
            thumbnail=rec.get("thumbnail", ""),
            summary=summary or "來自 zFrontier 裝備前線最新客製化鍵盤社群情報，點擊前往原帖查看完整開團資訊。",
            published_at=parse_datetime_utc(rec.get("published_at")),
            fetched_at=now_utc,
        ))
        if len(items) >= MAX_ITEMS_PER_SOURCE:
            break

    logger.info("zFrontier 完成：共保留 %d 筆符合三大核心分類的情報", len(items))
    return items


# ---------------------------------------------------------------------------
# Cloud Firestore 寫入（Firebase Admin SDK）
# ---------------------------------------------------------------------------
def init_firestore_client():
    import firebase_admin
    from firebase_admin import credentials, firestore

    if not firebase_admin._apps:
        sa_json = os.environ.get("FIREBASE_SERVICE_ACCOUNT", "").strip()
        sa_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS", "serviceAccountKey.json")

        if sa_json:
            cred_dict = json.loads(sa_json)
            cred = credentials.Certificate(cred_dict)
        elif os.path.exists(sa_path):
            cred = credentials.Certificate(sa_path)
        else:
            raise RuntimeError(
                "找不到 Firebase Service Account 憑證。請設定環境變數 FIREBASE_SERVICE_ACCOUNT "
                "或放置 serviceAccountKey.json。"
            )
        firebase_admin.initialize_app(cred)

    return firestore.client()


def sync_items_to_firestore(items: list[NewsItem]) -> tuple[int, int]:
    """
    將抓取並分類好的情報寫入 keyboard_news 集合。
    若文件已由管理員於前端手動修正（manual_override == True），則保留管理員的分類與標題設定，
    僅更新 fetched_at 以避免覆寫人工標註。
    """
    db = init_firestore_client()
    collection_ref = db.collection("keyboard_news")

    created_count = 0
    updated_count = 0

    for item in items:
        doc_ref = collection_ref.document(item.doc_id)
        existing = doc_ref.get()

        payload = {
            "title": item.title,
            "category": item.category,
            "layout": item.layout,
            "keycap_type": item.keycap_type,
            "keycap_subtag": item.keycap_subtag,
            "source": item.source,
            "url": item.url,
            "thumbnail": item.thumbnail,
            "summary": item.summary,
            "published_at": item.published_at,
            "fetched_at": item.fetched_at,
            "hidden": item.hidden,
        }

        if existing.exists:
            existing_data = existing.to_dict() or {}
            if existing_data.get("manual_override"):
                # 保留管理員手動修正之分類/配列/隱藏狀態
                doc_ref.update({"fetched_at": item.fetched_at})
            else:
                # 若新抓的縮圖為空但舊資料有縮圖，保留舊縮圖
                if not payload["thumbnail"] and existing_data.get("thumbnail"):
                    payload["thumbnail"] = existing_data["thumbnail"]
                doc_ref.set(payload, merge=True)
            updated_count += 1
        else:
            doc_ref.set(payload)
            created_count += 1

    return created_count, updated_count


# ---------------------------------------------------------------------------
# 內建分類器單元測試（--self-test）
# ---------------------------------------------------------------------------
def run_self_test() -> None:
    test_cases = [
        ("[IC] Monolith 65 — CNC Anodized Aluminum 65% Custom Keyboard Kit", "", ("kit", "65%", None)),
        ("[GB] Kage-80 TKL Custom Keyboard | Brass Weight", "", ("kit", "80% (TKL)", None)),
        ("[IC] Solis Alice Ergo Split Mechanical Keyboard Kit", "", ("kit", "Alice / Ergo", None)),
        ("[IC] GMK CYL Terracotta Noir — Double-Shot ABS Keycaps", "Designed for 60% and TKL", ("keycap", None, "GMK")),
        ("[GB] GMK MTNU Slate Industrial Keycap Set", "", ("keycap", None, "GMK")),
        ("[IC] SP DCS Paperwork R2 (Signature Plastics)", "", ("keycap", None, "DCS")),
        ("HMX 冰霜線性軸新品發佈：長軸心 45g 提前觸底軸體", "", ("switch", None, None)),
        ("【IC】Vanguard 75 客製化套件 電泳暖白 黃銅旋鈕", "", ("kit", "75%", None)),
        ("[GB] Retro Deskmat Collection & Coiled Aviator Cable", "", None),
        ("[IC] PBTfans Neon R2 ABS Keycap Set", "", None),
    ]

    passed = 0
    for title, summary, expected in test_cases:
        result = classify_article(title, summary)
        actual = None if result is None else (result["category"], result["layout"], result["keycap_type"])
        assert actual == expected, f"分類錯誤：{title}\n  預期: {expected}\n  實際: {actual}"
        passed += 1

    logger.info("分類器自我測試通過：%d / %d 項案例完全正確！", passed, len(test_cases))


def main() -> int:
    parser = argparse.ArgumentParser(description="KeyPulse Hub 機械鍵盤新品情報爬蟲")
    parser.add_argument("--dry-run", action="store_true", help="僅執行抓取與分類，不寫入 Firestore")
    parser.add_argument("--no-enrich", action="store_true", help="跳過 Geekhack 單篇討論串首圖補抓（加快測試）")
    parser.add_argument("--self-test", action="store_true", help="執行內建分類器單元測試")
    args = parser.parse_args()

    if args.self_test:
        run_self_test()
        return 0

    session = create_http_session()
    all_items: list[NewsItem] = []

    all_items.extend(fetch_geekhack_items(session, enrich_pages=not args.no_enrich))
    all_items.extend(fetch_zfrontier_items(session))

    # 強制依照 published_at 由新到舊排序
    all_items.sort(key=lambda x: x.published_at, reverse=True)

    logger.info("本次總計取得 %d 筆有效鍵盤情報（已依發帖時間由新到舊排序）", len(all_items))

    if args.dry_run:
        preview = [
            {
                **asdict(item),
                "published_at": item.published_at.strftime("%Y-%m-%d %H:%M UTC"),
                "fetched_at": item.fetched_at.strftime("%Y-%m-%d %H:%M UTC"),
            }
            for item in all_items[:15]
        ]
        print(json.dumps(preview, ensure_ascii=False, indent=2))
        return 0

    if not all_items:
        logger.warning("本次未抓取到任何新項目，結束作業。")
        return 0

    created, updated = sync_items_to_firestore(all_items)
    logger.info("Firestore 同步完成：新增 %d 筆，更新 %d 筆。", created, updated)
    return 0


if __name__ == "__main__":
    sys.exit(main())
