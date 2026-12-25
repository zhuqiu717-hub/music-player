import { extractDominantColorsFromJpeg } from '../jpegDominantColor';

describe('extractDominantColorsFromJpeg', () => {
  it('应能从项目真实专辑封面 JPEG 中解码并提取出有效的主色与辅色', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as any;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as any;
    const coverPath = path.resolve(
      (globalThis as any).process.cwd(),
      'assets/covers/ainidekiru.jpg'
    );
    const buf = fs.readFileSync(coverPath);
    const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);

    const res = extractDominantColorsFromJpeg(bytes);
    expect(res).not.toBeNull();
    expect(res!.primary).toHaveLength(3);
    expect(res!.secondary).toHaveLength(3);
    for (const c of [...res!.primary, ...res!.secondary]) {
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(255);
    }
  });

  it('非法非 JPEG 数据应安全返回 null', () => {
    expect(extractDominantColorsFromJpeg(new Uint8Array([0, 1, 2, 3]))).toBeNull();
  });
});
