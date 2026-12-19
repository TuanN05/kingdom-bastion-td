# Kingdom Bastion TD — PC & Android Build / Packaging Guide
# Hướng dẫn Chạy, Build & Đóng gói PC (Web/PWA/Electron) và Android (Capacitor)

---

## 1. Prerequisites / Yêu cầu môi trường

| Target / Nền tảng | Requirements / Yêu cầu |
| --- | --- |
| **Core (All targets / Chung)** | Node.js `>= 20.x`, npm `>= 10.x` |
| **PC Desktop (`.exe`)** | Windows 10/11 (x64) + `electron` & `electron-builder` (run via `npx` or install as devDeps) |
| **Android (`.apk` / `.aab`)** | Android Studio (Ladybug / Hedgehog+), Android SDK Platform 34+, JDK 17 (`JAVA_HOME` configured) |

Install workspace dependencies from the repository root (`d:\kingdom-bastion-td`):
Cài đặt dependencies từ thư mục gốc dự án:

```powershell
npm install
```

---

## 2. Local PC Development / Chạy phát triển trên PC

Start both the Fastify + SQLite API server (`http://localhost:3001`) and the Vite + Phaser + React client (`http://localhost:5173`) simultaneously:
Chạy đồng thời Backend API (`:3001`) và Frontend Client (`:5173`):

```powershell
npm run dev
```

Or run them in separate terminals / Hoặc chạy riêng từng dịch vụ:

```powershell
npm run dev:server   # Fastify + SQLite API on http://localhost:3001
npm run dev:client   # Vite dev server on http://localhost:5173 (proxies /api -> :3001)
```

### Useful Dev Commands / Lệnh hỗ trợ phát triển

```powershell
npm run validate:maps   # Validate all 6 map waypoint/slot definitions
npm run balance:sim     # Run automated tower/wave balance simulation
```

### Backend Environment Variables / Biến môi trường Server (`apps/server`)

| Variable | Default | Description / Mô tả |
| --- | --- | --- |
| `PORT` | `3001` | HTTP listen port |
| `HOST` | `0.0.0.0` | Bind interface (`0.0.0.0` allows LAN Android devices to connect) |
| `DB_PATH` | `./data/kingdom-bastion.sqlite` | SQLite WAL database file path |
| `JWT_SECRET` | dev fallback | **Set a strong >=16-char secret in production / Bắt buộc đổi khi lên production** |
| `CORS_ORIGIN` | `*` | Allowed CORS origins |

### Keyboard Shortcuts on PC / Phím tắt trên PC
- `Space`: Pause / Resume battle
- `1`–`4`: Build tower when a slot is selected (Archer / Barracks / Mage / Artillery)
- `Q` / `W`: Cast Reinforcements / Meteor Strike
- `H`: Move Hero mode
- `Esc` / Right-Click: Cancel targeting or close panel
- `F11` (or `Alt+Enter` in Electron): Toggle fullscreen

---

## 3. Running Tests & Typechecking / Chạy Unit, Integration Test & Kiểm tra kiểu

Run all workspace typechecks and automated tests (Shared formulas + Core Engine simulation + Fastify/SQLite API integration):
Chạy toàn bộ kiểm tra TypeScript và test tự động (Shared + Engine + API Server):

```powershell
npm run typecheck
npm test
```

Run tests per workspace / Chạy test theo từng gói:

```powershell
npm run test --workspace=@kingdom-bastion/shared
npm run test --workspace=@kingdom-bastion/client
npm run test --workspace=@kingdom-bastion/server
```

---

## 4. Building Production Web & Installable PWA / Build Web & PWA Offline

### 4.1 Build all workspaces / Build toàn bộ dự án

```powershell
npm run build
```

Or build only the client bundle (outputs to `apps/client/dist/`):
Hoặc chỉ build client (xuất ra `apps/client/dist/`):

```powershell
npm run build --workspace=@kingdom-bastion/client
```

To point the production web/PWA bundle to an external API server instead of same-origin `/api`:
Để trỏ bản build tới máy chủ API riêng thay vì `/api` cùng domain:

```powershell
$env:VITE_API_URL = "https://api.yourdomain.com"
npm run build --workspace=@kingdom-bastion/client
```

### 4.2 Preview Production Build Locally / Xem thử bản Production trên máy

```powershell
npm run preview --workspace=@kingdom-bastion/client
```

