package io.github.schachtrainer

import android.app.Activity
import android.app.AlertDialog
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Selbst-Update über GitHub-Releases.
 *
 * Beim Start (höchstens alle [CHECK_INTERVAL_MS]) wird
 * https://api.github.com/repos/<repo>/releases/latest abgefragt. Der Tag hat die Form
 * apk-v1.0.<N>, wobei N der versionCode der APK ist. Ist N größer als der installierte
 * versionCode, bietet ein Dialog das Update an. Die APK wird direkt in eine
 * PackageInstaller-Sitzung geladen; Android fragt einmal nach Bestätigung (ab Android 12
 * entfällt das, sobald die App sich einmal selbst aktualisiert hat).
 *
 * Es werden keine Spieldaten übertragen – nur diese eine Abfrage an GitHub. Ohne Internet
 * passiert einfach nichts.
 */
class AppUpdater(private val activity: Activity) {

    private val main = Handler(Looper.getMainLooper())
    private val prefs = activity.getSharedPreferences("updates", Context.MODE_PRIVATE)

    data class Release(val versionCode: Long, val name: String, val apkUrl: String, val size: Long)

    fun checkInBackground(force: Boolean = false) {
        val now = System.currentTimeMillis()
        if (!force && now - prefs.getLong(KEY_LAST_CHECK, 0) < CHECK_INTERVAL_MS) return
        Thread {
            val release = try {
                fetchLatest()
            } catch (e: Exception) {
                null // offline oder GitHub nicht erreichbar: still ignorieren
            } ?: return@Thread
            if (release.versionCode > installedVersionCode()) {
                // Kein Zeitstempel: wird das Update abgebrochen, kommt das Angebot beim nächsten Start wieder.
                main.post { if (!activity.isFinishing && !activity.isDestroyed) offer(release) }
            } else {
                prefs.edit().putLong(KEY_LAST_CHECK, now).apply()
            }
        }.start()
    }

    /** Aus Activity.onResume: nach dem Erteilen der Installations-Erlaubnis weitermachen. */
    fun onResume() {
        val release = waitingForPermission ?: return
        waitingForPermission = null
        if (canInstall()) {
            download(release)
        } else {
            Toast.makeText(activity, "Ohne die Erlaubnis kann die App sich nicht aktualisieren.", Toast.LENGTH_LONG).show()
        }
    }

    private var waitingForPermission: Release? = null

    private fun canInstall() = Build.VERSION.SDK_INT < 26 || activity.packageManager.canRequestPackageInstalls()

