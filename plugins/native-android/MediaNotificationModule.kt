package com.tabletmusic.player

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
