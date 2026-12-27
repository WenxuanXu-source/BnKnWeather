# BnKnWeather

## Android App「Weather」

原生 Java WebView 封裝（`android/`，套件 `uk.wenxuanxu.weather`，minSdk 26 / targetSdk 35，無外部相依）。上方原生 54dp 工具列與主站深淺主題同步；支援網站離線備援資源與 Android 原生定位權限橋接。

### 本機打包（已配置簽章金鑰時）

1. 安裝 JDK 17 與 Android SDK 35，於 `android/local.properties` 設定 `sdk.dir`。
2. 將 `keystore.properties` 放在 `android/`（格式：`storeFile`／`storePassword`／`keyAlias`／`keyPassword`）。缺少此檔時會自動退回 debug 簽章。**切勿將金鑰或 `keystore.properties` 提交進 git。**
3. 同步網站資源並打包：

```bash
python android/scripts/sync_site_assets.py
cd android
./gradlew :app:assembleRelease
# 產物：android/app/build/outputs/apk/release/app-release.apk
```

圖標由 `python android/scripts/generate_icons.py` 產生，固定使用 `www.wenxuanxu.uk` 官方品牌色：底 `#0a0a0c`、紫 `#9a6bff`（`--accent`）、金 `#e9c46a`（`--emphasis`），純平面實色。

### GitHub Actions 與 Release

- 手動觸發 `Build Android APK`（workflow_dispatch）即可在 Actions Artifacts 下載 `Weather-APK`。
- 推送標籤 `weather-app-v*` 會自動把 `Weather.apk` 附加到對應 GitHub Release。
- 若要在 CI 產出正式簽章 APK，請在 repo Settings → Secrets 設定 `WEATHER_KEYSTORE_BASE64`、`WEATHER_STORE_PASSWORD`、`WEATHER_KEY_PASSWORD`。

### 品牌配色規範檔

`site/brand-palette/` 提供所有 App 共用的官方色票：`wenxuan-brand-palette.png`（規範圖）、`.json`（結構化色值）、`.css`（CSS 變數）與 `android-colors.xml`。

