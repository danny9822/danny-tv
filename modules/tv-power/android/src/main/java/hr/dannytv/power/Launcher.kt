package hr.dannytv.power

import android.content.Context
import android.content.Intent
import android.util.Log

internal object Launcher {
  private const val PREFS = "tv_power"

  fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun openApp(context: Context) {
    val pm = context.packageManager
    val intent = pm.getLeanbackLaunchIntentForPackage(context.packageName)
      ?: pm.getLaunchIntentForPackage(context.packageName)
      ?: return
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
    try {
      context.startActivity(intent)
    } catch (e: Exception) {
      Log.w("TvPower", "Otvaranje nije uspjelo", e)
    }
  }

  fun startWakeService(context: Context) {
    try {
      context.startForegroundService(Intent(context, WakeService::class.java))
    } catch (e: Exception) {
      Log.w("TvPower", "Servis se nije pokrenuo", e)
    }
  }
}
