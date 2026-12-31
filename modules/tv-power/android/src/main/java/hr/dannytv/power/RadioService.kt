package hr.dannytv.power

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.admin.DevicePolicyManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.media.MediaMetadata as SystemMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Metadata
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.extractor.metadata.icy.IcyInfo
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.nio.charset.Charset

/** Radio u pozadini: svira i kad je otvorena druga aplikacija ili je slika ugašena. */
@OptIn(UnstableApi::class)
class RadioService : Service() {
  class Spec(val id: String, val name: String, val urls: List<String>, val hls: Boolean, val country: String)

  companion object {
    private val main = Handler(Looper.getMainLooper())
    private var instance: RadioService? = null // samo na glavnoj niti
    private var spec: Spec? = null
    private var sleep = 0L
    private val CENTRAL = setOf("HR", "BA", "RS", "SI", "ME", "HU", "PL", "CZ", "SK", "RO", "AL")

    fun play(context: Context, s: Spec) {
      val app = context.applicationContext
      main.post {
        spec = s
        val running = instance
        if (running != null) {
          running.open(s)
        } else {
          try {
            app.startForegroundService(Intent(app, RadioService::class.java))
          } catch (e: Exception) {
            spec = null
            TvPowerModule.emitRadio(mapOf("id" to s.id, "state" to "error", "error" to "TV nije dopustio pokretanje radija."))
          }
        }
      }
    }

    fun pause(on: Boolean) {
      main.post { instance?.let { if (on) it.hold() else it.resume() } }
    }

    fun stop() {
      main.post {
        spec = null
        val old = instance
        instance = null // nova stanica nakon ovoga pokreće novi servis
        old?.stopSelf()
      }
    }

    fun sleepAt(at: Long) {
      main.post {
        sleep = at
        instance?.armSleep()
      }
    }
  }

  private lateinit var player: ExoPlayer
  private lateinit var session: MediaSession
  private var state = "load"
  private var title = ""
  private var error = ""
  private var tries = 0
  private var slept = false

  private val retry = Runnable { load() }
  private val calm = Runnable { tries = 0 }
  private val forget = Runnable { quit() }

  /** Timer u aplikaciji stane kad je ona u pozadini, pa ga ovdje čuva servis; par sekundi kasnije da na ekranu ima prednost */
  private val fallAsleep = Runnable {
    if (state == "pause") return@Runnable
    slept = true
    player.stop()
    try {
      val dpm = getSystemService(DevicePolicyManager::class.java)
      if (dpm?.isAdminActive(ComponentName(this, SleepAdmin::class.java)) == true) dpm.lockNow()
    } catch (e: SecurityException) {
      // bez dozvole samo utihne
    }
    quit()
  }