### 4.3 Installing as a PWA (PC & Android Chrome) / Cài đặt dạng PWA Offline
- PWA manifest: `apps/client/public/manifest.webmanifest` (`display: standalone`, `orientation: landscape`, `theme_color: #121821`).
- Offline-first Service Worker: `apps/client/public/sw.js` caches the app shell and static game assets (sprites, maps, audio) while **never caching `/api/*`** responses.
- **Note / Lưu ý**: Browsers only activate Service Workers and the **"Install App" / "Thêm vào màn hình chính"** prompt over **HTTPS** (or `http://localhost` for local testing).
  - **PC (Chrome / Edge)**: Open the deployed HTTPS URL → click the Install icon in the address bar.
  - **Android (Chrome)**: Open the deployed HTTPS URL → tap menu `⋮` → **Install app / Cài đặt ứng dụng**. The game launches fullscreen in landscape and works offline (saves sync automatically once back online).

---

## 5. PC Desktop App with Electron (`.exe`) / Chạy & Đóng gói ứng dụng PC Windows (`.exe`)

The Electron wrapper lives in `apps/client/electron/`:
Bộ bọc Electron nằm tại `apps/client/electron/`:
- `main.cjs`: 1280×720 window (min 960×540), dark background `#0f1419`, hidden menu bar, `F11` / `Alt+Enter` fullscreen toggle, single-instance lock, and an embedded loopback static server for `dist/` (so `/assets/*` and Web Audio work reliably) with `/api/*` proxy support.
- `preload.cjs`: Safely exposes `window.kingdomDesktop = { isElectron: true, platform, toggleFullscreen, isFullscreen }` under `contextIsolation: true`.
- `electron-builder.json`: Configured to output both **NSIS Installer** and **Portable `.exe`** (Windows x64) into `apps/client/release/pc/`.

### 5.1 Run Electron in Development Mode / Chạy Electron ở chế độ Dev

Terminal 1 — start backend + Vite dev server:
```powershell
npm run dev
```

Terminal 2 — launch Electron pointed at Vite (`http://localhost:5173`):
```powershell
cd apps\client
$env:ELECTRON_DEV = "1"
npx electron electron/main.cjs
```

### 5.2 Run Electron Against Production `dist/` / Chạy Electron với bản build Production

```powershell
npm run build --workspace=@kingdom-bastion/client
cd apps\client
# Optional: point /api proxy to a running backend (defaults to http://127.0.0.1:3001)
$env:KINGDOM_API_URL = "http://127.0.0.1:3001"
npx electron electron/main.cjs
```

*(Even if no backend is running, the game plays smoothly offline and stores saves locally.)*
*(Ngay cả khi không bật backend, game vẫn chơi offline đầy đủ và lưu tiến trình cục bộ.)*

### 5.3 Package Windows `.exe` (NSIS Installer + Portable) / Đóng gói file `.exe` cho Windows

1. Build the client first (set `VITE_API_URL` if shipping with a hosted cloud backend):
   Build client trước (đặt `VITE_API_URL` nếu muốn gắn sẵn địa chỉ cloud server):
   ```powershell
   # Optional for hosted cloud saves/leaderboards:
   # $env:VITE_API_URL = "https://api.yourdomain.com"
   npm run build --workspace=@kingdom-bastion/client
   ```
2. *(Optional)* Add a custom 256×256 Windows icon at `apps/client/electron/resources/icon.ico` if you want a custom `.exe` desktop icon.
3. Build the Windows installers using `electron-builder`:
   ```powershell
   cd apps\client
   npx --yes electron-builder --config electron/electron-builder.json --win
   ```
   *(For faster repeated builds, you can install `electron` and `electron-builder` as devDependencies in `apps/client`.)*
4. Output artifacts appear in `apps/client/release/pc/`:
   - `Kingdom-Bastion-TD-1.0.0-x64-nsis.exe` (Windows Installer)
   - `Kingdom-Bastion-TD-1.0.0-x64-Portable.exe` (Zero-install portable `.exe`)

---

## 6. Building Android `.apk` & `.aab` with Capacitor / Build Android bằng Capacitor & Android Studio

Capacitor config is at `apps/client/capacitor.config.ts` (`appId: com.kingdombastion.td`, `webDir: dist`, `backgroundColor: #0f1419`, `allowMixedContent: false`), and `apps/client/android/app/src/main/AndroidManifest.xml` enforces `android:screenOrientation="sensorLandscape"` so Android phones launch straight into landscape gameplay.

### 6.1 Configure `VITE_API_URL` for Android / Cấu hình API Server cho Android

Inside the Android WebView (`https://localhost`), relative `/api` paths do **not** hit your PC automatically. Choose one mode before building:
Trong WebView Android, đường dẫn tương đối `/api` không tự trỏ về máy tính của bạn. Chọn một trong các cách sau trước khi build:

