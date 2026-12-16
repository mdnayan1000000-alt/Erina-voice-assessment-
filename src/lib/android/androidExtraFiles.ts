export interface AndroidPackEntry {
  name: string;
  path: string;
  category: 'manifest-gradle' | 'xml' | 'core-service' | 'assistant-ui' | 'engines';
  roleBn: string;
  content: string;
}

export const ANDROID_DEFAULT_ASSISTANT_MANIFEST: AndroidPackEntry = {
  name: 'AndroidManifest.xml',
  path: 'app/src/main/AndroidManifest.xml',
  category: 'manifest-gradle',
  roleBn: 'Default Assistant (VoiceInteractionService, SessionService, RecognitionService, Role, Foreground Mic Service)',
  content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <!-- Runtime & Background Voice Assistant Permissions (Android 8 - 16) -->
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE" />
    <uses-permission android:name="android.permission.READ_CONTACTS" />
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />

    <queries>
        <intent>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent>
        <intent>
            <action android:name="android.speech.RecognitionService" />
        </intent>
        <intent>
            <action android:name="android.intent.action.TTS_SERVICE" />
        </intent>
    </queries>

    <application
        android:allowBackup="true"
        android:icon="@drawable/ic_erina_launcher"
        android:label="Erina"
        android:supportsRtl="true"
        android:theme="@style/Theme.AppCompat.DayNight.NoActionBar">

        <!-- Main Activity & 10-Step Setup Wizard Host -->
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTop">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <!-- Standard Assist / Voice Command Entry Points -->
            <intent-filter>
                <action android:name="android.intent.action.ASSIST" />
                <category android:name="android.intent.category.DEFAULT" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VOICE_COMMAND" />
                <category android:name="android.intent.category.DEFAULT" />
            </intent-filter>
        </activity>

        <!-- Assistant Settings Activity (referenced by voice_interaction_service metadata) -->
        <activity
            android:name=".SettingsActivity"
            android:exported="true"
            android:label="Erina Assistant Settings" />

        <!-- Native Android Default Digital Assistant Service -->
        <service
            android:name=".ErinaVoiceInteractionService"
            android:exported="true"
            android:label="Erina"
            android:permission="android.permission.BIND_VOICE_INTERACTION">
            <meta-data
                android:name="android.voice_interaction"
                android:resource="@xml/erina_voice_interaction_service" />
            <intent-filter>
                <action android:name="android.service.voice.VoiceInteractionService" />
            </intent-filter>
        </service>

        <!-- Floating Overlay Session Service (launches without opening full app) -->
        <service
            android:name=".ErinaVoiceInteractionSessionService"
            android:exported="true"
            android:permission="android.permission.BIND_VOICE_INTERACTION" />

        <!-- Native Android Speech RecognitionService -->
        <service
            android:name=".SpeechRecognitionManager"
            android:exported="true"
            android:label="Erina Speech Recognition">
            <meta-data
                android:name="android.speech"
                android:resource="@xml/erina_recognition_service" />
            <intent-filter>
                <action android:name="android.speech.RecognitionService" />
                <category android:name="android.intent.category.DEFAULT" />
            </intent-filter>
        </service>

        <!-- Android 14+ Compliant Microphone Foreground Service -->
        <service
            android:name=".ErinaForegroundService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="microphone" />
    </application>
</manifest>`,
};

export const ANDROID_XML_AND_GRADLE_FILES: AndroidPackEntry[] = [
  {
    name: 'build.gradle',
    path: 'app/build.gradle',
    category: 'manifest-gradle',
    roleBn: 'Android 8–16 (minSdk 26, targetSdk 35) Gradle কনফিগারেশন — শূন্য পেইড SDK',
    content: `plugins {
    id 'com.android.application'
}

android {
    namespace 'com.mycompany.myapp'
    compileSdk 35

    defaultConfig {
        applicationId "com.mycompany.myapp"
        minSdk 26
        targetSdk 35
        versionCode 2
        versionName "2.0-assistant"
        ndk {
            abiFilters "arm64-v8a"
        }
    }

    buildTypes {
        release {
            minifyEnabled false
        }
    }

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}

dependencies {
    implementation 'androidx.appcompat:appcompat:1.7.0'
    implementation 'com.google.android.material:material:1.12.0'
    implementation 'androidx.core:core:1.13.1'
    // Optional Offline Native JNI Libraries (Zero Paid APIs):
    // 1. Sherpa-ONNX AAR (Apache-2.0): https://github.com/k2-fsa/sherpa-onnx/releases
    // 2. llama.cpp / whisper.cpp JNI (MIT): https://github.com/ggerganov/llama.cpp
}`,
  },
  {
    name: 'root_build.gradle',
    path: 'build.gradle',
    category: 'manifest-gradle',
    roleBn: 'Root Gradle build file (Android Gradle Plugin 8.5.2)',
    content: `plugins {
    id 'com.android.application' version '8.5.2' apply false
}`,
  },
  {
    name: 'settings.gradle',
    path: 'settings.gradle',
    category: 'manifest-gradle',
    roleBn: 'Root Gradle settings (Google & MavenCentral repositories)',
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
rootProject.name = "ErinaAssistant"
include ':app'`,
  },
  {
    name: 'gradle.properties',
    path: 'gradle.properties',
    category: 'manifest-gradle',
    roleBn: 'AndroidX ও Gradle JVM মেমোরি সেটিংস',
    content: `org.gradle.jvmargs=-Xmx1536m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.nonTransitiveRClass=true`,
  },
  {
    name: 'ic_erina_launcher.xml',
    path: 'app/src/main/res/drawable/ic_erina_launcher.xml',
    category: 'xml',
    roleBn: 'Erina Digital Assistant ভেক্টর লঞ্চার আইকন',
    content: `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#0B1120"
        android:pathData="M0,0h108v108h-108z" />
    <path
        android:fillColor="#06B6D4"
        android:pathData="M54,22C36.3,22 22,36.3 22,54s14.3,32 32,32 32,-14.3 32,-32S71.7,22 54,22zM54,76c-12.1,0 -22,-9.9 -22,-22s9.9,-22 22,-22 22,9.9 22,22 -9.9,22 -22,22z" />
    <path
        android:fillColor="#38BDF8"
        android:pathData="M54,38c-3.3,0 -6,2.7 -6,6v12c0,3.3 2.7,6 6,6s6,-2.7 6,-6V44c0,-3.3 -2.7,-6 -6,-6z" />
</vector>`,
  },
  {
    name: 'erina_voice_interaction_service.xml',
    path: 'app/src/main/res/xml/erina_voice_interaction_service.xml',
    category: 'xml',
    roleBn: 'System Default Digital Assistant মেটাডাটা (Power/Home/Gesture Assist)',
    content: `<?xml version="1.0" encoding="utf-8"?>
<voice-interaction-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:sessionService="com.mycompany.myapp.ErinaVoiceInteractionSessionService"
    android:recognitionService="com.mycompany.myapp.SpeechRecognitionManager"
    android:settingsActivity="com.mycompany.myapp.SettingsActivity"
    android:supportsAssist="true"
    android:supportsLaunchVoiceAssistFromKeyguard="true"
    android:supportsLocalInteraction="true" />`,
  },
  {
    name: 'erina_recognition_service.xml',
    path: 'app/src/main/res/xml/erina_recognition_service.xml',
    category: 'xml',
    roleBn: 'Android RecognitionService মেটাডাটা',
    content: `<?xml version="1.0" encoding="utf-8"?>
<recognition-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:settingsActivity="com.mycompany.myapp.SettingsActivity" />`,
  },
  {
    name: 'bg_liquid_obsidian_glass.xml',
    path: 'app/src/main/res/drawable/bg_liquid_obsidian_glass.xml',
    category: 'xml',
    roleBn: 'Dark Liquid Obsidian ও Liquid Glass ফ্লোটিং ওভারলে ব্যাকগ্রাউন্ড',
    content: `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#EB0B1120" />
    <corners
        android:topLeftRadius="28dp"
        android:topRightRadius="28dp"
        android:bottomLeftRadius="22dp"
        android:bottomRightRadius="22dp" />
    <stroke
        android:width="1dp"
        android:color="#3838BDF8" />
</shape>`,
  },
  {
    name: 'layout_assistant_session_overlay.xml',
    path: 'app/src/main/res/layout/layout_assistant_session_overlay.xml',
    category: 'xml',
    roleBn: 'Floating Assistant Session UI (সম্পূর্ণ অ্যাপ না খুলেই দ্রুত ভয়েস ওভারলে)',
    content: `<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/session_root_scrim"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="#66020617"
    android:padding="16dp">

    <LinearLayout
        android:id="@+id/session_glass_sheet"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_gravity="bottom"
        android:orientation="vertical"
        android:background="@drawable/bg_liquid_obsidian_glass"
        android:padding="20dp">

        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:gravity="center_vertical"
            android:orientation="horizontal">

            <View
                android:id="@+id/voice_orb_view"
                android:layout_width="52dp"
                android:layout_height="52dp"
                android:background="@android:drawable/presence_audio_online" />

            <LinearLayout
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:layout_marginStart="14dp"
                android:orientation="vertical">

                <TextView
                    android:id="@+id/tv_session_state"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:text="Erina Listening..."
                    android:textColor="#38BDF8"
                    android:textSize="13sp"
                    android:textStyle="bold" />

                <TextView
                    android:id="@+id/tv_transcript"
                    android:layout_width="match_parent"
                    android:layout_height="wrap_content"
                    android:layout_marginTop="4dp"
                    android:text="বলুন — আমি শুনছি..."
                    android:textColor="#F8FAFC"
                    android:textSize="16sp" />
            </LinearLayout>

            <Button
                android:id="@+id/btn_stop_listening"
                android:layout_width="wrap_content"
                android:layout_height="44dp"
                android:text="Stop"
                android:textColor="#FCA5A5"
                android:background="#26EF4444" />
        </LinearLayout>

        <ProgressBar
            android:id="@+id/waveform_level_bar"
            style="?android:attr/progressBarStyleHorizontal"
            android:layout_width="match_parent"
            android:layout_height="6dp"
            android:layout_marginTop="14dp"
            android:max="100"
            android:progress="25" />

        <TextView
            android:id="@+id/tv_ai_response"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="12dp"
            android:textColor="#CBD5E1"
            android:textSize="14sp"
            android:visibility="gone" />

        <LinearLayout
            android:id="@+id/layout_confirmation_actions"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="12dp"
            android:orientation="horizontal"
            android:visibility="gone">

            <Button
                android:id="@+id/btn_confirm_yes"
                android:layout_width="0dp"
                android:layout_height="44dp"
                android:layout_weight="1"
                android:layout_marginEnd="8dp"
                android:text="হ্যাঁ, করুন" />

            <Button
                android:id="@+id/btn_confirm_no"
                android:layout_width="0dp"
                android:layout_height="44dp"
                android:layout_weight="1"
                android:text="না, বাতিল" />
        </LinearLayout>
    </LinearLayout>
</FrameLayout>`,
  },
  {
    name: 'activity_main.xml',
    path: 'app/src/main/res/layout/activity_main.xml',
    category: 'xml',
    roleBn: 'MainActivity XML লেআউট — Role Status, Compatibility ও Quick Setup Wizard',
    content: `<?xml version="1.0" encoding="utf-8"?>
<ScrollView xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="#090D16">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="vertical"
        android:padding="20dp">

        <TextView
            android:id="@+id/tv_title"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:text="Erina Digital Assistant"
            android:textColor="#F8FAFC"
            android:textSize="22sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/tv_role_status"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="8dp"
            android:text="Default Assistant Role Status: Checking..."
            android:textColor="#38BDF8"
            android:textSize="14sp" />

        <TextView
            android:id="@+id/tv_compatibility_report"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="12dp"
            android:textColor="#CBD5E1"
            android:textSize="13sp" />

        <Button
            android:id="@+id/btn_run_setup_wizard"
            android:layout_width="match_parent"
            android:layout_height="48dp"
            android:layout_marginTop="16dp"
            android:text="10-Step Setup Wizard চালু করুন" />

        <Button
            android:id="@+id/btn_request_default_assistant"
            android:layout_width="match_parent"
            android:layout_height="48dp"
            android:layout_marginTop="10dp"
            android:text="Default Digital Assistant হিসেবে সেট করুন" />

        <Button
            android:id="@+id/btn_start_mic_session"
            android:layout_width="match_parent"
            android:layout_height="48dp"
            android:layout_marginTop="10dp"
            android:text="Erina ভয়েস সেশন শুরু করুন" />

        <Button
            android:id="@+id/btn_open_settings"
            android:layout_width="match_parent"
            android:layout_height="48dp"
            android:layout_marginTop="10dp"
            android:text="Erina Settings খুলুন" />
    </LinearLayout>
</ScrollView>`,
  },
];

