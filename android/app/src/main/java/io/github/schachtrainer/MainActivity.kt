package io.github.schachtrainer

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.net.Uri
import android.webkit.ValueCallback
import android.webkit.JavascriptInterface
import android.content.pm.PackageManager
import android.os.Build
import android.widget.Toast
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.os.Bundle
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.webkit.ServiceWorkerClientCompat
import androidx.webkit.ServiceWorkerControllerCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayInputStream

/**
 * Zeigt den Schachtrainer in einer WebView. Alle Dateien kommen aus den APK-Assets
 * (beim Build aus dem Repo kopiert), ausgeliefert unter
 * https://appassets.androidplatform.net/ – ein sicherer Origin, damit fetch(),
 * Web Worker (Stockfish-WASM), localStorage und IndexedDB wie im Browser laufen.
 * Kein Server, kein Internet; Spieldaten bleiben in der WebView auf dem Gerät.
 * Neue Inhalte kommen als Paket aus dem GitHub-Release (WebUpdater) – ohne neue APK.
 */
class MainActivity : Activity() {

    private lateinit var webView: WebView

    /** Inhalts-Updates ohne neue APK (siehe WebUpdater). */
    private val updater by lazy { WebUpdater(this) }

    /** Optionale starke Engine (siehe EngineDownloader). */
    private val engineFull by lazy { EngineDownloader(this) }

    // Datei-Dialoge (Backup importieren / exportieren)
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingSave: String? = null