  /** Kad se TV ugasi daljinskim, i radio stane; inače bi na nekim uređajima svirao dalje preko vanjskih zvučnika */
  private val screenOff = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = quit()
  }

  override fun onCreate() {
    super.onCreate()
    instance = this
    getSystemService(NotificationManager::class.java)
      .createNotificationChannel(NotificationChannel("radio", "Radio", NotificationManager.IMPORTANCE_LOW))
    session = MediaSession(this, "DannyRadio").apply {
      setCallback(object : MediaSession.Callback() {
        override fun onPlay() = resume()
        override fun onPause() = hold()
        override fun onStop() = quit()
        override fun onSkipToNext() = TvPowerModule.emitRadio(mapOf("step" to 1))
        override fun onSkipToPrevious() = TvPowerModule.emitRadio(mapOf("step" to -1))
      })
      isActive = true
    }
    val http = DefaultHttpDataSource.Factory()
      .setUserAgent("DannyTV/1.0")
      .setAllowCrossProtocolRedirects(true)
      .setConnectTimeoutMs(10000)
      .setReadTimeoutMs(15000)
    player = ExoPlayer.Builder(this)
      .setMediaSourceFactory(DefaultMediaSourceFactory(http))
      .setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
      .setWakeMode(C.WAKE_MODE_NETWORK)
      .build()
    player.addListener(object : Player.Listener {
      override fun onPlaybackStateChanged(s: Int) {
        if (state == "pause") return
        when (s) {
          Player.STATE_BUFFERING -> tell("load")
          Player.STATE_READY -> {
            main.removeCallbacks(calm)
            main.postDelayed(calm, 20000)
            tell("play")
          }
          Player.STATE_ENDED -> again()
        }
      }

      override fun onPlayerError(e: PlaybackException) {
        if (state != "pause") again()
      }

      override fun onPlayWhenReadyChanged(ready: Boolean, reason: Int) {
        // drugi player je trajno preuzeo zvuk
        if (!ready && reason == Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS) hold()
      }

      override fun onMetadata(metadata: Metadata) {
        for (i in 0 until metadata.length()) {
          val icy = metadata.get(i)
          if (icy is IcyInfo) song(decode(icy))
        }
      }

      override fun onMediaMetadataChanged(m: MediaMetadata) {
        if (spec?.hls != true) return
        val t = m.title?.toString().orEmpty()
        if (t.isNotEmpty()) song(if (m.artist.isNullOrEmpty()) t else "${m.artist} - $t")
      }
    })
    registerReceiver(screenOff, IntentFilter(Intent.ACTION_SCREEN_OFF))
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    foreground()
    val s = spec
    if (s == null) stopSelf() else open(s)
    return START_NOT_STICKY
  }

  fun open(s: Spec) {
    main.removeCallbacks(forget)
    main.removeCallbacks(calm)
    tries = 0
    title = ""
    error = ""
    tell("load")
    foreground()
    load()
    armSleep()
  }

  private fun load() {
    main.removeCallbacks(retry)
    val s = spec ?: return
    val url = s.urls[tries % s.urls.size]
    val item = MediaItem.Builder().setUri(url)
    if (s.hls || url.contains(".m3u8", true)) item.setMimeType(MimeTypes.APPLICATION_M3U8)
    player.setMediaItem(item.build())
    player.prepare()
    player.play()
  }

  /** veza je pukla: pokušaj ponovno, svaki put malo kasnije */
  private fun again() {
    main.removeCallbacks(calm)
    main.removeCallbacks(retry)
    if (++tries > 6) {
      player.stop()
      error = "Stanica trenutačno ne radi."
      tell("error")
      main.postDelayed(forget, 30 * 60000L)
      return
    }
    tell("load")
    main.postDelayed(retry, if (tries == 1) 300L else tries * 1500L)
  }

  /** Uživo se ne pauzira nego prekida, pa se nastavlja s onim što stanica svira tada */
  fun hold() {
    if (state == "pause" || state == "error") return
    main.removeCallbacks(retry)
    main.removeCallbacks(calm)
    tell("pause")
    player.stop()
    main.removeCallbacks(forget)
    main.postDelayed(forget, 30 * 60000L)
  }

  fun resume() {
    if (state == "pause" || state == "error") spec?.let { open(it) }
  }

  fun armSleep() {
    main.removeCallbacks(fallAsleep)
    if (sleep > 0) main.postDelayed(fallAsleep, maxOf(0L, sleep - System.currentTimeMillis()) + 4000)
  }

  /** servis se gasi sam od sebe, pa to javlja aplikaciji */
  private fun quit() {
    if (instance === this) {
      instance = null
      spec?.let { TvPowerModule.emitRadio(mapOf("id" to it.id, "state" to "off", "slept" to slept)) }
      spec = null
    }
    stopSelf()
  }

  private fun song(t: String) {
    if (t == title) return
    title = t
    tell(state)
    foreground()
  }

  /** Naše starije stanice šalju nazive u kodnoj stranici 1250, a svijet u 1252; novije u UTF-8 */
  private fun decode(icy: IcyInfo): String {
    val raw = icy.rawMetadata
    val text = try {
      Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(raw)).toString()
    } catch (e: CharacterCodingException) {
      String(raw, Charset.forName(if (spec?.country in CENTRAL) "windows-1250" else "windows-1252"))
    }
    return Regex("StreamTitle='(.*?)';", RegexOption.DOT_MATCHES_ALL).find(text)?.groupValues?.get(1)?.trim() ?: icy.title.orEmpty()
  }

  private fun tell(next: String) {
    state = next
    val s = spec ?: return
    session.setPlaybackState(
      PlaybackState.Builder()
        .setActions(PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_STOP or PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS)
        .setState(
          when (next) {
            "play" -> PlaybackState.STATE_PLAYING
            "load" -> PlaybackState.STATE_BUFFERING
            else -> PlaybackState.STATE_PAUSED
          },
          PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f
        ).build()
    )
    session.setMetadata(
      SystemMetadata.Builder()
        .putString(SystemMetadata.METADATA_KEY_TITLE, title.ifEmpty { s.name })
        .putString(SystemMetadata.METADATA_KEY_ARTIST, if (title.isEmpty()) "Danny TV" else s.name)
        .build()
    )
    TvPowerModule.emitRadio(mapOf("id" to s.id, "state" to next, "title" to title, "error" to error))
  }

  private fun foreground() {
    val s = spec
    val launch = packageManager.getLeanbackLaunchIntentForPackage(packageName) ?: packageManager.getLaunchIntentForPackage(packageName)
    val builder = Notification.Builder(this, "radio")
      .setSmallIcon(android.R.drawable.ic_media_play)
      .setContentTitle(s?.name ?: "Radio")
      .setContentText(title)
      .setOngoing(true)
      .setStyle(Notification.MediaStyle().setMediaSession(session.sessionToken))
    if (launch != null) builder.setContentIntent(PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE))
    if (Build.VERSION.SDK_INT >= 29) {
      startForeground(3, builder.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    } else {
      startForeground(3, builder.build())
    }
  }

  override fun onDestroy() {
    if (instance === this) instance = null
    listOf(retry, calm, forget, fallAsleep).forEach { main.removeCallbacks(it) }
    unregisterReceiver(screenOff)
    player.release()
    session.release()
    super.onDestroy()
  }

  override fun onBind(intent: Intent?): IBinder? = null
}
