package io.github.schachtrainer

import android.content.Context
import android.webkit.WebResourceResponse
import java.io.File
import java.io.FileInputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.zip.ZipInputStream

/**
 * Inhalts-Updates ohne neue APK.
 *
 * Jedes Release enthält neben der APK ein Paket web.zip (die komplette Web-App) und
 * web.json ({"version", "sha256", "size", "minNative"}). Ist die Inhaltsversion neuer
 * als die laufende und reicht die native Schnittstelle (NATIVE_API >= minNative),
 * wird das Paket heruntergeladen, geprüft und nach files/web/<version> entpackt.
 * Ausgeliefert wird dann aus diesem Ordner; fehlt dort eine Datei, aus den APK-Assets.
 * Der Origin bleibt gleich, deshalb bleiben localStorage und IndexedDB erhalten.
 */
class WebUpdater(private val context: Context) {

    data class Manifest(val version: String, val sha256: String, val size: Long, val minNative: Int)

    private val prefs = context.getSharedPreferences("webcontent", Context.MODE_PRIVATE)
    private val baseDir = File(context.filesDir, "web")

    /** Version der Inhalte in der APK (aus js/version.js). */
    val bundledVersion: String by lazy {
        try {
            val text = context.assets.open("js/version.js").bufferedReader().use { it.readText() }
            Regex("APP_VERSION\\s*=\\s*'([^']+)'").find(text)?.groupValues?.get(1) ?: "0"
        } catch (_: Exception) { "0" }
    }

    /** Ordner mit heruntergeladenen Inhalten, falls neuer als die APK-Inhalte; sonst null. */
    @Volatile var contentRoot: File? = null
        private set

    val activeVersion: String get() = contentRoot?.name ?: bundledVersion

    init {
        var v = prefs.getString("active", null)
        // Rückfallschutz: Ein neues Inhaltspaket muss sich beim Start melden (confirmStarted).
        // Bleibt die Meldung bei 3 Starts hintereinander aus, wird es verworfen und übersprungen.
        if (v != null && prefs.getString("confirmed", null) != v) {
            val attempts = prefs.getInt("bootAttempts", 0) + 1
            if (attempts >= 3) {
                prefs.edit().putString("bad", v).remove("active").putInt("bootAttempts", 0).apply()
                v = null
            } else prefs.edit().putInt("bootAttempts", attempts).apply()
        }
        val dir = v?.let { File(baseDir, it) }
        contentRoot = if (dir != null && File(dir, "index.html").isFile && isNewer(v, bundledVersion)) dir else null
        // Aufräumen: alles außer dem aktiven Ordner (z. B. nach einer neueren APK)
        baseDir.listFiles()?.forEach { if (it != contentRoot) it.deleteRecursively() }
        if (contentRoot == null) prefs.edit().remove("active").apply()
    }

    /** Datei aus dem heruntergeladenen Paket, falls vorhanden (mit Schutz gegen ../). */
    fun open(path: String, mime: String): WebResourceResponse? {
        val root = contentRoot ?: return null
        val f = File(root, path)
        if (!f.isFile || !f.canonicalPath.startsWith(root.canonicalPath + File.separator)) return null
        return WebResourceResponse(mime, if (mime.startsWith("text/") || mime.endsWith("json") || mime.endsWith("javascript")) "utf-8" else null, FileInputStream(f))
    }

    /** Die Web-App ist mit den aktiven Inhalten erfolgreich gestartet. */
    fun confirmStarted() {
        if (prefs.getString("confirmed", null) != activeVersion) prefs.edit().putString("confirmed", activeVersion).putInt("bootAttempts", 0).apply()
    }

    /** Version, die beim Start gescheitert ist (wird nicht erneut installiert). */
    val badVersion: String? get() = prefs.getString("bad", null)

    fun parseManifest(json: String): Manifest? = try {
        val o = org.json.JSONObject(json)
        Manifest(o.getString("version"), o.getString("sha256"), o.optLong("size", 0), o.optInt("minNative", 1))
    } catch (_: Exception) { null }

