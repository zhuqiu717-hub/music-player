const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainActivity,
  withMainApplication,
} = require('expo/config-plugins');

const PACKAGE_NAME = 'com.tabletmusic.player';
const PACKAGE_DIR_SEGMENTS = ['java', 'com', 'tabletmusic', 'player'];

const DRAWABLE_FILES = {
  'ic_notif_music.xml': `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="#FFFFFF"
    android:pathData="M12,3v10.55c-0.59,-0.34 -1.27,-0.55 -2,-0.55 -2.21,0 -4,1.79 -4,4s1.79,4 4,4 4,-1.79 4,-4V7h4V3h-6z" />
</vector>
`,
  'ic_notif_prev.xml': `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="#FFFFFF"
    android:pathData="M5.8,5C6.52,5 7.1,5.58 7.1,6.3V17.7C7.1,18.42 6.52,19 5.8,19C5.08,19 4.5,18.42 4.5,17.7V6.3C4.5,5.58 5.08,5 5.8,5Z" />
  <path
    android:fillColor="#FFFFFF"
    android:pathData="M19.2,6.92C19.2,5.56 17.68,4.74 16.54,5.48L9.32,10.56C8.36,11.24 8.36,12.76 9.32,13.44L16.54,18.52C17.68,19.26 19.2,18.44 19.2,17.08Z" />
</vector>
`,
  'ic_notif_play.xml': `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="#FFFFFF"
    android:pathData="M6.5,6.12C6.5,4.52 8.26,3.55 9.62,4.39L18.78,10.27C20.03,11.07 20.03,12.93 18.78,13.73L9.62,19.61C8.26,20.45 6.5,19.48 6.5,17.88Z" />
</vector>
`,
  'ic_notif_pause.xml': `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="#FFFFFF"
    android:pathData="M7.7,4C8.86,4 9.8,4.94 9.8,6.1V17.9C9.8,19.06 8.86,20 7.7,20C6.54,20 5.6,19.06 5.6,17.9V6.1C5.6,4.94 6.54,4 7.7,4Z" />
  <path
    android:fillColor="#FFFFFF"
    android:pathData="M16.3,4C17.46,4 18.4,4.94 18.4,6.1V17.9C18.4,19.06 17.46,20 16.3,20C15.14,20 14.2,19.06 14.2,17.9V6.1C14.2,4.94 15.14,4 16.3,4Z" />
</vector>
`,
  'ic_notif_next.xml': `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="#FFFFFF"
    android:pathData="M4.8,6.92C4.8,5.56 6.32,4.74 7.46,5.48L14.68,10.56C15.64,11.24 15.64,12.76 14.68,13.44L7.46,18.52C6.32,19.26 4.8,18.44 4.8,17.08Z" />
  <path
    android:fillColor="#FFFFFF"
    android:pathData="M18.2,5C18.92,5 19.5,5.58 19.5,6.3V17.7C19.5,18.42 18.92,19 18.2,19C17.48,19 16.9,18.42 16.9,17.7V6.3C16.9,5.58 17.48,5 18.2,5Z" />
</vector>
`,
  'ic_notif_spacer.xml': `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="#00000000"
    android:pathData="M0,0h24v24h-24z" />
</vector>
`,
  'splash_black_icon.xml': `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
  android:width="24dp"
  android:height="24dp"
  android:viewportWidth="24"
  android:viewportHeight="24">
  <path
    android:fillColor="#FF000000"
    android:pathData="M0,0h24v24h-24z" />
</vector>
`,
  'ic_launcher_background.xml': `<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item android:drawable="@color/splashscreen_background"/>
</layer-list>
`,
};

