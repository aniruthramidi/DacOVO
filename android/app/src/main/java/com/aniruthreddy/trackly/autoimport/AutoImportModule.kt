package com.aniruthreddy.trackly.autoimport

import android.content.ComponentName
import android.content.Intent
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** JS bridge: `NativeModules.DacovoAutoImport`. */
class AutoImportModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "DacovoAutoImport"

    @ReactMethod
    fun isEnabled(promise: Promise) {
        promise.resolve(AutoImportStore.isEnabled(reactContext))
    }

    @ReactMethod
    fun setEnabled(enabled: Boolean, promise: Promise) {
        AutoImportStore.setEnabled(reactContext, enabled)
        promise.resolve(enabled)
    }

    /** True when the user granted Notification access to Dacovo. */
    @ReactMethod
    fun isListenerEnabled(promise: Promise) {
        val enabled = NotificationManagerCompat
            .getEnabledListenerPackages(reactContext)
            .contains(reactContext.packageName)
        promise.resolve(enabled)
    }

    /** Deep link to Android's Notification access settings. */
    @ReactMethod
    fun openListenerSettings(promise: Promise) {
        val component = ComponentName(
            reactContext, DeliveryNotificationListener::class.java)
        val intents = listOf(
            // Android 11+: jumps straight to this app's toggle.
            Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                .putExtra(
                    Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                    component.flattenToString(),
                ),
            Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS),
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
                .setData(android.net.Uri.parse(
                    "package:${reactContext.packageName}")),
        )
        for (intent in intents) {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                reactContext.startActivity(intent)
                promise.resolve(true)
                return
            } catch (_: Exception) {
                // Try the next, more general settings screen.
            }
        }
        promise.resolve(false)
    }

    /** Returns queued candidates as a JSON string and clears them. */
    @ReactMethod
    fun drainQueue(promise: Promise) {
        promise.resolve(AutoImportStore.drain(reactContext))
    }

    @ReactMethod
    fun queueCount(promise: Promise) {
        promise.resolve(AutoImportStore.count(reactContext))
    }
}
