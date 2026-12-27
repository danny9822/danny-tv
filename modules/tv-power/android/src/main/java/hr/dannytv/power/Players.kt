package hr.dannytv.power

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.util.Base64
import android.util.Log
import java.io.ByteArrayOutputStream

/** Ostali video playeri na TV-u */
internal object Players {
  private fun view(url: String) = Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse(url), "video/*")

  fun list(context: Context): List<Map<String, String>> {
    val pm = context.packageManager
    // neki se prijave samo za http, neki samo za određenu vrstu videa
    val found = listOf("http://tv/a.mp4", "https://tv/a.mkv").flatMap { pm.queryIntentActivities(view(it), 0) } +
      pm.queryIntentActivities(Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse("http://tv/a.ts"), "video/mp2t"), 0)
    return found
      .filter { it.activityInfo.exported && it.activityInfo.packageName != context.packageName }
      .distinctBy { it.activityInfo.packageName }
      .map {
        val label = pm.getApplicationLabel(it.activityInfo.applicationInfo).toString()
        val icon = try {
          val d = pm.getApplicationIcon(it.activityInfo.applicationInfo)
          val b = Bitmap.createBitmap(84, 84, Bitmap.Config.ARGB_8888)
          d.setBounds(0, 0, 84, 84)
          d.draw(Canvas(b))
          val out = ByteArrayOutputStream()
          b.compress(Bitmap.CompressFormat.PNG, 100, out)
          "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        } catch (e: Exception) {
          ""
        }
        mapOf("id" to ComponentName(it.activityInfo.packageName, it.activityInfo.name).flattenToString(), "label" to label, "icon" to icon)
      }
      .sortedBy { it["label"]?.lowercase() }
  }

  fun open(activity: Activity?, id: String, url: String, title: String, headers: Map<String, String>, position: Long): Boolean {
    if (activity == null) return false
    val component = ComponentName.unflattenFromString(id) ?: return false
    val intent = view(url).setComponent(component)
      .putExtra("title", title)
      .putExtra("headers", headers.flatMap { listOf(it.key, it.value) }.toTypedArray())
    headers.entries.firstOrNull { it.key.equals("User-Agent", true) }?.let { intent.putExtra("User-Agent", it.value) }
    if (position > 0) {
      // VLC čeka long, a MX Player, Just Player i slični int
      if (component.packageName.contains("videolan")) intent.putExtra("position", position) else intent.putExtra("position", position.toInt())
      intent.putExtra("from_start", false)
    }
    return try {
      activity.startActivity(intent)
      true
    } catch (e: Exception) {
      Log.w("TvPower", "Player se nije otvorio", e)
      false
    }
  }
}