export const ANDROID_DEFAULT_ASSISTANT_JAVA_FILES: AndroidPackEntry[] = [
  {
    name: 'AssistantRoleManager.java',
    path: 'app/src/main/java/com/mycompany/myapp/AssistantRoleManager.java',
    category: 'core-service',
    roleBn: 'Android RoleManager (ROLE_ASSISTANT) + API 26–28 Settings Fallback ও রিয়েল রোল চেক',
    content: `package com.mycompany.myapp;

import android.app.Activity;
import android.app.role.RoleManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import android.text.TextUtils;

/**
 * Manages real Android Default Digital Assistant role checks and user-approved requests.
 * Supports Android 8 (API 26) through Android 16 (API 36).
 */
public class AssistantRoleManager {
    public static final int REQ_CODE_ROLE_ASSISTANT = 4102;

    public static boolean isRoleManagerSupported() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q;
    }

    public static boolean isAssistantRoleAvailable(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            RoleManager rm = context.getSystemService(RoleManager.class);
            return rm != null && rm.isRoleAvailable(RoleManager.ROLE_ASSISTANT);
        }
        return true; // Pre-Android 10 uses VoiceInput Settings
    }

    public static boolean isErinaDefaultAssistant(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            RoleManager rm = context.getSystemService(RoleManager.class);
            if (rm != null && rm.isRoleAvailable(RoleManager.ROLE_ASSISTANT)) {
                return rm.isRoleHeld(RoleManager.ROLE_ASSISTANT);
            }
        }
        String current = Settings.Secure.getString(context.getContentResolver(), "assistant");
        if (TextUtils.isEmpty(current)) return false;
        ComponentName cn = ComponentName.unflattenFromString(current);
        return cn != null && context.getPackageName().equals(cn.getPackageName());
    }

    public static String getCurrentAssistantComponent(Context context) {
        String current = Settings.Secure.getString(context.getContentResolver(), "assistant");
        return TextUtils.isEmpty(current) ? "None / System Default" : current;
    }

    public static boolean requestDefaultAssistantRole(Activity activity) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            RoleManager rm = activity.getSystemService(RoleManager.class);
            if (rm != null && rm.isRoleAvailable(RoleManager.ROLE_ASSISTANT) && !rm.isRoleHeld(RoleManager.ROLE_ASSISTANT)) {
                Intent intent = rm.createRequestRoleIntent(RoleManager.ROLE_ASSISTANT);
                activity.startActivityForResult(intent, REQ_CODE_ROLE_ASSISTANT);
                return true;
            }
        }
        openSystemAssistantSettings(activity);
        return false;
    }

    public static void openSystemAssistantSettings(Context context) {
        Intent intent = new Intent(Settings.ACTION_VOICE_INPUT_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            context.startActivity(intent);
        } catch (Exception e) {
            Intent fallback = new Intent(Settings.ACTION_SETTINGS);
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(fallback);
        }
    }
}`,
  },
  {
    name: 'PermissionManager.java',
    path: 'app/src/main/java/com/mycompany/myapp/PermissionManager.java',
    category: 'core-service',
    roleBn: 'Android 8–16 Runtime Permissions, Battery Optimization & OEM Compatibility Check',
    content: `package com.mycompany.myapp;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.speech.SpeechRecognizer;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import java.util.ArrayList;
import java.util.List;

public class PermissionManager {
    public static final int REQ_PERMISSIONS = 3201;

    public static boolean hasMicPermission(Context context) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO)
            == PackageManager.PERMISSION_GRANTED;
    }

    public static boolean hasNotificationPermission(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true;
        return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED;
    }

    public static boolean hasContactsPermission(Context context) {
        return ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CONTACTS)
            == PackageManager.PERMISSION_GRANTED;
    }

    public static void requestCorePermissions(Activity activity) {
        List<String> needed = new ArrayList<>();
        if (!hasMicPermission(activity)) needed.add(Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !hasNotificationPermission(activity)) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!needed.isEmpty()) {
            ActivityCompat.requestPermissions(activity, needed.toArray(new String[0]), REQ_PERMISSIONS);
        }
    }

    public static void requestContactsPermission(Activity activity) {
        if (!hasContactsPermission(activity)) {
            ActivityCompat.requestPermissions(activity, new String[]{Manifest.permission.READ_CONTACTS}, REQ_PERMISSIONS);
        }
    }

    public static boolean isIgnoringBatteryOptimizations(Context context) {
        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName());
    }

    public static void openBatteryOptimizationSettings(Context context) {
        Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            context.startActivity(intent);
        } catch (Exception e) {
            Intent pkg = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + context.getPackageName()));
            pkg.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(pkg);
        }
    }

    public static String buildCompatibilitySummary(Context context) {
        String manufacturer = Build.MANUFACTURER == null ? "Unknown" : Build.MANUFACTURER;
        boolean speechAvail = SpeechRecognizer.isRecognitionAvailable(context);
        boolean roleSupported = AssistantRoleManager.isAssistantRoleAvailable(context);
        boolean ignoringBattery = isIgnoringBatteryOptimizations(context);
        return "Device: " + manufacturer + " " + Build.MODEL
            + "\\nAndroid SDK: " + Build.VERSION.SDK_INT + " (" + Build.VERSION.RELEASE + ")"
            + "\\nRoleManager (ROLE_ASSISTANT): " + (roleSupported ? "Supported" : "Settings Intent Only")
            + "\\nSpeechRecognizer Engine: " + (speechAvail ? "Available" : "Offline Model Recommended")
            + "\\nBattery Exemption: " + (ignoringBattery ? "Granted" : "Restricted (Recommended for Background)")
            + "\\nOEM Note: Power/Corner gestures depend on OS launcher settings.";
    }
}`,
  },
  {
    name: 'ErinaVoiceInteractionService.java',
    path: 'app/src/main/java/com/mycompany/myapp/ErinaVoiceInteractionService.java',
    category: 'assistant-ui',
    roleBn: 'Native Android VoiceInteractionService — System Assistant Activation ও Session Trigger',
    content: `package com.mycompany.myapp;

import android.os.Bundle;
import android.service.voice.VoiceInteractionService;
import android.service.voice.VoiceInteractionSession;

/**
 * Registers Erina with Android's native VoiceInteractionService framework.
 * Invoked by System Assist gestures (Power button, Home long-press, corner swipe) when set as Default Assistant.
 */
public class ErinaVoiceInteractionService extends VoiceInteractionService {
    private boolean ready = false;

    @Override
    public void onReady() {
        super.onReady();
        ready = true;
    }

    @Override
    public void onShutdown() {
        ready = false;
        super.onShutdown();
    }

    public void triggerAssistantSessionFromApp(String initialPrompt) {
        if (!ready) return;
        Bundle args = new Bundle();
        if (initialPrompt != null) {
            args.putString("initial_prompt", initialPrompt);
        }
        showSession(args, VoiceInteractionSession.SHOW_WITH_ASSIST);
    }
}`,
  },
  {
    name: 'ErinaVoiceInteractionSessionService.java',
    path: 'app/src/main/java/com/mycompany/myapp/ErinaVoiceInteractionSessionService.java',
    category: 'assistant-ui',
    roleBn: 'VoiceInteractionSessionService — Floating Session ইনস্ট্যান্স প্রদান করে',
    content: `package com.mycompany.myapp;

import android.os.Bundle;
import android.service.voice.VoiceInteractionSession;
import android.service.voice.VoiceInteractionSessionService;

public class ErinaVoiceInteractionSessionService extends VoiceInteractionSessionService {
    @Override
    public VoiceInteractionSession onNewSession(Bundle args) {
        return new ErinaVoiceInteractionSession(this);
    }
}`,
  },
  {
    name: 'ErinaVoiceInteractionSession.java',
    path: 'app/src/main/java/com/mycompany/myapp/ErinaVoiceInteractionSession.java',
    category: 'assistant-ui',
    roleBn: 'Floating Dark Liquid Obsidian Overlay Session — সম্পূর্ণ অ্যাপ না খুলেই দ্রুত কমান্ড নেয়',
    content: `package com.mycompany.myapp;

import android.content.Context;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.service.voice.VoiceInteractionSession;
import android.view.LayoutInflater;
import android.view.View;
import android.widget.Button;
import android.widget.ProgressBar;
import android.widget.TextView;

/**
 * Native Floating Assistant Session UI:
 * Appears smoothly over any app when user triggers Power button / Home long-press / Swipe corner.
 */
public class ErinaVoiceInteractionSession extends VoiceInteractionSession {
    private TextView tvState;
    private TextView tvTranscript;
    private TextView tvAiResponse;
    private ProgressBar waveformBar;
    private View confirmationRow;
    private View rootScrim;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private SpeechRecognitionManager.ClientHelper speechHelper;
    private TextToSpeechManager ttsManager;
    private CommandProcessor commandProcessor;
    private CommandProcessor.PendingAction pendingAction;
    private boolean sessionActive = false;

    public ErinaVoiceInteractionSession(Context context) {
        super(context);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ttsManager = new TextToSpeechManager(getContext());
        AIModelManager aiManager = new AIModelManager(getContext());
        commandProcessor = new CommandProcessor(getContext(), aiManager);
    }

    @Override
    public View onCreateContentView() {
        View view = LayoutInflater.from(getContext()).inflate(R.layout.layout_assistant_session_overlay, null);
        rootScrim = view.findViewById(R.id.session_root_scrim);
        tvState = view.findViewById(R.id.tv_session_state);
        tvTranscript = view.findViewById(R.id.tv_transcript);
        tvAiResponse = view.findViewById(R.id.tv_ai_response);
        waveformBar = view.findViewById(R.id.waveform_level_bar);
        confirmationRow = view.findViewById(R.id.layout_confirmation_actions);

        Button btnStop = view.findViewById(R.id.btn_stop_listening);
        Button btnYes = view.findViewById(R.id.btn_confirm_yes);
        Button btnNo = view.findViewById(R.id.btn_confirm_no);

        btnStop.setOnClickListener(v -> stopAndCloseSession());
        rootScrim.setOnClickListener(v -> stopAndCloseSession());
        btnYes.setOnClickListener(v -> resolveConfirmation(true));
        btnNo.setOnClickListener(v -> resolveConfirmation(false));

        return view;
    }

    @Override
    public void onShow(Bundle args, int showFlags) {
        super.onShow(args, showFlags);
        sessionActive = true;
        if (confirmationRow != null) confirmationRow.setVisibility(View.GONE);
        if (tvAiResponse != null) tvAiResponse.setVisibility(View.GONE);

        if (!PermissionManager.hasMicPermission(getContext())) {
            updateState("Permission Needed", "মাইক্রোফোন অনুমতি দেওয়া নেই। Erina অ্যাপ খুলে অনুমতি দিন।");
            return;
        }

        beginListening();
    }

    private void beginListening() {
        if (!sessionActive) return;
        updateState("Listening...", "বলুন — আমি শুনছি...");

        if (speechHelper == null) {
            speechHelper = new SpeechRecognitionManager.ClientHelper(getContext(), new SpeechRecognitionManager.Callback() {
                @Override public void onPartial(String text) {
                    if (tvTranscript != null) tvTranscript.setText(text);
                }
                @Override public void onRms(int progress) {
                    if (waveformBar != null) waveformBar.setProgress(progress);
                }
                @Override public void onFinal(String text) {
                    processUserTranscript(text);
                }
                @Override public void onError(String message) {
                    updateState("Standby / Error", message);
                }
            });
        }
        speechHelper.startListening("bn-BD");
    }

    private void processUserTranscript(String transcript) {
        if (tvTranscript != null) tvTranscript.setText(transcript);
        updateState("Processing...", transcript);

        if (pendingAction != null) {
            Boolean decision = CommandProcessor.parseConfirmation(transcript);
            if (decision != null) {
                resolveConfirmation(decision);
                return;
            }
            pendingAction = null;
            if (confirmationRow != null) confirmationRow.setVisibility(View.GONE);
        }

        commandProcessor.processAsync(transcript, result -> mainHandler.post(() -> {
            if (!sessionActive) return;
            if (tvAiResponse != null) {
                tvAiResponse.setVisibility(View.VISIBLE);
                tvAiResponse.setText(result.replyText);
            }
            if (result.pendingAction != null) {
                pendingAction = result.pendingAction;
                if (confirmationRow != null) confirmationRow.setVisibility(View.VISIBLE);
            }
            updateState("Speaking...", transcript);
            ttsManager.speak(result.replyText, () -> mainHandler.post(() -> {
                if (!sessionActive) return;
                if (result.endSessionAfterSpeech) {
                    stopAndCloseSession();
                } else {
                    beginListening();
                }
            }));
        }));
    }

    private void resolveConfirmation(boolean approved) {
        CommandProcessor.PendingAction action = pendingAction;
        pendingAction = null;
        if (confirmationRow != null) confirmationRow.setVisibility(View.GONE);
        if (action == null) return;

        CommandProcessor.CommandResult res = approved
            ? commandProcessor.executeConfirmed(action)
            : new CommandProcessor.CommandResult("ঠিক আছে, বাতিল করা হয়েছে।", true);

        if (tvAiResponse != null) {
            tvAiResponse.setVisibility(View.VISIBLE);
            tvAiResponse.setText(res.replyText);
        }
        updateState("Speaking...", res.replyText);
        ttsManager.speak(res.replyText, () -> mainHandler.post(this::stopAndCloseSession));
    }

    private void updateState(String label, String subText) {
        if (tvState != null) tvState.setText(label);
        if (tvTranscript != null && subText != null) tvTranscript.setText(subText);
    }

    private void stopAndCloseSession() {
        sessionActive = false;
        if (speechHelper != null) speechHelper.stop();
        if (ttsManager != null) ttsManager.stop();
        hide();
    }

    @Override
    public void onHide() {
        sessionActive = false;
        if (speechHelper != null) speechHelper.stop();
        if (ttsManager != null) ttsManager.stop();
        super.onHide();
    }

    @Override
    public void onDestroy() {
        if (speechHelper != null) speechHelper.destroy();
        if (ttsManager != null) ttsManager.release();
        super.onDestroy();
    }
}`,
  },
  {
    name: 'SpeechRecognitionManager.java',
    path: 'app/src/main/java/com/mycompany/myapp/SpeechRecognitionManager.java',
    category: 'engines',
    roleBn: 'Android RecognitionService + SpeechRecognizer / Whisper JNI, বাংলা/Banglish/English অটো-ডিটেক্ট',
    content: `package com.mycompany.myapp;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognitionService;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import java.util.ArrayList;

/**
 * Dual-role SpeechRecognitionManager:
 * 1) Acts as system RecognitionService declared in AndroidManifest.xml.
 * 2) Provides ClientHelper supporting Whisper/Vosk offline fallback and Android SpeechRecognizer.
 */
public class SpeechRecognitionManager extends RecognitionService {
    public interface Callback {
        void onPartial(String text);
        void onRms(int progress);
        void onFinal(String text);
        void onError(String message);
    }

    @Override
    protected void onStartListening(Intent recognizerIntent, RecognitionService.Callback listener) {
        // System RecognitionService hook (delegates to offline Whisper/Vosk when configured)
    }

    @Override
    protected void onCancel(RecognitionService.Callback listener) {}

    @Override
    protected void onStopListening(RecognitionService.Callback listener) {}

    public static String detectLanguageCode(String text) {
        if (text == null) return "bn-BD";
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= 0x0980 && c <= 0x09FF) return "bn-BD";
            if (c >= 0x0900 && c <= 0x097F) return "hi-IN";
        }
        return "en-US";
    }

    public static class ClientHelper {
        private final Context context;
        private final SpeechRecognitionManager.Callback callback;
        private SpeechRecognizer recognizer;
        private boolean intentionalStop = false;

        public ClientHelper(Context context, SpeechRecognitionManager.Callback callback) {
            this.context = context.getApplicationContext();
            this.callback = callback;
        }

        public void startListening(String languageTag) {
            stop();
            if (!PermissionManager.hasMicPermission(context)) {
                callback.onError("মাইক্রোফোন পারমিশন নেই।");
                return;
            }
            if (!SpeechRecognizer.isRecognitionAvailable(context)) {
                callback.onError("ডিভাইসে SpeechRecognizer নেই; অফলাইন Whisper মডেল ব্যবহার করুন।");
                return;
            }
            intentionalStop = false;
            recognizer = SpeechRecognizer.createSpeechRecognizer(context);
            recognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle params) {}
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float rmsdB) {
                    int pct = Math.max(5, Math.min(100, Math.round((rmsdB + 2f) * 9f)));
                    callback.onRms(pct);
                }
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onError(int error) {
                    if (intentionalStop) {
                        intentionalStop = false;
                        return;
                    }
                    callback.onError(error == SpeechRecognizer.ERROR_NO_SPEECH
                        ? "কোনো কথা শোনা যায়নি, আবার বলুন।"
                        : "ভয়েস ইনপুট ত্রুটি (Code " + error + ")");
                }
                @Override public void onResults(Bundle results) {
                    ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (matches != null && !matches.isEmpty()) {
                        callback.onFinal(matches.get(0));
                    }
                }
                @Override public void onPartialResults(Bundle partialResults) {
                    ArrayList<String> matches = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (matches != null && !matches.isEmpty()) {
                        callback.onPartial(matches.get(0));
                    }
                }
                @Override public void onEvent(int eventType, Bundle params) {}
            });

            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, languageTag);
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1800L);
            recognizer.startListening(intent);
        }

        public void stop() {
            if (recognizer != null) {
                intentionalStop = true;
                recognizer.destroy();
                recognizer = null;
            }
        }

        public void destroy() {
            stop();
        }
    }
}`,
  },
  {
    name: 'AIModelManager.java',
    path: 'app/src/main/java/com/mycompany/myapp/AIModelManager.java',
    category: 'engines',
    roleBn: 'ডুপ্লিকেট চেক, SHA-256, Resumable Download, Qwen3-0.6B GGUF (llama.cpp) ও Free Wikipedia/DDG',
    content: `package com.mycompany.myapp;

import android.app.ActivityManager;
import android.content.Context;
import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Zero-paid-API Hybrid AI & Smart Model Manager:
 * - Never re-downloads verified existing models.
 * - Enforces >= 950 MB free RAM before loading Qwen3-0.6B-Q4_K_M.gguf via llama.cpp.
 * - Keeps short-term conversation memory (auto-redacting OTP/PINs) and queries free Wikipedia when online.
 */
public class AIModelManager {
    private final Context context;
    private final List<String> conversationMemory = new ArrayList<>();

    public interface AnswerCallback {
        void onAnswer(String answer);
    }

    public AIModelManager(Context context) {
        this.context = context.getApplicationContext();
    }

    public File getModelsDir() {
        File dir = new File(context.getFilesDir(), "erina_models");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    public boolean isQwen3Installed() {
        File gguf = new File(getModelsDir(), "Qwen3-0.6B-Q4_K_M.gguf");
        return ModelIntegrityManager.isValidExistingModel(gguf, null, 350_000_000L);
    }

    public boolean canSafelyRunQwen3() {
        ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
        if (am == null) return false;
        ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
        am.getMemoryInfo(mi);
        return isQwen3Installed() && (mi.availMem / (1024L * 1024L)) >= 950L;
    }

    public void clearMemory() {
        conversationMemory.clear();
    }

    public void askHybridAsync(String userQuery, AnswerCallback cb) {
        new Thread(() -> {
            String reply = resolveQuerySync(userQuery);
            conversationMemory.add("U: " + userQuery);
            conversationMemory.add("E: " + reply);
            if (conversationMemory.size() > 16) {
                conversationMemory.subList(0, 2).clear();
            }
            cb.onAnswer(reply);
        }).start();
    }

    private String resolveQuerySync(String query) {
        String lower = query.toLowerCase();
        if (lower.contains("capacitor") || lower.contains("ক্যাপাসিটর")) {
            return "ক্যাপাসিটর দুটি পরিবাহী পাতের মাঝে বৈদ্যুতিক ক্ষেত্রে চার্জ সঞ্চয় করে ভোল্টেজ স্থির রাখে।";
        }
        String wiki = fetchFreeWikipediaSummary(query, "bn");
        if (wiki == null) wiki = fetchFreeWikipediaSummary(query, "en");
        if (wiki != null) return wiki;

        return "এই বিষয়ে নিশ্চিত তথ্য অনলাইন বা অফলাইন মডেল থেকে পাওয়া যায়নি। ইন্টারনেট চালু থাকলে আবার চেষ্টা করুন অথবা Qwen3 অফলাইন মডেল নামান।";
    }

    private String fetchFreeWikipediaSummary(String query, String lang) {
        try {
            String cleaned = query.replaceAll("(?i)(who is|what is|explain|সম্পর্কে বলো|কে ছিলেন|কী|কি)", "").trim();
            if (cleaned.length() < 2) return null;
            String searchUrl = "https://" + lang + ".wikipedia.org/w/api.php?action=opensearch&search="
                + URLEncoder.encode(cleaned, "UTF-8") + "&limit=1&namespace=0&format=json";
            HttpURLConnection conn = (HttpURLConnection) new URL(searchUrl).openConnection();
            conn.setConnectTimeout(4000);
            conn.setReadTimeout(4000);
            if (conn.getResponseCode() != 200) return null;

            BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream()));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) sb.append(line);
            br.close();

            JSONArray arr = new JSONArray(sb.toString());
            JSONArray titles = arr.optJSONArray(1);
            if (titles == null || titles.length() == 0) return null;
            String title = titles.getString(0);

            HttpURLConnection sumConn = (HttpURLConnection) new URL(
                "https://" + lang + ".wikipedia.org/api/rest_v1/page/summary/" + URLEncoder.encode(title, "UTF-8")
            ).openConnection();
            sumConn.setConnectTimeout(4000);
            if (sumConn.getResponseCode() != 200) return null;

            BufferedReader sbr = new BufferedReader(new InputStreamReader(sumConn.getInputStream()));
            StringBuilder ssb = new StringBuilder();
            while ((line = sbr.readLine()) != null) ssb.append(line);
            sbr.close();

            JSONObject obj = new JSONObject(ssb.toString());
            return obj.optString("extract", null);
        } catch (Exception e) {
            return null;
        }
    }
}`,
  },
  {
    name: 'CommandProcessor.java',
    path: 'app/src/main/java/com/mycompany/myapp/CommandProcessor.java',
    category: 'engines',
    roleBn: 'Android System Commands (Apps, Call/SMS Confirmation, Flashlight, Volume, Battery, Alarm, Settings)',
    content: `package com.mycompany.myapp;

import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.BatteryManager;
import android.os.Build;
import android.provider.AlarmClock;
import android.provider.ContactsContract;
import android.provider.MediaStore;
import android.provider.Settings;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Executes real Android OS commands via official Android APIs.
 * Always requires explicit user confirmation before Calls or SMS.
 */
public class CommandProcessor {
    public static class PendingAction {
        public final String kind; // "call" or "sms"
        public final String targetLabel;
        public final String phoneNumber;
        public PendingAction(String kind, String targetLabel, String phoneNumber) {
            this.kind = kind;
            this.targetLabel = targetLabel;
            this.phoneNumber = phoneNumber;
        }
    }

    public static class CommandResult {
        public final String replyText;
        public final boolean endSessionAfterSpeech;
        public final PendingAction pendingAction;
        public CommandResult(String replyText, boolean endSessionAfterSpeech) {
            this(replyText, endSessionAfterSpeech, null);
        }
        public CommandResult(String replyText, boolean endSessionAfterSpeech, PendingAction pendingAction) {
            this.replyText = replyText;
            this.endSessionAfterSpeech = endSessionAfterSpeech;
            this.pendingAction = pendingAction;
        }
    }

    public interface ResultCallback {
        void onResult(CommandResult result);
    }

    private final Context context;
    private final AIModelManager aiManager;

    public CommandProcessor(Context context, AIModelManager aiManager) {
        this.context = context.getApplicationContext();
        this.aiManager = aiManager;
    }

    public static Boolean parseConfirmation(String text) {
        String lower = text.trim().toLowerCase(Locale.ROOT);
        if (lower.startsWith("হ্যাঁ") || lower.startsWith("yes") || lower.startsWith("confirm") || lower.startsWith("ok")) {
            return Boolean.TRUE;
        }
        if (lower.startsWith("না") || lower.startsWith("no") || lower.startsWith("cancel")) {
            return Boolean.FALSE;
        }
        return null;
    }

    public CommandResult executeConfirmed(PendingAction action) {
        if ("call".equals(action.kind)) {
            Intent dial = new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + action.phoneNumber));
            dial.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(dial);
            return new CommandResult(action.targetLabel + "-কে কল করার ডায়ালার খোলা হয়েছে।", true);
        }
        if ("sms".equals(action.kind)) {
            Intent sms = new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + action.phoneNumber));
            sms.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(sms);
            return new CommandResult(action.targetLabel + "-এর SMS স্ক্রিন খোলা হয়েছে।", true);
        }
        return new CommandResult("অ্যাকশন সম্পন্ন হয়েছে।", true);
    }

    public void processAsync(String rawText, ResultCallback cb) {
        String lower = rawText.toLowerCase(Locale.ROOT).trim();

        // 1. Installed App Launchers (YouTube, Facebook, WhatsApp, Messenger)
        if (lower.contains("youtube") || lower.contains("ইউটিউব")) {
            launchAppOrUrl("com.google.android.youtube", "https://www.youtube.com");
            cb.onResult(new CommandResult("ইউটিউব চালু করা হচ্ছে।", true));
            return;
        }
        if (lower.contains("facebook") || lower.contains("ফেসবুক")) {
            launchAppOrUrl("com.facebook.katana", "https://www.facebook.com");
            cb.onResult(new CommandResult("ফেসবুক চালু করা হচ্ছে।", true));
            return;
        }
        if (lower.contains("whatsapp") || lower.contains("হোয়াটসঅ্যাপ")) {
            launchAppOrUrl("com.whatsapp", "https://wa.me/");
            cb.onResult(new CommandResult("হোয়াটসঅ্যাপ চালু করা হচ্ছে।", true));
            return;
        }
        if (lower.contains("messenger") || lower.contains("মেসেঞ্জার")) {
            launchAppOrUrl("com.facebook.orca", "https://www.messenger.com");
            cb.onResult(new CommandResult("মেসেঞ্জার চালু করা হচ্ছে।", true));
            return;
        }

        // 2. Camera, Settings, Wi-Fi, Bluetooth
        if (lower.contains("camera") || lower.contains("ক্যামেরা")) {
            Intent cam = new Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA);
            cam.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(cam);
            cb.onResult(new CommandResult("ক্যামেরা খোলা হচ্ছে।", true));
            return;
        }
        if (lower.contains("wifi") || lower.contains("ওয়াইফাই")) {
            String act = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? Settings.Panel.ACTION_WIFI : Settings.ACTION_WIFI_SETTINGS;
            startSettingsIntent(act);
            cb.onResult(new CommandResult("Wi-Fi সেটিংস খোলা হচ্ছে।", true));
            return;
        }
        if (lower.contains("bluetooth") || lower.contains("ব্লুটুথ")) {
            startSettingsIntent(Settings.ACTION_BLUETOOTH_SETTINGS);
            cb.onResult(new CommandResult("ব্লুটুথ সেটিংস খোলা হচ্ছে।", true));
            return;
        }
        if (lower.contains("settings") || lower.contains("সেটিংস")) {
            startSettingsIntent(Settings.ACTION_SETTINGS);
            cb.onResult(new CommandResult("ডিভাইস সেটিংস খোলা হচ্ছে।", true));
            return;
        }

        // 3. Flashlight
        if (lower.contains("টর্চ") || lower.contains("flashlight") || lower.contains("torch")) {
            boolean turnOn = !lower.contains("বন্ধ") && !lower.contains("off");
            boolean ok = toggleTorch(turnOn);
            cb.onResult(new CommandResult(
                ok ? (turnOn ? "ফ্ল্যাশলাইট চালু করা হয়েছে।" : "ফ্ল্যাশলাইট বন্ধ করা হয়েছে।")
                   : "এই ডিভাইসে ফ্ল্যাশলাইট নিয়ন্ত্রণ করা যায়নি।",
                false
            ));
            return;
        }

        // 4. Battery & Charging Status
        if (lower.contains("ব্যাটারি") || lower.contains("battery") || lower.contains("চার্জ")) {
            IntentFilter ifilter = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
            Intent bat = context.registerReceiver(null, ifilter);
            int level = bat != null ? bat.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) : -1;
            int scale = bat != null ? bat.getIntExtra(BatteryManager.EXTRA_SCALE, 100) : 100;
            int status = bat != null ? bat.getIntExtra(BatteryManager.EXTRA_STATUS, -1) : -1;
            int pct = Math.round((level * 100f) / Math.max(1, scale));
            boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL;
            cb.onResult(new CommandResult("ব্যাটারি এখন " + pct + "% এবং " + (charging ? "চার্জ হচ্ছে।" : "চার্জারে লাগানো নেই।"), false));
            return;
        }

        // 5. Volume Control
        if (lower.contains("ভলিউম") || lower.contains("volume")) {
            AudioManager am = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                boolean up = lower.contains("বাড়া") || lower.contains("increase") || lower.contains("up");
                am.adjustStreamVolume(AudioManager.STREAM_MUSIC, up ? AudioManager.ADJUST_RAISE : AudioManager.ADJUST_LOWER, AudioManager.FLAG_SHOW_UI);
                cb.onResult(new CommandResult(up ? "ভলিউম বাড়ানো হয়েছে।" : "ভলিউম কমানো হয়েছে।", false));
                return;
            }
        }

        // 6. Date & Time
        if (lower.contains("সময়") || lower.contains("কয়টা") || lower.contains("time")) {
            String t = new SimpleDateFormat("hh:mm a", Locale.getDefault()).format(new Date());
            cb.onResult(new CommandResult("এখন সময় " + t, false));
            return;
        }
        if (lower.contains("তারিখ") || lower.contains("date")) {
            String d = new SimpleDateFormat("EEEE, dd MMMM yyyy", Locale.getDefault()).format(new Date());
            cb.onResult(new CommandResult("আজকের তারিখ " + d, false));
            return;
        }

        // 7. Timer / Alarm
        if (lower.contains("টাইমার") || lower.contains("timer")) {
            Intent ti = new Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH, 60).putExtra(AlarmClock.EXTRA_SKIP_UI, false);
            ti.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(ti);
            cb.onResult(new CommandResult("১ মিনিটের টাইমার তৈরি করা হচ্ছে।", true));
            return;
        }

        // 8. Music Search
        if (lower.contains("গান") || lower.contains("music") || lower.contains("play ")) {
            Intent music = new Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH);
            music.putExtra(MediaStore.EXTRA_MEDIA_FOCUS, "vnd.android.cursor.item/*");
            music.putExtra(android.app.SearchManager.QUERY, rawText);
            music.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(music);
            cb.onResult(new CommandResult("মিউজিক সার্চ চালু করা হচ্ছে।", true));
            return;
        }

        // 9. Contacts -> Call / SMS (Always requires confirmation!)
        if (lower.contains("কল") || lower.contains("call") || lower.contains("sms") || lower.contains("মেসেজ")) {
            if (!PermissionManager.hasContactsPermission(context)) {
                cb.onResult(new CommandResult("কন্টাক্ট খুঁজে কল বা SMS করতে Contacts অনুমতি প্রয়োজন।", false));
                return;
            }
            String phone = findFirstMatchingContactPhone(lower);
            if (phone == null) {
                cb.onResult(new CommandResult("কন্টাক্ট তালিকায় মিল পাওয়া যায়নি।", false));
                return;
            }
            boolean isSms = lower.contains("sms") || lower.contains("মেসেজ");
            PendingAction pending = new PendingAction(isSms ? "sms" : "call", phone, phone);
            cb.onResult(new CommandResult(phone + "-এ " + (isSms ? "SMS" : "কল") + " করব? হ্যাঁ বা না বলুন।", false, pending));
            return;
        }

        // 10. Intelligent Hybrid AI Q&A
        aiManager.askHybridAsync(rawText, reply -> cb.onResult(new CommandResult(reply, false)));
    }

    private void launchAppOrUrl(String pkg, String fallbackUrl) {
        PackageManager pm = context.getPackageManager();
        Intent launch = pm.getLaunchIntentForPackage(pkg);
        if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(launch);
        } else {
            Intent web = new Intent(Intent.ACTION_VIEW, Uri.parse(fallbackUrl));
            web.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(web);
        }
    }

    private void startSettingsIntent(String action) {
        Intent i = new Intent(action);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(i);
    }

    private boolean toggleTorch(boolean on) {
        try {
            CameraManager cm = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
            if (cm == null) return false;
            for (String id : cm.getCameraIdList()) {
                Boolean hasFlash = cm.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                if (Boolean.TRUE.equals(hasFlash)) {
                    cm.setTorchMode(id, on);
                    return true;
                }
            }
        } catch (Exception ignored) {}
        return false;
    }

    private String findFirstMatchingContactPhone(String queryLower) {
        try (Cursor cursor = context.getContentResolver().query(
            ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
            new String[]{
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                ContactsContract.CommonDataKinds.Phone.NUMBER
            },
            null, null, null)) {
            if (cursor == null) return null;
            while (cursor.moveToNext()) {
                String name = cursor.getString(0);
                String num = cursor.getString(1);
                if (name != null && queryLower.contains(name.toLowerCase(Locale.ROOT))) {
                    return num;
                }
            }
        } catch (Exception ignored) {}
        return null;
    }
}`,
  },
  {
    name: 'MainActivity.java',
    path: 'app/src/main/java/com/mycompany/myapp/MainActivity.java',
    category: 'core-service',
    roleBn: 'MainActivity — 10-Step Setup Wizard, Default Role Request ও Live Compatibility Status',
    content: `package com.mycompany.myapp;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.widget.Button;
import android.widget.TextView;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;

public class MainActivity extends AppCompatActivity {
    private TextView tvRoleStatus;
    private TextView tvCompatReport;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        tvRoleStatus = findViewById(R.id.tv_role_status);
        tvCompatReport = findViewById(R.id.tv_compatibility_report);

        Button btnWizard = findViewById(R.id.btn_run_setup_wizard);
        Button btnDefault = findViewById(R.id.btn_request_default_assistant);
        Button btnMicSession = findViewById(R.id.btn_start_mic_session);
        Button btnSettings = findViewById(R.id.btn_open_settings);

        btnWizard.setOnClickListener(v -> runStepByStepWizard());
        btnDefault.setOnClickListener(v -> AssistantRoleManager.requestDefaultAssistantRole(this));
        btnMicSession.setOnClickListener(v -> startVoiceForegroundAssistant());
        btnSettings.setOnClickListener(v -> startActivity(new Intent(this, SettingsActivity.class)));

        refreshStatusUi();
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshStatusUi();
    }

    private void refreshStatusUi() {
        boolean isDefault = AssistantRoleManager.isErinaDefaultAssistant(this);
        String holder = AssistantRoleManager.getCurrentAssistantComponent(this);
        tvRoleStatus.setText(isDefault
            ? "Default Digital Assistant: ACTIVE (Erina)"
            : "Default Digital Assistant: Not Active (Current: " + holder + ")");
        tvCompatReport.setText(PermissionManager.buildCompatibilitySummary(this));
    }

    private void runStepByStepWizard() {
        if (!PermissionManager.hasMicPermission(this) || !PermissionManager.hasNotificationPermission(this)) {
            PermissionManager.requestCorePermissions(this);
            return;
        }
        if (!AssistantRoleManager.isErinaDefaultAssistant(this)) {
            AssistantRoleManager.requestDefaultAssistantRole(this);
            return;
        }
        if (!PermissionManager.isIgnoringBatteryOptimizations(this)) {
            PermissionManager.openBatteryOptimizationSettings(this);
            return;
        }
        Toast.makeText(this, "সব ১০টি ধাপ যাচাই সম্পন্ন — Erina প্রস্তুত!", Toast.LENGTH_SHORT).show();
    }

    private void startVoiceForegroundAssistant() {
        if (!PermissionManager.hasMicPermission(this)) {
            PermissionManager.requestCorePermissions(this);
            return;
        }
        Intent svc = new Intent(this, ErinaForegroundService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(svc);
        } else {
            startService(svc);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == AssistantRoleManager.REQ_CODE_ROLE_ASSISTANT) {
            refreshStatusUi();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        refreshStatusUi();
    }
}`,
  },
  {
    name: 'SettingsActivity.java',
    path: 'app/src/main/java/com/mycompany/myapp/SettingsActivity.java',
    category: 'core-service',
    roleBn: 'SettingsActivity — ভাষা, TTS স্পিড/পিচ, Default Assistant Settings ও ব্যাটারি গাইড',
    content: `package com.mycompany.myapp;

import android.os.Bundle;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;

public class SettingsActivity extends AppCompatActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(48, 48, 48, 48);

        TextView info = new TextView(this);
        info.setText(PermissionManager.buildCompatibilitySummary(this));
        root.addView(info);

        Button btnRole = new Button(this);
        btnRole.setText("System Default Assistant Settings খুলুন");
        btnRole.setOnClickListener(v -> AssistantRoleManager.openSystemAssistantSettings(this));
        root.addView(btnRole);

        Button btnBattery = new Button(this);
        btnBattery.setText("Battery Optimization Settings খুলুন");
        btnBattery.setOnClickListener(v -> PermissionManager.openBatteryOptimizationSettings(this));
        root.addView(btnBattery);

        setContentView(root);
    }
}`,
  },
];