    /** Einmalig: Android verlangt, dass der Nutzer der App das Installieren von Updates erlaubt. */
    private fun askPermission(release: Release) {
        AlertDialog.Builder(activity)
            .setTitle("Einmalige Erlaubnis")
            .setMessage(
                "Damit sich der Schachtrainer selbst aktualisieren darf, braucht er einmalig die " +
                    "Erlaubnis, Apps zu installieren.\n\nIm nächsten Bildschirm „Aus dieser Quelle zulassen“ " +
                    "einschalten und dann zurückgehen – das Update startet danach automatisch."
            )
            .setPositiveButton("Weiter") { _, _ ->
                waitingForPermission = release
                activity.startActivity(
                    Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}"))
                )
            }
            .setNegativeButton("Später") { _, _ -> remindLater() }
            .show()
    }

    private fun remindLater() {
        prefs.edit().putLong(KEY_LAST_CHECK, System.currentTimeMillis()).apply()
    }

    private fun fetchLatest(): Release? {
        val conn = URL("https://api.github.com/repos/${BuildConfig.UPDATE_REPO}/releases/latest")
            .openConnection() as HttpURLConnection
        conn.connectTimeout = 10_000
        conn.readTimeout = 10_000
        conn.setRequestProperty("Accept", "application/vnd.github+json")
        conn.setRequestProperty("User-Agent", "Schachtrainer-Android")
        try {
            if (conn.responseCode != 200) return null
            val json = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
            val tag = json.optString("tag_name")
            val code = TAG_PATTERN.find(tag)?.groupValues?.get(1)?.toLongOrNull() ?: return null
            val assets = json.optJSONArray("assets") ?: return null
            for (i in 0 until assets.length()) {
                val a = assets.getJSONObject(i)
                if (a.optString("name") == APK_NAME) {
                    return Release(
                        versionCode = code,
                        name = tag.removePrefix("apk-v"),
                        apkUrl = a.getString("browser_download_url"),
                        size = a.optLong("size", -1),
                    )
                }
            }
            return null
        } finally {
            conn.disconnect()
        }
    }

    private fun installedVersionCode(): Long {
        val info = activity.packageManager.getPackageInfo(activity.packageName, 0)
        return if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
    }

    private fun offer(release: Release) {
        val sizeMb = if (release.size > 0) " (%.1f MB)".format(release.size / 1_048_576.0) else ""
        AlertDialog.Builder(activity)
            .setTitle("Update verfügbar")
            .setMessage(
                "Version ${release.name}$sizeMb ist da.\n\n" +
                    "Deine Partien und dein Fortschritt bleiben erhalten. " +
                    "Die App schließt sich beim Installieren – danach einfach wieder öffnen."
            )
            .setPositiveButton("Jetzt aktualisieren") { _, _ ->
                if (canInstall()) download(release) else askPermission(release)
            }
            .setNegativeButton("Später") { _, _ -> remindLater() }
            .show()
    }

    private fun download(release: Release) {
        val bar = ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            isIndeterminate = release.size <= 0
        }
        val label = TextView(activity).apply { text = "Lade Version ${release.name} …" }
        val pad = (20 * activity.resources.displayMetrics.density).toInt()
        val box = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad / 2)
            addView(label)
            addView(bar)
        }
        val dialog = AlertDialog.Builder(activity)
            .setTitle("Update")
            .setView(box)
            .setCancelable(false)
            .show()

        Thread {
            val installer = activity.packageManager.packageInstaller
            var sessionId = -1
            try {
                val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                    setAppPackageName(activity.packageName)
                    if (Build.VERSION.SDK_INT >= 31) {
                        setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
                    }
                }
                sessionId = installer.createSession(params)
                installer.openSession(sessionId).use { session ->
                    val conn = URL(release.apkUrl).openConnection() as HttpURLConnection
                    conn.connectTimeout = 15_000
                    conn.readTimeout = 30_000
                    conn.setRequestProperty("User-Agent", "Schachtrainer-Android")
                    try {
                        check(conn.responseCode == 200) { "HTTP ${conn.responseCode}" }
                        val total = conn.contentLengthLong.takeIf { it > 0 } ?: release.size
                        conn.inputStream.use { input ->
                            session.openWrite(APK_NAME, 0, if (total > 0) total else -1).use { out ->
                                val buf = ByteArray(64 * 1024)
                                var done = 0L
                                var lastPct = -1
                                while (true) {
                                    val n = input.read(buf)
                                    if (n < 0) break
                                    out.write(buf, 0, n)
                                    done += n
                                    if (total > 0) {
                                        val pct = (done * 100 / total).toInt()
                                        if (pct != lastPct) {
                                            lastPct = pct
                                            main.post { bar.isIndeterminate = false; bar.progress = pct }
                                        }
                                    }
                                }
                                session.fsync(out)
                            }
                        }
                    } finally {
                        conn.disconnect()
                    }
                    main.post { label.text = "Installiere …"; bar.isIndeterminate = true }
                    val intent = Intent(activity, InstallResultReceiver::class.java)
                    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
                        (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                    val pending = PendingIntent.getBroadcast(activity, sessionId, intent, flags)
                    session.commit(pending.intentSender)
                }
                // Bei Erfolg beendet Android die App und ersetzt sie. Dialog nach kurzer Zeit schließen,
                // falls der Nutzer die Bestätigung abbricht.
                main.postDelayed({ if (dialog.isShowing) dialog.dismiss() }, 4_000)
            } catch (e: Exception) {
                if (sessionId != -1) runCatching { installer.abandonSession(sessionId) }
                main.post {
                    dialog.dismiss()
                    Toast.makeText(activity, "Update fehlgeschlagen: ${e.message}", Toast.LENGTH_LONG).show()
                }
            }
        }.start()
    }

    private companion object {
        const val APK_NAME = "schachtrainer.apk"
        const val KEY_LAST_CHECK = "lastCheck"
        const val CHECK_INTERVAL_MS = 6L * 60 * 60 * 1000
        val TAG_PATTERN = Regex("""^apk-v\d+\.\d+\.(\d+)$""")
    }
}
