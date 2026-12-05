/**
 * ============================================================================
 * KeyPulse Hub — Firebase 公開唯讀連線設定 (firebase-config.js)
 * ============================================================================
 *
 * 【資安說明（OWASP）】
 * - Firebase Web Client 設定值（apiKey / projectId / appId）為官方設計的公開前端識別碼，
 *   實際資料庫安全由 `firestore.rules`（全站僅開放 keyboard_news 唯讀、拒絕所有客戶端寫入）強制把關。
 * - 強烈建議於 Google Cloud Console → API 和服務 → 憑證中，針對此 Web API Key 設定：
 *   1. 應用程式限制（HTTP 參照網址）：僅允許 `https://woody5123522.github.io/*`
 *   2. API 限制：僅勾選「Cloud Firestore API」
 * - 本站已移除所有登入驗證與使用者資料寫入功能，無需啟用 Firebase Authentication。
 */

export const firebaseConfig = {
  apiKey: "AIzaSyAXRC0ZMW_Q6WabpxIxG3zpRh0K44YKrxE",
  authDomain: "webset-594b3.firebaseapp.com",
  projectId: "webset-594b3",
  storageBucket: "webset-594b3.firebasestorage.app",
  messagingSenderId: "848756849788",
  appId: "1:848756849788:web:96ce59cf37ba4c469f1df9"
};

/**
 * Firebase App Check 防機器人設定（保護 Firestore 免於 AI / 自動化腳本惡意刷讀）
 * - 取得方式：建立 reCAPTCHA v3（或 Enterprise）網站金鑰，將密鑰 (Secret Key) 註冊至
 *   Firebase Console → App Check，再將公開的網站金鑰 (Site Key) 填入下方 RECAPTCHA_SITE_KEY。
 * - 同時請在 Google Cloud Console 的 Web API Key 限制中勾選「Firebase App Check API」。
 */
export const APP_CHECK_PROVIDER = "recaptcha_enterprise"; // "recaptcha_v3" | "recaptcha_enterprise"
export const RECAPTCHA_SITE_KEY = "6LeB_z8uAAAAANHbSOZGZ4VKFJ8ba_A64tsswIwW";

/**
 * 檢查是否已填入有效的 Firebase 設定值
 * @returns {boolean}
 */
export function isFirebaseConfigured() {
  const requiredFields = ["apiKey", "authDomain", "projectId", "appId"];
  return requiredFields.every((key) => {
    const val = firebaseConfig[key];
    return typeof val === "string" && val.trim().length > 0 && !val.includes("PASTE_");
  });
}

/**
 * 檢查是否已填入 reCAPTCHA Site Key 以啟用 Firebase App Check
 * @returns {boolean}
 */
export function isAppCheckConfigured() {
  return (
    typeof RECAPTCHA_SITE_KEY === "string" &&
    RECAPTCHA_SITE_KEY.trim().length > 0 &&
    !RECAPTCHA_SITE_KEY.includes("PASTE_")
  );
}
