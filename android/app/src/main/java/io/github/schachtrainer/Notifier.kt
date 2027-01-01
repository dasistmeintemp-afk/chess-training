package io.github.schachtrainer

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

/**
 * Benachrichtigungen ohne Google-Dienste: Web Push geht in der WebView nicht, deshalb fragt die App den
 * Posteingang des eigenen CoaChess-Servers (/api/push/inbox) im Hintergrund ab – über WorkManager,
 * den Android höchstens alle 15 Minuten ausführt (bei Energiesparen auch seltener). Neue Einträge
 * (Herausforderung, „Du bist am Zug“, Partie beendet, Aufgabe …) erscheinen als Android-Benachrichtigung;
 * Antippen öffnet die passende Seite in der App.
 */
object Notifier {
    private const val PREFS = "notify"
    private const val CHANNEL = "coachess"
    private const val WORK_PERIODIC = "inbox-periodic"
    private const val WORK_NOW = "inbox-now"
    const val EXTRA_URL = "openUrl"

    /** App ist im Vordergrund: dann nichts anzeigen (die Web-App zeigt es selbst) */
    @Volatile var foreground = false

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun enable(ctx: Context, server: String, token: String) {
        val p = prefs(ctx)
        val changed = p.getString("server", "") != server || p.getString("token", "") != token
        p.edit().putString("server", server.trimEnd('/')).putString("token", token).putBoolean("on", true)
            .apply { if (changed) putLong("since", 0L) }.apply()
        createChannel(ctx)
        val req = PeriodicWorkRequestBuilder<InboxWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(ctx).enqueueUniquePeriodicWork(WORK_PERIODIC, ExistingPeriodicWorkPolicy.UPDATE, req)
        if (changed) checkNow(ctx)
    }

    fun disable(ctx: Context) {
        prefs(ctx).edit().putBoolean("on", false).remove("token").putLong("since", 0L).apply()
        WorkManager.getInstance(ctx).cancelUniqueWork(WORK_PERIODIC)
        LiveService.stop(ctx)
    }

    fun isOn(ctx: Context) = prefs(ctx).getBoolean("on", false) && !prefs(ctx).getString("token", "").isNullOrEmpty()

    /** sofort einmal abfragen (z. B. „Test senden“) */
    fun checkNow(ctx: Context) {
        val req = OneTimeWorkRequestBuilder<InboxWorker>()
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(ctx).enqueueUniqueWork(WORK_NOW, ExistingWorkPolicy.REPLACE, req)
    }

    private fun createChannel(ctx: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = ctx.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL, "Online-Partien & Aufgaben", NotificationManager.IMPORTANCE_DEFAULT).apply {
            description = "Herausforderungen, „Du bist am Zug“, Partieende, Aufgaben"
        })
    }

    /** Sofort-Meldungen über die Dauerverbindung (LiveService) während Online-Partien */
    fun liveOn(ctx: Context) = isOn(ctx) && prefs(ctx).getBoolean("live", true)
    fun setLive(ctx: Context, on: Boolean) { prefs(ctx).edit().putBoolean("live", on).apply() }

    /**
     * Posteingang abrufen und neue Einträge anzeigen. waitSec > 0: der Server hält die Anfrage offen, bis
     * etwas Neues kommt (Dauerverbindung). Ergebnis: Zahl der aktiven Online-Partien, -1 = Fehler, 0 = keine
     * (oder aus).
     */
    fun poll(ctx: Context, waitSec: Int = 0): Int {
        val p = prefs(ctx)
        if (!p.getBoolean("on", false)) return 0
        val server = p.getString("server", "") ?: ""
        val token = p.getString("token", "") ?: ""
        if (server.isEmpty() || token.isEmpty()) return 0
        val since = p.getLong("since", 0L)
        val conn = URL("$server/api/push/inbox?since=${URLEncoder.encode(since.toString(), "UTF-8")}&wait=$waitSec").openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = 15000; conn.readTimeout = 15000 + waitSec * 1000
            conn.setRequestProperty("Authorization", "Bearer $token")
            conn.setRequestProperty("Cache-Control", "no-store")
            val code = conn.responseCode
            if (code == 401) { disable(ctx); return 0 } // abgemeldet oder Konto gelöscht
            if (code != 200) return -1
            val j = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
            val items = j.optJSONArray("items")
            var last = since
            // beim ersten Abruf nichts Altes zeigen, nur den Stand merken
            // Bei offener App nichts anzeigen (die Web-App zeigt es selbst) – außer dem Test aus den Einstellungen:
            // der soll sofort sichtbar sein (früher wurde er bei offener App still abgehakt und kam nie)
            if (since > 0L && items != null) {
                createChannel(ctx)
                for (i in 0 until items.length()) {
                    val it = items.getJSONObject(i)
                    val tag = it.optString("tag", "")
                    if (!foreground || tag == "test") show(ctx, it.optString("title", "CoaChess"), it.optString("body", ""), it.optString("url", "#/"), tag)
                }
            }
            if (items != null) for (i in 0 until items.length()) last = maxOf(last, items.getJSONObject(i).optLong("t", 0L))
            last = maxOf(last, if (since == 0L) j.optLong("now", 0L) else 0L)
            p.edit().putLong("since", last).apply()
            return j.optInt("active", 0)
        } finally { conn.disconnect() }
    }

    fun show(ctx: Context, title: String, body: String, url: String, tag: String) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 24 && !nm.areNotificationsEnabled()) return
        val open = Intent(ctx, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(EXTRA_URL, if (url.startsWith("#/")) url else "#/")
        val id = if (tag.isNotEmpty()) tag.hashCode() else (title + body).hashCode()
        val pi = PendingIntent.getActivity(ctx, id, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        @Suppress("DEPRECATION")
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, CHANNEL) else Notification.Builder(ctx)
        val n = b.setSmallIcon(R.drawable.ic_stat_pawn)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(Notification.BigTextStyle().bigText(body))
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build()
        nm.notify(id, n) // gleiche Partie (tag) ersetzt die alte Meldung
    }
}

class InboxWorker(ctx: Context, params: WorkerParameters) : CoroutineWorker(ctx, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        try { if (Notifier.poll(applicationContext) >= 0) Result.success() else Result.retry() } catch (_: Exception) { Result.retry() }
    }
}
