/**
 * ============================================================================
 * KeyPulse Hub — Firebase 設定檔 (firebase-config.js)
 * ============================================================================
 *
 * 【如何取得以下設定值？】
 * 1. 前往 Firebase Console (https://console.firebase.google.com/) 並建立/開啟專案。
 * 2. 點選左側齒輪「專案設定 (Project settings)」→ 下方「您的應用程式 (Your apps)」
 *    → 點擊「</> 新增網頁應用程式 (Web)」，複製 `firebaseConfig` 內的六個欄位貼入下方。
 *
 * 【如何設定最高權限開發者 UID (DEVELOPER_UID)？】
 * 1. 在 Firebase Console 開啟「Authentication」→ 啟用 Google 與 Email/Password 登入。
 * 2. 打開本網站並登入您自己的帳號一次。
 * 3. 回到 Firebase Console → Authentication →「Users」分頁，複製您的「使用者 UID」貼至下方
 *    `DEVELOPER_UID`，並同步更新 `firestore.rules` 中的 `developerUid()` 函式。
 *
 * 【如何設定 GitHub Pages 授權網域 (Authorized Domains)？】
 * 1. 前往 Firebase Console → Authentication →「Settings（設定）」→「Authorized domains」。
 * 2. 點擊「Add domain」，新增您的 GitHub Pages 網域：
 *      <your-github-username>.github.io
 *    （若有使用自訂網域亦請一併加入；本地端測試用的 localhost 預設已內建）。
 *
 * 💡 提示：在尚未填入真實設定前，網站會自動以「Fallback 範例資料模式」運行，
 *    讓您立即預覽完整介面與互動效果；填入真實設定後即無縫切換為 Cloud Firestore 即時連線。
 */

export const firebaseConfig = {
  apiKey: "AIzaSyAXRC0ZMW_Q6WabpxIxG3zpRh0K44YKrxE",
  authDomain: "webset-594b3.firebaseapp.com",
  projectId: "webset-594b3",
  storageBucket: "webset-594b3.firebasestorage.app",
  messagingSenderId: "848756849788",
  appId: "1:848756849788:web:96ce59cf37ba4c469f1df9",
  measurementId: "G-GTMK8YB1HP"
};

/**
 * 最高權限開發者 UID（用於前端顯示管理員快速修正與新增介面；
 * 實際資料庫寫入權限仍由 firestore.rules 於伺服端強制驗證）。
 */
export const DEVELOPER_UID = "PASTE_DEVELOPER_UID";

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
