package com.ngomten.app.notify

import android.Manifest
import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.ngomten.app.MainActivity
import com.ngomten.app.NgomtenApp
import com.ngomten.app.R
import com.ngomten.app.data.ApiError
import com.ngomten.app.data.apiCall
import kotlinx.coroutines.delay
import java.util.concurrent.TimeUnit

/**
 * "Render selesai / gagal" on the phone without a push service:
 * - [RenderWatchWorker] follows a render this app started and tells the moment it ends;
 * - [RenderCheckWorker] looks every 15 minutes (Android's shortest period) for renders finished
 *   elsewhere (web, other devices) that are not downloaded yet.
 * When FCM is added, the server's push replaces the periodic check.
 */
object RenderAlerts {
    const val CHANNEL = "renders"
    private const val PREFS = "render_alerts"
    private const val PERIODIC = "render-check"

    fun createChannel(context: Context) {
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(
            NotificationChannel(CHANNEL, "Render", NotificationManager.IMPORTANCE_DEFAULT).apply { description = "Render selesai atau gagal" },
        )
    }

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Lainnya → Notifikasi render (on unless turned off). */
    fun enabled(context: Context): Boolean = prefs(context).getBoolean("enabled", true)

    fun setEnabled(context: Context, on: Boolean) {
        prefs(context).edit().putBoolean("enabled", on).apply()
        if (on) startChecks(context) else stopChecks(context)
    }

    /** Signed in: the 15-minute check runs (kept across restarts by WorkManager). */
    fun startChecks(context: Context) {
        if (!enabled(context)) return
        val request = PeriodicWorkRequestBuilder<RenderCheckWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    /** Signed out or turned off. Forgets what was already told, so a new account starts fresh. */
    fun stopChecks(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC)
        prefs(context).edit().remove("seen").apply()
    }

    /** After "Render" in the app: follow that render until it ends. */
    fun watch(context: Context, contentId: String, outputId: String, title: String) {
        if (!enabled(context)) return
        val request = OneTimeWorkRequestBuilder<RenderWatchWorker>()
            .setInputData(workDataOf(RenderWatchWorker.CONTENT to contentId, RenderWatchWorker.OUTPUT to outputId, RenderWatchWorker.TITLE to title))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork("watch-$outputId", ExistingWorkPolicy.REPLACE, request)
    }

    /** Contents already told about (so the periodic check does not repeat the watcher). */
    fun seen(context: Context): Set<String> = prefs(context).getStringSet("seen", null) ?: emptySet()

    fun markSeen(context: Context, ids: Collection<String>) {
        // The newest few hundred are enough: older ones are no longer "today".
        val all = (seen(context) + ids).toList().takeLast(400).toSet()
        prefs(context).edit().putStringSet("seen", all).putBoolean("seeded", true).apply()
    }

    fun seeded(context: Context) = prefs(context).getBoolean("seeded", false)

    @SuppressLint("MissingPermission")
    fun notify(context: Context, id: Int, title: String, text: String, open: Intent) {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val pending = PendingIntent.getActivity(context, id, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_render)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(pending)
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(context).notify(id, notification)
    }

    fun openContent(context: Context, contentId: String): Intent =
        Intent(context, MainActivity::class.java).putExtra(MainActivity.EXTRA_OPEN_CONTENT, contentId).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)

    fun openNotDownloaded(context: Context): Intent =
        Intent(context, MainActivity::class.java).putExtra(MainActivity.EXTRA_OPEN_NOT_DOWNLOADED, true).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
}

/** Follows one render (GET /api/content/:id every few seconds) and tells when it is done or failed. */
class RenderWatchWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val contentId = inputData.getString(CONTENT) ?: return Result.failure()
        val outputId = inputData.getString(OUTPUT) ?: return Result.failure()
        val title = inputData.getString(TITLE).orEmpty().ifBlank { "Ngomten" }
        val session = (applicationContext as NgomtenApp).session
        val started = System.currentTimeMillis()
        // A worker may run about ten minutes: after eight, hand over to a new one.
        while (System.currentTimeMillis() - started < 8 * 60_000) {
            delay(8_000)
            val result = apiCall { session.api().content(contentId) }
            val error = result.exceptionOrNull()
            if (error is ApiError.Unauthorized) return Result.success()
            val output = result.getOrNull()?.outputs?.firstOrNull { it.id == outputId } ?: continue
            when (output.status) {
                "rendered" -> {
                    RenderAlerts.markSeen(applicationContext, listOf(contentId))
                    RenderAlerts.notify(applicationContext, outputId.hashCode(), "Render selesai", title, RenderAlerts.openContent(applicationContext, contentId))
                    return Result.success()
                }
                "failed" -> {
                    RenderAlerts.notify(applicationContext, outputId.hashCode(), "Render gagal", title, RenderAlerts.openContent(applicationContext, contentId))
                    return Result.success()
                }
                "rendering", "queued" -> Unit
                // Cancelled (back to ready) or edited meanwhile: nothing to tell.
                else -> return Result.success()
            }
        }
        RenderAlerts.watch(applicationContext, contentId, outputId, title)
        return Result.success()
    }

    companion object {
        const val CONTENT = "contentId"
        const val OUTPUT = "outputId"
        const val TITLE = "title"
    }
}

/**
 * Every 15 minutes: renders finished today and not downloaded yet that this phone has not told
 * about (?date=today&dateBy=rendered&downloaded=ready). The first run only remembers what is there.
 */
class RenderCheckWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val context = applicationContext
        if (!RenderAlerts.enabled(context)) return Result.success()
        val session = (context as NgomtenApp).session
        val answer = apiCall { session.api().contents(limit = 30, downloaded = "ready", date = "today", dateBy = "rendered") }
        if (answer.exceptionOrNull() is ApiError.Unauthorized) return Result.success()
        val contents = answer.getOrNull()?.contents ?: return Result.retry()
        val seen = RenderAlerts.seen(context)
        val fresh = contents.filter { it.id !in seen }
        if (RenderAlerts.seeded(context) && fresh.isNotEmpty()) {
            if (fresh.size == 1) {
                RenderAlerts.notify(context, NOTIFICATION_ID, "Render selesai", fresh[0].name, RenderAlerts.openContent(context, fresh[0].id))
            } else {
                RenderAlerts.notify(context, NOTIFICATION_ID, "${fresh.size} render selesai", fresh.take(3).joinToString(" · ") { it.name }, RenderAlerts.openNotDownloaded(context))
            }
        }
        RenderAlerts.markSeen(context, contents.map { it.id })
        return Result.success()
    }

    companion object {
        private const val NOTIFICATION_ID = 7301
    }
}