const VALUES_STYLES_XML = `<resources xmlns:tools="http://schemas.android.com/tools">
  <style name="AppTheme" parent="Theme.AppCompat.NoActionBar">
    <item name="android:editTextBackground">@drawable/rn_edit_text_material</item>
    <item name="android:windowBackground">@color/splashscreen_background</item>
    <item name="android:colorBackground">@color/splashscreen_background</item>
    <item name="colorPrimary">@color/colorPrimary</item>
    <item name="android:windowDrawsSystemBarBackgrounds">true</item>
    <item name="android:windowLightStatusBar">false</item>
    <item name="android:statusBarColor">@color/splashscreen_background</item>
    <item name="android:navigationBarColor">@color/splashscreen_background</item>
  </style>
  <style name="Theme.App.SplashScreen" parent="AppTheme">
    <item name="android:windowBackground">@color/splashscreen_background</item>
  </style>
</resources>
`;

const VALUES_V31_STYLES_XML = `<resources>
  <style name="Theme.App.SplashScreen" parent="AppTheme">
    <item name="android:windowBackground">@color/splashscreen_background</item>
    <item name="android:windowSplashScreenBackground">@color/splashscreen_background</item>
    <item name="android:windowSplashScreenAnimatedIcon">@drawable/splash_black_icon</item>
    <item name="android:windowSplashScreenIconBackgroundColor">@color/splashscreen_background</item>
  </style>
</resources>
`;

const MEDIA_NOTIFICATION_ACTION_RECEIVER_KT = `package ${PACKAGE_NAME}

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * 接收下拉通知栏媒体卡片按钮点击广播：
 * 使用 BroadcastReceiver（与 QQ 音乐同类方案）可在锁屏或暂停后台状态下 100% 稳定触发，
 * 避免 Android 12+ 后台 startService 限制导致暂停后无法恢复或切歌。
 */
class MediaNotificationActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    when (intent?.action) {
      MediaNotificationService.ACTION_PREVIOUS ->
        MediaNotificationBridge.dispatchAction("previous", null)
      MediaNotificationService.ACTION_TOGGLE ->
        MediaNotificationBridge.dispatchAction("toggle", null)
      MediaNotificationService.ACTION_NEXT ->
        MediaNotificationBridge.dispatchAction("next", null)
      MediaNotificationService.ACTION_PLAY ->
        MediaNotificationBridge.dispatchAction("play", null)
      MediaNotificationService.ACTION_PAUSE ->
        MediaNotificationBridge.dispatchAction("pause", null)
      MediaNotificationService.ACTION_CYCLE_MODE ->
        MediaNotificationBridge.dispatchAction("cycleMode", null)
      MediaNotificationService.ACTION_DISMISS ->
        MediaNotificationBridge.dispatchAction("dismiss", null)
    }
  }
}
`;

