/**
 * ============================================================================
 * KeyPulse Hub — 前端核心邏輯 (app.js)
 * ============================================================================
 * - 採用原生 ES Module + Firebase Web SDK v10.12.2 CDN（零打包、可直接部署於 GitHub Pages）
 * - 自動偵測 firebase-config.js 是否已填入真實設定：
 *     * 未填入 / Firestore 尚無資料 → 自動切換為「Fallback 範例資料模式」並顯示提示橫幅
 *     * 已填入有效設定 → 無縫連線至 Cloud Firestore 與 Firebase Authentication
 * - 所有列表與分類結果強制依 `published_at`（文章原始發帖時間）由新到舊（Descending）排序
 */

import { firebaseConfig, DEVELOPER_UID, isFirebaseConfigured } from "./firebase-config.js";

const FIREBASE_SDK_VERSION = "10.12.2";
const FIREBASE_CDN_BASE = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
const LOCAL_BOOKMARKS_KEY = "keypulse_demo_bookmarks_v1";

// ============================================================================
// 1. Fallback 範例資料（10 筆擬真近期 Geekhack / zFrontier 新品情報）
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
    url: "https://www.zfrontier.com/app/circle/1",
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
    url: "https://www.zfrontier.com/app/circle/1",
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
    url: "https://www.zfrontier.com/app/circle/1",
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
    url: "https://www.zfrontier.com/app/circle/1",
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
    url: "https://www.zfrontier.com/app/circle/1",
    thumbnail: "./assets/kit_macropad_brass.jpg",
    summary:
      "專為 60% / 65% / TKL 玩家打造的桌面延伸數字區，雙側外露式拉絲黃銅配重塊提升手感份量，支援 VIA 層切換與多媒體巨集指令。",
    published_at: new Date("2026-12-01T19:15:00+08:00"),
    fetched_at: new Date("2026-12-04T10:00:00+08:00"),
    hidden: false,
  },
];

// ============================================================================
// 2. 應用程式狀態
// ============================================================================
const state = {
  items: [],
  activeCategory: "all",       // "all" | "kit" | "keycap" | "switch" | "bookmarks"
  activeLayout: "all",         // 僅套件分類有效
  activeKeycapType: "all",     // 僅鍵帽分類有效："all" | "GMK" | "DCS"
  activeSource: "all",         // "all" | "Geekhack" | "zFrontier"
  searchQuery: "",

  isDemoMode: true,
  demoReason: "unconfigured",  // "unconfigured" | "empty_firestore" | "connection_error"
  demoAdminEnabled: false,

  currentUser: null,
  userRole: "guest",           // "guest" | "user" | "admin" | "developer"
  bookmarks: new Set(),

  authModalMode: "login",      // "login" | "register"
  editingDocId: null,
};

// Firebase 動態載入參照
let fb = null; // { app, auth, db, authMod, fsMod }

// ============================================================================
// 3. DOM 參照
// ============================================================================
const dom = {
  statTotal: document.getElementById("stat-total"),
  statMode: document.getElementById("stat-mode"),
  demoBanner: document.getElementById("demo-banner"),
  demoBannerText: document.getElementById("demo-banner-text"),
  btnToggleDemoAdmin: document.getElementById("btn-toggle-demo-admin"),
  btnDemoSetupGuide: document.getElementById("btn-demo-setup-guide"),

  btnOpenSetup: document.getElementById("btn-open-setup"),
  btnAdminCreate: document.getElementById("btn-admin-create"),
  btnOpenAuth: document.getElementById("btn-open-auth"),
  userPill: document.getElementById("user-pill"),
  userAvatar: document.getElementById("user-avatar"),
  userDisplayName: document.getElementById("user-display-name"),
  userRoleBadge: document.getElementById("user-role-badge"),
  btnSignOut: document.getElementById("btn-sign-out"),

  categoryTabs: document.querySelectorAll(".tab-btn"),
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
  countBookmarks: document.getElementById("count-bookmarks"),

  resultsCount: document.getElementById("results-count"),
  btnResetFilters: document.getElementById("btn-reset-filters"),
  newsGrid: document.getElementById("news-grid"),
  emptyState: document.getElementById("empty-state"),
  emptyTitle: document.getElementById("empty-title"),
  emptyDesc: document.getElementById("empty-desc"),
  btnEmptyReset: document.getElementById("btn-empty-reset"),

  // Auth Modal
  authModal: document.getElementById("auth-modal"),
  authModalTitle: document.getElementById("auth-modal-title"),
  authDemoNotice: document.getElementById("auth-demo-notice"),
  btnGoogleLogin: document.getElementById("btn-google-login"),
  emailAuthForm: document.getElementById("email-auth-form"),
  authEmail: document.getElementById("auth-email"),
  authPassword: document.getElementById("auth-password"),
  authNameField: document.getElementById("auth-name-field"),
  authDisplayName: document.getElementById("auth-display-name"),
  authError: document.getElementById("auth-error"),
  btnEmailSubmit: document.getElementById("btn-email-submit"),
  authSwitchPrompt: document.getElementById("auth-switch-prompt"),
  btnToggleAuthMode: document.getElementById("btn-toggle-auth-mode"),

  // Admin Modal
  adminModal: document.getElementById("admin-modal"),
  adminModalTitle: document.getElementById("admin-modal-title"),
  adminEditForm: document.getElementById("admin-edit-form"),
  adminDocId: document.getElementById("admin-doc-id"),
  adminTitle: document.getElementById("admin-title"),
  adminCategory: document.getElementById("admin-category"),
  adminSource: document.getElementById("admin-source"),
  adminLayoutWrap: document.getElementById("admin-layout-wrap"),
  adminLayout: document.getElementById("admin-layout"),
  adminKeycapWrap: document.getElementById("admin-keycap-wrap"),
  adminKeycapType: document.getElementById("admin-keycap-type"),
  adminKeycapSubtag: document.getElementById("admin-keycap-subtag"),
  adminUrl: document.getElementById("admin-url"),
  adminThumbnail: document.getElementById("admin-thumbnail"),
  adminSummary: document.getElementById("admin-summary"),
  adminHidden: document.getElementById("admin-hidden"),
  btnAdminDelete: document.getElementById("btn-admin-delete"),
  btnAdminSave: document.getElementById("btn-admin-save"),

  // Setup Modal
  setupModal: document.getElementById("setup-modal"),
  toastContainer: document.getElementById("toast-container"),
};

