# 鍵盤資訊統整網站 — 客製化機械鍵盤新品情報統整

**GitHub Pages 純靜態唯讀前端 + Cloud Firestore（唯讀公開檢索）+ GitHub Actions 定時自動爬蟲** 的極簡無伺服器（Serverless）鍵盤新品情報檢索站。

本站遵循 **OWASP Top 10** 最小攻擊面原則：
- **零登入 / 零書籤 / 零使用者資料留存**：不載入 Firebase Authentication，不寫入 `localStorage`，不收集任何個人資料或使用者寫入。
- **唯讀資料庫規則**：`firestore.rules` 僅開放 `keyboard_news` 公開唯讀，全面禁止任何前端寫入操作；僅由後端 GitHub Actions 爬蟲透過 Firebase Admin SDK 更新。
- **嚴格 XSS 與協定防禦**：所有動態欄位均經 HTML 實體編碼與 `http/https` 協定白名單驗證，並於 `index.html` 啟用嚴格的 `Content-Security-Policy`（無 `unsafe-inline` / `unsafe-eval`）。
- **金鑰與機密防護**：爬蟲憑證皆由環境變數 / GitHub Secrets 讀取，API 金鑰以 HTTP Header 傳遞，並配置 `.gitignore` 防止 `.env` 與 Service Account 金鑰誤傳。

## 專案目錄結構

```text
/
├── index.html                  # 主頁面（純淨唯讀檢索 UI、分類 Tab、套件配列動態篩選、CSP 防護）
├── styles.css                  # Apple HIG / Liquid Glass 雙層設計系統（自動淺深色、macOS 側邊欄 / iOS 底部 Tab Bar）
├── app.js                      # 前端核心邏輯（僅載入 Firestore 唯讀模組、XSS / URL 協定過濾、即時檢索）
├── firebase-config.js          # Firebase 公開唯讀專案設定
├── firestore.rules             # Cloud Firestore 嚴格唯讀安全性規則
├── .gitignore                  # 排除 .env、Firebase Service Account 私鑰與暫存檔
├── assets/                     # Fallback 離線範例圖片
├── scraper/
│   ├── fetch_keyboard_news.py  # Geekhack + zFrontier (Playwright) 爬蟲、三大分類引擎與 Firestore 同步
│   └── requirements.txt        # Python 依賴套件清單
└── .github/
    └── workflows/
        └── update_news.yml     # GitHub Actions 每 24 小時自動定時更新資料庫
```

---

## 安全部署與設定檢查清單

### 步驟 1：發佈嚴格唯讀的 Firestore Rules
1. 前往 [Firebase Console](https://console.firebase.google.com/) → **Firestore Database** → **Rules（規則）**。
2. 將專案根目錄的 `firestore.rules` 完整內容貼上並發佈（僅允許公開 `read` `keyboard_news`，全面禁止前端 `write`）。
3. 若先前曾啟用 **Authentication**，建議於 Firebase Console 停用登入提供者，縮小攻擊面。

### 步驟 2：於 Google Cloud Console 限制 Firebase Web API Key
1. 前往 Google Cloud Console → **API 和服務** → **憑證** → 點選 Web API Key。
2. **應用程式限制**：選擇「網站（HTTP 參照網址）」，僅允許 `https://<your-username>.github.io/*`。
3. **API 限制**：僅勾選 **Cloud Firestore API**（若啟用 App Check 請一併勾選 **Firebase App Check API**）。

### 步驟 3：設定 GitHub Secrets 啟動每 24 小時自動爬蟲
1. 於 GitHub Repository → **Settings** → **Secrets and variables** → **Actions** 新增：
   - `FIREBASE_SERVICE_ACCOUNT`：Firebase Service Account 私密金鑰 JSON 內容（切勿提交至 Git）。
   - *(選填)* `GEMINI_API_KEY`：啟用 LLM 輔助分類時使用。
2. 於 **Actions** 手動觸發 `Update KeyPulse Hub Keyboard News` 驗證同步；之後排程將每 24 小時（每日 UTC 00:00 / 台北時間 08:00）自動執行一次。

---

## 本機測試爬蟲分類器

```bash
pip install -r scraper/requirements.txt
python -m playwright install chromium
python scraper/fetch_keyboard_news.py --self-test
python scraper/fetch_keyboard_news.py --dry-run --no-enrich
```