const MEDIA_NOTIFICATION_SERVICE_KT = `package ${PACKAGE_NAME}

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

object MediaNotificationBridge {
  @Volatile
  var actionDispatcher: ((action: String, positionMs: Long?) -> Unit)? = null

  fun dispatchAction(action: String, positionMs: Long? = null) {
    actionDispatcher?.invoke(action, positionMs)
  }
}

class MediaNotificationService : Service() {
  private var mediaSession: MediaSession? = null
  private val mainHandler = Handler(Looper.getMainLooper())
  private val artworkExecutor = Executors.newSingleThreadExecutor()

  private var currentTitle: String = ""
  private var currentArtist: String = ""
  private var currentAlbum: String = ""
  private var currentCoverUrl: String = ""
  private var currentIsPlaying: Boolean = false
  private var currentPositionMs: Long = 0L
  private var currentDurationMs: Long = 0L

  @Volatile
  private var loadedArtworkUrl: String = ""
  @Volatile
  private var loadedArtwork: Bitmap? = null
  @Volatile
  private var artworkRequestToken: Long = 0L
  private var inForeground: Boolean = false

  override fun onCreate() {
    super.onCreate()
    activeInstance = this
    createNotificationChannel()
    initMediaSession()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_UPDATE -> {
        val title = intent.getStringExtra(EXTRA_TITLE) ?: ""
        val artist = intent.getStringExtra(EXTRA_ARTIST) ?: ""
        val album = intent.getStringExtra(EXTRA_ALBUM) ?: ""
        val coverUrl = intent.getStringExtra(EXTRA_COVER_URL) ?: ""
        val isPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, false)
        val positionMs = intent.getLongExtra(EXTRA_POSITION_MS, 0L)
        val durationMs = intent.getLongExtra(EXTRA_DURATION_MS, 0L)
        applyPlaybackUpdate(
          title,
          artist,
          album,
          coverUrl,
          isPlaying,
          positionMs,
          durationMs,
          promoteForeground = true
        )
      }
      ACTION_PREVIOUS -> MediaNotificationBridge.dispatchAction("previous", null)
      ACTION_TOGGLE -> MediaNotificationBridge.dispatchAction("toggle", null)
      ACTION_NEXT -> MediaNotificationBridge.dispatchAction("next", null)
      ACTION_CLEAR -> clearAndStop()
      else -> {
        if (currentTitle.isNotEmpty()) {
          postNotification(promoteForeground = !inForeground)
        }
      }
    }
    return START_NOT_STICKY
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    super.onTaskRemoved(rootIntent)
    if (!currentIsPlaying) {
      clearAndStop()
    }
  }

  override fun onDestroy() {
    if (activeInstance === this) {
      activeInstance = null
    }
    inForeground = false
    artworkRequestToken += 1
    artworkExecutor.shutdownNow()
    try {
      mediaSession?.isActive = false
      mediaSession?.release()
    } catch (_: Exception) {
    }
    mediaSession = null
    super.onDestroy()
  }

  fun updateFromModule(
    title: String,
    artist: String,
    album: String,
    coverUrl: String,
    isPlaying: Boolean,
    positionMs: Long,
    durationMs: Long
  ) {
    mainHandler.post {
      applyPlaybackUpdate(
        title = title,
        artist = artist,
        album = album,
        coverUrl = coverUrl,
        isPlaying = isPlaying,
        positionMs = positionMs,
        durationMs = durationMs,
        promoteForeground = !inForeground
      )
    }
  }

  fun stopFromModule() {
    mainHandler.post {
      clearAndStop()
    }
  }

  private fun createNotificationChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (manager.getNotificationChannel(CHANNEL_ID) == null) {
        // IMPORTANCE_DEFAULT + 静音配置：确保 OriginOS / Android 13+ 首次播放立刻弹出卡片，同时绝不响铃或震动
        val channel = NotificationChannel(
          CHANNEL_ID,
          "音乐播放控制",
          NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
          description = "在下拉通知栏与锁屏显示正在播放的歌曲及暂停切歌控制"
          setSound(null, null)
          enableVibration(false)
          enableLights(false)
          setShowBadge(false)
          lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(channel)
      }
    }
  }

  private fun initMediaSession() {
    val session = MediaSession(this, "TabletMusicMediaSession")
    @Suppress("DEPRECATION")
    session.setFlags(
      MediaSession.FLAG_HANDLES_MEDIA_BUTTONS or
        MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS
    )
    session.setPlaybackToLocal(
      AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA)
        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
        .build()
    )
    session.setCallback(object : MediaSession.Callback() {
      override fun onPlay() {
        MediaNotificationBridge.dispatchAction("play", null)
      }

      override fun onPause() {
        MediaNotificationBridge.dispatchAction("pause", null)
      }

      override fun onSkipToNext() {
        MediaNotificationBridge.dispatchAction("next", null)
      }

      override fun onSkipToPrevious() {
        MediaNotificationBridge.dispatchAction("previous", null)
      }

      override fun onSeekTo(pos: Long) {
        MediaNotificationBridge.dispatchAction("seek", pos.coerceAtLeast(0L))
      }

      override fun onStop() {
        MediaNotificationBridge.dispatchAction("pause", null)
      }
    })
    session.isActive = true
    mediaSession = session
  }

  private fun applyPlaybackUpdate(
    title: String,
    artist: String,
    album: String,
    coverUrl: String,
    isPlaying: Boolean,
    positionMs: Long,
    durationMs: Long,
    promoteForeground: Boolean
  ) {
    val coverChanged = coverUrl != currentCoverUrl
    currentTitle = title.ifBlank { "正在播放" }
    currentArtist = artist
    currentAlbum = album
    currentCoverUrl = coverUrl
    currentIsPlaying = isPlaying
    currentPositionMs = positionMs.coerceAtLeast(0L)
    currentDurationMs = durationMs.coerceAtLeast(0L)

    if (coverChanged) {
      if (coverUrl.isBlank()) {
        loadedArtworkUrl = ""
        loadedArtwork = null
      } else if (coverUrl != loadedArtworkUrl) {
        loadedArtwork = null
        loadArtworkAsync(coverUrl)
      }
    }

    syncMediaSession()
    postNotification(promoteForeground = promoteForeground)
  }

  private fun syncMediaSession() {
    val session = mediaSession ?: return
    if (!session.isActive) {
      session.isActive = true
    }

    val actions =
      PlaybackState.ACTION_PLAY or
        PlaybackState.ACTION_PAUSE or
        PlaybackState.ACTION_PLAY_PAUSE or
        PlaybackState.ACTION_SKIP_TO_PREVIOUS or
        PlaybackState.ACTION_SKIP_TO_NEXT or
        PlaybackState.ACTION_SEEK_TO or
        PlaybackState.ACTION_STOP

    val playbackState = PlaybackState.Builder()
      .setActions(actions)
      .setState(
        if (currentIsPlaying) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
        currentPositionMs,
        if (currentIsPlaying) 1.0f else 0.0f
      )
      .build()
    session.setPlaybackState(playbackState)

    val metadataBuilder = MediaMetadata.Builder()
      .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
      .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
      .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
      .putLong(MediaMetadata.METADATA_KEY_DURATION, currentDurationMs)

    loadedArtwork?.let { bmp ->
      metadataBuilder.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, bmp)
      metadataBuilder.putBitmap(MediaMetadata.METADATA_KEY_ART, bmp)
    }

    session.setMetadata(metadataBuilder.build())
  }

  private fun buildContentIntent(): PendingIntent? {
    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
    } ?: return null
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
    return PendingIntent.getActivity(this, 100, launchIntent, flags)
  }

  private fun buildBroadcastActionIntent(action: String, requestCode: Int): PendingIntent {
    val intent = Intent(this, MediaNotificationActionReceiver::class.java).setAction(action)
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
    return PendingIntent.getBroadcast(this, requestCode, intent, flags)
  }

  private fun buildNotification(): Notification {
    val session = mediaSession
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }

    // 极简居中三键布局（左右两槽使用全透明占位，让播放/暂停稳居卡片正中央、上一首/下一首左右对称，无多余干扰按钮）
    val leftSpacer = Notification.Action.Builder(
      Icon.createWithResource(this, R.drawable.ic_notif_spacer),
      "",
      null
    ).build()

    val prevAction = Notification.Action.Builder(
      Icon.createWithResource(this, R.drawable.ic_notif_prev),
      "上一首",
      buildBroadcastActionIntent(ACTION_PREVIOUS, 201)
    ).build()

    val toggleAction = Notification.Action.Builder(
      Icon.createWithResource(
        this,
        if (currentIsPlaying) R.drawable.ic_notif_pause else R.drawable.ic_notif_play
      ),
      if (currentIsPlaying) "暂停" else "播放",
      buildBroadcastActionIntent(ACTION_TOGGLE, 202)
    ).build()

    val nextAction = Notification.Action.Builder(
      Icon.createWithResource(this, R.drawable.ic_notif_next),
      "下一首",
      buildBroadcastActionIntent(ACTION_NEXT, 203)
    ).build()

    val rightSpacer = Notification.Action.Builder(
      Icon.createWithResource(this, R.drawable.ic_notif_spacer),
      "",
      null
    ).build()

    val style = Notification.MediaStyle()
      .setShowActionsInCompactView(1, 2, 3)
    if (session != null) {
      style.setMediaSession(session.sessionToken)
    }

    builder
      .setSmallIcon(R.drawable.ic_notif_music)
      .setContentTitle(currentTitle)
      .setContentText(currentArtist)
      .setOngoing(currentIsPlaying)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setCategory(Notification.CATEGORY_TRANSPORT)
      .setContentIntent(buildContentIntent())
      .addAction(leftSpacer)
      .addAction(prevAction)
      .addAction(toggleAction)
      .addAction(nextAction)
      .addAction(rightSpacer)
      .setStyle(style)

    if (currentAlbum.isNotBlank()) {
      builder.setSubText(currentAlbum)
    }
    loadedArtwork?.let { bmp ->
      builder.setLargeIcon(bmp)
    }

    return builder.build()
  }

  private fun postNotification(promoteForeground: Boolean) {
    val notification = buildNotification()
    if (promoteForeground || !inForeground) {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          startForeground(
            NOTIFICATION_ID,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
          )
        } else {
          startForeground(NOTIFICATION_ID, notification)
        }
        inForeground = true
        return
      } catch (_: Exception) {
      }
    }
    try {
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.notify(NOTIFICATION_ID, notification)
    } catch (_: Exception) {
    }
  }

  private fun clearAndStop() {
    artworkRequestToken += 1
    currentTitle = ""
    currentIsPlaying = false
    inForeground = false
    try {
      mediaSession?.isActive = false
    } catch (_: Exception) {
    }
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        stopForeground(STOP_FOREGROUND_REMOVE)
      } else {
        @Suppress("DEPRECATION")
        stopForeground(true)
      }
    } catch (_: Exception) {
    }
    try {
      val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      manager.cancel(NOTIFICATION_ID)
    } catch (_: Exception) {
    }
    stopSelf()
  }

  private fun loadArtworkAsync(coverUrl: String) {
    val token = ++artworkRequestToken
    artworkExecutor.execute {
      val bitmap = decodeArtworkBitmap(coverUrl)
      if (token != artworkRequestToken) return@execute
      loadedArtworkUrl = coverUrl
      loadedArtwork = bitmap
      if (bitmap != null) {
        mainHandler.post {
          if (token != artworkRequestToken) return@post
          syncMediaSession()
          postNotification(promoteForeground = false)
        }
      }
    }
  }

  private fun decodeArtworkBitmap(coverUrl: String): Bitmap? {
    return try {
      val rawBytes: ByteArray? = when {
        coverUrl.startsWith("http://", ignoreCase = true) ||
          coverUrl.startsWith("https://", ignoreCase = true) -> {
          val conn = (URL(coverUrl).openConnection() as HttpURLConnection).apply {
            connectTimeout = 5000
            readTimeout = 5000
            instanceFollowRedirects = true
            setRequestProperty("User-Agent", "Mozilla/5.0 (Android) TabletMusicPlayer/1.2")
            if (coverUrl.contains("gtimg.cn") || coverUrl.contains("qq.com")) {
              setRequestProperty("Referer", "https://y.qq.com/")
            } else if (coverUrl.contains("126.net") || coverUrl.contains("163.com")) {
              setRequestProperty("Referer", "https://music.163.com/")
            }
          }
          try {
            if (conn.responseCode in 200..299) {
              conn.inputStream.use { it.readBytes() }
            } else {
              null
            }
          } finally {
            conn.disconnect()
          }
        }
        coverUrl.startsWith("file://", ignoreCase = true) -> {
          val file = File(coverUrl.removePrefix("file://"))
          if (file.exists()) file.readBytes() else null
        }
        else -> null
      }

      if (rawBytes == null || rawBytes.isEmpty()) return null
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
      var sample = 1
      val maxDim = maxOf(bounds.outWidth, bounds.outHeight)
      while (maxDim / sample > 320) {
        sample *= 2
      }
      val opts = BitmapFactory.Options().apply { inSampleSize = sample }
      BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, opts)
    } catch (_: Exception) {
      null
    }
  }

  companion object {
    const val CHANNEL_ID = "tablet_music_playback_v2"
    const val NOTIFICATION_ID = 40961

    const val ACTION_UPDATE = "${PACKAGE_NAME}.action.MEDIA_UPDATE"
    const val ACTION_PREVIOUS = "${PACKAGE_NAME}.action.MEDIA_PREVIOUS"
    const val ACTION_TOGGLE = "${PACKAGE_NAME}.action.MEDIA_TOGGLE"
    const val ACTION_NEXT = "${PACKAGE_NAME}.action.MEDIA_NEXT"
    const val ACTION_PLAY = "${PACKAGE_NAME}.action.MEDIA_PLAY"
    const val ACTION_PAUSE = "${PACKAGE_NAME}.action.MEDIA_PAUSE"
    const val ACTION_CYCLE_MODE = "${PACKAGE_NAME}.action.MEDIA_CYCLE_MODE"
    const val ACTION_DISMISS = "${PACKAGE_NAME}.action.MEDIA_DISMISS"
    const val ACTION_CLEAR = "${PACKAGE_NAME}.action.MEDIA_CLEAR"

    const val EXTRA_TITLE = "title"
    const val EXTRA_ARTIST = "artist"
    const val EXTRA_ALBUM = "album"
    const val EXTRA_COVER_URL = "coverUrl"
    const val EXTRA_IS_PLAYING = "isPlaying"
    const val EXTRA_POSITION_MS = "positionMs"
    const val EXTRA_DURATION_MS = "durationMs"

    @Volatile
    var activeInstance: MediaNotificationService? = null
  }
}
`;