// ============================================================================
// 4. 工具函式（日期格式化、XSS 安全轉義、權限判斷、配列對齊）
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

/**
 * 格式化原始發帖時間：YYYY-MM-DD HH:mm
 */
function formatDateTime(value) {
  const d = toDateObject(value);
  if (d.getTime() === 0) return "----/--/-- --:--";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isAdminUser() {
  if (state.isDemoMode && state.demoAdminEnabled) return true;
  return state.userRole === "admin" || state.userRole === "developer";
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

function showToast(message, variant = "default") {
  const el = document.createElement("div");
  el.className = `toast ${variant === "brass" ? "toast-brass" : variant === "error" ? "toast-error" : ""}`;
  el.textContent = message;
  dom.toastContainer.appendChild(el);
  window.setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(6px)";
    el.style.transition = "opacity 180ms ease, transform 180ms ease";
    window.setTimeout(() => el.remove(), 200);
  }, 3000);
}

function openModal(modalEl) {
  modalEl.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeModal(modalEl) {
  modalEl.classList.add("hidden");
  const anyOpen = document.querySelector(".modal-backdrop:not(.hidden)");
  if (!anyOpen) document.body.style.overflow = "";
}

// ============================================================================
// 5. 本地 Demo 收藏存取
// ============================================================================
function loadDemoBookmarks() {
  try {
    const raw = localStorage.getItem(LOCAL_BOOKMARKS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    state.bookmarks = new Set(Array.isArray(arr) ? arr : []);
  } catch {
    state.bookmarks = new Set();
  }
}

function saveDemoBookmarks() {
  try {
    localStorage.setItem(LOCAL_BOOKMARKS_KEY, JSON.stringify([...state.bookmarks]));
  } catch {
    // 忽略隱私模式儲存限制
  }
}

// ============================================================================
// 6. Firebase 初始化、Auth 與 Firestore 即時資料讀取
// ============================================================================
async function initFirebaseIfConfigured() {
  if (!isFirebaseConfigured()) {
    activateFallbackMode("unconfigured");
    return;
  }

  renderSkeletons(6);

  try {
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`${FIREBASE_CDN_BASE}/firebase-app.js`),
      import(`${FIREBASE_CDN_BASE}/firebase-auth.js`),
      import(`${FIREBASE_CDN_BASE}/firebase-firestore.js`),
    ]);

    const app = appMod.initializeApp(firebaseConfig);
    const auth = authMod.getAuth(app);
    const db = fsMod.getFirestore(app);
    fb = { app, auth, db, authMod, fsMod };

    // 監聽登入狀態並同步 users/{uid} 角色與收藏列表
    authMod.onAuthStateChanged(auth, async (user) => {
      state.currentUser = user;
      if (user) {
        await ensureAndLoadUserProfile(user);
      } else {
        state.userRole = "guest";
        state.bookmarks = new Set();
      }
      renderAuthUI();
      renderAll();
    });

    await fetchFirestoreNews();
  } catch (err) {
    console.warn("[KeyPulse Hub] Firebase 連線失敗，切換至 Fallback 範例模式：", err);
    activateFallbackMode("connection_error");
  }
}

