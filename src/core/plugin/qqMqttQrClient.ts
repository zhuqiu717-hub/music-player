/**
 * 极简 MQTT 5.0 over WebSocket 客户端，专用于 QQ 音乐 App 扫码登录通道：
 * wss://mu.y.qq.com/ws/handshake
 *
 * 零外部依赖，兼容 React Native (Hermes) 与 Node/Jest 环境。
 */

export interface QqQrMqttCookies {
  qqmusic_uin?: { value?: string };
  qqmusic_key?: { value?: string };
  [key: string]: { value?: string } | undefined;
}

export type QqQrMqttStatus = 'waiting' | 'scanned' | 'expired' | 'error';

export interface QqQrMqttSession {
  readonly status: QqQrMqttStatus;
  readonly cookies: QqQrMqttCookies | null;
  readonly error: string | null;
  close: () => void;
}

export interface MinimalWebSocket {
  binaryType: string;
  onopen: ((ev?: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev?: unknown) => void) | null;
  onclose: ((ev?: unknown) => void) | null;
  send: (data: ArrayBuffer | Uint8Array) => void;
  close: () => void;
}

export type WebSocketFactory = (
  url: string,
  protocols: string[],
  headers: Record<string, string>
) => MinimalWebSocket;

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

const QQ_MQTT_HEADERS: Record<string, string> = {
  Origin: 'https://y.qq.com',
  Referer: 'https://y.qq.com/',
  'User-Agent': DESKTOP_UA,
};

function defaultWebSocketFactory(
  url: string,
  protocols: string[],
  headers: Record<string, string>
): MinimalWebSocket {
  const WS = globalThis.WebSocket as unknown as new (
    u: string,
    p?: string | string[],
    opts?: { headers?: Record<string, string> }
  ) => MinimalWebSocket;
  if (typeof WS !== 'function') {
    throw new Error('当前运行环境不支持 WebSocket');
  }
  try {
    // React Native 原生 WebSocket 支持第 3 参数传入自定义 headers
    return new WS(url, protocols, { headers });
  } catch {
    return new WS(url, protocols);
  }
}

// ==================== UTF-8 & MQTT 5.0 编解码工具 ====================

function utf8Encode(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const encoded = unescape(encodeURIComponent(str));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    out[i] = encoded.charCodeAt(i);
  }
  return out;
}

function utf8Decode(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8').decode(bytes);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += `%${bytes[i].toString(16).padStart(2, '0')}`;
  }
  return decodeURIComponent(binary);
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function encodeVarInt(value: number): Uint8Array {
  const bytes: number[] = [];
  let x = value;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encodedByte |= 0x80;
    bytes.push(encodedByte);
  } while (x > 0);
  return new Uint8Array(bytes);
}

function decodeVarInt(buf: Uint8Array, offset: number): { value: number; nextOffset: number } | null {
  let multiplier = 1;
  let value = 0;
  let idx = offset;
  for (let i = 0; i < 4; i += 1) {
    if (idx >= buf.length) return null;
    const encodedByte = buf[idx++];
    value += (encodedByte & 0x7f) * multiplier;
    if ((encodedByte & 0x80) === 0) {
      return { value, nextOffset: idx };
    }
    multiplier *= 128;
  }
  return null;
}

function encodeUtf8Field(str: string): Uint8Array {
  const raw = utf8Encode(str);
  const out = new Uint8Array(2 + raw.length);
  out[0] = (raw.length >> 8) & 0xff;
  out[1] = raw.length & 0xff;
  out.set(raw, 2);
  return out;
}

function decodeUtf8Field(buf: Uint8Array, offset: number): { value: string; nextOffset: number } | null {
  if (offset + 2 > buf.length) return null;
  const len = (buf[offset] << 8) | buf[offset + 1];
  const end = offset + 2 + len;
  if (end > buf.length) return null;
  return { value: utf8Decode(buf.subarray(offset + 2, end)), nextOffset: end };
}

function encodeUserProperty(key: string, val: string): Uint8Array {
  return concatBytes(new Uint8Array([0x26]), encodeUtf8Field(key), encodeUtf8Field(val));
}

