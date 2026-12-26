package hr.dannytv.power

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper

/** Čeka da se ekran upali. Android taj događaj šalje samo aplikaciji koja već radi. */
class WakeService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var wasOff = false

  private val receiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      when (intent.action) {
        Intent.ACTION_SCREEN_OFF -> {
          wasOff = true
          handler.removeCallbacksAndMessages(null)
        }
        Intent.ACTION_SCREEN_ON -> if (wasOff) {
          wasOff = false
          // Google TV pri buđenju prvo otvori svoj početni ekran, pa ga pričekamo.
          handler.postDelayed({ Launcher.openApp(applicationContext) }, 1200)
        }
      }
    }
  }

  override fun onCreate() {
    super.onCreate()
    val channel = NotificationChannel("wake", "Otvaranje pri paljenju TV-a", NotificationManager.IMPORTANCE_MIN)
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    val notification = Notification.Builder(this, "wake")
      .setSmallIcon(android.R.drawable.ic_media_play)
      .setContentTitle("Danny TV se otvara pri paljenju TV-a")
      .build()
    if (Build.VERSION.SDK_INT >= 34) {
      startForeground(1, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(1, notification)
    }
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_SCREEN_OFF)
      addAction(Intent.ACTION_SCREEN_ON)
    }
    registerReceiver(receiver, filter)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int) = START_STICKY

  override fun onDestroy() {
    handler.removeCallbacksAndMessages(null)
    unregisterReceiver(receiver)
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