async function ensureAndLoadUserProfile(user) {
  if (!fb) return;
  const { db, fsMod } = fb;
  const userRef = fsMod.doc(db, "users", user.uid);

  try {
    const snap = await fsMod.getDoc(userRef);
    let data;
    if (!snap.exists()) {
      data = {
        displayName: user.displayName || (user.email ? user.email.split("@")[0] : "KeyPulse 使用者"),
        email: user.email || "",
        role: "user",
        bookmarks: [],
        createdAt: fsMod.serverTimestamp(),
      };
      await fsMod.setDoc(userRef, data);
    } else {
      data = snap.data() || {};
    }

    if (DEVELOPER_UID && !DEVELOPER_UID.includes("PASTE_") && user.uid === DEVELOPER_UID) {
      state.userRole = "developer";
    } else {
      state.userRole = data.role === "admin" ? "admin" : "user";
    }

    state.bookmarks = new Set(Array.isArray(data.bookmarks) ? data.bookmarks : []);
  } catch (err) {
    console.error("[KeyPulse Hub] 讀取使用者資料失敗：", err);
    state.userRole = user.uid === DEVELOPER_UID ? "developer" : "user";
  }
}

async function fetchFirestoreNews() {
  if (!fb) return;
  const { db, fsMod } = fb;

  const q = fsMod.query(
    fsMod.collection(db, "keyboard_news"),
    fsMod.orderBy("published_at", "desc"),
    fsMod.limit(120)
  );

  const snapshot = await fsMod.getDocs(q);
  if (snapshot.empty) {
    activateFallbackMode("empty_firestore");
    return;
  }

  state.isDemoMode = false;
  state.items = snapshot.docs.map((docSnap) => {
    const d = docSnap.data();
    return {
      id: docSnap.id,
      title: d.title || "未命名情報",
      category: d.category || "kit",
      layout: d.layout || null,
      keycap_type: d.keycap_type || null,
      keycap_subtag: d.keycap_subtag || null,
      source: d.source || "Geekhack",
      url: d.url || "#",
      thumbnail: d.thumbnail || "",
      summary: d.summary || "",
      published_at: toDateObject(d.published_at),
      fetched_at: toDateObject(d.fetched_at),
      hidden: Boolean(d.hidden),
    };
  });

  // 強制依發帖時間由新到舊排序
  sortItemsDesc();
  dom.demoBanner.classList.add("hidden");
  dom.statMode.textContent = "Firestore 即時";
  renderAuthUI();
  renderAll();
}

function activateFallbackMode(reason) {
  state.isDemoMode = true;
  state.demoReason = reason;
  state.items = FALLBACK_NEWS.map((item) => ({ ...item }));
  sortItemsDesc();
  loadDemoBookmarks();

  if (reason === "empty_firestore") {
    dom.demoBannerText.innerHTML =
      "已成功連線至 Firebase，但 <code>keyboard_news</code> 集合目前尚無資料。已暫時顯示 10 筆範例情報；請至 GitHub Actions 手動執行一次爬蟲寫入真實資料。";
    dom.statMode.textContent = "等待首次同步";
  } else if (reason === "connection_error") {
    dom.demoBannerText.innerHTML =
      "Firebase 暫時無法連線，已自動切換為 <strong>Fallback 範例資料模式</strong>（10 筆擬真情報）供您瀏覽與測試篩選介面。";
    dom.statMode.textContent = "離線範例模式";
  } else {
    dom.demoBannerText.innerHTML =
      "目前尚未填入真實 Firebase 設定，系統已自動載入 10 筆擬真 Geekhack / zFrontier 新品範例卡片；完成 <code>firebase-config.js</code> 後將無縫切換為即時 Firestore 連線。";
    dom.statMode.textContent = "範例資料模式";
  }

  dom.demoBanner.classList.remove("hidden");
  renderAuthUI();
  renderAll();
}

function sortItemsDesc() {
  state.items.sort((a, b) => toDateObject(b.published_at).getTime() - toDateObject(a.published_at).getTime());
}

// ============================================================================
// 7. 收藏 / 追蹤（Bookmark）互動
// ============================================================================
async function toggleBookmark(docId) {
  // 若為真實 Firestore 模式且尚未登入，引導登入
  if (!state.isDemoMode && !state.currentUser) {
    showToast("請先登入帳號即可同步追蹤收藏清單", "brass");
    openAuthModal();
    return;
  }

  const wasBookmarked = state.bookmarks.has(docId);
  if (wasBookmarked) {
    state.bookmarks.delete(docId);
  } else {
    state.bookmarks.add(docId);
  }

  // 若不在「我的追蹤」分頁，直接就地更新該書籤按鈕狀態與計數，避免重繪整張卡片網格造成圖片閃爍
  if (state.activeCategory === "bookmarks") {
    renderAll();
  } else {
    updateCountsAndTrays();
    const btn = dom.newsGrid.querySelector(`[data-action="bookmark"][data-id="${CSS.escape(docId)}"]`);
    if (btn) {
      const nowBookmarked = !wasBookmarked;
      btn.classList.toggle("bookmarked", nowBookmarked);
      btn.setAttribute("aria-pressed", String(nowBookmarked));
      btn.title = nowBookmarked ? "取消追蹤" : "收藏 / 追蹤";
      btn.setAttribute("aria-label", nowBookmarked ? "取消追蹤" : "收藏 / 追蹤");
    }
  }

  if (state.isDemoMode) {
    saveDemoBookmarks();
    showToast(wasBookmarked ? "已從「我的追蹤」移除（範例模式）" : "已加入「我的追蹤」（範例模式）", "brass");
    return;
  }

  try {
    const { db, fsMod } = fb;
    const userRef = fsMod.doc(db, "users", state.currentUser.uid);
    await fsMod.updateDoc(userRef, {
      bookmarks: wasBookmarked ? fsMod.arrayRemove(docId) : fsMod.arrayUnion(docId),
    });
    showToast(wasBookmarked ? "已取消追蹤此情報" : "已加入「我的追蹤」清單", "brass");
  } catch (err) {
    // 回滾樂觀更新
    if (wasBookmarked) state.bookmarks.add(docId);
    else state.bookmarks.delete(docId);
    renderAll();
    console.error("更新收藏失敗：", err);
    showToast("更新追蹤狀態失敗，請檢查 Firestore 權限規則", "error");
  }
}

