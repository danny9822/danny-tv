package hr.dannytv.power

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.TrafficStats
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.io.File
import java.lang.ref.WeakReference

class TvPowerModule : Module() {
  private var remote: RemoteServer? = null
  private var shift: Timeshift? = null

  companion object {
    @Volatile var foreground = false
    private var instance: WeakReference<TvPowerModule>? = null

    fun emitRadio(data: Map<String, Any?>) {
      instance?.get()?.sendEvent("radio", data)
    }

    fun emitLongBack(): Boolean {
      val module = instance?.get() ?: return false
      module.sendEvent("longBack")
      return true
    }
  }

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val dpm: DevicePolicyManager?
    get() = context.getSystemService(DevicePolicyManager::class.java)
  private val admin: ComponentName
    get() = ComponentName(context, SleepAdmin::class.java)

  private fun shiftDir() = File(context.getExternalFilesDir(null) ?: context.filesDir, "pauza")

  /** Najbliži način rada ekrana u kojem je osvježavanje višekratnik broja sličica, uz istu rezoluciju */
  private fun pickMode(fps: Double): android.view.Display.Mode? {
    val display = appContext.currentActivity?.windowManager?.defaultDisplay ?: return null
    val now = display.mode
    fun fits(rate: Float): Boolean {
      val k = Math.round(rate / fps)
      return k >= 1 && Math.abs(rate - k * fps) < 0.15 * k
    }
    if (fits(now.refreshRate)) return now
    return display.supportedModes
      .filter { it.physicalWidth == now.physicalWidth && it.physicalHeight == now.physicalHeight && fits(it.refreshRate) }
      .minByOrNull { if (it.refreshRate >= 47) it.refreshRate else 1000 - it.refreshRate }
  }

  private fun setMode(id: Int) {
    val activity = appContext.currentActivity ?: return
    activity.runOnUiThread {
      val a = activity.window.attributes
      if (a.preferredDisplayModeId != id) {
        a.preferredDisplayModeId = id
        activity.window.attributes = a
      }
    }
  }

