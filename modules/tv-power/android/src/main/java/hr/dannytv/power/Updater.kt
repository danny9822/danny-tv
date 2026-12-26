package hr.dannytv.power

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/** Skine novi APK i preda ga Androidu, koji ga instalira preko stare verzije uz potvrdu korisnika. */
internal object Updater {
  @Volatile var state = "idle" // idle, download, confirm, error
  @Volatile var progress = 0.0
  @Volatile var error = ""

  fun fail(message: String) {
    error = message
    state = "error"
  }

  fun start(context: Context, address: String) {
    if (state == "download") return
    state = "download"
    progress = 0.0
    error = ""
    val app = context.applicationContext
    Thread {
      try {
        val file = File(app.cacheDir, "update.apk")
        download(address, file)
        install(app, file)
      } catch (e: Exception) {
        Log.w("TvPower", "Ažuriranje nije uspjelo", e)
        fail("Preuzimanje nije uspjelo. Provjeri internet i slobodno mjesto.")
      }
    }.start()
  }

  private fun download(address: String, file: File) {
    var url = URL(address)
    for (i in 0 until 8) {
      require(url.protocol == "https")
      val c = url.openConnection() as HttpURLConnection
      c.connectTimeout = 15000
      c.readTimeout = 30000
      c.instanceFollowRedirects = false
      try {
        val code = c.responseCode
        if (code in 300..399) {
          url = URL(url, c.getHeaderField("Location"))
          continue
        }
        if (code != 200) throw IllegalStateException("HTTP $code")
        val total = c.contentLength.toLong()
        c.inputStream.use { input ->
          file.outputStream().use { output ->
            val buf = ByteArray(64 * 1024)
            var done = 0L
            while (true) {
              val n = input.read(buf)
              if (n < 0) break
              output.write(buf, 0, n)
              done += n
              if (total > 0) progress = done.toDouble() / total
            }
            check(total <= 0 || done == total)
          }
        }
        return
      } finally {
        c.disconnect()
      }
    }
    throw IllegalStateException("Previše preusmjeravanja")
  }

  private fun install(context: Context, file: File) {
    val installer = context.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setAppPackageName(context.packageName)
    val id = installer.createSession(params)
    installer.openSession(id).use { session ->
      session.openWrite("base.apk", 0, file.length()).use { out ->
        file.inputStream().use { it.copyTo(out) }
        session.fsync(out)
      }
      val flags = PendingIntent.FLAG_UPDATE_CURRENT or
        (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
      val intent = Intent(context, UpdateReceiver::class.java)
      session.commit(PendingIntent.getBroadcast(context, id, intent, flags).intentSender)
    }
    file.delete()
    state = "confirm"
  }
}

class UpdateReceiver : BroadcastReceiver() {
  @Suppress("DEPRECATION")
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
        try {
          context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (e: Exception) {
          Updater.fail("TV nije otvorio potvrdu instalacije.")
        }
      }
      PackageInstaller.STATUS_SUCCESS -> Updater.state = "idle"
      PackageInstaller.STATUS_FAILURE_ABORTED -> Updater.fail("Instalacija je otkazana.")
      PackageInstaller.STATUS_FAILURE_STORAGE -> Updater.fail("Nema dovoljno mjesta na TV-u.")
      PackageInstaller.STATUS_FAILURE_CONFLICT, PackageInstaller.STATUS_FAILURE_INCOMPATIBLE ->
        Updater.fail("Nova verzija se ne može instalirati preko ove.")
      else -> Updater.fail("Instalacija nije uspjela.")
    }
  }
}