function encodeAuthMethodProperty(method: string): Uint8Array {
  return concatBytes(new Uint8Array([0x15]), encodeUtf8Field(method));
}

function buildConnectPacket(clientId: string, qrcodeId: string): Uint8Array {
  const propsBody = concatBytes(
    encodeAuthMethodProperty('pass'),
    encodeUserProperty('tmeAppID', 'qqmusic'),
    encodeUserProperty('business', 'management'),
    encodeUserProperty('hashTag', qrcodeId),
    encodeUserProperty('clientTag', 'management.user'),
    encodeUserProperty('userID', qrcodeId)
  );
  const props = concatBytes(encodeVarInt(propsBody.length), propsBody);

  const variableHeader = concatBytes(
    encodeUtf8Field('MQTT'),
    new Uint8Array([
      5, // Protocol Level = 5 (MQTT 5.0)
      0x02, // Connect Flags = Clean Start
      0x00,
      45, // Keep Alive = 45s
    ]),
    props
  );

  const payload = encodeUtf8Field(clientId);
  const remaining = concatBytes(variableHeader, payload);
  return concatBytes(new Uint8Array([0x10]), encodeVarInt(remaining.length), remaining);
}

function buildSubscribePacket(packetId: number, topic: string): Uint8Array {
  const propsBody = concatBytes(
    encodeUserProperty('authorization', 'tmelogin'),
    encodeUserProperty('pubsub', 'unicast')
  );
  const props = concatBytes(encodeVarInt(propsBody.length), propsBody);

  const variableHeader = concatBytes(
    new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]),
    props
  );
  const payload = concatBytes(encodeUtf8Field(topic), new Uint8Array([0x00])); // QoS 0
  const remaining = concatBytes(variableHeader, payload);
  return concatBytes(new Uint8Array([0x82]), encodeVarInt(remaining.length), remaining);
}

const PINGREQ_PACKET = new Uint8Array([0xc0, 0x00]);

interface ParsedProperties {
  serverReference?: string;
  userProperties: Record<string, string>;
}

function parseProperties(buf: Uint8Array, offset: number): { props: ParsedProperties; nextOffset: number } | null {
  const lenInfo = decodeVarInt(buf, offset);
  if (!lenInfo) return null;
  const end = lenInfo.nextOffset + lenInfo.value;
  if (end > buf.length) return null;

  const props: ParsedProperties = { userProperties: {} };
  let idx = lenInfo.nextOffset;

  while (idx < end) {
    const propId = buf[idx++];
    switch (propId) {
      // 1-byte integer properties
      case 0x01:
      case 0x17:
      case 0x19:
      case 0x24:
      case 0x25:
      case 0x28:
      case 0x29:
      case 0x2a:
        idx += 1;
        break;
      // 2-byte integer properties
      case 0x13:
      case 0x21:
      case 0x22:
      case 0x23:
        idx += 2;
        break;
      // 4-byte integer properties
      case 0x02:
      case 0x11:
      case 0x18:
      case 0x27:
        idx += 4;
        break;
      // Variable byte integer
      case 0x0b: {
        const v = decodeVarInt(buf, idx);
        if (!v) return null;
        idx = v.nextOffset;
        break;
      }
      // Binary data
      case 0x09:
      case 0x16: {
        if (idx + 2 > end) return null;
        const bLen = (buf[idx] << 8) | buf[idx + 1];
        idx += 2 + bLen;
        break;
      }
      // UTF-8 string
      case 0x03:
      case 0x08:
      case 0x12:
      case 0x15:
      case 0x1a:
      case 0x1c:
      case 0x1f: {
        const s = decodeUtf8Field(buf, idx);
        if (!s) return null;
        if (propId === 0x1c) {
          props.serverReference = s.value;
        }
        idx = s.nextOffset;
        break;
      }
      // User property (UTF-8 string pair)
      case 0x26: {
        const k = decodeUtf8Field(buf, idx);
        if (!k) return null;
        const v = decodeUtf8Field(buf, k.nextOffset);
        if (!v) return null;
        props.userProperties[k.value] = v.value;
        idx = v.nextOffset;
        break;
      }
      default:
        // 遇到未知属性直接跳到属性区结尾，避免解析卡死
        idx = end;
        break;
    }
  }

  return { props, nextOffset: end };
}

