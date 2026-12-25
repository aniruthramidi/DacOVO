package com.aniruthreddy.trackly.autoimport

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * On-device queue for opt-in Android SMS/WhatsApp auto-import.
 *
 * Privacy contract:
 * - Disabled by default; the listener drops everything while disabled.
 * - Only notifications that already passed the delivery gate in
 *   [DeliveryNotificationListener] are stored, capped and pruned.
 * - Nothing here is uploaded. The JS side drains the queue, asks the
 *   user before adding any parcel, then the queue is empty again.
 * - Turning the feature off clears the queue immediately.
 */
object AutoImportStore {
    private const val PREFS = "dacovo.autoimport"
    private const val KEY_ENABLED = "enabled"
    private const val KEY_QUEUE = "queue"
    private const val MAX_ITEMS = 50
    private const val MAX_AGE_MS = 14L * 24 * 60 * 60 * 1000

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    @Synchronized
    fun isEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_ENABLED, false)

    @Synchronized
    fun setEnabled(context: Context, enabled: Boolean) {
        val editor = prefs(context).edit().putBoolean(KEY_ENABLED, enabled)
        if (!enabled) editor.remove(KEY_QUEUE)
        editor.apply()
    }

    private fun readQueue(context: Context): JSONArray = try {
        JSONArray(prefs(context).getString(KEY_QUEUE, "[]") ?: "[]")
    } catch (_: Exception) {
        JSONArray()
    }

    private fun writeQueue(context: Context, queue: JSONArray) {
        prefs(context).edit().putString(KEY_QUEUE, queue.toString()).apply()
    }

    /** Returns true when the item was queued (false = duplicate/full). */
    @Synchronized
    fun enqueue(context: Context, item: JSONObject): Boolean {
        if (!isEnabled(context)) return false
        val now = System.currentTimeMillis()
        val id = item.optString("id")
        val kept = JSONArray()
        val existing = readQueue(context)
        for (i in 0 until existing.length()) {
            val old = existing.optJSONObject(i) ?: continue
            if (old.optString("id") == id) return false // dedupe
            if (now - old.optLong("postedAt", now) <= MAX_AGE_MS) kept.put(old)
        }
        if (kept.length() >= MAX_ITEMS) return false
        kept.put(item)
        writeQueue(context, kept)
        return true
    }

    @Synchronized
    fun count(context: Context): Int = readQueue(context).length()

    /** Returns the queued JSON array string and clears the queue. */
    @Synchronized
    fun drain(context: Context): String {
        val queue = readQueue(context)
        prefs(context).edit().remove(KEY_QUEUE).apply()
        return queue.toString()
    }
}