// ============================================================================
// 8. 過濾計算與卡片渲染
// ============================================================================
function getVisibleBaseItems() {
  const admin = isAdminUser();
  return state.items.filter((item) => admin || !item.hidden);
}

function getFilteredItems() {
  const base = getVisibleBaseItems();
  const q = state.searchQuery.trim().toLowerCase();

  return base
    .filter((item) => {
      if (state.activeCategory === "bookmarks") {
        if (!state.bookmarks.has(item.id)) return false;
      } else if (state.activeCategory !== "all") {
        if (item.category !== state.activeCategory) return false;
      }

      if (state.activeCategory === "kit" && !matchesLayoutFilter(item.layout, state.activeLayout)) {
        return false;
      }

      if (state.activeCategory === "keycap" && state.activeKeycapType !== "all") {
        if (String(item.keycap_type || "").toUpperCase() !== state.activeKeycapType) {
          return false;
        }
      }

      if (state.activeSource !== "all" && item.source !== state.activeSource) {
        return false;
      }

      if (q) {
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
        if (!haystack.includes(q)) return false;
      }

      return true;
    })
    .sort((a, b) => toDateObject(b.published_at).getTime() - toDateObject(a.published_at).getTime());
}

function updateCountsAndTrays() {
  const base = getVisibleBaseItems();
  const kitCount = base.filter((i) => i.category === "kit").length;
  const keycapCount = base.filter((i) => i.category === "keycap").length;
  const switchCount = base.filter((i) => i.category === "switch").length;
  const bookmarkCount = base.filter((i) => state.bookmarks.has(i.id)).length;

  dom.statTotal.textContent = `${base.length} 筆`;
  dom.countAll.textContent = String(base.length);
  dom.countKit.textContent = String(kitCount);
  dom.countKeycap.textContent = String(keycapCount);
  dom.countSwitch.textContent = String(switchCount);
  dom.countBookmarks.textContent = String(bookmarkCount);

  // 動態展開/收合套件二級配列篩選器（收合時設為 inert 避免鍵盤焦點誤入）
  const showKitTray = state.activeCategory === "kit";
  dom.kitLayoutTray.classList.toggle("open", showKitTray);
  dom.kitLayoutTray.setAttribute("aria-hidden", String(!showKitTray));
  dom.kitLayoutTray.inert = !showKitTray;

  // 動態展開/收合鍵帽體系二級篩選器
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
      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" stroke="currentColor" stroke-width="1.4" />
        <rect x="6" y="7.5" width="12" height="8" rx="1.5" stroke="currentColor" stroke-width="1.2" opacity="0.65" />
      </svg>
      <span>${escapeHtml(label)}</span>
    </div>
  `;
}

function buildCardHtml(item) {
  const isBookmarked = state.bookmarks.has(item.id);
  const admin = isAdminUser();
  const sourceClass = item.source === "zFrontier" ? "source-zfrontier" : "source-geekhack";
  const catClass =
    item.category === "kit"
      ? "tag-cat-kit"
      : item.category === "keycap"
        ? "tag-cat-keycap"
        : "tag-cat-switch";

  let subTagHtml = "";
  if (item.category === "kit" && item.layout) {
    subTagHtml = `<span class="tag tag-sub">${escapeHtml(item.layout)}</span>`;
  } else if (item.category === "keycap" && item.keycap_type) {
    const subLabel = item.keycap_subtag && !item.keycap_subtag.includes(item.keycap_type)
      ? `${item.keycap_type} · ${item.keycap_subtag}`
      : item.keycap_type;
    subTagHtml = `<span class="tag tag-sub">${escapeHtml(subLabel)}</span>`;
  }

  const hiddenFlagHtml = item.hidden ? `<span class="tag tag-hidden-flag">已隱藏</span>` : "";

  const normalizedThumb = item.thumbnail && item.thumbnail.startsWith("//")
    ? `https:${item.thumbnail}`
    : item.thumbnail;

  const mediaContent = normalizedThumb
    ? `<img class="card-thumb" src="${escapeHtml(normalizedThumb)}" alt="${escapeHtml(item.title)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-fallback-label="${escapeHtml(item.layout || item.keycap_type || item.category.toUpperCase())}" />`
    : buildPlaceholderHtml(item);

  return `
    <article class="news-card ${item.hidden ? "is-hidden-item" : ""}" data-id="${escapeHtml(item.id)}">
      <div class="card-media">
        ${mediaContent}
        <span class="source-badge ${sourceClass}">${escapeHtml(item.source)}</span>
        <button
          type="button"
          class="btn-bookmark ${isBookmarked ? "bookmarked" : ""}"
          data-action="bookmark"
          data-id="${escapeHtml(item.id)}"
          title="${isBookmarked ? "取消追蹤" : "收藏 / 追蹤"}"
          aria-label="${isBookmarked ? "取消追蹤" : "收藏 / 追蹤"}"
          aria-pressed="${isBookmarked}"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>

      <div class="card-body">
        <div class="card-meta-row">
          <div class="card-tags">
            <span class="tag ${catClass}">${categoryDisplayName(item.category)}</span>
            ${subTagHtml}
            ${hiddenFlagHtml}
          </div>
          <time class="card-time" datetime="${toDateObject(item.published_at).toISOString()}" title="文章原始發帖時間">
            ${formatDateTime(item.published_at)}
          </time>
        </div>

        <h3 class="card-title">
          <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">
            ${escapeHtml(item.title)}
          </a>
        </h3>

        <p class="card-summary">${escapeHtml(item.summary || "點擊前往原帖查看完整實拍圖片、團購價格與發貨時程。")}</p>

        <div class="card-footer">
          <a
            class="card-link-btn"
            href="${escapeHtml(item.url)}"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span>查看原帖</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M7 17L17 7M17 7H9M17 7v8" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </a>
          ${
            admin
              ? `<button type="button" class="card-admin-btn" data-action="admin-edit" data-id="${escapeHtml(item.id)}">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5Z" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                  <span>管理員快速修正</span>
                </button>`
              : ""
          }
        </div>
      </div>
    </article>
  `;
}