    private val assetLoader by lazy {
        WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/", WebAppPathHandler(this, updater, engineFull))
            .build()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val debuggable = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        WebView.setWebContentsDebuggingEnabled(debuggable)
        setUpServiceWorkerClient()

        webView = WebView(this)
        setContentView(webView)

        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true // localStorage
            @Suppress("DEPRECATION")
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            cacheMode = WebSettings.LOAD_NO_CACHE // Assets sind lokal, Cache brächte nur Altstände
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            mediaPlaybackRequiresUserGesture = false
        }
        webView.setBackgroundColor(0xFF15171A.toInt())
        webView.webChromeClient = object : WebChromeClient() { // alert()/confirm() und Dateiauswahl der Web-App
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                return try {
                    startActivityForResult(params.createIntent(), REQ_OPEN_FILE); true
                } catch (_: ActivityNotFoundException) {
                    fileCallback = null; false
                }
            }
        }
        webView.webViewClient = object : WebViewClientCompat() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                assetLoader.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                // Externe Links (z. B. Lizenzen) im Browser öffnen statt in der App.
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, request.url))
                } catch (_: ActivityNotFoundException) {
                }
                return true
            }
        }

        // Brücke für die Web-App: Version anzeigen, Update-Prüfung aus den Einstellungen
        webView.addJavascriptInterface(AppBridge(), "AndroidApp")

        val openUrl = intent?.getStringExtra(Notifier.EXTRA_URL)
        if (openUrl != null) {
            webView.loadUrl(START_URL + openUrl) // aus einer Benachrichtigung geöffnet
        } else if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(START_URL)
        }
        checkForUpdate(manual = false)
    }

    // ---------------- Update-Prüfung ----------------
    // Die App läuft offline; nur diese Prüfung nutzt das Internet (höchstens alle 6 Stunden,
    // stillschweigend ohne Verbindung). Neue Versionen erscheinen als GitHub-Release.

    private val currentVersion: String by lazy {
        try { packageManager.getPackageInfo(packageName, 0).versionName ?: "0" } catch (_: Exception) { "0" }
    }

    private inner class AppBridge {
        @JavascriptInterface fun versionName(): String = "$currentVersion · Inhalte ${updater.activeVersion}"
        @JavascriptInterface fun contentVersion(): String = updater.activeVersion
        /** Die Web-App ist gestartet (Rückfallschutz für Inhalts-Updates, siehe WebUpdater). */
        @JavascriptInterface fun confirmStarted() { updater.confirmStarted() }

        // Benachrichtigungen (siehe Notifier): an/aus, Zustand, sofort abrufen
        @JavascriptInterface fun notificationsSupported(): Boolean = true
        @JavascriptInterface fun enableNotifications(server: String, token: String): String {
            Notifier.enable(applicationContext, server, token)
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread { requestPermissions(arrayOf(android.Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIFY) }
                return "asking"
            }
            return notificationState()
        }
        @JavascriptInterface fun disableNotifications() { Notifier.disable(applicationContext) }
        @JavascriptInterface fun notificationState(): String {
            if (!Notifier.isOn(applicationContext)) return "off"
            if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return "denied"
            val nm = getSystemService(android.app.NotificationManager::class.java)
            return if (nm.areNotificationsEnabled()) "on" else "denied"
        }
        @JavascriptInterface fun checkNotificationsNow() { Notifier.checkNow(applicationContext) }
        /** Ab APK 1.0.97: der Test erscheint auch bei offener App sofort */
        @JavascriptInterface fun testShowsInForeground(): Boolean = true
        /** Sofort-Meldungen per Dauerverbindung während Online-Partien */
        @JavascriptInterface fun liveNotifications(): Boolean = Notifier.liveOn(applicationContext)
        @JavascriptInterface fun setLiveNotifications(on: Boolean) { Notifier.setLive(applicationContext, on) }
        @JavascriptInterface fun checkForUpdate() { runOnUiThread { checkForUpdate(manual = true) } }

        // Starke Engine
        @JavascriptInterface fun engineFullVariants(): String = "single,mt"
        @JavascriptInterface fun engineFullStatus(variant: String): String = engineFull.status(variant)
        @JavascriptInterface fun downloadEngineFull(variant: String) { engineFull.start(variant) }
        @JavascriptInterface fun deleteEngineFull(variant: String) { engineFull.delete(variant) }

        // Backup exportieren: „Speichern unter“ des Systems
        @JavascriptInterface fun saveFile(name: String, content: String) {
            runOnUiThread {
                pendingSave = content
                val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json").putExtra(Intent.EXTRA_TITLE, name)
                try { startActivityForResult(intent, REQ_SAVE_FILE) } catch (_: ActivityNotFoundException) {
                    pendingSave = null
                    Toast.makeText(this@MainActivity, "Kein Dateimanager zum Speichern gefunden.", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION") super.onActivityResult(requestCode, resultCode, data)
        when (requestCode) {
            REQ_OPEN_FILE -> {
                fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
                fileCallback = null
            }
            REQ_SAVE_FILE -> {
                val content = pendingSave
                pendingSave = null
                val uri = data?.data
                if (resultCode != RESULT_OK || uri == null || content == null) return
                try {
                    contentResolver.openOutputStream(uri)?.use { it.write(content.toByteArray(Charsets.UTF_8)) }
                    Toast.makeText(this, "Backup gespeichert", Toast.LENGTH_LONG).show()
                } catch (e: Exception) {
                    Toast.makeText(this, "Speichern fehlgeschlagen: ${e.message}", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun httpGet(url: String): String {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 6000
        conn.readTimeout = 8000
        conn.instanceFollowRedirects = true
        conn.setRequestProperty("Accept", "application/vnd.github+json")
        if (conn.responseCode != 200) throw IllegalStateException("HTTP ${conn.responseCode}")
        return conn.inputStream.bufferedReader().use { it.readText() }
    }

    private fun checkForUpdate(manual: Boolean) {
        val prefs = getSharedPreferences("update", MODE_PRIVATE)
        val now = System.currentTimeMillis()
        if (!manual && now - prefs.getLong("lastCheck", 0) < CHECK_INTERVAL_MS) return
        Thread {
            try {
                val json = JSONObject(httpGet(RELEASE_API))
                prefs.edit().putLong("lastCheck", now).apply()
                val latestApk = json.optString("tag_name").removePrefix("apk-v")
                val notes = json.optString("body")
                var apkUrl = json.optString("html_url")
                var zipUrl: String? = null
                var manifestUrl: String? = null
                json.optJSONArray("assets")?.let { assets ->
                    for (i in 0 until assets.length()) {
                        val a = assets.getJSONObject(i)
                        val name = a.optString("name")
                        val url = a.optString("browser_download_url")
                        when {
                            name.endsWith(".apk") -> apkUrl = url
                            name == "web.zip" -> zipUrl = url
                            name == "web.json" -> manifestUrl = url
                        }
                    }
                }
                val manifest = manifestUrl?.let { updater.parseManifest(httpGet(it)) }
                val apkNewer = isNewer(latestApk, currentVersion)
                runOnUiThread {
                    if (isFinishing) return@runOnUiThread
                    when {
                        // Neue Inhalte, die mit dieser APK laufen: direkt in der App aktualisieren
                        manifest != null && zipUrl != null && manifest.minNative <= WebUpdater.NATIVE_API &&
                            WebUpdater.isNewer(manifest.version, updater.activeVersion) && manifest.version != updater.badVersion -> {
                            if (manual || prefs.getString("skip", null) != manifest.version) showContentDialog(manifest, zipUrl!!, notes, prefs)
                        }
                        // Neuere APK: wenn die Inhalte sie brauchen – oder die Inhalte schon aktuell sind (sonst
                        // bliebe eine alte APK für immer ohne neue Android-Funktionen wie Benachrichtigungen)
                        apkNewer -> {
                            if (manual || prefs.getString("skip", null) != latestApk) showUpdateDialog(latestApk, notes, apkUrl, prefs)
                        }
                        manual -> Toast.makeText(this, "Du hast die neueste Version (${updater.activeVersion}).", Toast.LENGTH_LONG).show()
                    }
                }
            } catch (_: Exception) {
                if (manual) runOnUiThread { Toast.makeText(this, "Keine Verbindung – Update-Prüfung nicht möglich.", Toast.LENGTH_LONG).show() }
            }
        }.start()
    }

    private fun shortNotes(notes: String): String {
        val n = notes.lines().filter { it.startsWith("- ") }.take(12).joinToString("\n")
        return if (n.isNotEmpty()) "\n\nNeu:\n$n" else ""
    }

    /** Inhalts-Update: herunterladen, prüfen, entpacken, neu laden – ohne Installation. */
    private fun showContentDialog(m: WebUpdater.Manifest, zipUrl: String, notes: String, prefs: android.content.SharedPreferences) {
        val mb = if (m.size > 0) " (%.1f MB)".format(m.size / 1048576.0) else ""
        AlertDialog.Builder(this)
            .setTitle("Update verfügbar")
            .setMessage("Version ${m.version} ist da (aktuell: ${updater.activeVersion}).${shortNotes(notes)}\n\nDas Update wird direkt in der App installiert$mb – keine neue APK nötig, deine Daten bleiben erhalten.")
            .setPositiveButton("Jetzt aktualisieren") { _, _ -> runContentUpdate(m, zipUrl) }
            .setNegativeButton("Später", null)
            .setNeutralButton("Überspringen") { _, _ -> prefs.edit().putString("skip", m.version).apply() }
            .show()
    }

    private fun runContentUpdate(m: WebUpdater.Manifest, zipUrl: String) {
        val dialog = AlertDialog.Builder(this)
            .setTitle("Update wird geladen")
            .setMessage("0 %")
            .setCancelable(false)
            .show()
        Thread {
            try {
                updater.install(zipUrl, m) { p -> runOnUiThread { dialog.setMessage(if (p >= 100) "Wird installiert …" else "$p %") } }
                runOnUiThread {
                    dialog.dismiss()
                    if (isFinishing) return@runOnUiThread
                    webView.clearCache(true)
                    webView.loadUrl(START_URL)
                    Toast.makeText(this, "Aktualisiert auf Version ${m.version}", Toast.LENGTH_LONG).show()
                }
            } catch (e: Exception) {
                runOnUiThread {
                    dialog.dismiss()
                    if (!isFinishing) AlertDialog.Builder(this)
                        .setTitle("Update fehlgeschlagen")
                        .setMessage("Die bisherige Version läuft weiter.\n\n${e.message ?: e.javaClass.simpleName}")
                        .setPositiveButton("OK", null)
                        .show()
                }
            }
        }.start()
    }

    private fun showUpdateDialog(latest: String, notes: String, apkUrl: String, prefs: android.content.SharedPreferences) {
        val text = buildString {
            append("Version $latest der App ist verfügbar (installiert: $currentVersion).")
            append(shortNotes(notes))
            append("\n\nDiesmal ist eine neue APK nötig: Nach dem Herunterladen öffnen und installieren – deine Daten bleiben erhalten. ")
            append("Danach kommen Updates direkt in der App.")
        }
        AlertDialog.Builder(this)
            .setTitle("App-Update verfügbar")
            .setMessage(text)
            .setPositiveButton("Herunterladen") { _, _ ->
                try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(apkUrl))) } catch (_: ActivityNotFoundException) { }
            }
            .setNegativeButton("Später", null)
            .setNeutralButton("Überspringen") { _, _ -> prefs.edit().putString("skip", latest).apply() }
            .show()
    }

    /** Vergleicht Versionen wie "1.0.12" > "1.0.9". */
    private fun isNewer(latest: String, current: String): Boolean {
        val a = latest.split('.').map { it.toIntOrNull() ?: 0 }
        val b = current.split('.').map { it.toIntOrNull() ?: 0 }
        for (i in 0 until maxOf(a.size, b.size)) {
            val d = a.getOrElse(i) { 0 } - b.getOrElse(i) { 0 }
            if (d != 0) return d > 0
        }
        return false
    }

    /**
     * Die Web-App registriert sw.js. In der APK ist ein Service Worker überflüssig
     * (alles liegt schon lokal) und würde nach App-Updates veraltete Dateien aus
     * seinem Cache liefern. Darum bekommt sw.js hier ein 404 und die Registrierung
     * scheitert leise (app.js fängt das ab).
     */
    private fun setUpServiceWorkerClient() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE) ||
            !WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_SHOULD_INTERCEPT_REQUEST)
        ) return
        ServiceWorkerControllerCompat.getInstance().setServiceWorkerClient(object : ServiceWorkerClientCompat() {
            override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? =
                assetLoader.shouldInterceptRequest(request.url)
        })
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onResume() {
        super.onResume()
        Notifier.foreground = true
        LiveService.stop(this) // App vorne: die Web-App zeigt alles selbst
        webView.onResume()
    }

    override fun onPause() {
        Notifier.foreground = false
        LiveService.start(this) // läuft nur bei aktiver Online-Partie und beendet sich sonst selbst
        webView.onPause()
        super.onPause()
    }

    /** Benachrichtigung angetippt, während die App schon läuft: zur passenden Seite springen */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val url = intent.getStringExtra(Notifier.EXTRA_URL) ?: return
        if (url.startsWith("#/")) webView.evaluateJavascript("location.hash=${JSONObject.quote(url)}", null)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_NOTIFY) webView.evaluateJavascript("window.dispatchEvent(new Event('androidnotify'))", null)
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    /**
     * Liefert die Web-App aus: zuerst aus einem heruntergeladenen Inhaltspaket (WebUpdater),
     * sonst aus den APK-Assets. "/" wird zu index.html; MIME-Typen werden gesetzt.
     */
    private class WebAppPathHandler(activity: Activity, private val updater: WebUpdater, private val engineFull: EngineDownloader) : WebViewAssetLoader.PathHandler {
        private val assets = WebViewAssetLoader.AssetsPathHandler(activity)
        private val assetManager = activity.assets

        override fun handle(path: String): WebResourceResponse {
            val file = if (path.isEmpty() || path.endsWith("/")) path + "index.html" else path
            if (file == "sw.js") return notFound()
            val mime = mimeOf(file)
            // Starke Engine aus dem App-Speicher (optional heruntergeladen)
            if (file.startsWith("engine-full/")) {
                val f = engineFull.file(file) ?: return notFound()
                return WebResourceResponse(mime, null, java.io.FileInputStream(f)).apply { responseHeaders = HEADERS }
            }
            updater.open(file, mime)?.let { it.responseHeaders = HEADERS; return it }
            if (!exists(file)) return notFound()
            val response = assets.handle(file) ?: return notFound()
            response.mimeType = mime
            response.responseHeaders = HEADERS
            return response
        }

        private fun mimeOf(file: String): String = when (file.substringAfterLast('.', "").lowercase()) {
            "html" -> "text/html"
            "css" -> "text/css"
            "js", "mjs" -> "text/javascript"
            "json" -> "application/json"
            "wasm" -> "application/wasm"
            "webmanifest" -> "application/manifest+json"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "ico" -> "image/x-icon"
            "woff2" -> "font/woff2"
            "txt" -> "text/plain"
            else -> "application/octet-stream"
        }

        private fun exists(file: String): Boolean = try {
            assetManager.open(file).close()
            true
        } catch (_: Exception) {
            false
        }

        private fun notFound() = WebResourceResponse(
            "text/plain", "utf-8", 404, "Not Found", emptyMap(), ByteArrayInputStream(ByteArray(0))
        )
    }

    private companion object {
        /**
         * COOP/COEP machen die Seite „cross-origin isolated“: Dann gibt es SharedArrayBuffer und
         * die Mehrkern-Engine. Der Sync-Server wird per CORS angesprochen und ist davon nicht betroffen.
         */
        val HEADERS = mapOf(
            "Cache-Control" to "no-cache",
            "Cross-Origin-Opener-Policy" to "same-origin",
            "Cross-Origin-Embedder-Policy" to "require-corp",
            "Cross-Origin-Resource-Policy" to "same-origin",
        )
        const val REQ_OPEN_FILE = 41
        const val REQ_SAVE_FILE = 42
        const val REQ_NOTIFY = 43
        const val HOST = "appassets.androidplatform.net"
        const val START_URL = "https://$HOST/index.html"
        const val RELEASE_API = "https://api.github.com/repos/dasistmeintemp-afk/chess-training/releases/latest"
        const val CHECK_INTERVAL_MS = 6L * 60 * 60 * 1000
    }
}
