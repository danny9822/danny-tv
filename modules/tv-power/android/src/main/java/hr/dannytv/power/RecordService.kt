package hr.dannytv.power

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ConcurrentHashMap

/** Snima u pozadini, pa se za to vrijeme može gledati drugi kanal ili izaći iz aplikacije. */
class RecordService : Service() {
  companion object {
    val active = ConcurrentHashMap<String, StreamRecorder>()

    fun dir(context: Context): File =
      File(context.getExternalFilesDir(null) ?: context.filesDir, "snimke").apply { mkdirs() }

    fun info(context: Context, id: String) = File(dir(context), "$id.json")
    fun video(context: Context, id: String) = File(dir(context), "$id.ts")
  }

  private val main = Handler(Looper.getMainLooper())
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onCreate() {
    super.onCreate()
    val channel = NotificationChannel("record", "Snimanje", NotificationManager.IMPORTANCE_LOW)
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    val notification = Notification.Builder(this, "record")
      .setSmallIcon(android.R.drawable.presence_video_online)
      .setContentTitle("Danny TV snima")
      .setOngoing(true)
      .build()
    if (Build.VERSION.SDK_INT >= 34) {
      startForeground(2, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(2, notification)
    }
    wakeLock = getSystemService(PowerManager::class.java)
      .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dannytv:record")
      .apply { acquire(12 * 60 * 60 * 1000L) }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val id = intent?.getStringExtra("id")
    val url = intent?.getStringExtra("url")
    if (id == null || url == null) {
      stopIfIdle()
      return START_NOT_STICKY
    }
    val headers = HashMap<String, String>()
    intent.getBundleExtra("headers")?.let { b -> b.keySet().forEach { k -> b.getString(k)?.let { headers[k] = it } } }
    val recorder = StreamRecorder(url, headers, video(this, id), intent.getLongExtra("endAt", 0))
    active[id] = recorder
    Thread {
      val error = try {
        recorder.run()
      } catch (e: Exception) {
        "Snimanje je prekinuto"
      }
      try {
        val file = info(this, id)
        val json = JSONObject(file.readText()).put("stop", System.currentTimeMillis())
        if (error != null) json.put("error", error)
        file.writeText(json.toString())
      } catch (e: Exception) {
        // snimka je u međuvremenu obrisana
      }
      active.remove(id)
      main.post { stopIfIdle() }
    }.start()
    return START_NOT_STICKY
  }

  private fun stopIfIdle() {
    if (active.isEmpty()) stopSelf()
  }

  override fun onDestroy() {
    active.values.forEach { it.stop() }
    wakeLock?.let { if (it.isHeld) it.release() }
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