function renderSkeletons(count = 6) {
  dom.emptyState.classList.add("hidden");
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

function renderAll() {
  updateCountsAndTrays();
  const filtered = getFilteredItems();

  const hasFilters =
    state.activeCategory !== "all" ||
    state.activeLayout !== "all" ||
    state.activeKeycapType !== "all" ||
    state.activeSource !== "all" ||
    state.searchQuery.trim() !== "";

  dom.btnResetFilters.classList.toggle("hidden", !hasFilters);
  dom.resultsCount.textContent = `顯示 ${filtered.length} 筆情報`;

  if (filtered.length === 0) {
    dom.newsGrid.innerHTML = "";
    dom.emptyState.classList.remove("hidden");

    if (state.activeCategory === "bookmarks" && state.bookmarks.size === 0) {
      dom.emptyTitle.textContent = "尚未追蹤任何鍵盤情報";
      dom.emptyDesc.textContent = "點擊任一張情報卡片右上角的書籤圖示，即可將感興趣的 IC / GB 集中收藏在此分頁。";
    } else {
      dom.emptyTitle.textContent = "找不到符合條件的情報";
      dom.emptyDesc.textContent = "請嘗試切換分類、套件配列或清除搜尋關鍵字。";
    }
    return;
  }

  dom.emptyState.classList.add("hidden");
  dom.newsGrid.innerHTML = filtered.map(buildCardHtml).join("");

  // 圖片載入失敗時先重試一次（避免快速切換分頁造成的請求中斷誤判），確認無效才切換為工業佔位圖
  dom.newsGrid.querySelectorAll("img.card-thumb").forEach((img) => {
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
        <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" stroke="currentColor" stroke-width="1.4" />
          <rect x="6" y="7.5" width="12" height="8" rx="1.5" stroke="currentColor" stroke-width="1.2" opacity="0.65" />
        </svg>
        <span>${escapeHtml(label)}</span>
      `;
      img.replaceWith(wrapper);
    });
  });
}

// ============================================================================
// 9. 認證與管理員 UI 狀態渲染
// ============================================================================
function renderAuthUI() {
  const admin = isAdminUser();
  dom.btnAdminCreate.classList.toggle("hidden", !admin);

  if (state.isDemoMode) {
    dom.btnToggleDemoAdmin.textContent = state.demoAdminEnabled ? "關閉管理員預覽" : "啟用管理員預覽";
  }

  if (state.currentUser) {
    dom.btnOpenAuth.classList.add("hidden");
    dom.userPill.classList.remove("hidden");
    const name =
      state.currentUser.displayName ||
      (state.currentUser.email ? state.currentUser.email.split("@")[0] : "使用者");
    dom.userDisplayName.textContent = name;
    dom.userAvatar.textContent = name.charAt(0).toUpperCase();

    if (state.userRole === "developer" || state.userRole === "admin") {
      dom.userRoleBadge.textContent = state.userRole === "developer" ? "DEV" : "ADMIN";
      dom.userRoleBadge.classList.remove("hidden");
    } else {
      dom.userRoleBadge.classList.add("hidden");
    }
  } else {
    dom.btnOpenAuth.classList.remove("hidden");
    dom.userPill.classList.add("hidden");
  }
}

function openAuthModal() {
  dom.authError.classList.add("hidden");
  dom.authDemoNotice.classList.toggle("hidden", !state.isDemoMode);
  syncAuthModalMode();
  openModal(dom.authModal);
}

function syncAuthModalMode() {
  const isRegister = state.authModalMode === "register";
  dom.authModalTitle.textContent = isRegister ? "建立 KeyPulse Hub 帳號" : "登入 KeyPulse Hub";
  dom.authNameField.classList.toggle("hidden", !isRegister);
  dom.btnEmailSubmit.textContent = isRegister ? "註冊並登入" : "使用 Email 登入";
  dom.authSwitchPrompt.textContent = isRegister ? "已經有帳號了？" : "還沒有帳號？";
  dom.btnToggleAuthMode.textContent = isRegister ? "返回登入" : "建立新帳號";
}

function translateAuthError(code) {
  const map = {
    "auth/invalid-email": "電子郵件格式不正確。",
    "auth/user-not-found": "找不到此帳號，請確認 Email 或先註冊新帳號。",
    "auth/wrong-password": "密碼錯誤，請再試一次。",
    "auth/invalid-credential": "帳號或密碼不正確，請重新確認。",
    "auth/email-already-in-use": "此 Email 已經註冊過，請直接登入。",
    "auth/weak-password": "密碼強度不足，請設定至少 6 碼。",
    "auth/popup-closed-by-user": "已取消 Google 登入視窗。",
    "auth/unauthorized-domain": "此網域尚未加入 Firebase Authorized Domains，請檢查設定指引。",
  };
  return map[code] || `登入失敗（${code || "未知錯誤"}）`;
}

// ============================================================================
// 10. 管理員快速修正 / 新增情報 Modal 邏輯
// ============================================================================
function syncAdminCategoryFields() {
  const cat = dom.adminCategory.value;
  dom.adminLayoutWrap.classList.toggle("hidden", cat !== "kit");
  dom.adminKeycapWrap.classList.toggle("hidden", cat !== "keycap");
}

function openAdminModal(docId = null) {
  if (!isAdminUser()) return;

  state.editingDocId = docId;
  if (docId) {
    const item = state.items.find((i) => i.id === docId);
    if (!item) return;

    dom.adminModalTitle.textContent = "管理員快速修正";
    dom.adminDocId.value = item.id;
    dom.adminTitle.value = item.title;
    dom.adminCategory.value = item.category;
    dom.adminSource.value = item.source;
    dom.adminLayout.value = item.layout || "65%";
    dom.adminKeycapType.value = item.keycap_type || "GMK";
    dom.adminKeycapSubtag.value = item.keycap_subtag || "";
    dom.adminUrl.value = item.url;
    dom.adminThumbnail.value = item.thumbnail || "";
    dom.adminSummary.value = item.summary || "";
    dom.adminHidden.checked = Boolean(item.hidden);
    dom.btnAdminDelete.classList.remove("hidden");
  } else {
    dom.adminModalTitle.textContent = "管理員手動新增情報";
    dom.adminEditForm.reset();
    dom.adminDocId.value = "";
    dom.adminCategory.value = "kit";
    dom.adminSource.value = "Geekhack";
    dom.adminLayout.value = "65%";
    dom.adminKeycapType.value = "GMK";
    dom.btnAdminDelete.classList.add("hidden");
  }

  syncAdminCategoryFields();
  openModal(dom.adminModal);
}

async function handleAdminSave(event) {
  event.preventDefault();
  if (!isAdminUser()) return;

  const category = dom.adminCategory.value;
  const payload = {
    title: dom.adminTitle.value.trim(),
    category,
    layout: category === "kit" ? dom.adminLayout.value : null,
    keycap_type: category === "keycap" ? dom.adminKeycapType.value : null,
    keycap_subtag: category === "keycap" ? dom.adminKeycapSubtag.value.trim() || null : null,
    source: dom.adminSource.value,
    url: dom.adminUrl.value.trim(),
    thumbnail: dom.adminThumbnail.value.trim(),
    summary: dom.adminSummary.value.trim(),
    hidden: dom.adminHidden.checked,
    manual_override: true,
  };

  if (!payload.title || !payload.url) {
    showToast("請完整填寫文章標題與原文連結", "error");
    return;
  }

  dom.btnAdminSave.disabled = true;

  try {
    if (state.isDemoMode) {
      if (state.editingDocId) {
        const idx = state.items.findIndex((i) => i.id === state.editingDocId);
        if (idx !== -1) {
          state.items[idx] = { ...state.items[idx], ...payload };
        }
        showToast("已更新範例情報標籤（管理員預覽模式）", "brass");
      } else {
        const now = new Date();
        state.items.unshift({
          id: `demo-custom-${Date.now()}`,
          ...payload,
          published_at: now,
          fetched_at: now,
        });
        showToast("已新增情報至列表頂部（管理員預覽模式）", "brass");
      }
      sortItemsDesc();
      renderAll();
      closeModal(dom.adminModal);
      return;
    }

    const { db, fsMod } = fb;
    if (state.editingDocId) {
      const ref = fsMod.doc(db, "keyboard_news", state.editingDocId);
      await fsMod.updateDoc(ref, payload);
      const idx = state.items.findIndex((i) => i.id === state.editingDocId);
      if (idx !== -1) state.items[idx] = { ...state.items[idx], ...payload };
      showToast("已將管理員修正寫入 Firestore", "brass");
    } else {
      const now = new Date();
      const docRef = await fsMod.addDoc(fsMod.collection(db, "keyboard_news"), {
        ...payload,
        published_at: fsMod.Timestamp.fromDate(now),
        fetched_at: fsMod.serverTimestamp(),
      });
      state.items.unshift({
        id: docRef.id,
        ...payload,
        published_at: now,
        fetched_at: now,
      });
      showToast("已成功新增情報至 Firestore", "brass");
    }

    sortItemsDesc();
    renderAll();
    closeModal(dom.adminModal);
  } catch (err) {
    console.error("管理員儲存失敗：", err);
    showToast("儲存失敗：請確認您的帳號具備 admin / developer 權限", "error");
  } finally {
    dom.btnAdminSave.disabled = false;
  }
}

async function handleAdminDelete() {
  if (!state.editingDocId || !isAdminUser()) return;
  if (!window.confirm("確定要永久刪除此筆情報？此動作無法復原。")) return;

  try {
    if (!state.isDemoMode && fb) {
      const { db, fsMod } = fb;
      await fsMod.deleteDoc(fsMod.doc(db, "keyboard_news", state.editingDocId));
    }
    state.items = state.items.filter((i) => i.id !== state.editingDocId);
    state.bookmarks.delete(state.editingDocId);
    renderAll();
    closeModal(dom.adminModal);
    showToast("已永久刪除此筆情報", "brass");
  } catch (err) {
    console.error("刪除失敗：", err);
    showToast("刪除失敗，請確認管理員權限規則", "error");
  }
}

// ============================================================================
// 11. 事件綁定
// ============================================================================
function resetAllFilters() {
  state.activeCategory = "all";
  state.activeLayout = "all";
  state.activeKeycapType = "all";
  state.activeSource = "all";
  state.searchQuery = "";
  dom.searchInput.value = "";
  dom.btnClearSearch.classList.add("hidden");
  dom.searchKbd.classList.remove("hidden");

  dom.categoryTabs.forEach((btn) => {
    const active = btn.dataset.category === "all";
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  dom.sourceBtns.forEach((btn) => btn.classList.toggle("active", btn.dataset.source === "all"));
  dom.layoutPills.forEach((btn) => btn.classList.toggle("active", btn.dataset.layout === "all"));
  dom.keycapPills.forEach((btn) => btn.classList.toggle("active", btn.dataset.keycapType === "all"));

  renderAll();
}

function bindEvents() {
  // 主分類 Tab 切換
  dom.categoryTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const nextCat = tab.dataset.category;
      state.activeCategory = nextCat;

      dom.categoryTabs.forEach((btn) => {
        const isAct = btn === tab;
        btn.classList.toggle("active", isAct);
        btn.setAttribute("aria-selected", String(isAct));
      });

      if (nextCat !== "kit") {
        state.activeLayout = "all";
        dom.layoutPills.forEach((p) => p.classList.toggle("active", p.dataset.layout === "all"));
      }
      if (nextCat !== "keycap") {
        state.activeKeycapType = "all";
        dom.keycapPills.forEach((p) => p.classList.toggle("active", p.dataset.keycapType === "all"));
      }
      renderAll();
    });
  });

  // 套件配列二級篩選膠囊
  dom.layoutPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      state.activeLayout = pill.dataset.layout;
      dom.layoutPills.forEach((p) => p.classList.toggle("active", p === pill));
      renderAll();
    });
  });

  // 鍵帽體系二級篩選膠囊
  dom.keycapPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      state.activeKeycapType = pill.dataset.keycapType;
      dom.keycapPills.forEach((p) => p.classList.toggle("active", p === pill));
      renderAll();
    });
  });

  // 來源過濾
  dom.sourceBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeSource = btn.dataset.source;
      dom.sourceBtns.forEach((b) => b.classList.toggle("active", b === btn));
      renderAll();
    });
  });

  // 即時關鍵字搜尋
  dom.searchInput.addEventListener("input", () => {
    state.searchQuery = dom.searchInput.value;
    const hasVal = state.searchQuery.length > 0;
    dom.btnClearSearch.classList.toggle("hidden", !hasVal);
    dom.searchKbd.classList.toggle("hidden", hasVal);
    renderAll();
  });

  dom.btnClearSearch.addEventListener("click", () => {
    state.searchQuery = "";
    dom.searchInput.value = "";
    dom.btnClearSearch.classList.add("hidden");
    dom.searchKbd.classList.remove("hidden");
    dom.searchInput.focus();
    renderAll();
  });

  // 快捷鍵 "/" 聚焦搜尋框、"Escape" 關閉 Modal
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) {
      e.preventDefault();
      dom.searchInput.focus();
    } else if (e.key === "Escape") {
      document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach(closeModal);
    }
  });

  // 重設篩選
  dom.btnResetFilters.addEventListener("click", resetAllFilters);
  dom.btnEmptyReset.addEventListener("click", resetAllFilters);

  // 卡片內動態事件委派（收藏按鈕、管理員快速修正按鈕）
  dom.newsGrid.addEventListener("click", (e) => {
    const bookmarkBtn = e.target.closest('[data-action="bookmark"]');
    if (bookmarkBtn) {
      e.preventDefault();
      toggleBookmark(bookmarkBtn.dataset.id);
      return;
    }

    const adminBtn = e.target.closest('[data-action="admin-edit"]');
    if (adminBtn) {
      e.preventDefault();
      openAdminModal(adminBtn.dataset.id);
    }
  });

  // Demo 模式操作按鈕
  dom.btnToggleDemoAdmin.addEventListener("click", () => {
    state.demoAdminEnabled = !state.demoAdminEnabled;
    renderAuthUI();
    renderAll();
    showToast(
      state.demoAdminEnabled
        ? "已開啟管理員預覽模式：卡片下方已顯示「管理員快速修正」按鈕"
        : "已關閉管理員預覽模式",
      "brass"
    );
  });

  dom.btnDemoSetupGuide.addEventListener("click", () => openModal(dom.setupModal));
  dom.btnOpenSetup.addEventListener("click", () => openModal(dom.setupModal));

  // Modal 關閉按鈕與點擊遮罩關閉
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.closeModal);
      if (target) closeModal(target);
    });
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop);
    });
  });

  // 認證按鈕
  dom.btnOpenAuth.addEventListener("click", openAuthModal);

  dom.btnToggleAuthMode.addEventListener("click", () => {
    state.authModalMode = state.authModalMode === "login" ? "register" : "login";
    dom.authError.classList.add("hidden");
    syncAuthModalMode();
  });

  dom.btnGoogleLogin.addEventListener("click", async () => {
    if (state.isDemoMode || !fb) {
      showToast("請先在 firebase-config.js 填入專案設定後即可啟用 Google 登入", "brass");
      return;
    }
    dom.authError.classList.add("hidden");
    try {
      const provider = new fb.authMod.GoogleAuthProvider();
      await fb.authMod.signInWithPopup(fb.auth, provider);
      closeModal(dom.authModal);
      showToast("已透過 Google 帳號登入", "brass");
    } catch (err) {
      dom.authError.textContent = translateAuthError(err.code);
      dom.authError.classList.remove("hidden");
    }
  });

  dom.emailAuthForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.isDemoMode || !fb) {
      showToast("請先在 firebase-config.js 填入專案設定後即可啟用 Email 登入", "brass");
      return;
    }

    const email = dom.authEmail.value.trim();
    const password = dom.authPassword.value;
    const displayName = dom.authDisplayName.value.trim();
    dom.authError.classList.add("hidden");

    if (!email || password.length < 6) {
      dom.authError.textContent = "請輸入有效的 Email 與至少 6 碼密碼。";
      dom.authError.classList.remove("hidden");
      return;
    }

    dom.btnEmailSubmit.disabled = true;
    try {
      if (state.authModalMode === "register") {
        const cred = await fb.authMod.createUserWithEmailAndPassword(fb.auth, email, password);
        if (displayName) {
          await fb.authMod.updateProfile(cred.user, { displayName });
        }
        await ensureAndLoadUserProfile(cred.user);
        showToast("帳號註冊成功並已自動登入！", "brass");
      } else {
        await fb.authMod.signInWithEmailAndPassword(fb.auth, email, password);
        showToast("歡迎回來！已登入 KeyPulse Hub", "brass");
      }
      closeModal(dom.authModal);
    } catch (err) {
      dom.authError.textContent = translateAuthError(err.code);
      dom.authError.classList.remove("hidden");
    } finally {
      dom.btnEmailSubmit.disabled = false;
    }
  });

  dom.btnSignOut.addEventListener("click", async () => {
    if (!fb) return;
    await fb.authMod.signOut(fb.auth);
    showToast("您已登出帳號");
  });

  // 管理員新增與編輯表單
  dom.btnAdminCreate.addEventListener("click", () => openAdminModal(null));
  dom.adminCategory.addEventListener("change", syncAdminCategoryFields);
  dom.adminEditForm.addEventListener("submit", handleAdminSave);
  dom.btnAdminDelete.addEventListener("click", handleAdminDelete);
}

// ============================================================================
// 12. 啟動應用
// ============================================================================
bindEvents();
initFirebaseIfConfigured();
