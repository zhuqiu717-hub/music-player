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
const NATIVE_ASSETS_DIR = path.join(__dirname, 'native-android');

const KOTLIN_FILES = [
  'MediaNotificationActionReceiver.kt',
  'MediaNotificationService.kt',
  'MediaNotificationModule.kt',
  'MediaNotificationPackage.kt',
];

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

function ensureImport(src, importLine) {
  if (src.includes(importLine)) return src;
  return src.replace(/(package [^\n]+\n)/, `$1\n${importLine}`);
}

function copyTemplateFile(srcRelative, destPath) {
  const srcPath = path.join(NATIVE_ASSETS_DIR, srcRelative);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.copyFileSync(srcPath, destPath);
}

function withAndroidNativeEnhancements(config) {
  // 1. AndroidManifest: allowBackup=false + 注册原生 MediaNotificationService 与广播接收器
  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (!app) return cfg;

    app.$['android:allowBackup'] = 'false';

    app.service = app.service || [];
    const mediaButtonIntentFilter = [
      {
        action: [{ $: { 'android:name': 'android.intent.action.MEDIA_BUTTON' } }],
      },
    ];
    let mediaService = app.service.find(
      (s) =>
        s.$?.['android:name'] === '.MediaNotificationService' ||
        s.$?.['android:name'] === `${PACKAGE_NAME}.MediaNotificationService`
    );
    if (!mediaService) {
      mediaService = {
        $: {
          'android:name': '.MediaNotificationService',
          'android:exported': 'true',
          'android:foregroundServiceType': 'mediaPlayback',
        },
        'intent-filter': mediaButtonIntentFilter,
      };
      app.service.push(mediaService);
    } else {
      mediaService.$ = {
        ...mediaService.$,
        'android:exported': 'true',
        'android:foregroundServiceType': 'mediaPlayback',
      };
      const existingFilters = Array.isArray(mediaService['intent-filter'])
        ? mediaService['intent-filter']
        : [];
      const hasMediaButtonFilter = existingFilters.some((f) =>
        (f.action || []).some(
          (a) => a.$?.['android:name'] === 'android.intent.action.MEDIA_BUTTON'
        )
      );
      if (!hasMediaButtonFilter) {
        mediaService['intent-filter'] = [
          ...existingFilters,
          ...mediaButtonIntentFilter,
        ];
      }
    }

    // 移除 expo-audio AudioControlsService 的 MediaSessionService intent-filter，
    // 防止同进程双媒体服务抢占蓝牙耳机 / 车机 AVRCP 控制权
    for (const svc of app.service) {
      if (svc.$?.['android:name'] === 'expo.modules.audio.service.AudioControlsService') {
        if (Array.isArray(svc['intent-filter'])) {
          svc['intent-filter'] = svc['intent-filter'].filter(
            (f) =>
              !(f.action || []).some(
                (a) =>
                  a.$?.['android:name'] === 'androidx.media3.session.MediaSessionService'
              )
          );
          if (svc['intent-filter'].length === 0) {
            delete svc['intent-filter'];
          }
        }
      }
    }

    app.receiver = app.receiver || [];
    let mediaReceiver = app.receiver.find(
      (r) =>
        r.$?.['android:name'] === '.MediaNotificationActionReceiver' ||
        r.$?.['android:name'] === `${PACKAGE_NAME}.MediaNotificationActionReceiver`
    );
    if (!mediaReceiver) {
      mediaReceiver = {
        $: {
          'android:name': '.MediaNotificationActionReceiver',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.intent.action.MEDIA_BUTTON' } }],
          },
        ],
      };
      app.receiver.push(mediaReceiver);
    } else {
      mediaReceiver.$ = {
        ...mediaReceiver.$,
        'android:exported': 'true',
      };
      const existingFilters = Array.isArray(mediaReceiver['intent-filter'])
        ? mediaReceiver['intent-filter']
        : [];
      const hasMediaButtonFilter = existingFilters.some((f) =>
        (f.action || []).some(
          (a) => a.$?.['android:name'] === 'android.intent.action.MEDIA_BUTTON'
        )
      );
      if (!hasMediaButtonFilter) {
        mediaReceiver['intent-filter'] = [
          ...existingFilters,
          {
            action: [{ $: { 'android:name': 'android.intent.action.MEDIA_BUTTON' } }],
          },
        ];
      }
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
          '    // 主动向系统申请当前分辨率下的最高刷新率（120Hz/144Hz），避免被厂商智能刷新率默认锁 60Hz',
          '    try {',
          '      val activeDisplay = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) display else @Suppress("DEPRECATION") windowManager.defaultDisplay',
          '      if (activeDisplay != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {',
          '        val curMode = activeDisplay.mode',
          '        val bestMode = activeDisplay.supportedModes',
          '          .filter { it.physicalWidth == curMode.physicalWidth && it.physicalHeight == curMode.physicalHeight }',
          '          .maxByOrNull { it.refreshRate }',
          '        if (bestMode != null && bestMode.modeId != curMode.modeId) {',
          '          val params = window.attributes',
          '          params.preferredDisplayModeId = bestMode.modeId',
          '          window.attributes = params',
          '        }',
          '      }',
          '    } catch (_: Throwable) {}',
        ].join('\n')
      );
    }

    cfg.modResults.contents = contents;
    return cfg;
  });

  // 4. 从 plugins/native-android/ 注入 Kotlin 源码、纯黑 SplashScreen 样式与通知栏矢量图标
  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const androidMain = path.join(
        cfg.modRequest.platformProjectRoot,
        'app',
        'src',
        'main'
      );

      const kotlinDir = path.join(androidMain, ...PACKAGE_DIR_SEGMENTS);
      fs.mkdirSync(kotlinDir, { recursive: true });
      for (const fileName of KOTLIN_FILES) {
        copyTemplateFile(fileName, path.join(kotlinDir, fileName));
      }

      const drawableDir = path.join(androidMain, 'res', 'drawable');
      fs.mkdirSync(drawableDir, { recursive: true });
      for (const [name, xml] of Object.entries(DRAWABLE_FILES)) {
        fs.writeFileSync(path.join(drawableDir, name), xml, 'utf8');
      }

      const valuesDir = path.join(androidMain, 'res', 'values');
      const valuesV31Dir = path.join(androidMain, 'res', 'values-v31');
      copyTemplateFile(
        path.join('res', 'values', 'styles.xml'),
        path.join(valuesDir, 'styles.xml')
      );
      copyTemplateFile(
        path.join('res', 'values-v31', 'styles.xml'),
        path.join(valuesV31Dir, 'styles.xml')
      );

      const valuesNightStyles = path.join(
        androidMain,
        'res',
        'values-night',
        'styles.xml'
      );
      if (fs.existsSync(valuesNightStyles)) {
        copyTemplateFile(
          path.join('res', 'values', 'styles.xml'),
          valuesNightStyles
        );
      }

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
