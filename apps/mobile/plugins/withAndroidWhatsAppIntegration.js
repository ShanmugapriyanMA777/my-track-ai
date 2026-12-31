// Expo Config Plugin: Android Share-to-App Target & Native NotificationListenerService (Gmail + WhatsApp)
// Respects Android OS privacy controls: requires explicit user permission in Android Settings -> Notification Access.
// Captures ONLY accessible notification previews from com.google.android.gm, com.whatsapp, and com.whatsapp.w4b.
// Never bypasses encryption or accesses private third-party app databases.

const fs = require('node:fs');
const path = require('node:path');
const { withAndroidManifest, withDangerousMod, withMainApplication } = require('@expo/config-plugins');

function buildListenerServiceKt(packageName) {
  return `package ${packageName}

import android.app.Notification
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

class MyTrackNotificationListenerService : NotificationListenerService() {
  companion object {
    private val ALLOWED_PACKAGES = setOf(
      "com.google.android.gm",
      "com.whatsapp",
      "com.whatsapp.w4b"
    )
    private const val MAX_RECENT_HASHES = 64
    private val recentHashes = ArrayDeque<String>()
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    val item = sbn ?: return
    val pkg = item.packageName ?: return
    if (!ALLOWED_PACKAGES.contains(pkg)) return

    val notification = item.notification ?: return
    if ((notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return

    val extras: Bundle = notification.extras ?: return
    val title = (extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: "").trim()
    val bigText = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString() ?: "").trim()
    val body = (extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: "").trim()
    val subText = (extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString() ?: "").trim()

    val combinedText = if (bigText.length >= body.length) bigText else body
    if (title.isEmpty() && combinedText.isEmpty()) return

    val fingerprint = "$pkg|$title|$combinedText"
    synchronized(recentHashes) {
      if (recentHashes.contains(fingerprint)) return
      recentHashes.addLast(fingerprint)
      if (recentHashes.size > MAX_RECENT_HASHES) recentHashes.removeFirst()
    }

    val sender = when {
      pkg == "com.google.android.gm" && title.isNotEmpty() -> title
      title.isNotEmpty() -> title
      else -> if (pkg == "com.google.android.gm") "Gmail" else "WhatsApp"
    }

    val payload = HashMap<String, String>()
    payload["packageName"] = pkg
    payload["senderName"] = sender
    payload["title"] = if (pkg == "com.google.android.gm" && subText.isNotEmpty()) "$title ($subText)" else title
    payload["text"] = combinedText
    payload["postedAtIso"] = java.time.Instant.ofEpochMilli(item.postTime).toString()

    MyTrackNotificationBridgeModule.enqueueOrEmit(payload)
  }
}
`;
}

function buildBridgeModuleKt(packageName) {
  return `package ${packageName}

import android.content.ComponentName
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class MyTrackNotificationBridgeModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {

  companion object {
    const val EVENT_NAME = "MyTrackAndroidNotification"
    private const val MAX_QUEUE = 50
    private val pendingQueue = ArrayDeque<Map<String, String>>()
    @Volatile
    private var activeModule: MyTrackNotificationBridgeModule? = null

    fun enqueueOrEmit(payload: Map<String, String>) {
      val current = activeModule
      if (current != null && current.reactContext.hasActiveReactInstance()) {
        current.emitPayload(payload)
        return
      }
      synchronized(pendingQueue) {
        if (pendingQueue.size >= MAX_QUEUE) pendingQueue.removeFirst()
        pendingQueue.addLast(payload)
      }
    }
  }

  init {
    activeModule = this
  }

  override fun getName(): String = "MyTrackNotificationBridge"

  override fun invalidate() {
    if (activeModule === this) activeModule = null
    super.invalidate()
  }

  private fun toWritableMap(payload: Map<String, String>) = Arguments.createMap().apply {
    putString("packageName", payload["packageName"] ?: "")
    putString("senderName", payload["senderName"] ?: "")
    putString("title", payload["title"] ?: "")
    putString("text", payload["text"] ?: "")
    putString("postedAtIso", payload["postedAtIso"] ?: "")
  }

  private fun emitPayload(payload: Map<String, String>) {
    try {
      reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(EVENT_NAME, toWritableMap(payload))
    } catch (_: Exception) {
      synchronized(pendingQueue) {
        if (pendingQueue.size >= MAX_QUEUE) pendingQueue.removeFirst()
        pendingQueue.addLast(payload)
      }
    }
  }

  @ReactMethod
  fun drainPendingNotifications(promise: Promise) {
    val list = Arguments.createArray()
    synchronized(pendingQueue) {
      while (pendingQueue.isNotEmpty()) {
        list.pushMap(toWritableMap(pendingQueue.removeFirst()))
      }
    }
    promise.resolve(list)
  }

  @ReactMethod
  fun isNotificationAccessEnabled(promise: Promise) {
    try {
      val flat = Settings.Secure.getString(reactContext.contentResolver, "enabled_notification_listeners") ?: ""
      val component = ComponentName(reactContext, MyTrackNotificationListenerService::class.java).flattenToString()
      promise.resolve(flat.contains(component) || flat.contains(reactContext.packageName))
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }
}
`;
}

function buildPackageKt(packageName) {
  return `package ${packageName}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class MyTrackNotificationPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(MyTrackNotificationBridgeModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;
}

module.exports = function withAndroidWhatsAppIntegration(config) {
  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults;
    const app = manifest.manifest.application?.[0];
    if (!app) return mod;

    app.service = app.service || [];
    const serviceName = '.MyTrackNotificationListenerService';
    const alreadyDeclared = app.service.some((s) => s.$?.['android:name'] === serviceName);

    if (!alreadyDeclared) {
      app.service.push({
        $: {
          'android:name': serviceName,
          'android:label': 'MyTrack Notification Listener',
          'android:permission': 'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.service.notification.NotificationListenerService' } }],
          },
        ],
      });
    }

    return mod;
  });

  config = withMainApplication(config, (mod) => {
    let src = mod.modResults.contents;
    if (!src.includes('MyTrackNotificationPackage()')) {
      src = src.replace(
        /(PackageList\(this\)\.packages\.apply\s*\{)/,
        '$1\n              add(MyTrackNotificationPackage())'
      );
      if (!src.includes('MyTrackNotificationPackage()') && src.includes('packages.add(')) {
        src = src.replace(/(List<ReactPackage> packages = new PackageList\(this\)\.getPackages\(\);)/, '$1\n      packages.add(new MyTrackNotificationPackage());');
      }
      mod.modResults.contents = src;
    }
    return mod;
  });

  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const pkg = mod.android?.package || 'ai.mytrack.app';
      const javaDir = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'java', ...pkg.split('.'));
      fs.mkdirSync(javaDir, { recursive: true });
      fs.writeFileSync(path.join(javaDir, 'MyTrackNotificationListenerService.kt'), buildListenerServiceKt(pkg), 'utf8');
      fs.writeFileSync(path.join(javaDir, 'MyTrackNotificationBridgeModule.kt'), buildBridgeModuleKt(pkg), 'utf8');
      fs.writeFileSync(path.join(javaDir, 'MyTrackNotificationPackage.kt'), buildPackageKt(pkg), 'utf8');
      return mod;
    },
  ]);

  return config;
};
