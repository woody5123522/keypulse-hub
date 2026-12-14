/**
 * ============================================================================
 * 鍵盤資訊統整網站 — 前端核心邏輯 (app.js) — 純淨唯讀檢索強化版
 * ============================================================================
 * - 採用原生 ES Module + Firebase Web SDK v10.12.2 CDN（僅載入 Firestore 唯讀模組）
 * - 遵循 OWASP Top 10 安全規範：
 *     * 零登入、零書籤、零前端資料庫寫入、零 localStorage 使用者資料留存
 *     * 所有動態文字皆經 HTML 實體編碼（escapeHtml）
 *     * 所有外部連結與圖片網址皆嚴格驗證 http/https 協定，阻絕 javascript:/data: XSS
 *     * 卡片縮圖採 referrerpolicy="no-referrer" 與 loading="lazy"
 * - 所有列表與分類結果強制依 `published_at`（文章原始發帖時間）由新到舊（Descending）排序
 */

import {
  firebaseConfig,
  isFirebaseConfigured,
  APP_CHECK_PROVIDER,
  RECAPTCHA_SITE_KEY,
  isAppCheckConfigured,
} from "./firebase-config.js";

const FIREBASE_SDK_VERSION = "10.12.2";
const FIREBASE_CDN_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;

// ============================================================================
// 1. Fallback 範例資料（僅在資料庫離線或尚無資料時供預覽）
// ============================================================================
const FALLBACK_NEWS = [
  {
    id: "demo-monolith-65",
    title: "[IC] Monolith 65 — CNC 陽極石墨黑鋁合金 65% 套件（內嵌拉絲黃銅配重）",
    category: "kit",
    layout: "65%",
    keycap_type: null,
    keycap_subtag: null,
    source: "Geekhack",
    url: "https://geekhack.org/index.php?board=132.0",
    thumbnail: "./assets/kit_65_obsidian.jpg",
    summary:
      "6063 航太鋁全 CNC 切削機身，6.5° 輸入傾角搭配矽膠粒 Gasket 懸掛結構與 1.6mm 無開槽熱插拔 PCB，預計 Q1 開啟全球限時團購。",
    published_at: new Date("2026-12-04T09:40:00+08:00"),
    fetched_at: new Date("2026-12-04T10:00:00+08:00"),
    hidden: false,
  },
  {
    id: "demo-gmk-terracotta-noir",
    title: "[GB] GMK CYL Terracotta Noir — 德製二色成形 ABS 暗陶工業鍵帽組",
    category: "keycap",
    layout: null,
    keycap_type: "GMK",
    keycap_subtag: "Cyl",
    source: "Geekhack",
    url: "https://geekhack.org/index.php?board=70.0",
    thumbnail: "./assets/keycap_gmk_dark.jpg",
    summary:
      "以霧面炭黑字根區搭配低飽和陶土橘增補鍵，標準 GMK Cyl 原廠高度 1.5mm 二色 ABS，Base Kit 完整涵蓋 60% 至 TKL 與 Alice 配列。",
    published_at: new Date("2026-12-04T07:15:00+08:00"),
    fetched_at: new Date("2026-12-04T10:00:00+08:00"),
    hidden: false,
  },
  {
    id: "demo-kage-80-tkl",
    title: "【開團預告】Kage-80 TKL 陽極本色銀 80% 客製化套件（紫銅銘牌與內部聲學腔體）",
    category: "kit",
    layout: "80% (TKL)",
    keycap_type: null,
    keycap_subtag: null,
    source: "zFrontier",
    url: "https://www.zfrontier.com/app/circle/1#2007",
    thumbnail: "./assets/kit_tkl_silver.jpg",
    summary:
      "220 目噴砂陽極本色銀搭配右上方無螺絲磁吸紫銅銘牌，支援 Top Mount 與 O-Ring 雙內膽固定方式，提供 WK / WKL 兩款上蓋可選。",
    published_at: new Date("2026-12-03T22:30:00+08:00"),
    fetched_at: new Date("2026-12-04T10:00:00+08:00"),
    hidden: false,
  },
  {
    id: "demo-hmx-frost-linear",
    title: "HMX 冰霜線性軸（Frost Linear）首發情報：PA12 上蓋 × 45g 提前觸底線性軸體",
    category: "switch",
    layout: null,
    keycap_type: null,
    keycap_subtag: null,
    source: "zFrontier",
    url: "https://www.zfrontier.com/app/circle/1#2007",
    thumbnail: "./assets/switches_linear_frost.jpg",
    summary:
      "採用霧面乳白 PC/PA12 混合上蓋、岩藍尼龍底殼與加長 POM 軸心，總行程 3.5mm、觸底力道 45g，出廠精潤呈現清脆集中麻將音表現。",
    published_at: new Date("2026-12-03T18:50:00+08:00"),
    fetched_at: new Date("2026-12-04T10:00:00+08:00"),
    hidden: false,
  },
  {
    id: "demo-solis-alice",
    title: "[IC] Solis Alice — 分體人體工學 12° 夾角陽極墨綠 Alice / Ergo 套件",
    category: "kit",
    layout: "Alice / Ergo",
    keycap_type: null,
    keycap_subtag: null,
    source: "Geekhack",
    url: "https://geekhack.org/index.php?board=132.0",
    thumbnail: "./assets/kit_alice_ergo.jpg",
    summary:
      "針對長時間文字輸入優化左右手自然角度，配備雙 B 鍵、獨立方向鍵與左側三顆巨集功能鍵，支援 QMK / VIA 與三模低延遲連接選項。",
    published_at: new Date("2026-12-03T14:20:00+08:00"),
    fetched_at: new Date("2026-12-04T10:00:00+08:00"),
    hidden: false,
  },
  {
    id: "demo-sp-dcs-putty",
    title: "[GB] SP DCS Industrial Putty — Signature Plastics 復古薄壁雕塑高度鍵帽",
    category: "keycap",
    layout: null,
    keycap_type: "DCS",
    keycap_subtag: "SP DCS",
    source: "Geekhack",
    url: "https://geekhack.org/index.php?board=70.0",
    thumbnail: "./assets/keycap_dcs_retro.jpg",
    summary:
      "美國 Signature Plastics 原廠模具生產，冷調水泥灰、深岩藍與琥珀黃 Enter 跳色，薄壁 ABS 帶來獨樹一幟的清脆高頻敲擊回饋。",
    published_at: new Date("2026-12-03T09:05:00+08:00"),
    fetched_at: new Date("2026-12-04T10:00:00+08:00"),
    hidden: false,
  },
  {
    id: "demo-vanguard-75",
    title: "【IC】Vanguard 75 客製化套件：電泳暖白外殼 × CNC 滾花黃銅旋鈕 75%",
    category: "kit",
    layout: "75%",
    keycap_type: null,
    keycap_subtag: null,
    source: "zFrontier",
    url: "https://www.zfrontier.com/app/circle/1#2007",
    thumbnail: "./assets/kit_75_ewhite.jpg",
    summary:
      "細膩暖白電泳塗層搭配右上角獨立可編程黃銅滾花旋鈕，內部採用碰珠快拆上蓋與葉片彈簧結構，內附 FR4 與鋁定位板雙規格。",
    published_at: new Date("2026-12-02T21:10:00+08:00"),
    fetched_at: new Date("2026-12-04T10:00:00+08:00"),
    hidden: false,
  },
  {
    id: "demo-bsun-amber-tactile",
    title: "BSUN 琥珀重段落軸（Amber Tactile）— 22mm 鍍金單段彈簧與燻黑尼龍外殼",
    category: "switch",
    layout: null,
    keycap_type: null,
    keycap_subtag: null,
    source: "zFrontier",
    url: "https://www.zfrontier.com/app/circle/1#2007",
    thumbnail: "./assets/switches_macro_studio.jpg",
    summary:
      "全新提前大段落導軌設計，58g 觸底阻力結合高順滑 LY 軸心，保留紮實段落確認感同時大幅降低彈片雜音，預定本週開放現貨團購。",
    published_at: new Date("2026-12-02T16:45:00+08:00"),
    fetched_at: new Date("2026-12-04T10:00:00+08:00"),
    hidden: false,
  },
  {
    id: "demo-crimson-60-hhkb",
    title: "[IC] Crimson-60 HHKB — 陽極酒紅經典 60% 客製化套件（Gummy O-Ring 結構）",
    category: "kit",
    layout: "60%",
    keycap_type: null,
    keycap_subtag: null,
    source: "Geekhack",
    url: "https://geekhack.org/index.php?board=132.0",
    thumbnail: "./assets/kit_60_hhkb.jpg",
    summary:
      "致敬極簡 60% HHKB 黃金比例，17.5mm 低前高免手托即可舒適輸入，內建 50A / 70A 雙硬度 O-Ring 膠圈與焊接/熱插拔 PCB 選擇。",
    published_at: new Date("2026-12-02T11:30:00+08:00"),
    fetched_at: new Date("2026-12-04T10:00:00+08:00"),
    hidden: false,
  },
  {
    id: "demo-foundry-20-pad",
    title: "【現貨團購】Foundry-20 CNC 槍灰黃銅側配重 Pad / Macropad 數字小鍵盤套件",
    category: "kit",
    layout: "Pad / Macro",
    keycap_type: null,
    keycap_subtag: null,
    source: "zFrontier",
    url: "https://www.zfrontier.com/app/circle/1#2007",
    thumbnail: "./assets/kit_macropad_brass.jpg",
    summary:
      "專為 60% / 65% / TKL 玩家打造的桌面延伸數字區，雙側外露式拉絲黃銅配重塊提升手感份量，支援 VIA 層切換與多媒體巨集指令。",
    published_at: new Date("2026-12-01T19:15:00+08:00"),
    fetched_at: new Date("2026-12-04T10:00:00+08:00"),
    hidden: false,
  },
];

