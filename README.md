# KeyPulse Hub — 客製化機械鍵盤新品情報統整網站

**GitHub Pages 純靜態前端 + Firebase (Cloud Firestore & Authentication) + GitHub Actions 定時自動爬蟲** 的全無伺服器（Serverless）鍵盤新品情報站。

## 專案目錄結構

```text
/
├── index.html                  # 主頁面（響應式暗色工業風 UI、分類 Tab、套件配列動態篩選、登入/管理員視窗）
├── styles.css                  # 現代化暗色極簡工業風樣式（陽極石墨 × 拉絲黃銅視覺系統）
├── app.js                      # 前端核心邏輯（原生 ES Module CDN、Fallback 範例模式、即時篩選、收藏、管理員修正）
├── firebase-config.js          # Firebase 設定檔（含詳細中文註解與 PASTE_ 佔位符）
├── firestore.rules             # Cloud Firestore Role-Based 安全性規則
├── assets/                     # Fallback 範例模式內建高質感產品圖
├── scraper/
│   ├── fetch_keyboard_news.py  # Geekhack RSS + zFrontier 爬蟲、三大分類引擎（預留 LLM 輔助介面）與 Firestore 同步
│   └── requirements.txt        # Python 依賴套件清單
└── .github/
    └── workflows/
        └── update_news.yml     # GitHub Actions 每 6 小時自動定時更新資料庫
```

---

## 部署與設定檢查清單

### 步驟 1：建立與啟用 Firebase 服務
1. 前往 [Firebase Console](https://console.firebase.google.com/) 建立新專案。
2. 開啟 **Authentication** → 點選「開始使用」→ 在「Sign-in method」啟用 **Google** 與 **Email/Password**。
3. 開啟 **Cloud Firestore** → 建立資料庫（建議選擇 `asia-east1` 台灣機房，生產模式即可）。
4. 切換至 Firestore 的 **Rules（規則）** 分頁，將專案根目錄的 `firestore.rules` 完整內容貼上並發佈（稍後填入 `DEVELOPER_UID` 時請一併更新）。

### 步驟 2：填入前端設定與授權 GitHub Pages 網域
1. 於 Firebase Console → **專案設定 (Project settings)** →「您的應用程式」新增一個 **Web 應用程式 (`</>`)**，複製 `firebaseConfig` 填入 `firebase-config.js`。
2. 於 Authentication → **Settings** → **Authorized domains** 點擊「Add domain」，加入您的 GitHub Pages 網域：
   - `<your-username>.github.io`
3. 推送並開啟網站後，先使用您自己的帳號登入一次；接著回到 Firebase Console → Authentication → **Users** 複製您的 **User UID**，填入：
   - `firebase-config.js` 的 `DEVELOPER_UID`
   - `firestore.rules` 的 `developerUid()` 函式（並重新發佈規則）

### 步驟 3：設定 GitHub Secrets 啟動每 6 小時自動爬蟲
1. 前往 Firebase Console → **專案設定** → **服務帳戶 (Service accounts)** → 點擊「產生新的私密金鑰」，下載 JSON 檔案。
2. 前往您的 GitHub Repository → **Settings** → **Secrets and variables** → **Actions** → 點擊「New repository secret」：
   - Name：`FIREBASE_SERVICE_ACCOUNT`
   - Secret：貼入剛下載的整份 JSON 文字內容
   - *(選填)* 若欲啟用 LLM 輔助分類，可額外新增 `GEMINI_API_KEY`。
3. 前往 GitHub Repository → **Actions** → 選擇 `Update KeyPulse Hub Keyboard News` → 點擊 **Run workflow** 手動執行第一次同步驗證。之後系統將每隔 6 小時（`0 */6 * * *`）自動抓取最新 Geekhack / zFrontier 情報寫入 Firestore。

### 步驟 4：啟用 GitHub Pages
1. 前往 GitHub Repository → **Settings** → **Pages**。
2. Build and deployment → Source 選擇 **Deploy from a branch**。
3. Branch 選擇 `main`、資料夾選擇 `/ (root)` 後點擊 **Save**。
4. 等待約 1–2 分鐘即可透過 `https://<your-username>.github.io/<repo-name>/` 正式存取。

---

## 本機測試爬蟲分類器

```bash
pip install -r scraper/requirements.txt
python scraper/fetch_keyboard_news.py --self-test
python scraper/fetch_keyboard_news.py --dry-run --no-enrich
```
