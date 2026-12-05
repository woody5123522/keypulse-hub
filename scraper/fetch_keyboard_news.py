#!/usr/bin/env python3
"""
KeyPulse Hub — 客製化機械鍵盤新品情報自動爬蟲與分類腳本（回溯增強版）
====================================================================
資料來源：
  1. Geekhack（SMF RSS + 討論區列表頁雙軌回溯 + 首樓解析）：
     - Interest Checks (IC) RSS: https://geekhack.org/index.php?action=.xml;type=rss;board=132;limit=40
     - Group Buys (GB) RSS:      https://geekhack.org/index.php?action=.xml;type=rss;board=70;limit=40
     - 補掃討論區列表頁：board=132.0（IC）與 board=70.0（GB）
     - 自動移除標題開頭 Re: 前綴，並進單篇討論串首樓抓取原始發帖時間、首圖與完整摘要。
  2. zFrontier (裝備前線)：
     - 支援社群公開 API 多頁抓取（含 CSRF 初始化與 offset/page 分頁）、
       en.zfrontier.com 官方商店 JSON 多頁回溯，以及 HTML 多頁備援解析。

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
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import urljoin, urlparse, urlunparse, parse_qs, urlencode

try:
    from zoneinfo import ZoneInfo
    GEEKHACK_TZ = ZoneInfo("America/Chicago")
except Exception:
    GEEKHACK_TZ = timezone(timedelta(hours=-6))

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
POLITE_DELAY_SECONDS = 0.8
MAX_ITEMS_PER_SOURCE = 80
GEEKHACK_RSS_LIMIT = 40
ZFRONTIER_API_MAX_PAGES = 3
ZFRONTIER_EN_MAX_PAGES = 3
ZFRONTIER_EN_PAGE_SIZE = 50
ZFRONTIER_HTML_MAX_PAGES = 3

GEEKHACK_FEEDS = [
    ("IC", f"https://geekhack.org/index.php?action=.xml;type=rss;board=132;limit={GEEKHACK_RSS_LIMIT}"),
    ("GB", f"https://geekhack.org/index.php?action=.xml;type=rss;board=70;limit={GEEKHACK_RSS_LIMIT}"),
]

GEEKHACK_BOARD_URLS = [
    ("IC", "https://geekhack.org/index.php?board=132.0"),
    ("GB", "https://geekhack.org/index.php?board=70.0"),
]

ZFRONTIER_API_ENDPOINTS = [
    # 公開列表端點（裝備前線鍵盤 / 客製化 / 裝備情報流，支援多頁分頁）
    ("POST", "https://www.zfrontier.com/v2/flow/list", {"cid": 1, "sort": "new"}),
    ("POST", "https://www.zfrontier.com/v2/home/flow/list", {}),
    ("GET", "https://www.zfrontier.com/api/v2/flow/list", {"cid": 1}),
]

ZFRONTIER_EN_PRODUCTS_URL = "https://en.zfrontier.com/products.json"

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
    r"\bglass\s*pad(s)?\b",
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


def strip_reply_prefix(title: str) -> str:
    """自動移除論壇回覆標題開頭的 Re: / RE: 前綴（支援多層 Re: Re:）。"""
    if not title:
        return ""
    return re.sub(r"^(?:\s*re\s*[:：]\s*)+", "", title.strip(), flags=re.IGNORECASE).strip()


def parse_geekhack_post_time(raw_text: str) -> Optional[datetime]:
    """
    解析 Geekhack SMF 首樓或列表頁的時間字串，並轉為 UTC aware datetime。
    範例：
      - « on: Thu, 15 October 2026, 16:05:08 »
      - Fri, 04 December 2026, 06:11:00 by mugen_
      - « on: Today at 01:23:45 » / « on: Yesterday at 11:22:33 PM »
    """
    if not raw_text:
        return None

    text = html.unescape(raw_text)
    text = re.sub(r"\s+", " ", text).strip()
    # 移除 SMF 外框符號與 "on:" / "Reply #N on:" 前綴
    text = text.strip("«» ").strip()
    text = re.sub(r"^(?:Reply\s*#\d+\s+)?on\s*:\s*", "", text, flags=re.IGNORECASE).strip()
    # 移除列表頁 lastpost 的 "by username" 尾綴
    text = re.sub(r"\s+by\s+.*$", "", text, flags=re.IGNORECASE).strip()
    text = text.strip("«» ").strip()
    if not text:
        return None

    # 處理 Today / Yesterday 相對時間（依 Geekhack 伺服器時區）
    rel_match = re.match(
        r"^(Today|Yesterday)\s+at\s+(\d{1,2}:\d{2}(?::\d{2})?(?:\s*[AP]M)?)$",
        text,
        flags=re.IGNORECASE,
    )
    if rel_match:
        day_word = rel_match.group(1).lower()
        time_part = rel_match.group(2).strip()
        now_gh = datetime.now(GEEKHACK_TZ)
        base_date = now_gh.date() - (timedelta(days=1) if day_word == "yesterday" else timedelta(days=0))
        for tfmt in ("%H:%M:%S", "%H:%M", "%I:%M:%S %p", "%I:%M %p"):
            try:
                parsed_t = datetime.strptime(time_part, tfmt).time()
                local_dt = datetime.combine(base_date, parsed_t, tzinfo=GEEKHACK_TZ)
                return local_dt.astimezone(timezone.utc)
            except ValueError:
                continue

    # 處理標準 SMF 絕對時間格式
    smf_formats = (
        "%a, %d %B %Y, %H:%M:%S",
        "%a, %d %b %Y, %H:%M:%S",
        "%d %B %Y, %H:%M:%S",
        "%d %b %Y, %H:%M:%S",
        "%B %d, %Y, %I:%M:%S %p",
        "%b %d, %Y, %I:%M:%S %p",
        "%B %d, %Y, %H:%M:%S",
        "%b %d, %Y, %H:%M:%S",
        "%a, %d %B %Y, %I:%M:%S %p",
        "%Y-%m-%d, %H:%M:%S",
    )
    for fmt in smf_formats:
        try:
            naive_dt = datetime.strptime(text, fmt)
            return naive_dt.replace(tzinfo=GEEKHACK_TZ).astimezone(timezone.utc)
        except ValueError:
            continue

    return None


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
        # 嘗試 Geekhack SMF 時間格式
        gh_dt = parse_geekhack_post_time(text)
        if gh_dt is not None:
            return gh_dt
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
# Geekhack 爬蟲（SMF RSS limit=40 + board 132.0/70.0 列表頁回溯 + 首樓解析）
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


def enrich_geekhack_thread(session: requests.Session, thread_url: str) -> dict[str, Any]:
    """
    對單篇 Geekhack 討論串首頁（topic=xxxx.0）進行 HTML 解析：
    抓取首樓（OP）完整標題（去除 Re:）、首樓原始發帖時間、第一張實拍/渲染圖與首樓摘要。
    """
    result: dict[str, Any] = {
        "title": "",
        "published_at": None,
        "thumbnail": "",
        "summary": "",
    }
    try:
        resp = session.get(thread_url, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
        first_post = soup.select_one("div.post_wrapper") or soup

        # 1. 首樓標題
        subject_el = first_post.select_one("h5[id^=subject_]") or soup.select_one("h5[id^=subject_]")
        if subject_el:
            result["title"] = strip_reply_prefix(clean_text(subject_el.get_text(" ", strip=True), max_len=160))

        # 2. 首樓原始發帖時間（« on: Thu, 15 October 2026, 16:05:08 »）
        time_el = first_post.select_one("div.keyinfo div.smalltext") or soup.select_one("div.keyinfo div.smalltext")
        if time_el:
            result["published_at"] = parse_geekhack_post_time(time_el.get_text(" ", strip=True))

        # 3. 首樓首圖與摘要
        post_inner = (
            first_post.select_one("div.post div.inner")
            or soup.select_one("div.post div.inner")
            or soup.select_one("div.inner")
        )
        if post_inner:
            for img in post_inner.find_all("img"):
                src = img.get("src") or img.get("data-src") or ""
                abs_src = urljoin(thread_url, src)
                if _is_valid_product_image(abs_src):
                    result["thumbnail"] = abs_src
                    break
            result["summary"] = clean_text(post_inner.get_text(" ", strip=True), max_len=240)

        return result
    except Exception as exc:
        logger.debug("Geekhack 討論串首樓補抓失敗 (%s): %s", thread_url, exc)
        return result


def _fetch_geekhack_board_candidates(
    session: requests.Session,
    board_tag: str,
    board_url: str,
) -> list[dict[str, Any]]:
    """補掃 Geekhack 討論區列表頁（如 board=132.0 / board=70.0），略過置頂公告。"""
    candidates: list[dict[str, Any]] = []
    logger.info("補掃 Geekhack %s 列表頁: %s", board_tag, board_url)
    try:
        resp = session.get(board_url, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
    except Exception as exc:
        logger.warning("Geekhack 列表頁讀取失敗 (%s): %s", board_url, exc)
        return candidates

    for row in soup.select("table.table_grid tbody tr"):
        # 略過置頂公告（stickybg / stickybg2）
        row_classes = " ".join(row.get("class") or [])
        td_classes = " ".join(
            cls for td in row.find_all("td") for cls in (td.get("class") or [])
        )
        if "sticky" in row_classes.lower() or "stickybg" in td_classes.lower():
            continue

        span = row.select_one("span[id^=msg_]")
        anchor = span.find("a", href=True) if span else row.select_one("td.subject a[href*='topic=']")
        if not anchor:
            continue

        raw_url = urljoin(board_url, anchor["href"])
        canon_url = canonicalize_url(raw_url)
        title = strip_reply_prefix(clean_text(anchor.get_text(" ", strip=True), max_len=160))
        if not title:
            continue

        lastpost_el = row.select_one("td.lastpost")
        fallback_dt = parse_geekhack_post_time(lastpost_el.get_text(" ", strip=True)) if lastpost_el else None

        candidates.append({
            "board_tag": board_tag,
            "canon_url": canon_url,
            "title": title,
            "summary": "",
            "thumbnail": "",
            "fallback_published_at": fallback_dt,
            "from_rss": False,
        })

    logger.info("Geekhack %s 列表頁解析完成：取得 %d 筆非置頂主題", board_tag, len(candidates))
    return candidates


def fetch_geekhack_items(session: requests.Session, enrich_pages: bool = True) -> list[NewsItem]:
    candidates: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    now_utc = datetime.now(timezone.utc)

    # 1. 抓取 RSS（已加上 ;limit=40）
    rss_added = 0
    for board_tag, feed_url in GEEKHACK_FEEDS:
        logger.info("抓取 Geekhack %s RSS: %s", board_tag, feed_url)
        try:
            resp = session.get(feed_url, timeout=REQUEST_TIMEOUT)
            resp.raise_for_status()
            parsed = feedparser.parse(resp.content)
        except Exception as exc:
            logger.warning("Geekhack RSS 讀取失敗 (%s): %s", feed_url, exc)
            continue

        for entry in parsed.entries[:GEEKHACK_RSS_LIMIT]:
            raw_url = entry.get("link", "").strip()
            if not raw_url:
                continue
            canon_url = canonicalize_url(raw_url)
            if canon_url in seen_urls:
                continue
            seen_urls.add(canon_url)

            raw_title = strip_reply_prefix(clean_text(entry.get("title", ""), max_len=160))
            if not raw_title:
                continue

            rss_summary_html = entry.get("summary") or entry.get("description") or ""
            summary = clean_text(rss_summary_html, max_len=240)

            thumbnail = ""
            if rss_summary_html:
                rss_soup = BeautifulSoup(rss_summary_html, "html.parser")
                for img in rss_soup.find_all("img"):
                    candidate_img = urljoin(canon_url, img.get("src", ""))
                    if _is_valid_product_image(candidate_img):
                        thumbnail = candidate_img
                        break

            pub_raw = entry.get("published_parsed") or entry.get("published") or entry.get("updated")
            fallback_dt = parse_datetime_utc(pub_raw) if pub_raw else None

            candidates.append({
                "board_tag": board_tag,
                "canon_url": canon_url,
                "title": raw_title,
                "summary": summary,
                "thumbnail": thumbnail,
                "fallback_published_at": fallback_dt,
                "from_rss": True,
            })
            rss_added += 1

    # 2. 補掃 board=132.0 與 board=70.0 列表頁，去重後併入候選清單
    board_added = 0
    for board_tag, board_url in GEEKHACK_BOARD_URLS:
        board_candidates = _fetch_geekhack_board_candidates(session, board_tag, board_url)
        for cand in board_candidates:
            if cand["canon_url"] in seen_urls:
                continue
            seen_urls.add(cand["canon_url"])
            candidates.append(cand)
            board_added += 1
        time.sleep(POLITE_DELAY_SECONDS)

    logger.info(
        "Geekhack 候選去重完成：RSS %d 筆 + 列表頁補掃新增 %d 筆 = 共 %d 篇獨立討論串",
        rss_added,
        board_added,
        len(candidates),
    )

    # 3. 初步分類後進入首樓抓原始發帖時間、完整首樓標題（無 Re:）、首圖與摘要
    items: list[NewsItem] = []
    for cand in candidates:
        title = strip_reply_prefix(cand["title"])
        summary = cand["summary"]
        thumbnail = cand["thumbnail"]
        canon_url = cand["canon_url"]
        board_tag = cand["board_tag"]

        classification = classify_article(title, summary)
        if classification is None:
            continue

        op_published_at: Optional[datetime] = None
        if enrich_pages:
            time.sleep(POLITE_DELAY_SECONDS)
            op_info = enrich_geekhack_thread(session, canon_url)
            if op_info.get("title"):
                title = strip_reply_prefix(op_info["title"])
            if op_info.get("published_at"):
                op_published_at = op_info["published_at"]
            if op_info.get("thumbnail"):
                thumbnail = op_info["thumbnail"]
            if op_info.get("summary"):
                # 首樓摘要優先於 RSS 回覆內容或列表頁空白摘要
                summary = op_info["summary"]
            refined = classify_article(title, summary)
            if refined:
                classification = refined

        published_at = op_published_at or cand.get("fallback_published_at") or now_utc

        items.append(NewsItem(
            doc_id=make_doc_id(canon_url),
            title=title,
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
        if len(items) >= MAX_ITEMS_PER_SOURCE:
            break

    logger.info("Geekhack 完成：共保留 %d 筆符合三大核心分類的情報", len(items))
    return items


# ---------------------------------------------------------------------------
# zFrontier (裝備前線) 爬蟲（社群多頁 API + en.zfrontier.com 多頁商店 JSON + HTML 備援）
# ---------------------------------------------------------------------------
def _extract_zfrontier_records_from_json(payload: Any) -> tuple[list[dict[str, Any]], Optional[Any]]:
    records: list[dict[str, Any]] = []
    if not isinstance(payload, dict):
        return records, None

    # 若明確回傳非 0 錯誤碼（例如 20001 頻率限制），直接停止分頁
    if "ok" in payload and payload.get("ok") not in (0, True):
        return records, None

    data = payload.get("data", payload)
    raw_list = []
    next_offset: Optional[Any] = None
    if isinstance(data, list):
        raw_list = data
    elif isinstance(data, dict):
        next_offset = data.get("offset") or data.get("next_offset") or data.get("cursor")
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
            "classify_hint": "",
            "published_at": pub_val,
        })
    return records, next_offset


def _extract_zfrontier_records_from_html(html_text: str, base_url: str) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    soup = BeautifulSoup(html_text, "html.parser")

    # 1. 嘗試解析內嵌 application/ld+json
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
                            "classify_hint": "",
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
            "classify_hint": "",
            "published_at": pub_raw,
        })

    return records


def _fetch_zfrontier_community_api(session: requests.Session) -> list[dict[str, Any]]:
    """嘗試對 zFrontier 社群公開 API 進行多頁抓取（先預熱取得 Cookie 與 CSRF Token）。"""
    records: list[dict[str, Any]] = []
    csrf_token = ""
    try:
        warmup = session.get("https://www.zfrontier.com/app/circle/1", timeout=REQUEST_TIMEOUT)
        if warmup.ok:
            match = re.search(r"window\.csrf_token\s*=\s*['\"]([^'\"]+)['\"]", warmup.text)
            if match:
                csrf_token = match.group(1)
    except Exception as exc:
        logger.debug("zFrontier 社群頁預熱略過: %s", exc)

    base_headers = {
        "Referer": "https://www.zfrontier.com/app/circle/1",
        "Origin": "https://www.zfrontier.com",
        "X-Requested-With": "XMLHttpRequest",
        "X-CLIENT-LOCALE": "zh-CN",
    }
    if csrf_token:
        base_headers["X-CSRF-TOKEN"] = csrf_token

    for method, endpoint, base_payload in ZFRONTIER_API_ENDPOINTS:
        endpoint_records: list[dict[str, Any]] = []
        offset: Optional[Any] = None
        seen_offsets: set[str] = set()

        for page in range(1, ZFRONTIER_API_MAX_PAGES + 1):
            try:
                logger.info("嘗試抓取 zFrontier 社群 API (第 %d 頁): %s", page, endpoint)
                req_params = dict(base_payload or {})
                if offset is not None:
                    req_params["offset"] = offset
                else:
                    req_params["page"] = page

                if method == "POST":
                    resp = session.post(
                        endpoint,
                        data=req_params,
                        headers={**base_headers, "Content-Type": "application/x-www-form-urlencoded"},
                        timeout=REQUEST_TIMEOUT,
                    )
                else:
                    resp = session.get(
                        endpoint,
                        params=req_params,
                        headers=base_headers,
                        timeout=REQUEST_TIMEOUT,
                    )

                if not (resp.ok and "json" in resp.headers.get("Content-Type", "").lower()):
                    break

                extracted, next_offset = _extract_zfrontier_records_from_json(resp.json())
                if not extracted:
                    break

                endpoint_records.extend(extracted)
                if next_offset is not None:
                    offset_key = str(next_offset)
                    if offset_key in seen_offsets:
                        break
                    seen_offsets.add(offset_key)
                    offset = next_offset
                time.sleep(POLITE_DELAY_SECONDS)
            except Exception as exc:
                logger.debug("zFrontier 社群 API 第 %d 頁略過 (%s): %s", page, endpoint, exc)
                break

        if endpoint_records:
            logger.info("zFrontier 社群 API 成功取得 %d 筆原始資料 (%s)", len(endpoint_records), endpoint)
            records.extend(endpoint_records)
            break

    return records


def _fetch_zfrontier_en_products(session: requests.Session) -> list[dict[str, Any]]:
    """
    對 zFrontier 官方國際站（en.zfrontier.com）進行多頁 JSON 抓取，
    穩定回溯最新開團（Group Buy / Pre-Order）與現貨鍵盤套件、GMK/DCS 鍵帽與軸體。
    """
    records: list[dict[str, Any]] = []
    for page in range(1, ZFRONTIER_EN_MAX_PAGES + 1):
        url = f"{ZFRONTIER_EN_PRODUCTS_URL}?limit={ZFRONTIER_EN_PAGE_SIZE}&page={page}"
        logger.info("抓取 zFrontier 官方商品流 (第 %d/%d 頁): %s", page, ZFRONTIER_EN_MAX_PAGES, url)
        try:
            resp = session.get(url, timeout=REQUEST_TIMEOUT)
            resp.raise_for_status()
            payload = resp.json()
        except Exception as exc:
            logger.warning("zFrontier 官方商品流第 %d 頁失敗: %s", page, exc)
            break

        products = payload.get("products") if isinstance(payload, dict) else None
        if not isinstance(products, list) or not products:
            break

        for prod in products:
            if not isinstance(prod, dict):
                continue
            handle = (prod.get("handle") or "").strip()
            title = (prod.get("title") or "").strip()
            if not handle or not title:
                continue

            thumb = ""
            images = prod.get("images")
            if isinstance(images, list) and images:
                first_img = images[0]
                if isinstance(first_img, dict) and isinstance(first_img.get("src"), str):
                    thumb = first_img["src"]

            body_html = prod.get("body_html") or ""
            product_type = prod.get("product_type") or ""
            tags = prod.get("tags") or []
            tags_str = " ".join(str(t) for t in tags) if isinstance(tags, list) else str(tags)
            pub_val = prod.get("published_at") or prod.get("created_at")

            records.append({
                "title": title,
                "url": f"https://en.zfrontier.com/products/{handle}",
                "thumbnail": thumb,
                "summary": body_html,
                "classify_hint": f"{product_type} {tags_str}".strip(),
                "published_at": pub_val,
            })

        if len(products) < ZFRONTIER_EN_PAGE_SIZE:
            break
        time.sleep(POLITE_DELAY_SECONDS)

    logger.info("zFrontier 官方商品流多頁完成：共取得 %d 筆原始項目", len(records))
    return records


def _fetch_zfrontier_html_pages(session: requests.Session) -> list[dict[str, Any]]:
    """HTML 多頁解析備援。"""
    records: list[dict[str, Any]] = []
    html_targets: list[str] = []
    for base_url in ZFRONTIER_HTML_URLS:
        html_targets.append(base_url)
        if "/circle/" in base_url:
            for page in range(2, ZFRONTIER_HTML_MAX_PAGES + 1):
                html_targets.append(f"{base_url}?page={page}")

    for html_url in html_targets:
        try:
            logger.info("改用 HTML 解析 zFrontier: %s", html_url)
            resp = session.get(html_url, timeout=REQUEST_TIMEOUT)
            if resp.ok:
                extracted = _extract_zfrontier_records_from_html(resp.text, html_url)
                records.extend(extracted)
            time.sleep(POLITE_DELAY_SECONDS)
        except Exception as exc:
            logger.warning("zFrontier HTML 抓取失敗 (%s): %s", html_url, exc)

    return records


def fetch_zfrontier_items(session: requests.Session) -> list[NewsItem]:
    raw_records: list[dict[str, Any]] = []
    now_utc = datetime.now(timezone.utc)

    # 1. 嘗試 zFrontier 中文社群 API 多頁抓取
    community_records = _fetch_zfrontier_community_api(session)
    raw_records.extend(community_records)

    # 2. 進行 zFrontier 官方多頁商品流回溯抓取（穩定提供 GB / Pre-Order / 新品）
    en_records = _fetch_zfrontier_en_products(session)
    raw_records.extend(en_records)

    # 3. 若上述皆無資料，退回多頁 HTML 解析備援
    if not raw_records:
        raw_records.extend(_fetch_zfrontier_html_pages(session))

    items: list[NewsItem] = []
    seen_urls: set[str] = set()

    for rec in raw_records:
        canon_url = canonicalize_url(rec["url"])
        if canon_url in seen_urls:
            continue
        seen_urls.add(canon_url)

        title = strip_reply_prefix(clean_text(rec.get("title", ""), max_len=160))
        summary = clean_text(rec.get("summary", ""), max_len=240)
        classify_hint = clean_text(rec.get("classify_hint", ""), max_len=160)
        if not title:
            continue

        classify_summary = f"{classify_hint} {summary}".strip() if classify_hint else summary
        classification = classify_article(title, classify_summary)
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
        ("[In Stock] LeleDesign Curation Tempered Glass Pad", "", None),
        ("[IC] PBTfans Neon R2 ABS Keycap Set", "", None),
    ]

    passed = 0
    for title, summary, expected in test_cases:
        result = classify_article(title, summary)
        actual = None if result is None else (result["category"], result["layout"], result["keycap_type"])
        assert actual == expected, f"分類錯誤：{title}\n  預期: {expected}\n  實際: {actual}"
        passed += 1

    # 測試 Re: 前綴自動清理
    assert strip_reply_prefix("Re: [IC] GMK CYL nuSignal") == "[IC] GMK CYL nuSignal"
    assert strip_reply_prefix("Re: RE: [GB] GMK Salamander") == "[GB] GMK Salamander"
    assert strip_reply_prefix("[IC] Horizon TKL") == "[IC] Horizon TKL"

    # 測試 Geekhack SMF 首樓發帖時間解析（CST = UTC-6）
    parsed_dec = parse_geekhack_post_time("« on: Fri, 04 December 2026, 06:11:00 »")
    assert parsed_dec == datetime(2026, 12, 4, 12, 11, 0, tzinfo=timezone.utc), f"時間解析異常: {parsed_dec}"
    parsed_lp = parse_geekhack_post_time("Fri, 04 December 2026, 06:11:00 by mugen_")
    assert parsed_lp == datetime(2026, 12, 4, 12, 11, 0, tzinfo=timezone.utc), f"列表時間解析異常: {parsed_lp}"

    logger.info("自我測試通過：分類 %d / %d 項 + 標題前綴清理與首樓時間解析全部正確！", passed, len(test_cases))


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