  private fun open(intent: Intent): Boolean = try {
    val activity = appContext.currentActivity
    if (activity != null) {
      activity.startActivity(intent)
    } else {
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
    true
  } catch (e: Exception) {
    false
  }

  override fun definition() = ModuleDefinition {
    Name("TvPower")

    Events("longBack", "radio")

    OnCreate {
      instance = WeakReference(this@TvPowerModule)
      foreground = true
    }

    OnActivityEntersForeground { foreground = true }
    OnActivityEntersBackground { foreground = false }

    Function("status") {
      mapOf(
        "overlay" to Settings.canDrawOverlays(context),
        "adminSupported" to context.packageManager.hasSystemFeature(PackageManager.FEATURE_DEVICE_ADMIN),
        "admin" to (dpm?.isAdminActive(admin) == true)
      )
    }

    Function("setAutoStart") { boot: Boolean, wake: Boolean ->
      Launcher.prefs(context).edit().putBoolean("boot", boot).putBoolean("wake", wake).apply()
      if (wake) {
        Launcher.startWakeService(context)
      } else {
        context.stopService(Intent(context, WakeService::class.java))
      }
      Unit
    }

    Function("openOverlaySettings") {
      open(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + context.packageName))) ||
        open(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION)) ||
        open(Intent(Settings.ACTION_SETTINGS))
    }

    Function("requestAdmin") {
      open(
        Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
          .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, admin)
          .putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, "Služi samo da sleep timer može ugasiti TV.")
      )
    }

    Function("removeAdmin") {
      dpm?.removeActiveAdmin(admin)
      Unit
    }

    Function("startRecording") { id: String, url: String, headers: Map<String, String>, meta: String, endAt: Double ->
      RecordService.info(context, id).writeText(meta)
      val extras = Bundle()
      headers.forEach { (k, v) -> extras.putString(k, v) }
      context.startForegroundService(
        Intent(context, RecordService::class.java)
          .putExtra("id", id)
          .putExtra("url", url)
          .putExtra("headers", extras)
          .putExtra("endAt", endAt.toLong())
      )
      Unit
    }

    Function("stopRecording") { id: String ->
      RecordService.active[id]?.stop()
      Unit
    }

    Function("deleteRecording") { id: String ->
      RecordService.active[id]?.stop()
      RecordService.info(context, id).delete()
      RecordService.video(context, id).delete()
      Unit
    }

    Function("recordings") {
      val dir = RecordService.dir(context)
      val list = (dir.listFiles { f -> f.name.endsWith(".json") } ?: emptyArray()).mapNotNull { f ->
        try {
          val id = f.nameWithoutExtension
          val video = RecordService.video(context, id)
          JSONObject(f.readText())
            .put("id", id)
            .put("uri", Uri.fromFile(video).toString())
            .put("size", video.length())
            .put("active", RecordService.active.containsKey(id))
            .toString()
        } catch (e: Exception) {
          null
        }
      }
      mapOf("free" to dir.usableSpace.toDouble(), "items" to list)
    }

    // Pogled zna ostati označen kao odabran i kad je stvarni fokus drugdje (sloj iznad bio je blokiran), pa Android
    // novi zahtjev preskoči. Tada samo ponovno prijavimo fokus roditeljima, što ga skine s pogrešnog mjesta.
    AsyncFunction("focusTag") { tag: Int ->
      val activity = appContext.currentActivity
      val v = activity?.findViewById<android.view.View>(tag)
      // fokus odlazi s polja za unos: tipkovnica se ne zatvori sama
      if (activity != null && v != null && v !is android.widget.EditText && activity.currentFocus is android.widget.EditText) {
        (activity.getSystemService(Context.INPUT_METHOD_SERVICE) as? android.view.inputmethod.InputMethodManager)?.hideSoftInputFromWindow(v.windowToken, 0)
      }
      if (activity == null || v == null) "nema"
      else if (activity.currentFocus === v) "tu"
      else if (v.isFocused) { v.parent?.requestChildFocus(v, v); if (activity.currentFocus === v) "popravljen" else "blokiran" }
      else if (v.requestFocus() && activity.currentFocus === v) "da" else "ne"
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    Function("players") { Players.list(context) }

    Function("openPlayer") { id: String, url: String, title: String, headers: Map<String, String>, position: Double ->
      Players.open(appContext.currentActivity, id, url, title, headers, position.toLong())
    }

    Function("setAlarm") { at: Double, open: Boolean, text: String ->
      Alarm.set(context, at.toLong(), open, text)
    }

    /** ms; pozitivno znači kasniji zvuk. Čitaju je oba playera. */
    Function("setAudioDelay") { ms: Int ->
      System.setProperty("dannytv.audioDelay", ms.toString())
      Unit
    }

    /** Vraća osvježavanje na koje se TV prebacuje ili 0 ako takvog nema */
    Function("matchRate") { fps: Double ->
      val mode = pickMode(fps)
      if (mode != null) setMode(mode.modeId)
      (mode?.refreshRate ?: 0f).toDouble()
    }

    Function("resetRate") { setMode(0) }

    Function("screenRate") { (appContext.currentActivity?.windowManager?.defaultDisplay?.refreshRate ?: 0f).toDouble() }

    Function("rxBytes") { TrafficStats.getUidRxBytes(android.os.Process.myUid()).toDouble() }

    Function("startShift") { url: String, headers: Map<String, String> ->
      shift?.stop()
      val s = Timeshift(url, headers, shiftDir())
      shift = s
      s.url()
    }

    Function("shiftState") { mapOf("size" to (shift?.size() ?: 0L).toDouble(), "error" to (shift?.error() ?: "")) }

    Function("stopShift") {
      shift?.stop()
      shift = null
      Unit
    }

    Function("radioPlay") { id: String, name: String, urls: List<String>, hls: Boolean, country: String ->
      RadioService.play(context, RadioService.Spec(id, name, urls, hls, country))
    }

    Function("radioPause") { pause: Boolean -> RadioService.pause(pause) }

    Function("radioStop") { RadioService.stop() }

    Function("radioSleep") { at: Double -> RadioService.sleepAt(at.toLong()) }

    Function("dim") { on: Boolean ->
      val activity = appContext.currentActivity
      activity?.runOnUiThread {
        val a = activity.window.attributes
        a.screenBrightness = if (on) 0f else -1f
        activity.window.attributes = a
      }
      Unit
    }

    Function("version") {
      context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: ""
    }

    Function("canInstall") { context.packageManager.canRequestPackageInstalls() }

    Function("openInstallSettings") {
      open(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.packageName))) ||
        open(Intent(Settings.ACTION_SECURITY_SETTINGS)) ||
        open(Intent(Settings.ACTION_SETTINGS))
    }

    Function("startUpdate") { url: String ->
      Updater.start(context, url)
      Unit
    }

    Function("updateState") {
      mapOf("state" to Updater.state, "progress" to Updater.progress, "error" to Updater.error)
    }

    Function("startRemote") { key: String, page: String ->
      remote?.stop()
      val server = RemoteServer(8089, key, page)
      remote = server
      mapOf("port" to server.port(), "addresses" to RemoteServer.addresses())
    }

    Function("takeRemote") { remote?.take() ?: emptyList<String>() }

    Function("replyRemote") { id: String, json: String ->
      remote?.reply(id, json)
      Unit
    }

    Function("stopRemote") {
      remote?.stop()
      remote = null
      Unit
    }

    OnDestroy {
      foreground = false
      remote?.stop()
      shift?.stop()
    }

    /** true ako je TV poslan u mirovanje; inače aplikacija samo ode u pozadinu */
    Function("sleepNow") {
      val ok = try {
        if (dpm?.isAdminActive(admin) == true) {
          dpm?.lockNow()
          true
        } else {
          false
        }
      } catch (e: SecurityException) {
        false
      }
      if (!ok) appContext.currentActivity?.moveTaskToBack(true)
      ok
    }
  }
}
