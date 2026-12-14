package com.ngomten.app.download

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.workDataOf
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

/** A gallery save as the screens show it. */
sealed interface SaveState {
    data class Running(val percent: Int?) : SaveState
    data object Done : SaveState
    data class Failed(val message: String) : SaveState
}

/** Saving renders to the gallery in the background (WorkManager: it goes on when the screen closes). */
object Downloads {
    const val CHANNEL = "downloads"
    private const val TAG = "ngomten-download"
    private fun outputTag(outputId: String) = "output:$outputId"

    fun createChannel(context: Context) {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Unduhan", NotificationManager.IMPORTANCE_LOW).apply {
            description = "Menyimpan hasil render ke galeri"
        })
    }

    fun save(context: Context, outputId: String, title: String) {
        val request = OneTimeWorkRequestBuilder<DownloadWorker>()
            .setInputData(workDataOf(DownloadWorker.OUTPUT_ID to outputId, DownloadWorker.TITLE to title))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .addTag(TAG)
            .addTag(outputTag(outputId))
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork("download-$outputId", ExistingWorkPolicy.KEEP, request)
    }

    /** A file the in-app editor downloads (its own link on this server), saved to the gallery. */
    fun saveUrl(context: Context, url: String, title: String) {
        val request = OneTimeWorkRequestBuilder<DownloadWorker>()
            .setInputData(workDataOf(DownloadWorker.URL to url, DownloadWorker.TITLE to title))
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .addTag(TAG)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork("download-url-${url.hashCode()}", ExistingWorkPolicy.KEEP, request)
    }

    /** The latest save of each output (by output id), while the app runs. */
    fun states(context: Context): Flow<Map<String, SaveState>> =
        WorkManager.getInstance(context).getWorkInfosByTagFlow(TAG).map { infos ->
            infos.sortedBy { it.state == WorkInfo.State.RUNNING || it.state == WorkInfo.State.ENQUEUED }
                .mapNotNull { info ->
                    val outputId = info.tags.firstOrNull { it.startsWith("output:") }?.removePrefix("output:") ?: return@mapNotNull null
                    val state = when (info.state) {
                        WorkInfo.State.ENQUEUED, WorkInfo.State.BLOCKED -> SaveState.Running(null)
                        WorkInfo.State.RUNNING -> SaveState.Running(info.progress.getInt(DownloadWorker.PERCENT, -1).takeIf { it >= 0 })
                        WorkInfo.State.SUCCEEDED -> SaveState.Done
                        WorkInfo.State.FAILED -> SaveState.Failed(info.outputData.getString(DownloadWorker.ERROR) ?: "Gagal menyimpan.")
                        WorkInfo.State.CANCELLED -> null
                    } ?: return@mapNotNull null
                    outputId to state
                }
                .toMap()
        }
}