// ============================================================================
// 2. 應用程式狀態（僅保留純前端檢索篩選狀態）
// ============================================================================
const FEED_FETCH_LIMIT = 50;
const LOAD_MORE_SCAN_BATCH = 50;
const LOAD_MORE_TARGET_ALL = 25;
const LOAD_MORE_TARGET_SCOPED = 12;
const MAX_SCAN_BATCHES_PER_CLICK = 6;

const state = {
  items: [],
  totalStoredCount: null,        // Firestore 資料庫實際收錄總筆數
  initialLastDocSnap: null,      // 初始前 50 筆的最後一筆游標
  dbHasMoreAfterInitial: false,  // 初始前 50 筆之後資料庫是否仍有更早資料
  scopeCursors: new Map(),       // 每個分類／細分條件獨立記錄游標 { lastDocSnap, exhausted }
  isLoadingMore: false,
  activeCategory: "all",         // "all" | "kit" | "keycap" | "switch"
  activeLayout: "all",           // 僅套件分類有效
  activeKeycapType: "all",       // 僅鍵帽分類有效："all" | "GMK" | "DCS"
  activeSource: "all",           // "all" | "Geekhack" | "zFrontier"
  searchQuery: "",
};

let fbCtx = null; // { db, fsMod }

// 效能快取池：重用已建立與解碼之卡片 DOM，避免切換分類／配列時重建圖片造成閃爍與卡頓
const cardNodeCache = new Map();       // item.id -> <article class="news-card">
const preloadedThumbUrls = new Set();  // 已背景暖機的縮圖 URL
const autoPrefetchedScopes = new Set(); // 每個篩選條件最多自動捲動預載 1 次（防額度濫用）
let renderedHeroId = "";
let renderedDuoKey = "";
let preloadQueue = [];
let preloadActiveCount = 0;
const PRELOAD_CONCURRENCY = 4;
const EAGER_CARD_COUNT = 9;

// ============================================================================
// 3. DOM 參照
// ============================================================================
const dom = {
  pageTitle: document.getElementById("page-title"),
  statTotal: document.getElementById("stat-total"),
  statMode: document.getElementById("stat-mode"),
  demoBanner: document.getElementById("demo-banner"),
  demoBannerText: document.getElementById("demo-banner-text"),

  heroSpotlight: document.getElementById("hero-spotlight"),
  heroSpotlightContent: document.getElementById("hero-spotlight-content"),
  editorialDuo: document.getElementById("editorial-duo"),
  editorialDuoGrid: document.getElementById("editorial-duo-grid"),

  btnForumMenu: document.getElementById("btn-forum-menu"),
  forumMenuPopover: document.getElementById("forum-menu-popover"),

  categoryNavItems: document.querySelectorAll("[data-category]"),
  sourceBtns: document.querySelectorAll(".segment-btn"),
  kitLayoutTray: document.getElementById("kit-layout-tray"),
  keycapTypeTray: document.getElementById("keycap-type-tray"),
  layoutPills: document.querySelectorAll("[data-layout]"),
  keycapPills: document.querySelectorAll("[data-keycap-type]"),

  searchInput: document.getElementById("search-input"),
  searchKbd: document.getElementById("search-kbd"),
  btnClearSearch: document.getElementById("btn-clear-search"),

  countAll: document.getElementById("count-all"),
  countKit: document.getElementById("count-kit"),
  countKeycap: document.getElementById("count-keycap"),
  countSwitch: document.getElementById("count-switch"),

  resultsCount: document.getElementById("results-count"),
  btnResetFilters: document.getElementById("btn-reset-filters"),
  newsGrid: document.getElementById("news-grid"),
  emptyState: document.getElementById("empty-state"),
  emptyTitle: document.getElementById("empty-title"),
  emptyDesc: document.getElementById("empty-desc"),
  btnEmptyReset: document.getElementById("btn-empty-reset"),

  loadMoreWrap: document.getElementById("load-more-wrap"),
  btnLoadMore: document.getElementById("btn-load-more"),
  loadMoreLabel: document.getElementById("load-more-label"),
  loadMoreHint: document.getElementById("load-more-hint"),

  forumSearchBox: document.getElementById("forum-search-box"),
  forumSearchDesc: document.getElementById("forum-search-desc"),
  linkSearchGeekhack: document.getElementById("link-search-geekhack"),
  linkSearchZfrontier: document.getElementById("link-search-zfrontier"),
  linkSearchBoth: document.getElementById("link-search-both"),
  labelSearchGeekhack: document.getElementById("label-search-geekhack"),
  labelSearchZfrontier: document.getElementById("label-search-zfrontier"),
  labelSearchBoth: document.getElementById("label-search-both"),
  btnBackToTop: document.getElementById("btn-back-to-top"),
};

