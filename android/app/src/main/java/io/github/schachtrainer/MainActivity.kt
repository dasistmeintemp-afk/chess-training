package io.github.schachtrainer

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.net.Uri
import android.webkit.JavascriptInterface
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
 */
class MainActivity : Activity() {

    private lateinit var webView: WebView

    private val assetLoader by lazy {
        WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .addPathHandler("/", WebAppPathHandler(this))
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
        webView.webChromeClient = WebChromeClient() // alert()/confirm() der Web-App anzeigen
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

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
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
        @JavascriptInterface fun versionName(): String = currentVersion
        @JavascriptInterface fun checkForUpdate() { runOnUiThread { checkForUpdate(manual = true) } }
    }

    private fun checkForUpdate(manual: Boolean) {
        val prefs = getSharedPreferences("update", MODE_PRIVATE)
        val now = System.currentTimeMillis()
        if (!manual && now - prefs.getLong("lastCheck", 0) < CHECK_INTERVAL_MS) return
        Thread {
            try {
                val conn = URL(RELEASE_API).openConnection() as HttpURLConnection
                conn.connectTimeout = 6000
                conn.readTimeout = 6000
                conn.setRequestProperty("Accept", "application/vnd.github+json")
                if (conn.responseCode != 200) throw IllegalStateException("HTTP ${conn.responseCode}")
                val json = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                prefs.edit().putLong("lastCheck", now).apply()
                val latest = json.optString("tag_name").removePrefix("apk-v")
                val assets = json.optJSONArray("assets")
                var apkUrl = json.optString("html_url")
                if (assets != null) for (i in 0 until assets.length()) {
                    val a = assets.getJSONObject(i)
                    if (a.optString("name").endsWith(".apk")) { apkUrl = a.optString("browser_download_url"); break }
                }
                val notes = json.optString("body")
                val newer = isNewer(latest, currentVersion)
                runOnUiThread {
                    if (isFinishing) return@runOnUiThread
                    when {
                        newer && (manual || prefs.getString("skip", null) != latest) -> showUpdateDialog(latest, notes, apkUrl, prefs)
                        manual -> Toast.makeText(this, "Du hast die neueste Version ($currentVersion).", Toast.LENGTH_LONG).show()
                    }
                }
            } catch (_: Exception) {
                if (manual) runOnUiThread { Toast.makeText(this, "Keine Verbindung – Update-Prüfung nicht möglich.", Toast.LENGTH_LONG).show() }
            }
        }.start()
    }

    private fun showUpdateDialog(latest: String, notes: String, apkUrl: String, prefs: android.content.SharedPreferences) {
        val text = buildString {
            append("Version $latest ist verfügbar (installiert: $currentVersion).")
            val n = notes.trim()
            if (n.isNotEmpty()) append("\n\nNeu:\n").append(if (n.length > 1500) n.take(1500) + " …" else n)
            append("\n\nNach dem Herunterladen die APK öffnen und installieren – deine Daten bleiben erhalten.")
        }
        AlertDialog.Builder(this)
            .setTitle("Update verfügbar")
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
        webView.onResume()
    }

    override fun onPause() {
        webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    /** Liefert Assets aus; "/" wird zu index.html, MIME-Typen für .wasm/.webmanifest werden ergänzt. */
    private class WebAppPathHandler(activity: Activity) : WebViewAssetLoader.PathHandler {
        private val assets = WebViewAssetLoader.AssetsPathHandler(activity)
        private val assetManager = activity.assets

        override fun handle(path: String): WebResourceResponse {
            val file = if (path.isEmpty() || path.endsWith("/")) path + "index.html" else path
            if (file == "sw.js" || !exists(file)) return notFound()
            val response = assets.handle(file) ?: return notFound()
            when (file.substringAfterLast('.', "")) {
                "wasm" -> response.mimeType = "application/wasm"
                "webmanifest" -> response.mimeType = "application/manifest+json"
                "js", "mjs" -> response.mimeType = "text/javascript"
                "json" -> response.mimeType = "application/json"
            }
            // Stockfish ist die single-threaded Build (kein SharedArrayBuffer), daher sind
            // keine COOP/COEP-Header nötig – genau wie bei nginx bzw. GitHub Pages.
            response.responseHeaders = mapOf("Cache-Control" to "no-cache")
            return response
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
        const val HOST = "appassets.androidplatform.net"
        const val START_URL = "https://$HOST/index.html"
        const val RELEASE_API = "https://api.github.com/repos/dasistmeintemp-afk/chess-training/releases/latest"
        const val CHECK_INTERVAL_MS = 6L * 60 * 60 * 1000
    }
}
