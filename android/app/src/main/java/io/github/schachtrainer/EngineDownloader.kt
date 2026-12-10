package io.github.schachtrainer

import android.content.Context
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Lädt die starke Engine (Stockfish 19, großes Netz, ca. 95 MB) auf Wunsch herunter.
 * Quelle: offizielles Release von Stockfish.js (nmrugg/stockfish.js v19.0.1), geprüft per SHA-256.
 * Abgelegt in files/engine-full/, ausgeliefert unter https://appassets…/engine-full/ (siehe MainActivity).
 * Status für die Web-App: "none" | "ready" | "downloading:<prozent>" | "error:<text>".
 */
class EngineDownloader(context: Context) {
    private data class Part(val name: String, val size: Long, val sha256: String)

    private val dir = File(context.filesDir, "engine-full")
    private val marker = File(dir, ".ok")
    @Volatile private var state: String = if (isReady()) "ready" else "none"
    @Volatile private var running = false

    fun isReady(): Boolean = marker.isFile && PARTS.all { File(dir, it.name).length() == it.size }

    fun status(): String = if (running) state else if (isReady()) "ready" else state.takeIf { it.startsWith("error") } ?: "none"

    /** Datei der starken Engine (für die Auslieferung), sonst null. */
    fun file(path: String): File? {
        if (!isReady()) return null
        val f = File(dir, path.removePrefix("engine-full/"))
        return if (f.isFile && f.canonicalPath.startsWith(dir.canonicalPath + File.separator)) f else null
    }

    @Synchronized
    fun start() {
        if (running || isReady()) return
        running = true
        state = "downloading:0"
        Thread {
            try {
                dir.mkdirs()
                marker.delete()
                val total = PARTS.sumOf { it.size }
                var done = 0L
                for (p in PARTS) {
                    val tmp = File(dir, "${p.name}.part")
                    val digest = MessageDigest.getInstance("SHA-256")
                    var conn = URL("$BASE/${p.name}").openConnection() as HttpURLConnection
                    conn.connectTimeout = 15000; conn.readTimeout = 30000; conn.instanceFollowRedirects = true
                    var redirects = 0
                    while (conn.responseCode in 301..308 && redirects++ < 5) {
                        val next = conn.getHeaderField("Location") ?: break
                        conn.disconnect()
                        conn = URL(URL("$BASE/${p.name}"), next).openConnection() as HttpURLConnection
                        conn.connectTimeout = 15000; conn.readTimeout = 30000
                    }
                    if (conn.responseCode != 200) throw IllegalStateException("Download fehlgeschlagen (HTTP ${conn.responseCode})")
                    conn.inputStream.use { input ->
                        tmp.outputStream().use { out ->
                            val buf = ByteArray(128 * 1024)
                            while (true) {
                                val n = input.read(buf)
                                if (n < 0) break
                                out.write(buf, 0, n); digest.update(buf, 0, n); done += n
                                state = "downloading:${(done * 100 / total).coerceAtMost(99)}"
                            }
                        }
                    }
                    val sha = digest.digest().joinToString("") { "%02x".format(it) }
                    if (sha != p.sha256 || tmp.length() != p.size) { tmp.delete(); throw IllegalStateException("Prüfsumme stimmt nicht – bitte erneut versuchen.") }
                    val target = File(dir, p.name)
                    target.delete()
                    if (!tmp.renameTo(target)) throw IllegalStateException("Speichern fehlgeschlagen")
                }
                marker.writeText("ok")
                state = "ready"
            } catch (e: Exception) {
                state = "error:${e.message ?: e.javaClass.simpleName}"
            } finally {
                running = false
            }
        }.start()
    }

    fun delete() {
        if (running) return
        dir.deleteRecursively()
        state = "none"
    }

    private companion object {
        const val BASE = "https://github.com/nmrugg/stockfish.js/releases/download/v19.0.1"
        val PARTS = listOf(
            Part("stockfish-19.js", 33326, "623ee70a10d6dc202375127b49e2e1822635f9ab07693ae7be28e50a787f6218"),
            Part("stockfish-19.wasm", 99076105, "a599d78d72e0722d8895be84aca8b492d12e8bba3cdfcbcbc4a64017888c6667"),
        )
    }
}