// ============================================================================
// 4. 安全與格式化工具函式（XSS 編碼、URL 白名單驗證、日期格式化、配列對齊）
// ============================================================================
function toDateObject(value) {
  if (!value) return new Date(0);
  if (value instanceof Date) return value;
  if (typeof value.toDate === "function") return value.toDate();
  if (typeof value === "object" && typeof value.seconds === "number") {
    return new Date(value.seconds * 1000);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
}

function formatDateTime(value) {
  const d = toDateObject(value);
  if (d.getTime() === 0) return "----/--/-- --:--";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 嚴格 HTML 實體編碼，防範 XSS 注入
 */
function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * 嚴格驗證外部連結協定，僅允許 http: / https:，阻絕 javascript: / data: XSS
 */
function sanitizeHttpUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

/**
 * 嚴格驗證縮圖網址（允許 https:/http:、協議相對 //，以及本站靜態 ./assets/）
 */
function sanitizeThumbnailUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  let trimmed = rawUrl.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("./assets/") && !trimmed.includes("..")) {
    return trimmed;
  }
  if (trimmed.startsWith("//")) {
    trimmed = `https:${trimmed}`;
  }
  return sanitizeHttpUrl(trimmed);
}

function matchesLayoutFilter(itemLayout, selectedFilter) {
  if (selectedFilter === "all") return true;
  const norm = String(itemLayout || "").trim().toLowerCase();
  switch (selectedFilter) {
    case "60%":
      return norm.includes("60%");
    case "65%":
      return norm.includes("65%");
    case "75%":
      return norm.includes("75%");
    case "80% (TKL)":
      return norm.includes("80%") || norm.includes("tkl");
    case "Alice / Ergo":
      return norm.includes("alice") || norm.includes("ergo");
    case "100% / 98%":
      return norm.includes("100%") || norm.includes("98%");
    case "Pad / 其他":
      return (
        norm.includes("pad") ||
        norm.includes("macro") ||
        norm.includes("其他") ||
        norm.includes("other") ||
        norm === ""
      );
    default:
      return norm === selectedFilter.toLowerCase();
  }
}

function categoryDisplayName(cat) {
  if (cat === "kit") return "套件";
  if (cat === "keycap") return "鍵帽";
  if (cat === "switch") return "軸體";
  return "情報";
}

// ============================================================================
// 5. Cloud Firestore 唯讀連線（不載入 Firebase Auth、不寫入任何資料）
// ============================================================================
async function initFirestoreFeed() {
  if (!isFirebaseConfigured()) {
    activateFallbackMode("unconfigured");
    return;
  }

  renderSkeletons(6);

  try {
    const [appMod, fsMod] = await Promise.all([
      import(`${FIREBASE_CDN_BASE}/firebase-app.js`),
      import(`${FIREBASE_CDN_BASE}/firebase-firestore.js`),
    ]);

    const app = appMod.initializeApp(firebaseConfig);

    // 若已填入 reCAPTCHA Site Key，啟用 Firebase App Check 防機器人保護
    if (isAppCheckConfigured()) {
      try {
        const appCheckMod = await import(`${FIREBASE_CDN_BASE}/firebase-app-check.js`);
        const siteKey = RECAPTCHA_SITE_KEY.trim();
        const provider =
          APP_CHECK_PROVIDER === "recaptcha_enterprise"
            ? new appCheckMod.ReCaptchaEnterpriseProvider(siteKey)
            : new appCheckMod.ReCaptchaV3Provider(siteKey);
        appCheckMod.initializeAppCheck(app, {
          provider,
          isTokenAutoRefreshEnabled: true,
        });
      } catch (acErr) {
        console.warn("[鍵盤資訊統整網站] App Check 初始化略過：", acErr);
      }
    }

    const db = fsMod.getFirestore(app);
    fbCtx = { db, fsMod };
    const newsCol = fsMod.collection(db, "keyboard_news");

    const q = fsMod.query(
      newsCol,
      fsMod.orderBy("published_at", "desc"),
      fsMod.limit(FEED_FETCH_LIMIT)
    );

    const [snapshot, countSnap] = await Promise.all([
      fsMod.getDocs(q),
      fsMod.getCountFromServer(newsCol).catch(() => null),
    ]);
    if (snapshot.empty) {
      activateFallbackMode("empty_firestore");
      return;
    }

    const serverTotal = countSnap?.data()?.count;
    state.totalStoredCount = typeof serverTotal === "number" ? serverTotal : null;
    state.initialLastDocSnap = snapshot.docs[snapshot.docs.length - 1] || null;
    state.dbHasMoreAfterInitial =
      snapshot.docs.length >= FEED_FETCH_LIMIT &&
      (state.totalStoredCount === null || state.totalStoredCount > snapshot.docs.length);
    state.scopeCursors.clear();
    clearRenderCaches();

    state.items = snapshot.docs.map(mapDocToItem);

    sortItemsDesc();
    dom.demoBanner.classList.add("hidden");
    if (dom.statMode) dom.statMode.textContent = "即時同步";
    renderAll();
  } catch (err) {
    console.warn("[鍵盤資訊統整網站] Firestore 唯讀連線失敗，切換至離線範例模式：", err);
    activateFallbackMode("connection_error");
  }
}

function mapDocToItem(docSnap) {
  const d = docSnap.data() || {};
  return {
    id: docSnap.id,
    title: String(d.title || "未命名情報"),
    category: ["kit", "keycap", "switch"].includes(d.category) ? d.category : "kit",
    layout: d.layout ? String(d.layout) : null,
    keycap_type: d.keycap_type ? String(d.keycap_type) : null,
    keycap_subtag: d.keycap_subtag ? String(d.keycap_subtag) : null,
    source: d.source === "zFrontier" ? "zFrontier" : "Geekhack",
    url: sanitizeHttpUrl(d.url),
    thumbnail: sanitizeThumbnailUrl(d.thumbnail),
    summary: String(d.summary || ""),
    published_at: toDateObject(d.published_at),
    fetched_at: toDateObject(d.fetched_at),
    hidden: Boolean(d.hidden),
  };
}

function getActiveFilterSnapshot() {
  return {
    category: state.activeCategory,
    layout: state.activeCategory === "kit" ? state.activeLayout : "all",
    keycapType: state.activeCategory === "keycap" ? state.activeKeycapType : "all",
    source: state.activeSource,
    query: state.searchQuery.trim().toLowerCase(),
  };
}

function getScopeKey(filters) {
  return [filters.category, filters.layout, filters.keycapType, filters.source, filters.query].join("|");
}