const MEDIA_NOTIFICATION_MODULE_KT = `package ${PACKAGE_NAME}

import android.content.Intent
import android.os.Build
import android.view.WindowManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule

class MediaNotificationModule(
  private val reactCtx: ReactApplicationContext
) : ReactContextBaseJavaModule(reactCtx) {

  init {
    MediaNotificationBridge.actionDispatcher = { action, positionMs ->
      emitAction(action, positionMs)
    }
  }

  override fun getName(): String = "AndroidMediaNotification"

  override fun invalidate() {
    super.invalidate()
    MediaNotificationBridge.actionDispatcher = null
    setKeepScreenOn(false)
  }

  private fun emitAction(action: String, positionMs: Long?) {
    if (!reactCtx.hasActiveReactInstance()) return
    try {
      val payload = Arguments.createMap().apply {
        putString("action", action)
        if (positionMs != null) {
          putDouble("positionMs", positionMs.toDouble())
        }
      }
      reactCtx
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(EVENT_ACTION, payload)
    } catch (_: Exception) {
    }
  }

  @ReactMethod
  fun updatePlayback(
    title: String,
    artist: String,
    album: String,
    coverUrl: String,
    isPlaying: Boolean,
    positionMs: Double,
    durationMs: Double
  ) {
    val pos = positionMs.toLong().coerceAtLeast(0L)
    val dur = durationMs.toLong().coerceAtLeast(0L)
    val running = MediaNotificationService.activeInstance
    if (running != null) {
      running.updateFromModule(title, artist, album, coverUrl, isPlaying, pos, dur)
      return
    }

    val intent = Intent(reactCtx, MediaNotificationService::class.java).apply {
      action = MediaNotificationService.ACTION_UPDATE
      putExtra(MediaNotificationService.EXTRA_TITLE, title)
      putExtra(MediaNotificationService.EXTRA_ARTIST, artist)
      putExtra(MediaNotificationService.EXTRA_ALBUM, album)
      putExtra(MediaNotificationService.EXTRA_COVER_URL, coverUrl)
      putExtra(MediaNotificationService.EXTRA_IS_PLAYING, isPlaying)
      putExtra(MediaNotificationService.EXTRA_POSITION_MS, pos)
      putExtra(MediaNotificationService.EXTRA_DURATION_MS, dur)
    }

    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        reactCtx.startForegroundService(intent)
      } else {
        reactCtx.startService(intent)
      }
    } catch (_: Exception) {
      try {
        reactCtx.startService(intent)
      } catch (_: Exception) {
      }
    }
  }

  @ReactMethod
  fun clearNotification() {
    val running = MediaNotificationService.activeInstance
    if (running != null) {
      running.stopFromModule()
      return
    }
    try {
      val intent = Intent(reactCtx, MediaNotificationService::class.java).apply {
        action = MediaNotificationService.ACTION_CLEAR
      }
      reactCtx.startService(intent)
    } catch (_: Exception) {
    }
  }

  @ReactMethod
  fun setKeepScreenOn(enabled: Boolean) {
    val activity = reactCtx.currentActivity ?: return
    activity.runOnUiThread {
      try {
        if (enabled) {
          activity.window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
          activity.window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
      } catch (_: Exception) {
      }
    }
  }

  @ReactMethod
  fun addListener(eventName: String) {
  }

  @ReactMethod
  fun removeListeners(count: Int) {
  }

  companion object {
    const val EVENT_ACTION = "AndroidMediaNotificationAction"
  }
}
`;

