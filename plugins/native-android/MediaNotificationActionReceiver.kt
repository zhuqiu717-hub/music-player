package com.tabletmusic.player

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
      Intent.ACTION_MEDIA_BUTTON -> {
        MediaNotificationService.resolveMediaButtonAction(intent)?.let { action ->
          MediaNotificationBridge.dispatchAction(action, null)
        }
      }
    }
  }
}