function getScopeLabel(filters) {
  const parts = [];
  if (filters.source !== "all") parts.push(filters.source);
  if (filters.category === "kit") {
    parts.push(filters.layout !== "all" ? `套件 · ${filters.layout}` : "套件");
  } else if (filters.category === "keycap") {
    parts.push(filters.keycapType !== "all" ? `鍵帽 · ${filters.keycapType}` : "鍵帽");
  } else if (filters.category === "switch") {
    parts.push("軸體");
  }
  if (filters.query) parts.push(`搜尋「${filters.query}」`);
  return parts.join(" · ");
}

function getScopeCursorState(scopeKey) {
  if (!state.scopeCursors.has(scopeKey)) {
    return {
      lastDocSnap: state.initialLastDocSnap,
      exhausted: !state.dbHasMoreAfterInitial || !state.initialLastDocSnap,
    };
  }
  return state.scopeCursors.get(scopeKey);
}

function itemMatchesFilters(item, filters) {
  if (filters.category !== "all" && item.category !== filters.category) {
    return false;
  }
  if (filters.category === "kit" && !matchesLayoutFilter(item.layout, filters.layout)) {
    return false;
  }
  if (filters.category === "keycap" && filters.keycapType !== "all") {
    if (String(item.keycap_type || "").toUpperCase() !== filters.keycapType) {
      return false;
    }
  }
  if (filters.source !== "all" && item.source !== filters.source) {
    return false;
  }
  if (filters.query) {
    const haystack = [
      item.title,
      item.summary,
      item.layout,
      item.keycap_type,
      item.keycap_subtag,
      item.source,
      categoryDisplayName(item.category),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(filters.query)) return false;
  }
  return true;
}

/**
 * 僅針對目前所選類別／配列／來源載入更早的同類別情報（不混入其他無關分類，亦無需複合索引）
 */
async function loadMoreForActiveScope() {
  if (!fbCtx || state.isLoadingMore) return;

  const filters = getActiveFilterSnapshot();
  const scopeKey = getScopeKey(filters);
  const cursorState = getScopeCursorState(scopeKey);
  if (cursorState.exhausted || !cursorState.lastDocSnap) return;

  const isUnfilteredAll =
    filters.category === "all" && filters.source === "all" && !filters.query;
  const targetMatches = isUnfilteredAll ? LOAD_MORE_TARGET_ALL : LOAD_MORE_TARGET_SCOPED;

  state.isLoadingMore = true;
  updateLoadMoreUI();

  try {
    const { db, fsMod } = fbCtx;
    const newsCol = fsMod.collection(db, "keyboard_news");
    const existingIds = new Set(state.items.map((i) => i.id));
    const newlyMatched = [];

    let cursor = cursorState.lastDocSnap;
    let exhausted = false;
    let batches = 0;

    while (newlyMatched.length < targetMatches && !exhausted && batches < MAX_SCAN_BATCHES_PER_CLICK) {
      batches += 1;
      const q = fsMod.query(
        newsCol,
        fsMod.orderBy("published_at", "desc"),
        fsMod.startAfter(cursor),
        fsMod.limit(LOAD_MORE_SCAN_BATCH)
      );
      const snap = await fsMod.getDocs(q);

      if (snap.empty) {
        exhausted = true;
        break;
      }

      cursor = snap.docs[snap.docs.length - 1];
      if (snap.docs.length < LOAD_MORE_SCAN_BATCH) {
        exhausted = true;
      }

      for (const docSnap of snap.docs) {
        const item = mapDocToItem(docSnap);
        if (item.hidden || existingIds.has(item.id)) continue;
        if (itemMatchesFilters(item, filters)) {
          existingIds.add(item.id);
          newlyMatched.push(item);
        }
      }
    }

    state.scopeCursors.set(scopeKey, {
      lastDocSnap: cursor,
      exhausted,
      lastNotice:
        newlyMatched.length === 0 && !exhausted
          ? "剛掃描的更早紀錄中暫無符合項目，可再點一次繼續往更早查找。"
          : "",
    });

    if (newlyMatched.length > 0) {
      state.items.push(...newlyMatched);
      sortItemsDesc();
    }
  } catch (err) {
    console.warn("[鍵盤資訊統整網站] 載入更多情報失敗：", err);
    state.scopeCursors.set(scopeKey, {
      ...cursorState,
      lastNotice: "載入更多情報時發生錯誤，請稍後再試。",
    });
  } finally {
    state.isLoadingMore = false;
    renderAll();
  }
}

function clearRenderCaches() {
  cardNodeCache.clear();
  autoPrefetchedScopes.clear();
  renderedHeroId = "";
  renderedDuoKey = "";
}

function activateFallbackMode(reason) {
  fbCtx = null;
  clearRenderCaches();
  state.totalStoredCount = null;
  state.initialLastDocSnap = null;
  state.dbHasMoreAfterInitial = false;
  state.scopeCursors.clear();
  state.items = FALLBACK_NEWS.map((item) => ({ ...item }));
  sortItemsDesc();

  if (reason === "empty_firestore") {
    dom.demoBannerText.textContent =
      "已成功連線至資料庫，但目前尚無收錄情報，暫時顯示 10 筆範例卡片供預覽檢索介面。";
    if (dom.statMode) dom.statMode.textContent = "等待同步";
  } else if (reason === "connection_error") {
    dom.demoBannerText.textContent =
      "資料庫暫時無法連線，已自動切換為離線範例資料模式（10 筆擬真情報）供您瀏覽。";
    if (dom.statMode) dom.statMode.textContent = "離線範例";
  } else {
    dom.demoBannerText.textContent =
      "目前尚未設定即時資料庫，系統已載入 10 筆範例情報卡片供預覽檢索介面。";
    if (dom.statMode) dom.statMode.textContent = "範例模式";
  }

  dom.demoBanner.classList.remove("hidden");
  renderAll();
}

function sortItemsDesc() {
  state.items.sort((a, b) => toDateObject(b.published_at).getTime() - toDateObject(a.published_at).getTime());
}

// ============================================================================
// 6. 過濾計算與卡片渲染
// ============================================================================
function getVisibleBaseItems() {
  return state.items.filter((item) => !item.hidden);
}

function getFilteredItems() {
  const base = getVisibleBaseItems();
  const filters = getActiveFilterSnapshot();

  return base
    .filter((item) => itemMatchesFilters(item, filters))
    .sort((a, b) => toDateObject(b.published_at).getTime() - toDateObject(a.published_at).getTime());
}

function sectionDisplayTitle(cat, isShowcaseMode = false) {
  if (cat === "kit") return "探索客製化套件";
  if (cat === "keycap") return "探索 GMK / DCS 鍵帽";
  if (cat === "switch") return "探索機械軸體";
  return isShowcaseMode ? "探索更多新品" : "探索全部新品";
}

