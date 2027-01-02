package com.tabletmusic.player

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.util.LruCache
import android.view.KeyEvent
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

object MediaNotificationBridge {
  @Volatile
  var actionDispatcher: ((action: String, positionMs: Long?) -> Unit)? = null

  @Volatile
  private var lastActionName: String = ""

  @Volatile
  private var lastActionElapsedMs: Long = 0L

  @Volatile
  private var pendingAction: Pair<String, Long?>? = null

  private const val ACTION_DEBOUNCE_MS = 320L

  fun attachDispatcher(dispatcher: (action: String, positionMs: Long?) -> Unit) {
    actionDispatcher = dispatcher
    val pending = pendingAction
    if (pending != null) {
      pendingAction = null
      dispatcher.invoke(pending.first, pending.second)
    }
  }

  fun detachDispatcher() {
    actionDispatcher = null
  }

  fun dispatchAction(action: String, positionMs: Long? = null) {
    val now = SystemClock.elapsedRealtime()
    if (action != "seek" && action == lastActionName && now - lastActionElapsedMs < ACTION_DEBOUNCE_MS) {
      return
    }
    lastActionName = action
    lastActionElapsedMs = now
    val dispatcher = actionDispatcher
    if (dispatcher != null) {
      dispatcher.invoke(action, positionMs)
    } else {
      pendingAction = action to positionMs
    }
  }
}

class MediaNotificationService : Service() {
  private var mediaSession: MediaSession? = null
  private val mainHandler = Handler(Looper.getMainLooper())
  private val artworkExecutor = Executors.newSingleThreadExecutor()
  private val artworkCache = object : LruCache<String, Bitmap>(MAX_ARTWORK_CACHE_ITEMS) {}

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
  @Volatile
  private var inForeground: Boolean = false
  @Volatile
  private var isStopped: Boolean = false
  private var noisyReceiverRegistered: Boolean = false

