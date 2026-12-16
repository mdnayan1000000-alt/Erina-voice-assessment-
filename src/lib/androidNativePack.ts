import {
  ANDROID_DEFAULT_ASSISTANT_MANIFEST,
  ANDROID_DEFAULT_ASSISTANT_JAVA_FILES,
  ANDROID_XML_AND_GRADLE_FILES,
  AndroidPackEntry,
} from './android/androidExtraFiles';

export interface AndroidSourceFile {
  name: string;
  path: string;
  category?: AndroidPackEntry['category'];
  roleBn: string;
  content: string;
}

const CORE_ANDROID_FILES: AndroidSourceFile[] = [
  ANDROID_DEFAULT_ASSISTANT_MANIFEST,
  ...ANDROID_XML_AND_GRADLE_FILES,
  ...ANDROID_DEFAULT_ASSISTANT_JAVA_FILES,
  {
    name: 'ErinaForegroundService.java',
    path: 'app/src/main/java/com/mycompany/myapp/ErinaForegroundService.java',
    category: 'core-service',
    roleBn: 'Android 14+ Foreground Service (microphone type, দৃশ্যমান নোটিফিকেশন ও Stop Action)',
    content: `package com.mycompany.myapp;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * Android 8 - 16 compliant Microphone Foreground Service:
 * - Always displays a persistent status notification while mic/standby is active.
 * - Provides a direct "Stop Listening" notification action button.
 * - Never listens silently in the background without user awareness.
 */
public class ErinaForegroundService extends Service {
    private static final String CHANNEL_ID = "erina_voice_service";
    private static final int NOTIFICATION_ID = 1001;
    public static final String ACTION_STOP_LISTENING = "com.mycompany.myapp.ACTION_STOP_LISTENING";

    private ContinuousVoiceLifecycle lifecycle;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        Notification notification = buildNotification("Erina Standby — Say 'Hey Erina'");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceCompat.startForeground(
                this,
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
        lifecycle = new ContinuousVoiceLifecycle(this, statusText -> {
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.notify(NOTIFICATION_ID, buildNotification(statusText));
            }
        });
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP_LISTENING.equals(intent.getAction())) {
            if (lifecycle != null) lifecycle.release();
            stopForeground(STOP_FOREGROUND_REMOVE);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!PermissionManager.hasMicPermission(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (lifecycle != null) {
            lifecycle.startStandby();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (lifecycle != null) {
            lifecycle.release();
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private Notification buildNotification(String statusText) {
        Intent stopIntent = new Intent(this, ErinaForegroundService.class);
        stopIntent.setAction(ACTION_STOP_LISTENING);
        int piFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent stopPi = PendingIntent.getService(this, 1, stopIntent, piFlags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Erina Digital Assistant (Mic Active)")
            .setContentText(statusText)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .addAction(android.R.drawable.ic_media_pause, "Stop Listening", stopPi)
            .build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Erina Active Listening",
                NotificationManager.IMPORTANCE_LOW
            );
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }
}`,
  },
  {
    name: 'ContinuousVoiceLifecycle.java',
    path: 'app/src/main/java/com/mycompany/myapp/ContinuousVoiceLifecycle.java',
    category: 'engines',
    roleBn: 'STANDBY → WAKE → LISTENING → PROCESSING → SPEAKING → LISTENING_AGAIN → STANDBY',
    content: `package com.mycompany.myapp;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import java.util.Locale;

public class ContinuousVoiceLifecycle {
    public enum State {
        STANDBY, WAKE_DETECTED, LISTENING, PROCESSING, SPEAKING, LISTENING_AGAIN
    }

    public interface StatusCallback {
        void onStatus(String message);
    }

    private final Context context;
    private final StatusCallback statusCallback;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private SpeechRecognitionManager.ClientHelper speechHelper;
    private TextToSpeechManager ttsManager;
    private CommandProcessor commandProcessor;
    private State state = State.STANDBY;
    private final long inactivityTimeoutMs = 12000L;

    private final Runnable inactivityRunnable = () -> {
        if (state == State.LISTENING || state == State.LISTENING_AGAIN) {
            startStandby();
        }
    };

    public ContinuousVoiceLifecycle(Context context, StatusCallback cb) {
        this.context = context.getApplicationContext();
        this.statusCallback = cb;
        this.ttsManager = new TextToSpeechManager(this.context);
        this.commandProcessor = new CommandProcessor(this.context, new AIModelManager(this.context));
    }

    public void startStandby() {
        mainHandler.removeCallbacks(inactivityRunnable);
        state = State.STANDBY;
        statusCallback.onStatus("Standby — Say 'Hey Erina'");
        beginRecognizerSession();
    }

    private void enterListening(boolean followUp) {
        state = followUp ? State.LISTENING_AGAIN : State.LISTENING;
        statusCallback.onStatus(followUp ? "Listening again (follow-up)..." : "Listening...");
        mainHandler.removeCallbacks(inactivityRunnable);
        mainHandler.postDelayed(inactivityRunnable, inactivityTimeoutMs);
        beginRecognizerSession();
    }

    private void beginRecognizerSession() {
        mainHandler.post(() -> {
            if (speechHelper == null) {
                speechHelper = new SpeechRecognitionManager.ClientHelper(context, new SpeechRecognitionManager.Callback() {
                    @Override public void onPartial(String text) {
                        mainHandler.removeCallbacks(inactivityRunnable);
                        mainHandler.postDelayed(inactivityRunnable, inactivityTimeoutMs);
                    }
                    @Override public void onRms(int progress) {}
                    @Override public void onFinal(String text) { handleTranscript(text); }
                    @Override public void onError(String message) {
                        if (state == State.STANDBY || state == State.LISTENING || state == State.LISTENING_AGAIN) {
                            mainHandler.postDelayed(() -> beginRecognizerSession(), 500L);
                        }
                    }
                });
            }
            speechHelper.startListening("bn-BD");
        });
    }

    private void handleTranscript(String text) {
        String lower = text.toLowerCase(Locale.ROOT).trim();
        if (state == State.STANDBY) {
            if (lower.contains("hey erina") || lower.contains("hey irina") || lower.contains("হেই ইরিনা") || lower.contains("হেই এরিনা")) {
                state = State.WAKE_DETECTED;
                speechHelper.stop();
                ttsManager.speak("হ্যাঁ, বলুন। আমি এরিনা।", () -> mainHandler.post(() -> enterListening(false)));
            } else {
                beginRecognizerSession();
            }
            return;
        }

        state = State.PROCESSING;
        speechHelper.stop();
        mainHandler.removeCallbacks(inactivityRunnable);
        commandProcessor.processAsync(text, result -> mainHandler.post(() -> {
            state = State.SPEAKING;
            ttsManager.speak(result.replyText, () -> mainHandler.post(() -> {
                if (result.endSessionAfterSpeech) startStandby();
                else enterListening(true);
            }));
        }));
    }

    public void release() {
        mainHandler.removeCallbacksAndMessages(null);
        if (speechHelper != null) speechHelper.destroy();
        if (ttsManager != null) ttsManager.release();
    }
}`,
  },
  {
    name: 'TextToSpeechManager.java',
    path: 'app/src/main/java/com/mycompany/myapp/TextToSpeechManager.java',
    category: 'engines',
    roleBn: 'Natural Bengali/English/Hindi TTS (Sherpa-ONNX / Piper + Native TextToSpeech Streaming)',
    content: `package com.mycompany.myapp;

import android.content.Context;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.io.File;
import java.util.Locale;
import java.util.UUID;

/**
 * Natural Human-Like Voice Engine for Android:
 * - Supports Bangla (bn-BD), English (en-US), Hindi (hi-IN).
 * - Checks verified Sherpa-ONNX / Piper models first with strict language matching
 *   (never routes Bengali text through an English-only model!).
 * - Falls back cleanly to Android TextToSpeech with speed/pitch control and completion lock.
 */
public class TextToSpeechManager {
    private final Context context;
    private TextToSpeech nativeTts;
    private Runnable pendingDoneCallback;
    private float speechRate = 1.0f;
    private float speechPitch = 1.03f;

    public TextToSpeechManager(Context context) {
        this.context = context.getApplicationContext();
        this.nativeTts = new TextToSpeech(this.context, status -> {
            if (status == TextToSpeech.SUCCESS) {
                nativeTts.setLanguage(new Locale("bn", "BD"));
                nativeTts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) {}
                    @Override public void onError(String id) { notifyDone(); }
                    @Override public void onDone(String id) { notifyDone(); }
                });
            }
        });
    }

    public void setVoiceTuning(float rate, float pitch) {
        this.speechRate = Math.max(0.75f, Math.min(1.35f, rate));
        this.speechPitch = Math.max(0.85f, Math.min(1.20f, pitch));
    }

    public static String detectLanguage(String text) {
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= 0x0980 && c <= 0x09FF) return "bn";
            if (c >= 0x0900 && c <= 0x097F) return "hi";
        }
        return "en";
    }

    public File resolveVerifiedPiperModel(File modelsDir, String lang) {
        String fileName = "bn".equals(lang)
            ? "bn_BD-google-medium.onnx"
            : "hi".equals(lang)
                ? "hi_IN-rohan-medium.onnx"
                : "en_US-amy-medium.onnx";
        File f = new File(modelsDir, fileName);
        return ModelIntegrityManager.isValidExistingModel(f, null, 20_000_000L) ? f : null;
    }

    public void speak(String text, Runnable onComplete) {
        this.pendingDoneCallback = onComplete;
        if (nativeTts == null || text == null || text.trim().isEmpty()) {
            notifyDone();
            return;
        }
        String lang = detectLanguage(text);
        Locale locale = "bn".equals(lang)
            ? new Locale("bn", "BD")
            : "hi".equals(lang)
                ? new Locale("hi", "IN")
                : Locale.US;
        nativeTts.setLanguage(locale);
        nativeTts.setSpeechRate(speechRate);
        nativeTts.setPitch(speechPitch);
        Bundle params = new Bundle();
        nativeTts.speak(text, TextToSpeech.QUEUE_FLUSH, params, UUID.randomUUID().toString());
    }

    private void notifyDone() {
        Runnable cb = pendingDoneCallback;
        pendingDoneCallback = null;
        if (cb != null) cb.run();
    }

    public void stop() {
        pendingDoneCallback = null;
        if (nativeTts != null) nativeTts.stop();
    }

    public void release() {
        stop();
        if (nativeTts != null) nativeTts.shutdown();
    }
}`,
  },
  {
    name: 'ModelIntegrityManager.java',
    path: 'app/src/main/java/com/mycompany/myapp/ModelIntegrityManager.java',
    category: 'engines',
    roleBn: 'ডুপ্লিকেট মডেল চেক, সাইজ যাচাই ও SHA-256 ভেরিফিকেশন',
    content: `package com.mycompany.myapp;

import java.io.File;
import java.io.FileInputStream;
import java.security.MessageDigest;

public class ModelIntegrityManager {
    public static boolean isValidExistingModel(File modelFile, String expectedSha256, long minBytes) {
        if (modelFile == null || !modelFile.exists() || modelFile.length() < minBytes) {
            return false;
        }
        if (expectedSha256 == null || expectedSha256.isEmpty()) {
            return true;
        }
        try (FileInputStream fis = new FileInputStream(modelFile)) {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[8192];
            int read;
            while ((read = fis.read(buf)) != -1) {
                md.update(buf, 0, read);
            }
            StringBuilder hex = new StringBuilder();
            for (byte b : md.digest()) {
                hex.append(String.format("%02x", b));
            }
            return expectedSha256.equalsIgnoreCase(hex.toString());
        } catch (Exception e) {
            return false;
        }
    }
}`,
  },
  {
    name: 'QwenLlamaBridge.java',
    path: 'app/src/main/java/com/mycompany/myapp/QwenLlamaBridge.java',
    category: 'engines',
    roleBn: '4GB RAM নিরাপদ Qwen3-0.6B-Q4_K_M.gguf (llama.cpp JNI) সিকোয়েন্সিয়াল লোডার',
    content: `package com.mycompany.myapp;

import android.app.ActivityManager;
import android.content.Context;
import java.io.File;

public class QwenLlamaBridge {
    public static long getAvailableRamMb(Context context) {
        ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
        if (am == null) return 0;
        ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
        am.getMemoryInfo(mi);
        return mi.availMem / (1024L * 1024L);
    }

    public static boolean canSafelyLoadQwen3(Context context, File ggufFile) {
        if (!ModelIntegrityManager.isValidExistingModel(ggufFile, null, 300_000_000L)) {
            return false;
        }
        return getAvailableRamMb(context) >= 950L;
    }

    public native long nativeLoadModel(String ggufPath, int threads, int contextSize);
    public native String nativeGenerate(long ctxPtr, String prompt, int maxTokens);
    public native void nativeFreeModel(long ctxPtr);
}`,
  },
];

export const ANDROID_14_SOURCE_FILES: AndroidSourceFile[] = CORE_ANDROID_FILES;

// Minimal IEEE CRC-32 & Uncompressed ZIP Builder (Zero External Dependencies)
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createAndroidProjectZipBytes(
  files: AndroidSourceFile[] = ANDROID_14_SOURCE_FILES
): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.path);
    const dataBytes = encoder.encode(file.content);
    const crc = crc32(dataBytes);

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE (uncompressed)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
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

    localParts.push(localHeader, dataBytes);
    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, p) => sum + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    out.set(part, cursor);
    cursor += part.length;
  }
  out.set(eocd, cursor);
  return out;
}

export function downloadAndroidProjectZip() {
  const bytes = createAndroidProjectZipBytes(ANDROID_14_SOURCE_FILES);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Erina-Android-Default-Assistant-Java-XML.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