function updateCountsAndTrays() {
  const base = getVisibleBaseItems();
  const totalDisplay =
    typeof state.totalStoredCount === "number" && state.totalStoredCount >= base.length
      ? state.totalStoredCount
      : base.length;

  const totalLabel = `${totalDisplay} 筆`;
  if (dom.statTotal) dom.statTotal.textContent = totalLabel;
  if (dom.countAll) dom.countAll.textContent = String(base.length);
  if (dom.countKit) dom.countKit.textContent = String(base.filter((i) => i.category === "kit").length);
  if (dom.countKeycap) dom.countKeycap.textContent = String(base.filter((i) => i.category === "keycap").length);
  if (dom.countSwitch) dom.countSwitch.textContent = String(base.filter((i) => i.category === "switch").length);

  const showKitTray = state.activeCategory === "kit";
  dom.kitLayoutTray.classList.toggle("open", showKitTray);
  dom.kitLayoutTray.setAttribute("aria-hidden", String(!showKitTray));
  dom.kitLayoutTray.inert = !showKitTray;

  const showKeycapTray = state.activeCategory === "keycap";
  dom.keycapTypeTray.classList.toggle("open", showKeycapTray);
  dom.keycapTypeTray.setAttribute("aria-hidden", String(!showKeycapTray));
  dom.keycapTypeTray.inert = !showKeycapTray;
}

function buildPlaceholderHtml(item) {
  const label =
    item.category === "kit"
      ? item.layout || "CUSTOM KIT"
      : item.category === "keycap"
        ? item.keycap_type || "KEYCAP SET"
        : "MECHANICAL SWITCH";
  return `
    <div class="card-placeholder">
      <svg width="36" height="36" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="2.5" y="4.5" width="19" height="15" rx="3" stroke="currentColor" stroke-width="1.4" />
        <rect x="6" y="7.5" width="12" height="8" rx="1.5" stroke="currentColor" stroke-width="1.2" opacity="0.65" />
      </svg>
      <span>${escapeHtml(label)}</span>
    </div>
  `;
}

function getItemSpecSubLabel(item) {
  if (item.category === "kit" && item.layout) return item.layout;
  if (item.category === "keycap" && item.keycap_type) {
    return item.keycap_subtag && !item.keycap_subtag.includes(item.keycap_type)
      ? `${item.keycap_type} · ${item.keycap_subtag}`
      : item.keycap_type;
  }
  return "";
}

function getCategoryTagClass(cat) {
  if (cat === "kit") return "g-tag-kit";
  if (cat === "keycap") return "g-tag-keycap";
  return "g-tag-switch";
}

function buildHeroSpotlightHtml(item) {
  const sourceBadgeClass = item.source === "zFrontier" ? "g-badge-green" : "g-badge-blue";
  const specLabel = getItemSpecSubLabel(item);
  const safeThumb = sanitizeThumbnailUrl(item.thumbnail);
  const safeUrl = sanitizeHttpUrl(item.url);

  const mediaContent = safeThumb
    ? `<img class="card-thumb" src="${escapeHtml(safeThumb)}" alt="${escapeHtml(item.title)}" width="800" height="500" loading="eager" fetchpriority="high" decoding="async" referrerpolicy="no-referrer" data-fallback-label="${escapeHtml(specLabel || item.category.toUpperCase())}" />`
    : buildPlaceholderHtml(item);

  const primaryCta = safeUrl
    ? `<a class="g-btn g-btn-dark" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">
         <span>前往原帖閱讀</span>
         <span aria-hidden="true">↗</span>
       </a>`
    : "";

  return `
    <article class="hero-card" data-id="${escapeHtml(item.id)}">
      <div class="hero-media">
        ${mediaContent}
        <div class="hero-media-badges">
          <span class="g-badge g-badge-surface">最新焦點</span>
          <span class="g-badge ${sourceBadgeClass}">${escapeHtml(item.source)}</span>
        </div>
      </div>

      <div class="hero-copy">
        <div class="hero-eyebrow-row">
          <span class="g-tag ${getCategoryTagClass(item.category)}">${categoryDisplayName(item.category)}</span>
          ${specLabel ? `<span class="g-tag g-tag-sub mono">${escapeHtml(specLabel)}</span>` : ""}
          <time class="hero-time mono" datetime="${toDateObject(item.published_at).toISOString()}" title="文章原始發帖時間">
            ${formatDateTime(item.published_at)}
          </time>
        </div>

        <h2 class="g-headline-lg hero-title">
          ${safeUrl
            ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>`
            : `<span>${escapeHtml(item.title)}</span>`}
        </h2>

        <p class="g-body-lg hero-summary">
          ${escapeHtml(item.summary || "點擊前往原帖查看完整實拍圖片、規格細節、團購價格與預計發貨時程。")}
        </p>

        <div class="hero-actions">
          ${primaryCta}
          <a class="g-btn g-btn-outlined" href="#catalog-section">瀏覽所有情報</a>
        </div>
      </div>
    </article>
  `;
}

function buildDuoCardHtml(item) {
  const sourceBadgeClass = item.source === "zFrontier" ? "g-badge-green" : "g-badge-blue";
  const specLabel = getItemSpecSubLabel(item);
  const safeThumb = sanitizeThumbnailUrl(item.thumbnail);
  const safeUrl = sanitizeHttpUrl(item.url);

  const mediaContent = safeThumb
    ? `<img class="card-thumb" src="${escapeHtml(safeThumb)}" alt="${escapeHtml(item.title)}" width="640" height="400" loading="eager" decoding="async" referrerpolicy="no-referrer" data-fallback-label="${escapeHtml(specLabel || item.category.toUpperCase())}" />`
    : buildPlaceholderHtml(item);

  return `
    <article class="duo-card" data-id="${escapeHtml(item.id)}">
      <div class="duo-media">
        ${mediaContent}
        <span class="g-badge tile-badge ${sourceBadgeClass}">${escapeHtml(item.source)}</span>
      </div>
      <div class="duo-body">
        <div class="card-meta-row">
          <div class="card-tags">
            <span class="g-tag ${getCategoryTagClass(item.category)}">${categoryDisplayName(item.category)}</span>
            ${specLabel ? `<span class="g-tag g-tag-sub mono">${escapeHtml(specLabel)}</span>` : ""}
          </div>
          <time class="card-time mono" datetime="${toDateObject(item.published_at).toISOString()}" title="文章原始發帖時間">
            ${formatDateTime(item.published_at)}
          </time>
        </div>

        <h3 class="g-headline-sm duo-title">
          ${safeUrl
            ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>`
            : `<span>${escapeHtml(item.title)}</span>`}
        </h3>

        <p class="g-body-md duo-summary">
          ${escapeHtml(item.summary || "點擊前往原帖查看完整實拍圖片、團購價格與發貨時程。")}
        </p>

        ${safeUrl
          ? `<div class="duo-footer">
               <a class="g-text-link" href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">
                 <span>查看原帖</span>
                 <span class="chevron" aria-hidden="true">›</span>
               </a>
             </div>`
          : ""}
      </div>
    </article>
  `;
}

