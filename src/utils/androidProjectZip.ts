/**
 * Standards-compliant pure TypeScript ZIP builder (Store method + IEEE 802.3 CRC-32)
 * Generates a ready-to-push Android Studio (Kotlin + Gradle) project with a complete
 * GitHub Actions workflow that builds the debug APK, uploads the Actions artifact,
 * and publishes the directly downloadable .apk under GitHub Releases.
 */

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntry {
  path: string;
  content: string;
}

export function createZipBytes(entries: ZipEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const dataBytes = encoder.encode(entry.content);
    const checksum = crc32(dataBytes);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLength = offset + centralSize + eocd.length;
  const output = new Uint8Array(totalLength);
  let cursor = 0;
  for (const part of localParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  output.set(eocd, cursor);

  return output;
}

export function buildAndroidStudioProjectEntries(appUrl: string): ZipEntry[] {
  const safeUrl = appUrl.replace(/"/g, '').trim() || 'https://example.com';

  return [
    {
      path: 'PumpSetManager-Android/README.txt',
      content: `PumpSet Manager — GitHub Auto-APK & Android Studio Project
============================================================

App URL: ${safeUrl}

तरीका 1: GitHub Releases से सीधे फ़ोन पर .APK डाउनलोड करें (सबसे आसान)
-----------------------------------------------------------------------
1. GitHub पर एक नया public repository बनाएं (उदा. pumpset-manager)।
2. इस ZIP के अंदर की सभी फ़ाइलें (सहित .github/workflows/build-apk.yml) main branch में push करें।
3. GitHub Actions अपने आप debug APK बनाएगा और GitHub Releases में पब्लिश कर देगा।
4. PumpSet Manager ऐप में "APK डाउनलोड" खोलें -> अपना GitHub repo (username/repo-name) डालें ->
   सीधे असली .apk फ़ाइल डाउनलोड करें!

तरीका 2: Android Studio से APK बनाएं
-----------------------------------
1. Android Studio खोलें -> Open -> "PumpSetManager-Android" फ़ोल्डर चुनें।
2. Build -> Build Bundle(s) / APK(s) -> Build APK(s) पर क्लिक करें।
3. तैयार APK: app/build/outputs/apk/debug/app-debug.apk
`,
    },
    {
      path: 'PumpSetManager-Android/gradle/libs.versions.toml',
      content: `[versions]
agp = "8.5.2"
kotlin = "1.9.24"
coreKtx = "1.13.1"
appcompat = "1.7.0"
webkit = "1.11.0"

[libraries]
androidx-core-ktx = { group = "androidx.core", name = "core-ktx", version.ref = "coreKtx" }
androidx-appcompat = { group = "androidx.appcompat", name = "appcompat", version.ref = "appcompat" }
androidx-webkit = { group = "androidx.webkit", name = "webkit", version.ref = "webkit" }

[plugins]
android-application = { id = "com.android.application", version.ref = "agp" }
kotlin-android = { id = "org.jetbrains.kotlin.android", version.ref = "kotlin" }
`,
    },
    {
      path: 'PumpSetManager-Android/settings.gradle.kts',
      content: `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "PumpSetManager"
include(":app")
`,
    },
    {
      path: 'PumpSetManager-Android/build.gradle.kts',
      content: `plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.android) apply false
}
`,
    },
    {
      path: 'PumpSetManager-Android/gradle.properties',
      content: `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`,
    },
    {
      path: 'PumpSetManager-Android/app/build.gradle.kts',
      content: `plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.pumpset.manager"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.pumpset.manager"
        minSdk = 24
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.webkit)
}
`,
    },
    {
      path: 'PumpSetManager-Android/app/src/main/AndroidManifest.xml',
      content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />

    <application
        android:allowBackup="true"
        android:label="@string/app_name"
        android:supportsRtl="true"
        android:theme="@style/Theme.PumpSetManager"
        android:usesCleartextTraffic="false">
        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|screenSize|keyboardHidden"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`,
    },
    {
      path: 'PumpSetManager-Android/app/src/main/res/values/strings.xml',
      content: `<resources>
    <string name="app_name">PumpSet Manager</string>
</resources>
`,
    },
    {
      path: 'PumpSetManager-Android/app/src/main/res/values/themes.xml',
      content: `<resources>
    <style name="Theme.PumpSetManager" parent="Theme.AppCompat.Light.NoActionBar">
        <item name="android:statusBarColor">#15803D</item>
        <item name="android:navigationBarColor">#FFFFFF</item>
    </style>
</resources>
`,
    },
    {
      path: 'PumpSetManager-Android/app/src/main/java/com/pumpset/manager/MainActivity.kt',
      content: `package com.pumpset.manager

import android.annotation.SuppressLint
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Bundle
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val appUrl = "${safeUrl}"

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
        setContentView(webView)

        val settings = webView.settings
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.allowFileAccess = true
        settings.cacheMode = if (isOnline()) {
            WebSettings.LOAD_DEFAULT
        } else {
            WebSettings.LOAD_CACHE_ELSE_NETWORK
        }

        webView.webViewClient = WebViewClient()
        webView.loadUrl(appUrl)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    finish()
                }
            }
        })
    }

    private fun isOnline(): Boolean {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }
}
`,
    },
    {
      path: 'PumpSetManager-Android/.github/workflows/build-apk.yml',
      content: `name: Build and Publish Debug APK

on:
  push:
    branches:
      - main
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build-debug-apk:
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Temurin Java 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '17'

      - name: Verify Java environment
        run: |
          java -version
          echo "JAVA_HOME=$JAVA_HOME"
          JAVA_MAJOR=$(java -version 2>&1 | awk -F '["._]' '/version/ {print ($2 == "1" ? $3 : $2); exit}')
          if [ -z "$JAVA_MAJOR" ]; then
            echo "::error::Could not detect active Java major version."
            exit 1
          fi
          if [ "$JAVA_MAJOR" -lt 17 ]; then
            echo "::error::Java 17 or newer is required, found Java $JAVA_MAJOR."
            exit 1
          fi

      - name: Set up Gradle 8.7
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.7'

      - name: Create temporary debug keystore
        run: |
          if [ ! -f "./debug.keystore" ]; then
            "$JAVA_HOME/bin/keytool" -genkeypair -v \\
              -keystore ./debug.keystore \\
              -storepass android \\
              -alias androiddebugkey \\
              -keypass android \\
              -dname "CN=Android Debug,O=Android,C=US" \\
              -keyalg RSA \\
              -keysize 2048 \\
              -validity 10000
          fi
          if [ ! -f "./debug.keystore" ]; then
            echo "::error::Failed to create ./debug.keystore"
            exit 1
          fi

      - name: Build debug APK
        run: gradle :app:assembleDebug --stacktrace --no-daemon

      - name: Verify debug APK
        run: |
          APK_PATH="app/build/outputs/apk/debug/app-debug.apk"
          if [ ! -f "$APK_PATH" ] || [ ! -s "$APK_PATH" ]; then
            echo "::error::Expected debug APK not found or empty: $APK_PATH"
            if [ -d "app/build/outputs/apk" ]; then
              find app/build/outputs/apk -type f -name "*.apk"
            fi
            exit 1
          fi
          echo "Verified APK: $APK_PATH"

      - name: Upload debug APK artifact
        uses: actions/upload-artifact@v4
        with:
          name: app-debug-apk
          path: app/build/outputs/apk/debug/app-debug.apk
          if-no-files-found: error

      - name: Prepare APK release asset
        id: prepare_asset
        run: |
          SAFE_REPO=$(echo "\${GITHUB_REPOSITORY##*/}" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9._-]/-/g')
          ASSET_DIR=$(mktemp -d)
          ASSET_NAME="\${SAFE_REPO}-debug-build-\${GITHUB_RUN_NUMBER}.apk"
          ASSET_PATH="\${ASSET_DIR}/\${ASSET_NAME}"
          cp "app/build/outputs/apk/debug/app-debug.apk" "$ASSET_PATH"
          echo "asset_path=\${ASSET_PATH}" >> "$GITHUB_OUTPUT"
          echo "asset_name=\${ASSET_NAME}" >> "$GITHUB_OUTPUT"

      - name: Publish APK to GitHub Releases
        id: publish_release
        continue-on-error: true
        env:
          GH_TOKEN: \${{ github.token }}
        run: |
          gh --version
          ASSET_PATH="\${{ steps.prepare_asset.outputs.asset_path }}"
          if [ ! -f "$ASSET_PATH" ] || [ ! -s "$ASSET_PATH" ] || [[ "$ASSET_PATH" != *.apk ]]; then
            echo "::error::Prepared APK release asset is missing or invalid."
            exit 1
          fi
          TAG="debug-apk-build-\${GITHUB_RUN_NUMBER}-\${GITHUB_RUN_ATTEMPT}"
          TITLE="Debug APK Build #\${GITHUB_RUN_NUMBER}"
          NOTES="Automatically generated debug APK built by GitHub Actions.

          - Run number: \${GITHUB_RUN_NUMBER}
          - Run attempt: \${GITHUB_RUN_ATTEMPT}
          - Commit SHA: \${GITHUB_SHA}
          - Purpose: Testing build only (not a Play Store production release)
          - Signing: Signed only with a temporary debug keystore"
          gh release create "$TAG" "$ASSET_PATH" \\
            --target "$GITHUB_SHA" \\
            --title "$TITLE" \\
            --notes "$NOTES" \\
            --latest
          echo "release_tag=\${TAG}" >> "$GITHUB_OUTPUT"
          echo "release_title=\${TITLE}" >> "$GITHUB_OUTPUT"

      - name: Report APK download result
        if: always()
        env:
          GH_TOKEN: \${{ github.token }}
        run: |
          if [ "\${{ steps.publish_release.outcome }}" = "success" ]; then
            TAG="\${{ steps.publish_release.outputs.release_tag }}"
            TITLE="\${{ steps.publish_release.outputs.release_title }}"
            ASSET_NAME="\${{ steps.prepare_asset.outputs.asset_name }}"
            URL=$(gh release view "$TAG" --json url --jq .url)
            echo "Release Tag: $TAG"
            echo "Release Title: $TITLE"
            echo "Release URL: $URL"
            echo "APK Asset: $ASSET_NAME"
            {
              echo "### Debug APK Published"
              echo "- **Release:** [$TITLE]($URL)"
              echo "- **APK File:** \`$ASSET_NAME\` (download directly from the release **Assets** section)"
              echo "- **Backup Artifact:** \`app-debug-apk\` is also available in GitHub Actions artifacts."
            } >> "$GITHUB_STEP_SUMMARY"
          else
            echo "::warning::GitHub Release publishing failed, but the debug APK build and artifact upload succeeded."
            {
              echo "### Debug APK Build Succeeded (Release Publishing Failed)"
              echo "- The APK build completed successfully."
              echo "- Download backup artifact \`app-debug-apk\` from the GitHub Actions run page."
            } >> "$GITHUB_STEP_SUMMARY"
          fi
`,
    },
  ];
}

export function downloadAndroidProjectZip(appUrl: string): void {
  const entries = buildAndroidStudioProjectEntries(appUrl);
  const zipBytes = createZipBytes(entries);
  const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'PumpSetManager-Android-Project.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
