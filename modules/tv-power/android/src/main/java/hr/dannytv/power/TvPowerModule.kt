package hr.dannytv.power

import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject
import java.lang.ref.WeakReference

class TvPowerModule : Module() {
  private var remote: RemoteServer? = null

  companion object {
    private var instance: WeakReference<TvPowerModule>? = null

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

    Events("longBack")

    OnCreate {
      instance = WeakReference(this@TvPowerModule)
    }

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
      remote?.stop()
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