function buildCardHtml(item, isEager = false) {
  const sourceBadgeClass = item.source === "zFrontier" ? "g-badge-green" : "g-badge-blue";
  const specLabel = getItemSpecSubLabel(item);
  const safeThumb = sanitizeThumbnailUrl(item.thumbnail);
  const safeUrl = sanitizeHttpUrl(item.url);

  const loadingAttr = isEager ? "eager" : "lazy";
  const mediaContent = safeThumb
    ? `<img class="card-thumb" src="${escapeHtml(safeThumb)}" alt="${escapeHtml(item.title)}" width="640" height="400" loading="${loadingAttr}" decoding="async" referrerpolicy="no-referrer" data-fallback-label="${escapeHtml(specLabel || item.category.toUpperCase())}" />`
    : buildPlaceholderHtml(item);

  const titleInnerHtml = safeUrl
    ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>`
    : `<span>${escapeHtml(item.title)}</span>`;

  const footerLinkHtml = safeUrl
    ? `<a
        class="g-text-link card-cta-link"
        href="${escapeHtml(safeUrl)}"
        target="_blank"
        rel="noopener noreferrer"
      >
        <span>查看原帖</span>
        <span class="chevron" aria-hidden="true">›</span>
      </a>`
    : "";

  return `
    <article class="news-card" data-id="${escapeHtml(item.id)}">
      <div class="card-media">
        ${mediaContent}
        <span class="g-badge tile-badge ${sourceBadgeClass}">${escapeHtml(item.source)}</span>
      </div>

      <div class="card-body">
        <div class="card-meta-row">
          <div class="card-tags">
            <span class="g-tag ${getCategoryTagClass(item.category)}">${categoryDisplayName(item.category)}</span>
            ${specLabel ? `<span class="g-tag g-tag-sub mono">${escapeHtml(specLabel)}</span>` : ""}
          </div>
          <time class="card-time mono" datetime="${toDateObject(item.published_at).toISOString()}" title="文章原始發帖時間">
            ${formatDateTime(item.published_at)}
          </time>
        </div>

        <h3 class="card-title">${titleInnerHtml}</h3>

        <p class="card-summary">${escapeHtml(item.summary || "點擊前往原帖查看完整實拍圖片、團購價格與發貨時程。")}</p>

        <div class="card-footer">
          ${footerLinkHtml}
        </div>
      </div>
    </article>
  `;
}

function getOrCreateCardNode(item, isEager = false) {
  let node = cardNodeCache.get(item.id);
  if (node) {
    if (isEager) {
      const img = node.querySelector("img.card-thumb");
      if (img && img.getAttribute("loading") === "lazy") {
        img.setAttribute("loading", "eager");
      }
    }
    return node;
  }

  const tpl = document.createElement("template");
  tpl.innerHTML = buildCardHtml(item, isEager).trim();
  node = tpl.content.firstElementChild;
  attachImageFallbacks(node);
  cardNodeCache.set(item.id, node);
  return node;
}

/**
 * 背景閒置時段分批暖機縮圖（同採 no-referrer 共用瀏覽器快取，向下捲動時可即刻呈現）
 */
function pumpPreloadQueue() {
  while (preloadActiveCount < PRELOAD_CONCURRENCY && preloadQueue.length > 0) {
    const url = preloadQueue.shift();
    if (!url || preloadedThumbUrls.has(url)) continue;
    preloadedThumbUrls.add(url);
    preloadActiveCount += 1;

    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.decoding = "async";
    const done = () => {
      preloadActiveCount = Math.max(0, preloadActiveCount - 1);
      pumpPreloadQueue();
    };
    img.onload = () => {
      if (typeof img.decode === "function") {
        img.decode().catch(() => {}).finally(done);
      } else {
        done();
      }
    };
    img.onerror = done;
    img.src = url;
  }
}

function scheduleImagePreload(items) {
  if (!Array.isArray(items) || items.length === 0) return;
  const freshUrls = [];
  for (const item of items) {
    const safeUrl = sanitizeThumbnailUrl(item.thumbnail);
    if (safeUrl && !preloadedThumbUrls.has(safeUrl)) {
      freshUrls.push(safeUrl);
    }
    if (freshUrls.length >= 36) break;
  }
  if (freshUrls.length === 0) return;

  preloadQueue.push(...freshUrls);
  const start = () => pumpPreloadQueue();
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(start, { timeout: 900 });
  } else {
    window.setTimeout(start, 180);
  }
}

function renderSkeletons(count = 6) {
  dom.emptyState.classList.add("hidden");
  if (dom.heroSpotlight && dom.heroSpotlightContent) {
    dom.heroSpotlight.classList.remove("hidden");
    dom.heroSpotlightContent.innerHTML = `
      <div class="hero-card hero-card-skeleton" aria-hidden="true">
        <div class="skeleton-media hero-skel-media"></div>
        <div class="skeleton-body">
          <div class="skeleton-line w-40"></div>
          <div class="skeleton-line w-85"></div>
          <div class="skeleton-line w-100"></div>
          <div class="skeleton-line w-70"></div>
        </div>
      </div>
    `;
  }
  if (dom.editorialDuo) dom.editorialDuo.classList.add("hidden");

  dom.newsGrid.innerHTML = Array.from({ length: count })
    .map(
      () => `
      <div class="skeleton-card" aria-hidden="true">
        <div class="skeleton-media"></div>
        <div class="skeleton-body">
          <div class="skeleton-line w-40"></div>
          <div class="skeleton-line w-85"></div>
          <div class="skeleton-line w-100"></div>
          <div class="skeleton-line w-70"></div>
        </div>
      </div>
    `
    )
    .join("");
}

function updateLoadMoreUI() {
  if (!fbCtx || !state.initialLastDocSnap) {
    dom.loadMoreWrap.classList.add("hidden");
    return;
  }

  const filters = getActiveFilterSnapshot();
  const scopeKey = getScopeKey(filters);
  const scopeLabel = getScopeLabel(filters);
  const cursorState = getScopeCursorState(scopeKey);

  dom.loadMoreWrap.classList.remove("hidden");

  if (cursorState.exhausted) {
    dom.btnLoadMore.classList.add("hidden");
    dom.loadMoreHint.textContent = scopeLabel
      ? `已顯示資料庫中所有符合「${scopeLabel}」的情報`
      : "已顯示資料庫中所有收錄的情報";
    dom.loadMoreHint.classList.remove("hidden");
    return;
  }

  dom.btnLoadMore.classList.remove("hidden");
  dom.btnLoadMore.disabled = state.isLoadingMore;

  if (state.isLoadingMore) {
    dom.loadMoreLabel.textContent = scopeLabel
      ? `正在載入更多「${scopeLabel}」情報…`
      : "正在載入更多情報…";
    dom.loadMoreHint.classList.add("hidden");
  } else {
    dom.loadMoreLabel.textContent = scopeLabel
      ? `載入更多「${scopeLabel}」情報`
      : "載入更多情報";
    if (cursorState.lastNotice) {
      dom.loadMoreHint.textContent = cursorState.lastNotice;
      dom.loadMoreHint.classList.remove("hidden");
    } else {
      dom.loadMoreHint.classList.add("hidden");
    }
  }
}

function updateForumSearchUI(matchCount) {
  if (!dom.forumSearchBox) return;
  const rawQuery = state.searchQuery.trim();
  if (!rawQuery) {
    dom.forumSearchBox.classList.add("hidden");
    return;
  }

  const displayQuery = rawQuery.length > 24 ? `${rawQuery.slice(0, 24)}…` : rawQuery;
  const zfSafeKeyword = encodeURIComponent(rawQuery.replace(/\//g, " "));
  const geekhackUrl = `https://www.google.com/search?q=${encodeURIComponent(`site:geekhack.org ${rawQuery}`)}`;
  const zfrontierUrl = `https://www.zfrontier.com/app/search/${zfSafeKeyword}`;
  const bothUrl = `https://www.google.com/search?q=${encodeURIComponent(`(site:geekhack.org OR site:zfrontier.com/app/flow) ${rawQuery}`)}`;

  dom.forumSearchBox.classList.remove("hidden");
  dom.forumSearchDesc.textContent =
    matchCount === 0
      ? `站內目前沒有「${displayQuery}」的紀錄，可直接帶入關鍵字前往原論壇檢索：`
      : `想找更多或更早關於「${displayQuery}」的討論串？可直接前往原論壇檢索：`;

  dom.linkSearchGeekhack.href = geekhackUrl;
  dom.linkSearchZfrontier.href = zfrontierUrl;
  dom.linkSearchBoth.href = bothUrl;

  dom.labelSearchGeekhack.textContent = `Geekhack 搜尋「${displayQuery}」（Google）`;
  dom.labelSearchZfrontier.textContent = `在 zFrontier 站內搜尋「${displayQuery}」`;
  dom.labelSearchBoth.textContent = `Google 同時搜兩站「${displayQuery}」`;
}

