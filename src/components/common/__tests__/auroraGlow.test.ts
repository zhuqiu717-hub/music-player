import { getGlowTextStyle } from '@/components/common/AuroraGlassSurface';
import { useSettingsStore } from '@/store/settingsStore';

jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  StyleSheet: {
    absoluteFill: {},
    hairlineWidth: 0.5,
    create: <T,>(styles: T): T => styles,
  },
  View: 'View',
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

describe('auroraGlowUi & getGlowTextStyle', () => {
  beforeEach(() => {
    useSettingsStore.setState({ auroraGlowUi: true });
  });

  it('不发光模式（enabled=false）应严格返回空样式对象', () => {
    expect(getGlowTextStyle(false)).toEqual({});
    expect(getGlowTextStyle(false, { intensity: 'strong', color: '#FFFFFF' })).toEqual({});
  });

  it('发光模式（enabled=true）应按强度档位返回对应柔光阴影样式', () => {
    const subtle = getGlowTextStyle(true, { intensity: 'subtle' });
    const medium = getGlowTextStyle(true, { intensity: 'medium' });
    const strong = getGlowTextStyle(true, { intensity: 'strong', color: '#77FFD9' });

    expect(subtle.textShadowRadius).toBeGreaterThan(0);
    expect(medium.textShadowRadius).toBeGreaterThan(subtle.textShadowRadius!);
    expect(strong.textShadowRadius).toBeGreaterThanOrEqual(medium.textShadowRadius!);
    expect(strong.textShadowColor).toBe('#77FFD9');
  });

  it('settingsStore 应支持在发光与不发光模式之间切换', async () => {
    expect(useSettingsStore.getState().auroraGlowUi).toBe(true);
    await useSettingsStore.getState().setAuroraGlowUi(false);
    expect(useSettingsStore.getState().auroraGlowUi).toBe(false);
    await useSettingsStore.getState().setAuroraGlowUi(true);
    expect(useSettingsStore.getState().auroraGlowUi).toBe(true);
  });
});