    /** Lädt und installiert ein Inhaltspaket. progress(0..100). Wirft bei Fehlern; die alte Version bleibt dann aktiv. */
    fun install(zipUrl: String, m: Manifest, progress: (Int) -> Unit) {
        baseDir.mkdirs()
        val tmpZip = File(context.cacheDir, "web-${m.version}.zip")
        val tmpDir = File(baseDir, "${m.version}.tmp")
        try {
            // 1) herunterladen und Prüfsumme bilden
            val digest = MessageDigest.getInstance("SHA-256")
            var conn = URL(zipUrl).openConnection() as HttpURLConnection
            conn.connectTimeout = 10000; conn.readTimeout = 20000
            conn.instanceFollowRedirects = true
            // GitHub leitet Release-Downloads auf eine andere Domain um (HTTPS -> HTTPS)
            var redirects = 0
            while (conn.responseCode in 301..308 && redirects++ < 5) {
                val next = conn.getHeaderField("Location") ?: break
                conn.disconnect()
                conn = URL(URL(zipUrl), next).openConnection() as HttpURLConnection
                conn.connectTimeout = 10000; conn.readTimeout = 20000
            }
            if (conn.responseCode != 200) throw IllegalStateException("HTTP ${conn.responseCode}")
            val total = if (m.size > 0) m.size else conn.contentLengthLong
            conn.inputStream.use { input ->
                tmpZip.outputStream().use { out ->
                    val buf = ByteArray(64 * 1024)
                    var done = 0L; var last = -1
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n); digest.update(buf, 0, n); done += n
                        if (total > 0) { val p = (done * 100 / total).toInt(); if (p != last) { last = p; progress(p.coerceAtMost(99)) } }
                    }
                }
            }
            val sha = digest.digest().joinToString("") { "%02x".format(it) }
            if (!sha.equals(m.sha256, ignoreCase = true)) throw IllegalStateException("Prüfsumme stimmt nicht")

            // 2) entpacken (ohne Pfade außerhalb des Zielordners)
            tmpDir.deleteRecursively(); tmpDir.mkdirs()
            val rootPath = tmpDir.canonicalPath + File.separator
            ZipInputStream(tmpZip.inputStream().buffered()).use { zip ->
                while (true) {
                    val e = zip.nextEntry ?: break
                    val out = File(tmpDir, e.name)
                    if (!out.canonicalPath.startsWith(rootPath)) throw SecurityException("Ungültiger Pfad im Paket: ${e.name}")
                    if (e.isDirectory) out.mkdirs() else { out.parentFile?.mkdirs(); out.outputStream().use { zip.copyTo(it) } }
                }
            }
            if (!File(tmpDir, "index.html").isFile) throw IllegalStateException("Paket unvollständig")

            // 3) aktivieren und alte Ordner entfernen
            val target = File(baseDir, m.version)
            target.deleteRecursively()
            if (!tmpDir.renameTo(target)) throw IllegalStateException("Konnte Paket nicht aktivieren")
            prefs.edit().putString("active", m.version).remove("confirmed").putInt("bootAttempts", 0).apply()
            val old = contentRoot
            contentRoot = target
            if (old != null && old != target) old.deleteRecursively()
            progress(100)
        } finally {
            tmpZip.delete()
            tmpDir.deleteRecursively()
        }
    }

    companion object {
        /**
         * Version der nativen Schnittstelle (JS-Brücke, Asset-Auslieferung).
         * Erhöhen, wenn neue Web-Inhalte eine neuere APK brauchen; der Build schreibt
         * den Wert als minNative in web.json.
         */
        const val NATIVE_API = 4 // 3: COOP/COEP, starke Engine, Datei-Dialoge · 4: starke Engine als Einkern-Variante

        /** Vergleicht Versionen wie "2.10.0" > "2.9.3". */
        fun isNewer(a: String, b: String): Boolean {
            val x = a.split('.').map { it.toIntOrNull() ?: 0 }
            val y = b.split('.').map { it.toIntOrNull() ?: 0 }
            for (i in 0 until maxOf(x.size, y.size)) {
                val d = x.getOrElse(i) { 0 } - y.getOrElse(i) { 0 }
                if (d != 0) return d > 0
            }
            return false
        }
    }
}
