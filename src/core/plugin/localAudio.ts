export type BundledAudioKey =
  | 'yellow'
  | 'xiaobuwuqu'
  | 'buweishei'
  | 'guduyule'
  | 'jianggushi'
  | 'yuanyuchou'
  | 'ainidekiru'
  | 'smooth';

function resolveAssetModule(
  assetModule: unknown,
  fallbackUrl?: string
): string | undefined {
  if (typeof assetModule === 'string') {
    return assetModule;
  }
  if (
    assetModule &&
    typeof assetModule === 'object' &&
    'uri' in assetModule &&
    typeof (assetModule as { uri?: unknown }).uri === 'string'
  ) {
    return (assetModule as { uri: string }).uri;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Asset } = require('expo-asset') as typeof import('expo-asset');
    const asset = Asset.fromModule(assetModule as number);
    return asset.localUri || asset.uri || fallbackUrl;
  } catch {
    return fallbackUrl;
  }
}

/**
 * 解析随工程打包的 8 首本地实测音频（同时兼容 Expo Web、Android Expo Go 与 Jest 测试环境）。
 */
export function resolveBundledAudioUri(key: BundledAudioKey): string {
  if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) {
    return `https://example.com/local-${key}.mp3`;
  }

  const fallback = 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3';
  try {
    switch (key) {
      case 'yellow':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/audio/yellow.mp3'), fallback) || fallback;
      case 'xiaobuwuqu':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/audio/xiaobuwuqu.mp3'), fallback) || fallback;
      case 'buweishei':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/audio/buweishei.mp3'), fallback) || fallback;
      case 'guduyule':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/audio/guduyule.mp3'), fallback) || fallback;
      case 'jianggushi':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/audio/jianggushi.mp3'), fallback) || fallback;
      case 'yuanyuchou':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/audio/yuanyuchou.mp3'), fallback) || fallback;
      case 'ainidekiru':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/audio/ainidekiru.mp3'), fallback) || fallback;
      case 'smooth':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/audio/smooth.ogg'), fallback) || fallback;
    }
  } catch {
    return fallback;
  }
}

/**
 * 解析从 MP3 内嵌 APIC 帧提取出的原版高清专辑封面。
 */
export function resolveBundledCoverUri(key: BundledAudioKey): string | undefined {
  if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) {
    return `https://example.com/cover-${key}.jpg`;
  }

  try {
    switch (key) {
      case 'buweishei':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/covers/buweishei.jpg'));
      case 'guduyule':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/covers/guduyule.jpg'));
      case 'jianggushi':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/covers/jianggushi.jpg'));
      case 'yuanyuchou':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/covers/yuanyuchou.jpg'));
      case 'ainidekiru':
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return resolveAssetModule(require('../../../assets/covers/ainidekiru.jpg'));
      default:
        return undefined;
    }
  } catch {
    return undefined;
  }
}
