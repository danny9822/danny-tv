package hr.dannytv.power

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.widget.Toast

/** Javi se u vrijeme podsjetnika i kad je na TV-u otvorena druga aplikacija. TV u mirovanju ne pali. */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val prefs = Launcher.prefs(context)
    val open = prefs.getBoolean("alarmOpen", false)
    val text = prefs.getString("alarmText", "") ?: ""
    prefs.edit().remove("alarmAt").apply()
    if (context.getSystemService(PowerManager::class.java)?.isInteractive != true) return
    if (TvPowerModule.foreground) return // aplikacija je na ekranu i sama pokaže podsjetnik
    if (open && Settings.canDrawOverlays(context)) {
      Launcher.openApp(context)
    } else if (text.isNotEmpty()) {
      Toast.makeText(context.applicationContext, "Danny TV: $text", Toast.LENGTH_LONG).show()
    }
  }
}

internal object Alarm {
  fun set(context: Context, at: Long, open: Boolean, text: String) {
    Launcher.prefs(context).edit().putLong("alarmAt", at).putBoolean("alarmOpen", open).putString("alarmText", text).apply()
    arm(context)
  }

  /** Nakon restarta TV-a Android zaboravi alarme, pa ih BootReceiver ponovno postavi */
  fun arm(context: Context) {
    val manager = context.getSystemService(AlarmManager::class.java) ?: return
    val pending = PendingIntent.getBroadcast(
      context, 1, Intent(context, AlarmReceiver::class.java),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    )
    val at = Launcher.prefs(context).getLong("alarmAt", 0)
    if (at <= System.currentTimeMillis()) {
      manager.cancel(pending)
      return
    }
    try {
      if (Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms()) {
        manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
      } else {
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
      }
    } catch (e: SecurityException) {
      manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
    }
  }
}