function attachImageFallbacks(container) {
  if (!container) return;
  container.querySelectorAll("img.card-thumb").forEach((img) => {
    if (img.dataset.fallbackBound) return;
    img.dataset.fallbackBound = "1";
    img.addEventListener("error", () => {
      if (!img.isConnected) return;
      if (!img.dataset.retried) {
        img.dataset.retried = "1";
        const origSrc = img.getAttribute("src");
        window.setTimeout(() => {
          if (img.isConnected && origSrc) img.src = origSrc;
        }, 600);
        return;
      }
      const label = img.dataset.fallbackLabel || "KEYPULSE";
      const wrapper = document.createElement("div");
      wrapper.className = "card-placeholder";
      wrapper.innerHTML = `
        <svg width="36" height="36" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="2.5" y="4.5" width="19" height="15" rx="3" stroke="currentColor" stroke-width="1.4" />
          <rect x="6" y="7.5" width="12" height="8" rx="1.5" stroke="currentColor" stroke-width="1.2" opacity="0.65" />
        </svg>
        <span>${escapeHtml(label)}</span>
      `;
      img.replaceWith(wrapper);
    });
  });
}

function renderAll() {
  updateCountsAndTrays();
  const filtered = getFilteredItems();

  const hasFilters =
    state.activeCategory !== "all" ||
    state.activeLayout !== "all" ||
    state.activeKeycapType !== "all" ||
    state.activeSource !== "all" ||
    state.searchQuery.trim() !== "";

  const showShowcase = !hasFilters && filtered.length > 0;
  const showDuo = showShowcase && filtered.length >= 3;

  if (dom.pageTitle) {
    dom.pageTitle.textContent = state.searchQuery.trim()
      ? `搜尋「${state.searchQuery.trim().slice(0, 20)}」`
      : sectionDisplayTitle(state.activeCategory, showShowcase);
  }

  dom.btnResetFilters.classList.toggle("hidden", !hasFilters);
  dom.resultsCount.textContent =
    !hasFilters && typeof state.totalStoredCount === "number" && state.totalStoredCount > filtered.length
      ? `共顯示最新 ${filtered.length} 筆情報`
      : `共 ${filtered.length} 筆情報`;

  // Act 1 & Act 2：比對快取鍵，內容未變時不重建 DOM 與圖片
  if (dom.heroSpotlight && dom.heroSpotlightContent) {
    if (showShowcase) {
      dom.heroSpotlight.classList.remove("hidden");
      if (renderedHeroId !== filtered[0].id) {
        renderedHeroId = filtered[0].id;
        dom.heroSpotlightContent.innerHTML = buildHeroSpotlightHtml(filtered[0]);
        attachImageFallbacks(dom.heroSpotlightContent);
      }
    } else {
      dom.heroSpotlight.classList.add("hidden");
    }
  }

  if (dom.editorialDuo && dom.editorialDuoGrid) {
    if (showDuo) {
      dom.editorialDuo.classList.remove("hidden");
      const nextDuoKey = `${filtered[1].id}|${filtered[2].id}`;
      if (renderedDuoKey !== nextDuoKey) {
        renderedDuoKey = nextDuoKey;
        dom.editorialDuoGrid.innerHTML = filtered.slice(1, 3).map(buildDuoCardHtml).join("");
        attachImageFallbacks(dom.editorialDuoGrid);
      }
    } else {
      dom.editorialDuo.classList.add("hidden");
    }
  }

  if (filtered.length === 0) {
    dom.newsGrid.replaceChildren();
    dom.emptyState.classList.remove("hidden");
    dom.emptyTitle.textContent = "目前載入的最新情報中找不到符合項目";
    dom.emptyDesc.textContent = fbCtx && !getScopeCursorState(getScopeKey(getActiveFilterSnapshot())).exhausted
      ? "可點擊下方「載入更多」往更早的資料庫紀錄中搜尋，或直接前往原論壇檢索。"
      : "請嘗試切換分類、清除篩選，或使用下方按鈕直接前往原論壇搜尋。";
    updateLoadMoreUI();
    updateForumSearchUI(0);
    return;
  }

  // Act 3：目錄網格採 DOM 快取池重用，切換配列／分類零重新解碼閃爍
  const catalogItems = showDuo
    ? filtered.slice(3)
    : showShowcase && filtered.length > 1
      ? filtered.slice(1)
      : filtered;

  dom.emptyState.classList.add("hidden");
  const frag = document.createDocumentFragment();
  catalogItems.forEach((item, index) => {
    frag.appendChild(getOrCreateCardNode(item, index < EAGER_CARD_COUNT));
  });
  dom.newsGrid.replaceChildren(frag);

  updateLoadMoreUI();
  updateForumSearchUI(filtered.length);

  // 背景閒置暖機剩餘縮圖，避免捲動時才開始下載
  scheduleImagePreload(catalogItems);
}

// ============================================================================
// 7. 事件綁定（僅保留檢索與篩選互動）
// ============================================================================
function setGroupActive(buttons, predicate) {
  buttons.forEach((btn) => {
    const isAct = predicate(btn);
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-pressed", String(isAct));
  });
}

function syncCategoryNav(activeCategory) {
  dom.categoryNavItems.forEach((btn) => {
    const isAct = btn.dataset.category === activeCategory;
    btn.classList.toggle("active", isAct);
    if (isAct) {
      btn.setAttribute("aria-current", "page");
    } else {
      btn.removeAttribute("aria-current");
    }
  });
}

function resetAllFilters() {
  state.activeCategory = "all";
  state.activeLayout = "all";
  state.activeKeycapType = "all";
  state.activeSource = "all";
  state.searchQuery = "";
  dom.searchInput.value = "";
  dom.btnClearSearch.classList.add("hidden");
  dom.searchKbd.classList.remove("hidden");

  syncCategoryNav("all");
  setGroupActive(dom.sourceBtns, (btn) => btn.dataset.source === "all");
  setGroupActive(dom.layoutPills, (btn) => btn.dataset.layout === "all");
  setGroupActive(dom.keycapPills, (btn) => btn.dataset.keycapType === "all");

  renderAll();
}

