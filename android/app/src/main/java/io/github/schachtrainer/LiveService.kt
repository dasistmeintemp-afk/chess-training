package io.github.schachtrainer

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Dauerverbindung für Sofort-Meldungen während Online-Partien: Solange die App im Hintergrund ist und
 * mindestens eine Online-Partie läuft, wartet dieser Vordergrunddienst beim eigenen Server auf neue Meldungen
 * (Long-Polling, je bis 25 s). Ein Zug des Gegners erscheint so in Sekunden statt erst nach bis zu
 * 15 Minuten. Android verlangt dafür eine dauerhafte Anzeige („wartet auf Züge“). Ohne aktive Partie oder
 * beim Öffnen der App beendet sich der Dienst.
 */
class LiveService : Service() {
    @Volatile private var running = false
    private var worker: Thread? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) { stopEverything(); return START_NOT_STICKY }
        val n = ongoing("Verbinde mit deinem Server …")
        try {
            if (Build.VERSION.SDK_INT >= 34) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING)
            else startForeground(ID, n)
        } catch (_: Exception) { stopSelf(); return START_NOT_STICKY } // Android erlaubt den Start gerade nicht
        if (!running) {
            running = true
            worker = Thread({ loop() }, "coachess-live").also { it.start() }
        }
        return START_NOT_STICKY
    }

    private fun loop() {
        var failures = 0
        while (running) {
            val active = try { Notifier.poll(applicationContext, 25) } catch (_: Exception) { -1 }
            if (!running) break
            when {
                active == 0 -> break // keine aktive Partie (oder Benachrichtigungen aus): Dienst beenden
                active < 0 -> { // Server nicht erreichbar: kurz warten, dann wieder versuchen
                    failures++
                    update(if (failures >= 3) "Server gerade nicht erreichbar – versuche es weiter …" else "Verbinde mit deinem Server …")
                    try { Thread.sleep(minOf(60000L, 5000L * failures)) } catch (_: InterruptedException) { break }
                }
                else -> { failures = 0; update("Wartet auf Züge in $active Online-Partie${if (active > 1) "n" else ""}") }
            }
        }
        running = false
        stopForegroundCompat()
        stopSelf()
    }

    private fun stopEverything() { running = false; worker?.interrupt(); stopForegroundCompat(); stopSelf() }

    @Suppress("DEPRECATION")
    private fun stopForegroundCompat() { if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE) else stopForeground(true) }

    override fun onDestroy() { running = false; worker?.interrupt(); stopForegroundCompat(); super.onDestroy() }

    private var lastText = ""
    private fun update(text: String) {
        if (text == lastText) return
        lastText = text
        getSystemService(NotificationManager::class.java).notify(ID, ongoing(text))
    }

    private fun ongoing(text: String): Notification {
        if (Build.VERSION.SDK_INT >= 26) {
            getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(CHANNEL, "Dauerverbindung (Online-Partien)", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "Zeigt an, dass CoaChess während einer Online-Partie auf Züge wartet"
                    setShowBadge(false)
                })
        }
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(Notifier.EXTRA_URL, "#/online"), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        @Suppress("DEPRECATION")
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL) else Notification.Builder(this).setPriority(Notification.PRIORITY_LOW)
        return b.setSmallIcon(R.drawable.ic_stat_pawn)
            .setContentTitle("CoaChess")
            .setContentText(text)
            .setContentIntent(open)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build()
    }

    companion object {
        private const val ID = 7301
        private const val CHANNEL = "coachess-live"
        private const val ACTION_STOP = "stop"

        /** App geht in den Hintergrund: starten, wenn eingeschaltet (beendet sich selbst ohne aktive Partie) */
        fun start(ctx: Context) {
            if (!Notifier.liveOn(ctx)) return
            val i = Intent(ctx, LiveService::class.java)
            try { if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i) } catch (_: Exception) { /* Android lässt es gerade nicht zu */ }
        }

        /** App ist wieder vorne: die Web-App zeigt alles selbst */
        fun stop(ctx: Context) {
            try { ctx.stopService(Intent(ctx, LiveService::class.java)) } catch (_: Exception) { /* läuft nicht */ }
        }
    }
}
