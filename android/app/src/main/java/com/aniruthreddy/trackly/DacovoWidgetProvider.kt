package com.aniruthreddy.trackly

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.widget.RemoteViews

/** Dacovo home-screen widget. Reads the snapshot the app saves
 * (widgetSnapshot) via SharedPreferences mirror; falls back to a
 * friendly empty state. Cyan cube on black, same brand colours. */
class DacovoWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        val prefs = context.getSharedPreferences("dacovo_widget", Context.MODE_PRIVATE)
        val line = prefs.getString("next_line", "Every parcel, tracked.") ?: "Every parcel, tracked."
        val sub = prefs.getString("sub_line", "Open Dacovo to see your parcels") ?: ""
        for (id in ids) {
            val views = RemoteViews(context.packageName, R.layout.dacovo_widget)
            views.setTextViewText(R.id.widget_line, line)
            views.setTextViewText(R.id.widget_sub, sub)
            manager.updateAppWidget(id, views)
        }
    }
}