function activateCategory(nextCat) {
  state.activeCategory = nextCat;
  syncCategoryNav(nextCat);

  if (dom.forumMenuPopover && dom.btnForumMenu) {
    dom.forumMenuPopover.classList.add("hidden");
    dom.btnForumMenu.setAttribute("aria-expanded", "false");
  }

  if (nextCat !== "kit") {
    state.activeLayout = "all";
    setGroupActive(dom.layoutPills, (p) => p.dataset.layout === "all");
  }
  if (nextCat !== "keycap") {
    state.activeKeycapType = "all";
    setGroupActive(dom.keycapPills, (p) => p.dataset.keycapType === "all");
  }
  renderAll();

  if (window.scrollY > 140) {
    window.scrollTo(0, 0);
  }
}

function bindEvents() {
  // 頂部懸浮導覽列與行動分類列同步（含方向鍵／Home／End 鍵盤導覽）
  dom.categoryNavItems.forEach((item) => {
    item.addEventListener("click", () => {
      activateCategory(item.dataset.category);
    });
  });

  document.querySelectorAll(".gstore-cat-nav, .mobile-cat-strip").forEach((navGroup) => {
    const groupItems = Array.from(navGroup.querySelectorAll("[data-category]"));
    groupItems.forEach((btn, index) => {
      btn.addEventListener("keydown", (e) => {
        let targetIndex = -1;
        if (e.key === "ArrowRight") targetIndex = (index + 1) % groupItems.length;
        else if (e.key === "ArrowLeft") targetIndex = (index - 1 + groupItems.length) % groupItems.length;
        else if (e.key === "Home") targetIndex = 0;
        else if (e.key === "End") targetIndex = groupItems.length - 1;
        if (targetIndex !== -1) {
          e.preventDefault();
          groupItems[targetIndex].focus();
          activateCategory(groupItems[targetIndex].dataset.category);
        }
      });
    });
  });

  // Google Store 風格「來源」懸浮選單（支援點擊外部與 Escape 關閉）
  if (dom.btnForumMenu && dom.forumMenuPopover) {
    const setMenuOpen = (open) => {
      dom.forumMenuPopover.classList.toggle("hidden", !open);
      dom.btnForumMenu.setAttribute("aria-expanded", String(open));
    };

    dom.btnForumMenu.addEventListener("click", (e) => {
      e.stopPropagation();
      const isOpen = dom.btnForumMenu.getAttribute("aria-expanded") === "true";
      setMenuOpen(!isOpen);
    });

    document.addEventListener("click", (e) => {
      if (
        !dom.forumMenuPopover.classList.contains("hidden") &&
        !dom.forumMenuPopover.contains(e.target) &&
        !dom.btnForumMenu.contains(e.target)
      ) {
        setMenuOpen(false);
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !dom.forumMenuPopover.classList.contains("hidden")) {
        setMenuOpen(false);
        dom.btnForumMenu.focus();
      }
    });
  }

  // 套件配列二級篩選膠囊
  dom.layoutPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      state.activeLayout = pill.dataset.layout;
      setGroupActive(dom.layoutPills, (p) => p === pill);
      renderAll();
    });
  });

  // 鍵帽體系二級篩選膠囊
  dom.keycapPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      state.activeKeycapType = pill.dataset.keycapType;
      setGroupActive(dom.keycapPills, (p) => p === pill);
      renderAll();
    });
  });

  // 來源過濾
  dom.sourceBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeSource = btn.dataset.source;
      setGroupActive(dom.sourceBtns, (b) => b === btn);
      renderAll();
    });
  });

  // 即時關鍵字搜尋（支援 Escape 快速清除或離開輸入框）
  dom.searchInput.addEventListener("input", () => {
    state.searchQuery = dom.searchInput.value;
    const hasVal = state.searchQuery.length > 0;
    dom.btnClearSearch.classList.toggle("hidden", !hasVal);
    dom.searchKbd.classList.toggle("hidden", hasVal);
    renderAll();
  });

  dom.searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (dom.searchInput.value) {
        e.preventDefault();
        state.searchQuery = "";
        dom.searchInput.value = "";
        dom.btnClearSearch.classList.add("hidden");
        dom.searchKbd.classList.remove("hidden");
        renderAll();
      } else {
        dom.searchInput.blur();
      }
    }
  });

  dom.btnClearSearch.addEventListener("click", () => {
    state.searchQuery = "";
    dom.searchInput.value = "";
    dom.btnClearSearch.classList.add("hidden");
    dom.searchKbd.classList.remove("hidden");
    dom.searchInput.focus();
    renderAll();
  });

  // 快捷鍵 "/" 聚焦搜尋框
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
      e.preventDefault();
      dom.searchInput.focus();
    }
  });

  // 重設篩選與分區載入更多
  dom.btnResetFilters.addEventListener("click", resetAllFilters);
  dom.btnEmptyReset.addEventListener("click", resetAllFilters);
  dom.btnLoadMore.addEventListener("click", loadMoreForActiveScope);

  // 懸浮膠囊列捲動陰影強化與回到頂部浮動按鈕（僅在狀態變更時才觸碰 DOM）
  const gstoreNav = document.getElementById("gstore-nav");
  let lastScrolled = null;
  let lastBackToTop = null;
  const syncScrollChrome = () => {
    const y = window.scrollY;
    const nextScrolled = y > 12;
    const nextBackToTop = y > 260;
    if (gstoreNav && nextScrolled !== lastScrolled) {
      lastScrolled = nextScrolled;
      gstoreNav.classList.toggle("is-scrolled", nextScrolled);
    }
    if (dom.btnBackToTop && nextBackToTop !== lastBackToTop) {
      lastBackToTop = nextBackToTop;
      dom.btnBackToTop.classList.toggle("visible", nextBackToTop);
    }
  };
  window.addEventListener("scroll", syncScrollChrome, { passive: true });
  syncScrollChrome();

  // 接近底部 750px 時於背景自動預載下一批（每個篩選範圍上限 1 次，兼顧零等待與資料庫額度保護）
  if (typeof window.IntersectionObserver === "function" && dom.loadMoreWrap) {
    const prefetchObserver = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        if (!fbCtx || state.isLoadingMore || window.scrollY < 240) return;
        const filters = getActiveFilterSnapshot();
        const scopeKey = getScopeKey(filters);
        const cursorState = getScopeCursorState(scopeKey);
        if (cursorState.exhausted || autoPrefetchedScopes.has(scopeKey)) return;
        autoPrefetchedScopes.add(scopeKey);
        loadMoreForActiveScope();
      },
      { rootMargin: "750px 0px" }
    );
    prefetchObserver.observe(dom.loadMoreWrap);
  }

  if (dom.btnBackToTop) {
    dom.btnBackToTop.addEventListener("click", () => {
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
    });
  }
}

// ============================================================================
// 8. 啟動應用
// ============================================================================
bindEvents();
initFirestoreFeed();
