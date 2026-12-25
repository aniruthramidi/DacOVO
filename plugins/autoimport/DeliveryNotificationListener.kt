package com.aniruthreddy.trackly.autoimport

import android.app.Notification
import android.os.Bundle
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONObject
import java.security.MessageDigest

/**
 * Opt-in listener for delivery notifications from SMS apps and
 * WhatsApp only. Everything else — other apps, personal chats,
 * non-delivery messages — is ignored in-memory and never stored.
 *
 * A notification is queued only when ALL of these hold:
 * 1. The user turned auto-import on in Dacovo (default: off).
 * 2. It came from an allowlisted SMS/WhatsApp package.
 * 3. It carries a strong delivery signal (courier/store name, AWB /
 *    tracking label, "out for delivery", delivery OTP, COD amount).
 * 4. It contains a plausible tracking ID, or a delivery OTP.
 * The JS side re-checks with the full parser + scam detector and
 * asks the user before adding anything (ask-before-add, no flood).
 */
class DeliveryNotificationListener : NotificationListenerService() {

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val notification = sbn?.notification ?: return
        val pkg = sbn.packageName ?: return
        val source = SOURCE_BY_PACKAGE[pkg] ?: return
        if (!AutoImportStore.isEnabled(this)) return
        if (notification.flags and Notification.FLAG_GROUP_SUMMARY != 0) return

        val extras = notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)
            ?.toString()?.trim().orEmpty()
        val text = extractText(extras)
        if (text.isBlank()) return
        val combined = listOf(title, text).filter { it.isNotBlank() }
            .joinToString("\n").take(MAX_TEXT)

        if (!looksLikeDelivery(combined)) return
        if (!hasTrackingId(combined) && deliveryOtp(combined) == null) return

        val item = JSONObject()
            .put("id", hashOf("$pkg\n${combined.lowercase()}"))
            .put("source", source)
            .put("packageName", pkg)
            .put("title", title.take(120))
            .put("text", combined)
            .put("postedAt", sbn.postTime)
        AutoImportStore.enqueue(this, item)
    }

    private fun extractText(extras: Bundle): String {
        val parts = linkedSetOf<String>()
        // MessagingStyle (WhatsApp / Messages): newest messages only.
        val messages = extras.getParcelableArray(Notification.EXTRA_MESSAGES)
        if (messages != null) {
            for (entry in messages.takeLast(3)) {
                val bundle = entry as? Bundle ?: continue
                bundle.getCharSequence("text")?.toString()?.trim()
                    ?.takeIf { it.isNotEmpty() }?.let { parts.add(it) }
            }
        }
        listOf(
            Notification.EXTRA_BIG_TEXT,
            Notification.EXTRA_TEXT,
            Notification.EXTRA_SUB_TEXT,
            Notification.EXTRA_INFO_TEXT,
            Notification.EXTRA_SUMMARY_TEXT,
        ).forEach { key ->
            extras.getCharSequence(key)?.toString()?.trim()
                ?.takeIf { it.isNotEmpty() }?.let { parts.add(it) }
        }
        val lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)
        lines?.forEach { line ->
            line?.toString()?.trim()?.takeIf { it.isNotEmpty() }
                ?.let { parts.add(it) }
        }
        return parts.joinToString("\n").take(MAX_TEXT)
    }

    companion object {
        private const val MAX_TEXT = 1000

        /** SMS apps + WhatsApp (incl. Business / Lite). Nothing else. */
        private val SOURCE_BY_PACKAGE = mapOf(
            "com.whatsapp" to "whatsapp",
            "com.whatsapp.w4b" to "whatsapp",
            "com.whatsapp.lite" to "whatsapp",
            "com.google.android.apps.messaging" to "sms",
            "com.samsung.android.messaging" to "sms",
            "com.android.mms" to "sms",
            "com.sonyericsson.conversations" to "sms",
            "com.oneplus.mms" to "sms",
            "com.xiaomi.mms" to "sms",
            "com.coloros.mms" to "sms",
            "com.vivo.mms" to "sms",
            "com.hihonor.mms" to "sms",
        )

        private val COURIER_OR_STORE = Regex(
            """\b(delhivery|blue\s?dart|dtdc|ekart|india\s?post|amazon|flipkart|shiprocket|xpressbees|shadowfax|st\s?courier|professional\s?couriers|franch\s?express|shree\s?maruti|meesho|myntra|ajio|nykaa|snapdeal|jiomart|tatacliq)\b""",
            RegexOption.IGNORE_CASE,
        )
        private val STRONG_SIGNAL = Regex(
            """\b(out for delivery|awb|waybill|consignment|tracking\s*(id|no|number)?|delivery\s*(otp|code|partner|agent|boy)|cash on delivery|cod\s*(₹|rs\.?|inr|amount|payable)|your (parcel|order|package|shipment) (is|has|will)|parcel (is|has)|shipment (is|has)|arriving (today|tomorrow)|delivered successfully)\b""",
            RegexOption.IGNORE_CASE,
        )
        private val LABELLED_ID = Regex(
            """(?:tracking(?:\s*(?:id|no\.?|number))?|awb|waybill|consignment|shipment(?:\s*id)?|lr\s*no\.?)\W{0,12}([A-Za-z0-9][A-Za-z0-9-]{4,49})""",
            RegexOption.IGNORE_CASE,
        )
        private val TOKEN_ID = Regex("""\b(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9][A-Z0-9-]{7,29}\b""")
        private val LONG_NUMERIC_ID = Regex("""\b\d{10,16}\b""")
        private val DELIVERY_OTP = Regex(
            """\b(?:delivery\s*(?:otp|code)|otp|code)\D{0,12}(\d{4,8})\b""",
            RegexOption.IGNORE_CASE,
        )
        private val PHONE = Regex("""^[6-9]\d{9}$""")

        internal fun looksLikeDelivery(text: String): Boolean =
            COURIER_OR_STORE.containsMatchIn(text) ||
                STRONG_SIGNAL.containsMatchIn(text)

        internal fun deliveryOtp(text: String): String? =
            DELIVERY_OTP.find(text)?.groupValues?.getOrNull(1)

        internal fun hasTrackingId(text: String): Boolean {
            val otp = deliveryOtp(text)
            LABELLED_ID.find(text)?.groupValues?.getOrNull(1)?.let { id ->
                if (id != otp && !PHONE.matches(id)) return true
            }
            val upper = text.uppercase()
            for (match in TOKEN_ID.findAll(upper)) {
                if (match.value != otp) return true
            }
            for (match in LONG_NUMERIC_ID.findAll(text)) {
                if (match.value != otp && !PHONE.matches(match.value)) return true
            }
            return false
        }

        internal fun hashOf(value: String): String {
            val digest = MessageDigest.getInstance("SHA-256")
                .digest(value.toByteArray(Charsets.UTF_8))
            return digest.joinToString("") { "%02x".format(it) }.take(32)
        }
    }
}
