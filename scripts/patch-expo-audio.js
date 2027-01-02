#!/usr/bin/env node
/**
 * 幂等补丁：阻止 expo-audio 在构造 AudioPlayer / AudioPlaylist 时无条件创建
 * 幽灵 Media3 MediaSession（ExpoAudioBasicMediaSession），避免同进程双 MediaSession
 * 抢占 Android 蓝牙耳机 / 车机 AVRCP 下一首、上一首按键事件。
 *
 * 仅在显式调用 setActiveForLockScreen(true) 时才由 AudioControlsService 按需创建锁屏会话。
 */
const fs = require('fs');
const path = require('path');

const AUDIO_ROOT = path.join(
  __dirname,
  '..',
  'node_modules',
  'expo-audio',
  'android',
  'src',
  'main',
  'java',
  'expo',
  'modules',
  'audio'
);

if (!fs.existsSync(AUDIO_ROOT)) {
  console.log('[patch-expo-audio] expo-audio android source not found, skipping.');
  process.exit(0);
}

const patches = [
  {
    relPath: 'LockScreenPlayable.kt',
    replacements: [
      {
        from: '  var mediaSession: MediaSession\n',
        to: '  var mediaSession: MediaSession?\n',
      },
      {
        from: '  var mediaSession: MediaSession\r\n',
        to: '  var mediaSession: MediaSession?\r\n',
      },
    ],
    alreadyAppliedMarker: 'var mediaSession: MediaSession?',
  },
  {
    relPath: 'AudioPlayer.kt',
    replacements: [
      {
        from: '  override var mediaSession: MediaSession = buildBasicMediaSession(context, ref) { requestPlay() }',
        to: '  override var mediaSession: MediaSession? = null',
      },
      {
        from: '  override fun assignBasicMediaSession() {\n    mediaSession.release()\n    mediaSession = buildBasicMediaSession(context, ref) { requestPlay() }\n  }',
        to: '  override fun assignBasicMediaSession() {\n    mediaSession?.release()\n    mediaSession = null\n  }',
      },
      {
        from: '  override fun assignBasicMediaSession() {\r\n    mediaSession.release()\r\n    mediaSession = buildBasicMediaSession(context, ref) { requestPlay() }\r\n  }',
        to: '  override fun assignBasicMediaSession() {\r\n    mediaSession?.release()\r\n    mediaSession = null\r\n  }',
      },
      {
        from: '  override fun releasePlayer() {\n    mediaSession.release()',
        to: '  override fun releasePlayer() {\n    mediaSession?.release()',
      },
      {
        from: '  override fun releasePlayer() {\r\n    mediaSession.release()',
        to: '  override fun releasePlayer() {\r\n    mediaSession?.release()',
      },
    ],
    alreadyAppliedMarker: 'override var mediaSession: MediaSession? = null',
  },
  {
    relPath: 'AudioPlaylist.kt',
    replacements: [
      {
        from: '  override var mediaSession: MediaSession = buildBasicMediaSession(context, ref) { requestPlay() }',
        to: '  override var mediaSession: MediaSession? = null',
      },
      {
        from: '  override fun assignBasicMediaSession() {\n    mediaSession.release()\n    mediaSession = buildBasicMediaSession(appContext?.reactContext ?: return, ref) { requestPlay() }\n  }',
        to: '  override fun assignBasicMediaSession() {\n    mediaSession?.release()\n    mediaSession = null\n  }',
      },
      {
        from: '  override fun assignBasicMediaSession() {\r\n    mediaSession.release()\r\n    mediaSession = buildBasicMediaSession(appContext?.reactContext ?: return, ref) { requestPlay() }\r\n  }',
        to: '  override fun assignBasicMediaSession() {\r\n    mediaSession?.release()\r\n    mediaSession = null\r\n  }',
      },
      {
        from: '  override fun releasePlayer() {\n    serviceConnection.release()\n    mediaSession.release()',
        to: '  override fun releasePlayer() {\n    serviceConnection.release()\n    mediaSession?.release()',
      },
      {
        from: '  override fun releasePlayer() {\r\n    serviceConnection.release()\r\n    mediaSession.release()',
        to: '  override fun releasePlayer() {\r\n    serviceConnection.release()\r\n    mediaSession?.release()',
      },
    ],
    alreadyAppliedMarker: 'override var mediaSession: MediaSession? = null',
  },
  {
    relPath: path.join('service', 'AudioControlsService.kt'),
    replacements: [
      {
        from: '        playable.mediaSession.release()',
        to: '        playable.mediaSession?.release()',
        replaceAll: true,
      },
    ],
    alreadyAppliedMarker: 'playable.mediaSession?.release()',
  },
];

let patchedCount = 0;
for (const entry of patches) {
  const fullPath = path.join(AUDIO_ROOT, entry.relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`[patch-expo-audio] Missing expected file: ${fullPath}`);
  }
  const original = fs.readFileSync(fullPath, 'utf8');
  let next = original;
  for (const rep of entry.replacements) {
    if (rep.replaceAll) {
      next = next.split(rep.from).join(rep.to);
    } else if (next.includes(rep.from)) {
      next = next.replace(rep.from, rep.to);
    }
  }
  if (next !== original) {
    fs.writeFileSync(fullPath, next, 'utf8');
    patchedCount += 1;
    console.log(`[patch-expo-audio] Patched ${entry.relPath}`);
  } else if (original.includes(entry.alreadyAppliedMarker)) {
    console.log(`[patch-expo-audio] Already patched ${entry.relPath}`);
  } else {
    throw new Error(
      `[patch-expo-audio] Unexpected expo-audio source format in ${entry.relPath}; please inspect manually.`
    );
  }
}

console.log(`[patch-expo-audio] Done (${patchedCount} file(s) updated).`);
