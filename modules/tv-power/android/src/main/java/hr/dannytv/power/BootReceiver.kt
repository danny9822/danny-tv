package hr.dannytv.power

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val prefs = Launcher.prefs(context)
    Alarm.arm(context)
    if (prefs.getBoolean("wake", false)) Launcher.startWakeService(context)
    // Nakon nadogradnje aplikacije samo vraćamo servis, ne otvaramo je sami.
    if (intent.action != Intent.ACTION_MY_PACKAGE_REPLACED && prefs.getBoolean("boot", false)) {
      Launcher.openApp(context)
    }
  }
}
