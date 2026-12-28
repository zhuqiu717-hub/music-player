/**
 * 将多歌手拼接字符串拆分为独立歌手列表：
 * 支持 "周杰伦 / 费玉清"、"A、B"、"A, B"、"A & B"、"A feat. B"、"A x B" 等常见格式。
 */
export function splitArtists(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  const parts = raw
    .split(/\s*(?:\/|、|,|，|;|；|\s+&\s+|\s+feat\.?\s+|\s+ft\.?\s+|\s+featuring\s+|\s+[x×]\s+)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const name of parts) {
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(name);
    }
  }
  return unique.length > 0 ? unique : [raw.trim()];
}