const MEDIA_NOTIFICATION_PACKAGE_KT = `package ${PACKAGE_NAME}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class MediaNotificationPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
    return listOf(MediaNotificationModule(reactContext))
  }

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
    return emptyList()
  }
}
`;

function ensureImport(src, importLine) {
  if (src.includes(importLine)) return src;
  return src.replace(/(package [^\n]+\n)/, `$1\n${importLine}`);
}

function withAndroidNativeEnhancements(config) {
  // 1. AndroidManifest: allowBackup=false + 注册原生 MediaNotificationService 与广播接收器
  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (!app) return cfg;

    app.$['android:allowBackup'] = 'false';

    app.service = app.service || [];
    const hasService = app.service.some(
      (s) =>
        s.$?.['android:name'] === '.MediaNotificationService' ||
        s.$?.['android:name'] === `${PACKAGE_NAME}.MediaNotificationService`
    );
    if (!hasService) {
      app.service.push({
        $: {
          'android:name': '.MediaNotificationService',
          'android:exported': 'false',
          'android:foregroundServiceType': 'mediaPlayback',
        },
      });
    }

    app.receiver = app.receiver || [];
    const hasReceiver = app.receiver.some(
      (r) =>
        r.$?.['android:name'] === '.MediaNotificationActionReceiver' ||
        r.$?.['android:name'] === `${PACKAGE_NAME}.MediaNotificationActionReceiver`
    );
    if (!hasReceiver) {
      app.receiver.push({
        $: {
          'android:name': '.MediaNotificationActionReceiver',
          'android:exported': 'false',
        },
      });
    }

    return cfg;
  });

  // 2. MainApplication.kt: 注册 MediaNotificationPackage
  config = withMainApplication(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('MediaNotificationPackage()')) {
      const marker = 'PackageList(this).packages.apply {';
      if (contents.includes(marker)) {
        contents = contents.replace(
          marker,
          `${marker}\n          add(MediaNotificationPackage())`
        );
      }
    }
    cfg.modResults.contents = contents;
    return cfg;
  });

  // 3. MainActivity.kt: 强制原生窗口 / DecorView / Content / SplashScreen 退出全程纯黑，彻底杜绝冷启动白屏
  config = withMainActivity(config, (cfg) => {
    let contents = cfg.modResults.contents;
    contents = ensureImport(contents, 'import android.graphics.Color');
    contents = ensureImport(contents, 'import android.graphics.drawable.ColorDrawable');
    contents = ensureImport(contents, 'import android.view.View');

    if (!contents.includes('ColorDrawable(Color.BLACK)')) {
      contents = contents.replace(
        /setTheme\(R\.style\.AppTheme\);?/,
        [
          'setTheme(R.style.AppTheme)',
          '    window.setBackgroundDrawable(ColorDrawable(Color.BLACK))',
          '    window.decorView.setBackgroundColor(Color.BLACK)',
          '    @Suppress("DEPRECATION")',
          '    window.statusBarColor = Color.BLACK',
          '    @Suppress("DEPRECATION")',
          '    window.navigationBarColor = Color.BLACK',
        ].join('\n')
      );
    }

    if (!contents.includes('setOnExitAnimationListener')) {
      contents = contents.replace(
        /super\.onCreate\(null\)/,
        [
          'super.onCreate(null)',
          '    findViewById<View>(android.R.id.content)?.setBackgroundColor(Color.BLACK)',
          '    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {',
          '      splashScreen.setOnExitAnimationListener { splashView ->',
          '        splashView.remove()',
          '      }',
          '    }',
        ].join('\n')
      );
    }

    cfg.modResults.contents = contents;
    return cfg;
  });

  // 4. 写入全部原生 Kotlin 源码、通知矢量图标、纯黑 SplashScreen 主题与 drawable
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const androidMain = path.join(
        cfg.modRequest.platformProjectRoot,
        'app',
        'src',
        'main'
      );

      // Kotlin native files
      const kotlinDir = path.join(androidMain, ...PACKAGE_DIR_SEGMENTS);
      fs.mkdirSync(kotlinDir, { recursive: true });
      fs.writeFileSync(
        path.join(kotlinDir, 'MediaNotificationActionReceiver.kt'),
        MEDIA_NOTIFICATION_ACTION_RECEIVER_KT,
        'utf8'
      );
      fs.writeFileSync(
        path.join(kotlinDir, 'MediaNotificationService.kt'),
        MEDIA_NOTIFICATION_SERVICE_KT,
        'utf8'
      );
      fs.writeFileSync(
        path.join(kotlinDir, 'MediaNotificationModule.kt'),
        MEDIA_NOTIFICATION_MODULE_KT,
        'utf8'
      );
      fs.writeFileSync(
        path.join(kotlinDir, 'MediaNotificationPackage.kt'),
        MEDIA_NOTIFICATION_PACKAGE_KT,
        'utf8'
      );

      // Drawables (notification icons + pure-black splash icon + clean splashscreen background)
      const drawableDir = path.join(androidMain, 'res', 'drawable');
      fs.mkdirSync(drawableDir, { recursive: true });
      for (const [name, xml] of Object.entries(DRAWABLE_FILES)) {
        fs.writeFileSync(path.join(drawableDir, name), xml, 'utf8');
      }

      // Pure-black styles (base + API 31+ + night if present)
      const valuesDir = path.join(androidMain, 'res', 'values');
      fs.mkdirSync(valuesDir, { recursive: true });
      fs.writeFileSync(
        path.join(valuesDir, 'styles.xml'),
        VALUES_STYLES_XML,
        'utf8'
      );

      const valuesV31Dir = path.join(androidMain, 'res', 'values-v31');
      fs.mkdirSync(valuesV31Dir, { recursive: true });
      fs.writeFileSync(
        path.join(valuesV31Dir, 'styles.xml'),
        VALUES_V31_STYLES_XML,
        'utf8'
      );

      const valuesNightStyles = path.join(
        androidMain,
        'res',
        'values-night',
        'styles.xml'
      );
      if (fs.existsSync(valuesNightStyles)) {
        fs.writeFileSync(valuesNightStyles, VALUES_STYLES_XML, 'utf8');
      }

      // Ensure colors.xml splashscreen_background is pure black
      const colorsPath = path.join(valuesDir, 'colors.xml');
      if (fs.existsSync(colorsPath)) {
        let colorsXml = fs.readFileSync(colorsPath, 'utf8');
        if (colorsXml.includes('name="splashscreen_background"')) {
          colorsXml = colorsXml.replace(
            /<color name="splashscreen_background">[^<]*<\/color>/,
            '<color name="splashscreen_background">#000000</color>'
          );
        } else {
          colorsXml = colorsXml.replace(
            '</resources>',
            '  <color name="splashscreen_background">#000000</color>\n</resources>'
          );
        }
        fs.writeFileSync(colorsPath, colorsXml, 'utf8');
      }

      return cfg;
    },
  ]);

  return config;
}

module.exports = withAndroidNativeEnhancements;