  // 拔出有线耳机或蓝牙音频设备断开时自动暂停播放
  private val becomingNoisyReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY && currentIsPlaying) {
        MediaNotificationBridge.dispatchAction("pause", null)
      }
    }
  }

  override fun onCreate() {
    super.onCreate()
    isStopped = false
    activeInstance = this
    createNotificationChannel()
    initMediaSession()
    registerBecomingNoisyReceiver()
  }

  override fun onBind(intent: Intent?): IBinder? = null

  private fun registerBecomingNoisyReceiver() {
    if (noisyReceiverRegistered) return
    try {
      val filter = IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        registerReceiver(becomingNoisyReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
      } else {
        registerReceiver(becomingNoisyReceiver, filter)
      }
      noisyReceiverRegistered = true
    } catch (_: Exception) {
    }
  }

  private fun unregisterBecomingNoisyReceiver() {
    if (!noisyReceiverRegistered) return
    noisyReceiverRegistered = false
    try {
      unregisterReceiver(becomingNoisyReceiver)
    } catch (_: Exception) {
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_UPDATE -> {
        isStopped = false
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
      Intent.ACTION_MEDIA_BUTTON -> {
        resolveMediaButtonAction(intent)?.let { action ->
          MediaNotificationBridge.dispatchAction(action, null)
        }
      }
      else -> {
        if (!isStopped && currentTitle.isNotEmpty()) {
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
    isStopped = true
    if (activeInstance === this) {
      activeInstance = null
    }
    inForeground = false
    artworkRequestToken += 1
    unregisterBecomingNoisyReceiver()
    artworkExecutor.shutdownNow()
    try {
      artworkCache.evictAll()
    } catch (_: Exception) {
    }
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
      if (isStopped) return@post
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
      override fun onMediaButtonEvent(mediaButtonIntent: Intent): Boolean {
        val action = resolveMediaButtonAction(mediaButtonIntent)
        if (action != null) {
          MediaNotificationBridge.dispatchAction(action, null)
          return true
        }
        return super.onMediaButtonEvent(mediaButtonIntent)
      }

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
    // 显式绑定媒体按键广播接收器：Android 12+ 需 FLAG_MUTABLE 以便系统填入 EXTRA_KEY_EVENT
    try {
      session.setMediaButtonReceiver(buildMediaButtonReceiverIntent())
    } catch (_: Exception) {
    }
    session.isActive = true
    mediaSession = session
  }

  private fun buildMediaButtonReceiverIntent(): PendingIntent {
    val intent = Intent(Intent.ACTION_MEDIA_BUTTON).apply {
      setClass(this@MediaNotificationService, MediaNotificationActionReceiver::class.java)
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or when {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> PendingIntent.FLAG_MUTABLE
      else -> 0
    }
    return PendingIntent.getBroadcast(this, 204, intent, flags)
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
      } else {
        val cached = artworkCache.get(coverUrl)
        if (cached != null && !cached.isRecycled) {
          loadedArtworkUrl = coverUrl
          loadedArtwork = cached
        } else if (coverUrl != loadedArtworkUrl) {
          loadedArtwork = null
          loadArtworkAsync(coverUrl)
        }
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
        if (currentIsPlaying) 1.0f else 0.0f,
        SystemClock.elapsedRealtime()
      )
      .build()
    session.setPlaybackState(playbackState)

    val metadataBuilder = MediaMetadata.Builder()
      .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
      .putString(MediaMetadata.METADATA_KEY_ARTIST, currentArtist)
      .putString(MediaMetadata.METADATA_KEY_ALBUM, currentAlbum)
      .putLong(MediaMetadata.METADATA_KEY_DURATION, currentDurationMs)
      .putLong(MediaMetadata.METADATA_KEY_NUM_TRACKS, 999L)
      .putLong(MediaMetadata.METADATA_KEY_TRACK_NUMBER, 1L)

    loadedArtwork?.let { bmp ->
      if (!bmp.isRecycled) {
        metadataBuilder.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, bmp)
        metadataBuilder.putBitmap(MediaMetadata.METADATA_KEY_ART, bmp)
      }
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
      if (!bmp.isRecycled) {
        builder.setLargeIcon(bmp)
      }
    }

    return builder.build()
  }

  private fun postNotification(promoteForeground: Boolean) {
    if (isStopped) return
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
    isStopped = true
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
      if (isStopped || token != artworkRequestToken) return@execute
      if (bitmap != null) {
        artworkCache.put(coverUrl, bitmap)
      }
      loadedArtworkUrl = coverUrl
      loadedArtwork = bitmap
      if (bitmap != null) {
        mainHandler.post {
          // 守卫：防止用户已清除通知后，迟到的封面网络回调重新把通知栏拉起来
          if (isStopped || !inForeground || token != artworkRequestToken) return@post
          syncMediaSession()
          postNotification(promoteForeground = false)
        }
      }
    }
  }

  private fun readBytesWithLimit(input: InputStream, maxBytes: Int): ByteArray? {
    val buffer = ByteArray(8192)
    val output = ByteArrayOutputStream()
    var total = 0
    while (true) {
      val read = input.read(buffer)
      if (read == -1) break
      total += read
      if (total > maxBytes) return null
      output.write(buffer, 0, read)
    }
    return output.toByteArray()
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
            val contentLen = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
              conn.contentLengthLong
            } else {
              conn.contentLength.toLong()
            }
            if (conn.responseCode in 200..299 && contentLen <= MAX_ARTWORK_BYTES) {
              conn.inputStream.use { readBytesWithLimit(it, MAX_ARTWORK_BYTES) }
            } else {
              null
            }
          } finally {
            conn.disconnect()
          }
        }
        coverUrl.startsWith("file://", ignoreCase = true) -> {
          val file = File(coverUrl.removePrefix("file://"))
          if (file.exists() && file.length() <= MAX_ARTWORK_BYTES) {
            file.inputStream().use { readBytesWithLimit(it, MAX_ARTWORK_BYTES) }
          } else {
            null
          }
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
    private const val MAX_ARTWORK_BYTES = 2 * 1024 * 1024 // 2MB 下载上限防 OOM
    private const val MAX_ARTWORK_CACHE_ITEMS = 8

    const val ACTION_UPDATE = "com.tabletmusic.player.action.MEDIA_UPDATE"
    const val ACTION_PREVIOUS = "com.tabletmusic.player.action.MEDIA_PREVIOUS"
    const val ACTION_TOGGLE = "com.tabletmusic.player.action.MEDIA_TOGGLE"
    const val ACTION_NEXT = "com.tabletmusic.player.action.MEDIA_NEXT"
    const val ACTION_PLAY = "com.tabletmusic.player.action.MEDIA_PLAY"
    const val ACTION_PAUSE = "com.tabletmusic.player.action.MEDIA_PAUSE"
    const val ACTION_CYCLE_MODE = "com.tabletmusic.player.action.MEDIA_CYCLE_MODE"
    const val ACTION_DISMISS = "com.tabletmusic.player.action.MEDIA_DISMISS"
    const val ACTION_CLEAR = "com.tabletmusic.player.action.MEDIA_CLEAR"

    const val EXTRA_TITLE = "title"
    const val EXTRA_ARTIST = "artist"
    const val EXTRA_ALBUM = "album"
    const val EXTRA_COVER_URL = "coverUrl"
    const val EXTRA_IS_PLAYING = "isPlaying"
    const val EXTRA_POSITION_MS = "positionMs"
    const val EXTRA_DURATION_MS = "durationMs"

    @Volatile
    var activeInstance: MediaNotificationService? = null

    fun resolveMediaButtonAction(intent: Intent?): String? {
      if (intent?.action != Intent.ACTION_MEDIA_BUTTON) return null
      val keyEvent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT, KeyEvent::class.java)
      } else {
        @Suppress("DEPRECATION")
        intent.getParcelableExtra<KeyEvent>(Intent.EXTRA_KEY_EVENT)
      } ?: return null

      if (keyEvent.action != KeyEvent.ACTION_DOWN || keyEvent.repeatCount != 0) {
        return null
      }

      return when (keyEvent.keyCode) {
        KeyEvent.KEYCODE_MEDIA_NEXT -> "next"
        KeyEvent.KEYCODE_MEDIA_PREVIOUS -> "previous"
        KeyEvent.KEYCODE_MEDIA_PLAY -> "play"
        KeyEvent.KEYCODE_MEDIA_PAUSE -> "pause"
        KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE,
        KeyEvent.KEYCODE_HEADSETHOOK -> "toggle"
        KeyEvent.KEYCODE_MEDIA_STOP -> "pause"
        else -> null
      }
    }
  }
}