function randomClientId(): string {
  const hex = () => Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');
  return `hmn-${hex()}-${hex()}`;
}

function toUint8Array(data: unknown): Uint8Array | null {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  return null;
}

/**
 * 连接到 QQ 音乐 MQTT v5 扫码监听通道，支持服务端 156/157 Server Reference 重定向重试。
 */
export async function connectQqQrMqttChannel(
  qrcodeId: string,
  wsFactory: WebSocketFactory = defaultWebSocketFactory,
  signal?: AbortSignal
): Promise<QqQrMqttSession> {
  let path = '/ws/handshake';
  const topic = `management.qrcode_login/${qrcodeId}`;

  for (let attempt = 0; attempt <= 3; attempt += 1) {
    if (signal?.aborted) {
      throw new Error('QQ 音乐扫码连接已取消');
    }
    let status: QqQrMqttStatus = 'waiting';
    let cookies: QqQrMqttCookies | null = null;
    let error: string | null = null;
    let closed = false;
    let connackReasonCode: number | null = null;
    let connackServerRef: string | undefined;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const ws = wsFactory(`wss://mu.y.qq.com${path}`, ['mqtt'], QQ_MQTT_HEADERS);
    ws.binaryType = 'arraybuffer';

    const close = () => {
      if (closed) return;
      closed = true;
      clearTimeout(expireTimer);
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      try {
        ws.close();
      } catch {
        // ignore
      }
    };

    const onAbort = () => {
      status = 'expired';
      close();
    };
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const expireTimer = setTimeout(() => {
      status = 'expired';
      close();
    }, 180_000);

    let recvBuffer: Uint8Array = new Uint8Array(0);

    try {
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const finish = (err?: Error) => {
          if (settled) return;
          settled = true;
          clearTimeout(connectTimeout);
          if (err) reject(err);
          else resolve();
        };

        const connectTimeout = setTimeout(() => {
          finish(new Error('QQ 音乐扫码通道连接超时，请重试'));
        }, 10_000);

        ws.onopen = () => {
          try {
            ws.send(buildConnectPacket(randomClientId(), qrcodeId));
          } catch (e) {
            finish(e instanceof Error ? e : new Error(String(e)));
          }
        };

        ws.onerror = () => {
          const msg = 'QQ 音乐扫码连接中断，请刷新二维码';
          if (!closed && !cookies) {
            status = 'error';
            error = msg;
          }
          if (settled) {
            close();
          } else {
            finish(new Error(msg));
          }
        };

        ws.onclose = () => {
          if (!closed && !cookies && (status === 'waiting' || status === 'scanned')) {
            status = 'error';
            error = error || 'QQ 音乐扫码连接已关闭，请刷新二维码';
          }
          if (settled) {
            close();
          } else {
            finish(new Error(error || 'QQ 音乐扫码通道已关闭'));
          }
        };

        ws.onmessage = (event) => {
          const chunk = toUint8Array(event.data);
          if (!chunk || chunk.length === 0) return;
          recvBuffer = concatBytes(recvBuffer, chunk);

          while (recvBuffer.length >= 2) {
            const firstByte = recvBuffer[0];
            const packetType = (firstByte >> 4) & 0x0f;
            const remInfo = decodeVarInt(recvBuffer, 1);
            if (!remInfo) {
              // 畸形 >4 字节剩余长度直接判定协议错误，防止死循环卡死
              if (recvBuffer.length >= 5) {
                status = 'error';
                error = 'QQ 音乐扫码通道数据异常，请刷新二维码';
                close();
                finish(new Error(error));
              }
              break;
            }
            const packetEnd = remInfo.nextOffset + remInfo.value;
            if (recvBuffer.length < packetEnd) break;

            const body = recvBuffer.subarray(remInfo.nextOffset, packetEnd);
            recvBuffer =
              packetEnd === recvBuffer.length
                ? new Uint8Array(0)
                : recvBuffer.subarray(packetEnd);

            // 2 = CONNACK
            if (packetType === 2) {
              if (body.length < 2) {
                finish(new Error('QQ 音乐扫码通道握手响应无效'));
                return;
              }
              connackReasonCode = body[1];
              const parsed = body.length > 2 ? parseProperties(body, 2) : null;
              connackServerRef = parsed?.props.serverReference;

              if (connackReasonCode !== 0) {
                finish(new Error(`QQ 音乐扫码通道握手被拒绝 (${connackReasonCode})`));
                return;
              }

              // 握手成功，订阅二维码主题并开启心跳
              try {
                ws.send(buildSubscribePacket(1, topic));
              } catch (e) {
                finish(e instanceof Error ? e : new Error(String(e)));
                return;
              }
              if (pingTimer) clearInterval(pingTimer);
              pingTimer = setInterval(() => {
                if (!closed) {
                  try {
                    ws.send(PINGREQ_PACKET);
                  } catch {
                    // ignore
                  }
                }
              }, 30_000);
              continue;
            }

            // 9 = SUBACK
            if (packetType === 9) {
              if (body.length < 3) {
                finish(new Error('QQ 音乐扫码状态订阅失败'));
                return;
              }
              const parsed = parseProperties(body, 2);
              const reasonOffset = parsed ? parsed.nextOffset : 3;
              const reasonCode = body[reasonOffset] ?? 128;
              if (reasonCode >= 128) {
                finish(new Error('QQ 音乐扫码状态订阅被拒绝，请重试'));
              } else {
                finish();
              }
              continue;
            }

            // 3 = PUBLISH
            if (packetType === 3) {
              if (closed || cookies) continue;
              const qos = (firstByte >> 1) & 0x03;
              const topicInfo = decodeUtf8Field(body, 0);
              if (!topicInfo) continue;
              let cursor = topicInfo.nextOffset;
              if (qos > 0) cursor += 2; // Packet Identifier
              const propsInfo = parseProperties(body, cursor);
              if (!propsInfo) continue;

              if (topicInfo.value !== topic) continue;
              const msgType = propsInfo.props.userProperties.type;
              const payloadBytes = body.subarray(propsInfo.nextOffset);

              if (msgType === 'scanned') {
                status = 'scanned';
              } else if (msgType === 'canceled' || msgType === 'timeout') {
                status = 'expired';
                close();
              } else if (msgType === 'loginFailed') {
                status = 'error';
                error = 'QQ 音乐 App 登录失败，请刷新二维码';
                close();
              } else if (msgType === 'cookies') {
                try {
                  const json = JSON.parse(utf8Decode(payloadBytes)) as {
                    cookies?: QqQrMqttCookies;
                  };
                  const parsedCookies = json?.cookies;
                  if (!parsedCookies?.qqmusic_uin?.value || !parsedCookies?.qqmusic_key?.value) {
                    throw new Error('缺少 qqmusic_uin 或 qqmusic_key');
                  }
                  cookies = parsedCookies;
                } catch {
                  status = 'error';
                  error = 'QQ 音乐 App 返回的登录信息不完整，请重新扫码';
                }
                close();
              }
            }
          }
        };
      });

      return {
        get status() {
          return status;
        },
        get cookies() {
          return cookies;
        },
        get error() {
          return error;
        },
        close,
      };
    } catch (err) {
      close();
      const canRedirect =
        (connackReasonCode === 156 || connackReasonCode === 157) &&
        typeof connackServerRef === 'string' &&
        /^[a-zA-Z0-9.:-]{1,200}$/.test(connackServerRef) &&
        attempt < 3;

      if (!canRedirect) {
        throw err;
      }

      const parts = path.split('/');
      if (parts.length > 0 && parts[parts.length - 1].includes(':')) {
        parts.pop();
      }
      parts.push(connackServerRef!);
      path = parts.join('/');
    }
  }

  throw new Error('QQ 音乐扫码通道重定向次数过多，请重试');
}