- **Offline-only / Chơi offline thuần túy**: Leave `VITE_API_URL` unset. Local saves & gameplay work 100% offline.
- **Hosted HTTPS Backend (Recommended for Release / Khuyên dùng cho bản phát hành)**:
  ```powershell
  $env:VITE_API_URL = "https://api.yourdomain.com"
  ```
- **Local PC Backend on same Wi-Fi LAN / Kết nối server trên máy tính cùng mạng Wi-Fi**:
  Find your PC LAN IP (`ipconfig`, e.g., `192.168.1.50`), start `npm run dev:server` (already listens on `0.0.0.0:3001`), and set:
  ```powershell
  $env:VITE_API_URL = "http://192.168.1.50:3001"
  ```
  - **Android Emulator**: use `http://10.0.2.2:3001`.
  - **Important for HTTP LAN testing / Lưu ý khi test HTTP nội bộ**: Because `capacitor.config.ts` sets `androidScheme: 'https'` and `allowMixedContent: false` for production security, Android blocks plain `http://` fetches from an `https://localhost` WebView unless you either:
    1. Tunnel your local server over HTTPS (e.g., Cloudflare Tunnel / ngrok), **or**
    2. Temporarily set `server.androidScheme: 'http'`, `server.cleartext: true`, `android.allowMixedContent: true` in `capacitor.config.ts` and `android:usesCleartextTraffic="true"` in `AndroidManifest.xml` **during local LAN debugging only** (revert before release!).

### 6.2 Build Web Assets & Sync to Android / Build & Đồng bộ vào project Android

Every time you change client code, assets, or `VITE_API_URL`, run:
Mỗi khi thay đổi mã nguồn client, asset hoặc `VITE_API_URL`, chạy:

```powershell
npm run build --workspace=@kingdom-bastion/client
cd apps\client
npx cap sync android
```

*(If `apps/client/android/` is ever deleted and needs to be recreated, run `npx cap add android` before `npx cap sync android`, and re-verify `android:screenOrientation="sensorLandscape"` in `AndroidManifest.xml`.)*

### 6.3 Open & Build in Android Studio / Mở & Build bằng Android Studio

```powershell
cd apps\client
npx cap open android
```

In Android Studio:
1. Wait for Gradle sync to finish.
2. **Debug APK / Run on phone**: Connect an Android phone with USB Debugging enabled (or start an Emulator) → click **Run ▶**, or choose **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
   - Output: `apps/client/android/app/build/outputs/apk/debug/app-debug.apk`
3. **Signed Release APK / Google Play `.aab`**:
   - Choose **Build → Generate Signed App Bundle or APK...**
   - Select **Android App Bundle (`.aab`)** for Google Play or **APK** for sideloading.
   - Create/select your `.jks` release keystore and complete the wizard.

### 6.4 Headless CLI / CI Gradle Builds / Build bằng dòng lệnh (CI/CD)

Requires `JAVA_HOME` (JDK 17) and `ANDROID_HOME` / `ANDROID_SDK_ROOT`:

```powershell
cd apps\client\android

# Debug APK
.\gradlew.bat assembleDebug
# -> app\build\outputs\apk\debug\app-debug.apk

# Unsigned Release APK
.\gradlew.bat assembleRelease

# Android App Bundle (for Google Play)
.\gradlew.bat bundleRelease
# -> app\build\outputs\bundle\release\app-release.aab
```

---

## 7. Troubleshooting / Khắc phục sự cố thường gặp

1. **Android opens in portrait or rotates upside down**:
   Check `apps/client/android/app/src/main/AndroidManifest.xml` and confirm `<activity android:name=".MainActivity" ... android:screenOrientation="sensorLandscape" ... />` is present.
2. **Android cannot connect to local PC backend (`http://192.168.x.x:3001`)**:
   Verify Windows Firewall allows inbound TCP port `3001`, server is running on `HOST=0.0.0.0`, and use HTTPS (or temporarily enable cleartext for local dev only — see Section 6.1).
3. **Old web assets cached in PWA**:
   In Chrome DevTools → **Application → Service Workers**, click **Unregister** and clear Site Storage, or bump `CACHE_VERSION` in `apps/client/public/sw.js`.
4. **Electron shows blank window**:
   Ensure `npm run build --workspace=@kingdom-bastion/client` completed so `apps/client/dist/index.html` exists before launching `npx electron electron/main.cjs` without `ELECTRON_DEV=1`.
5. **SQLite native module error on Node upgrade**:
   Run `npm rebuild better-sqlite3` from the repository root.
