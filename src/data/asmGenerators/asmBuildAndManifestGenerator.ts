import type { FerriteAsmConfig } from '../../types/ferriteStudio';
import { generateLlmAsmNativeSources } from '../generators/nativeCppGenerator';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generates ultra-lean Gradle, GitHub Actions CI, AndroidManifest, AMOLED resources,
 * and standalone ARM64 NEON Assembly CMake/C++/GAS sources for Ferrite ASM (~6 MB APK).
 * Zero llama.cpp, zero LiteRT-LM, zero Sherpa-ONNX, zero CameraX/ML Kit/MediaPipe.
 */
export function generateAsmBuildAndManifestFiles(
  config: FerriteAsmConfig,
): Record<string, string> {
  const safeRootName = config.appName.replace(/[^A-Za-z0-9_-]/g, '') || 'FerriteASM';
  const escapedAppName = escapeXml(config.appName);
  const { arm64NeonS, jniBridgeCpp } = generateLlmAsmNativeSources(config.packageId);

  const workflow = `name: Build & Release ${config.appName} APK

on:
  workflow_dispatch:
  push:
    branches: [ main, master ]

permissions:
  contents: write

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '21'

      - name: Accept Android SDK Licenses & Install NDK r28 + CMake
        run: |
          yes | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses > /dev/null 2>&1 || true
          "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" \\
            "platforms;android-36" \\
            "build-tools;36.0.0" \\
            "ndk;28.0.13004108" \\
            "cmake;3.22.1"

      - name: Read Version Metadata
        id: version
        run: |
          VERSION_NAME=$(grep -m1 'versionName' app/build.gradle.kts | sed -E 's/.*"([^"]+)".*/\\1/')
          VERSION_CODE=$(grep -m1 'versionCode' app/build.gradle.kts | sed -E 's/[^0-9]*([0-9]+).*/\\1/')
          echo "name=$VERSION_NAME" >> "$GITHUB_OUTPUT"
          echo "code=$VERSION_CODE" >> "$GITHUB_OUTPUT"

      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '9.3.1'

      - name: Prepare Release Signing Keystore
        env:
          ANDROID_KEYSTORE_BASE64: \${{ secrets.ANDROID_KEYSTORE_BASE64 }}
          ANDROID_KEYSTORE_PASSWORD: \${{ secrets.ANDROID_KEYSTORE_PASSWORD }}
          ANDROID_KEY_ALIAS: \${{ secrets.ANDROID_KEY_ALIAS }}
          ANDROID_KEY_PASSWORD: \${{ secrets.ANDROID_KEY_PASSWORD }}
        run: |
          KEYSTORE_FILE="$RUNNER_TEMP/release-keystore.p12"
          if [ -n "$ANDROID_KEYSTORE_BASE64" ]; then
            echo "$ANDROID_KEYSTORE_BASE64" | base64 -d > "$KEYSTORE_FILE"
            echo "ANDROID_KEYSTORE_PATH=$KEYSTORE_FILE" >> "$GITHUB_ENV"
            echo "ANDROID_KEYSTORE_PASSWORD=$ANDROID_KEYSTORE_PASSWORD" >> "$GITHUB_ENV"
            echo "ANDROID_KEY_ALIAS=\${ANDROID_KEY_ALIAS:-ferriteasm}" >> "$GITHUB_ENV"
            echo "ANDROID_KEY_PASSWORD=\${ANDROID_KEY_PASSWORD:-$ANDROID_KEYSTORE_PASSWORD}" >> "$GITHUB_ENV"
          else
            EPHEMERAL_PASS="ferrite-asm-ci-key"
            keytool -genkeypair -v \\
              -keystore "$KEYSTORE_FILE" \\
              -storetype PKCS12 \\
              -storepass "$EPHEMERAL_PASS" \\
              -alias ferriteasm \\
              -keypass "$EPHEMERAL_PASS" \\
              -keyalg RSA \\
              -keysize 2048 \\
              -validity 10000 \\
              -dname "CN=${safeRootName}, OU=Android, O=FerriteASM, L=Unknown, S=Unknown, C=US"
            echo "ANDROID_KEYSTORE_PATH=$KEYSTORE_FILE" >> "$GITHUB_ENV"
            echo "ANDROID_KEYSTORE_PASSWORD=$EPHEMERAL_PASS" >> "$GITHUB_ENV"
            echo "ANDROID_KEY_ALIAS=ferriteasm" >> "$GITHUB_ENV"
            echo "ANDROID_KEY_PASSWORD=$EPHEMERAL_PASS" >> "$GITHUB_ENV"
          fi

      - name: Build Signed Release APK
        run: gradle assembleRelease

      - name: Package Versioned Release APK
        run: |
          mkdir -p dist
          cp app/build/outputs/apk/release/app-release.apk \\
            "dist/${safeRootName}-v\${{ steps.version.outputs.name }}-build\${{ steps.version.outputs.code }}-arm64-v8a-release.apk"

      - name: Upload Release APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ferrite-asm-release-apk
          path: dist/*.apk

      - name: Publish GitHub Release
        uses: softprops/action-gh-release@v2
        with:
          tag_name: v\${{ steps.version.outputs.name }}
          name: ${config.appName} v\${{ steps.version.outputs.name }} (Build \${{ steps.version.outputs.code }})
          files: dist/*.apk
          make_latest: true
`;

  const settingsGradleKts = `pluginManagement {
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

rootProject.name = "${safeRootName}"
include(":app")
`;

  const rootBuildGradleKts = `plugins {
    id("com.android.application") version "9.1.1" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.3.10" apply false
    id("com.google.devtools.ksp") version "2.3.14" apply false
    id("com.google.dagger.hilt.android") version "2.60.1" apply false
}
`;

  const gradleProperties = `org.gradle.jvmargs=-Xmx4096m -XX:MaxMetaspaceSize=1024m -Dfile.encoding=UTF-8
android.useAndroidX=true
kotlin.code.style=official
android.nonTransitiveRClass=true
`;

  const appBuildGradleKts = `import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
    id("com.google.dagger.hilt.android")
}

android {
    namespace = "${config.packageId}"
    compileSdk = 36
    ndkVersion = "28.0.13004108"

    defaultConfig {
        applicationId = "${config.packageId}"
        minSdk = 26
        targetSdk = 35
        versionCode = ${config.versionCode}
        versionName = "${config.versionName}"

        buildConfigField("int", "DEFAULT_CONTEXT_WINDOW", "${config.contextWindow}")
        buildConfigField("int", "DEFAULT_RAM_CEILING_MB", "${config.ramCeilingMb}")
        buildConfigField("int", "DEFAULT_THREAD_COUNT", "${config.threadCount}")

        ndk {
            abiFilters += listOf("arm64-v8a")
        }

        externalNativeBuild {
            cmake {
                cppFlags += listOf("-std=c++17", "-O3", "-DNDEBUG")
                arguments += listOf(
                    "-DANDROID_STL=c++_shared",
                    "-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON"
                )
            }
        }
    }

    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.22.1"
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    androidResources {
        noCompress += listOf("gguf")
    }

    packaging {
        jniLibs {
            useLegacyPackaging = false
            excludes += listOf("lib/armeabi-v7a/**", "lib/x86/**", "lib/x86_64/**")
        }
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }

    val releaseKeystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
    val hasReleaseKeystore = !releaseKeystorePath.isNullOrBlank() && file(releaseKeystorePath).exists()

    signingConfigs {
        if (hasReleaseKeystore) {
            create("release") {
                storeFile = file(releaseKeystorePath!!)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD") ?: ""
                keyAlias = System.getenv("ANDROID_KEY_ALIAS") ?: "ferriteasm"
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD") ?: ""
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (hasReleaseKeystore) {
                signingConfig = signingConfigs.getByName("release")
            }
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
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

configurations.all {
    resolutionStrategy {
        force(
            "androidx.lifecycle:lifecycle-runtime-compose:2.8.7",
            "androidx.lifecycle:lifecycle-runtime-compose-android:2.8.7",
            "androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7",
            "androidx.lifecycle:lifecycle-viewmodel-compose-android:2.8.7",
            "androidx.hilt:hilt-navigation-compose:1.2.0",
            "androidx.hilt:hilt-lifecycle-viewmodel-compose:1.2.0"
        )
    }
}

dependencies {
    val composeBom = platform("androidx.compose:compose-bom:2025.02.00")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.navigation:navigation-compose:2.8.7")

    // Thin Play Services OCR (~300 KB APK delta; Bitmap fallback on de-Googled devices)
    implementation("com.google.android.gms:play-services-mlkit-text-recognition:19.0.1")

    // Room SQLite Saved Chat History + .txt RAG Chunks (2.7.2 for KSP2 + fallbackToDestructiveMigration(Boolean))
    val roomVersion = "2.7.2"
    implementation("androidx.room:room-runtime:$roomVersion")
    implementation("androidx.room:room-ktx:$roomVersion")
    ksp("androidx.room:room-compiler:$roomVersion")

    // Direct Resumable Public Model Downloader (WorkManager + OkHttp)
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("androidx.work:work-runtime-ktx:2.10.0")

    // Hilt DI
    implementation("com.google.dagger:hilt-android:2.60.1")
    ksp("com.google.dagger:hilt-compiler:2.60.1")
    implementation("androidx.hilt:hilt-navigation-compose:1.2.0")
    implementation("androidx.hilt:hilt-work:1.2.0")
    ksp("androidx.hilt:hilt-compiler:1.4.0")
}
`;

  const proguardRules = `# Ferrite ASM ProGuard / R8 Keep Rules
-keep class ${config.packageId}.data.engine.LlmAsmEngineImpl { *; }
-keep class ${config.packageId}.data.engine.LlmAsmEngineImpl$* { *; }
`;

  const cmakeLists = `cmake_minimum_required(VERSION 3.22.1)
project(ferrite_asm_jni LANGUAGES C CXX ASM)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

find_library(log-lib log)
find_library(android-lib android)

# Standalone ARM64 NEON Assembly Q8_0 Engine (zero llama.cpp dependency)
add_library(llm_asm_jni SHARED
    llm_asm_jni_bridge.cpp
    llm_asm_arm64_neon.S
)

# Android 15/16+ 16 KB memory page alignment invariant for arm64-v8a
target_link_options(llm_asm_jni PRIVATE "-Wl,-z,max-page-size=16384")
target_link_libraries(llm_asm_jni PRIVATE
    \${log-lib}
    \${android-lib}
)
`;

  const androidManifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <uses-feature android:name="android.hardware.camera" android:required="false" />
    <uses-feature android:name="android.hardware.microphone" android:required="false" />

    <queries>
        <intent>
            <action android:name="android.speech.RecognitionService" />
        </intent>
        <intent>
            <action android:name="android.intent.action.TTS_SERVICE" />
        </intent>
    </queries>

    <application
        android:name=".AiApplication"
        android:allowBackup="false"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="@string/app_name"
        android:largeHeap="true"
        android:supportsRtl="true"
        android:theme="@style/Theme.FerriteAsm">

        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboardHidden"
            android:exported="true"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="image/*" />
            </intent-filter>
        </activity>

        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths" />
        </provider>

        <!-- Remove default WorkManagerInitializer because AiApplication implements Configuration.Provider -->
        <provider
            android:name="androidx.startup.InitializationProvider"
            android:authorities="\${applicationId}.androidx-startup"
            android:exported="false"
            tools:node="merge">
            <meta-data
                android:name="androidx.work.WorkManagerInitializer"
                android:value="androidx.startup"
                tools:node="remove" />
        </provider>

        <!-- WorkManager Foreground Service for Resumable Q8_0 GGUF Downloads -->
        <service
            android:name="androidx.work.impl.foreground.SystemForegroundService"
            android:foregroundServiceType="dataSync"
            android:exported="false" />

    </application>
</manifest>
`;

  const icLauncherForeground = `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#00000000"
        android:strokeColor="#818CF8"
        android:strokeWidth="3.5"
        android:strokeLineJoin="round"
        android:pathData="M54,22 L81.7,38 L81.7,70 L54,86 L26.3,70 L26.3,38 Z" />
    <path
        android:fillColor="#161626"
        android:strokeColor="#22C55E"
        android:strokeWidth="2.5"
        android:strokeLineJoin="round"
        android:pathData="M54,34 L71.3,44 L71.3,64 L54,74 L36.7,64 L36.7,44 Z" />
    <path
        android:fillColor="#818CF8"
        android:pathData="M54,44 L62.7,49 L62.7,59 L54,64 L45.3,59 L45.3,49 Z" />
</vector>
`;

  const icLauncherXml = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`;

  const icLauncherBackground = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#000000</color>
</resources>
`;

  const stringsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${escapedAppName}</string>
</resources>
`;

  const themesXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.FerriteAsm" parent="android:Theme.Material.NoActionBar">
        <item name="android:windowBackground">#000000</item>
        <item name="android:colorBackground">#000000</item>
        <item name="android:statusBarColor">#000000</item>
        <item name="android:navigationBarColor">#000000</item>
        <item name="android:windowLightStatusBar">false</item>
    </style>
</resources>
`;

  const filePathsXml = `<?xml version="1.0" encoding="utf-8"?>
<paths>
    <cache-path name="camera_captures" path="camera/" />
</paths>
`;

  return {
    '.github/workflows/build-apk.yml': workflow,
    'settings.gradle.kts': settingsGradleKts,
    'build.gradle.kts': rootBuildGradleKts,
    'gradle.properties': gradleProperties,
    'app/build.gradle.kts': appBuildGradleKts,
    'app/proguard-rules.pro': proguardRules,
    'app/src/main/cpp/CMakeLists.txt': cmakeLists,
    'app/src/main/cpp/llm_asm_arm64_neon.S': arm64NeonS,
    'app/src/main/cpp/llm_asm_jni_bridge.cpp': jniBridgeCpp,
    'app/src/main/AndroidManifest.xml': androidManifest,
    'app/src/main/res/drawable/ic_launcher_foreground.xml': icLauncherForeground,
    'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml': icLauncherXml,
    'app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml': icLauncherXml,
    'app/src/main/res/values/ic_launcher_background.xml': icLauncherBackground,
    'app/src/main/res/values/strings.xml': stringsXml,
    'app/src/main/res/values/themes.xml': themesXml,
    'app/src/main/res/xml/file_paths.xml': filePathsXml,
  };
}
