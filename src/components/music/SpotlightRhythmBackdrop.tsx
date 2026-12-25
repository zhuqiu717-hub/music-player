import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  PixelRatio,
  StyleSheet,
  View,
} from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { LinearGradient } from 'expo-linear-gradient';

interface SpotlightRhythmBackdropProps {
  isPlaying: boolean;
  accentColor: string;
  bgColor?: string;
}

const STREAM_PARTICLE_COUNT = 6400;
const RIPPLE_PARTICLE_COUNT = 2400;
const TOTAL_PARTICLES = STREAM_PARTICLE_COUNT + RIPPLE_PARTICLE_COUNT;
const FLOATS_PER_VERTEX = 5; // aParam0 (vec4) + aKind (float)

function hexToRgbUnit(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!hex) return fallback;
  const cleaned = hex.trim().replace(/^#/, '');
  if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r / 255, g / 255, b / 255];
    }
  }
  return fallback;
}

/** 确定性伪随机生成器（Mulberry32），确保每次渲染都有细腻均匀的胶片颗粒分布 */
function createSeededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cachedParticleBuffer: Float32Array | null = null;

function getParticleVertexData(): Float32Array {
  if (cachedParticleBuffer) return cachedParticleBuffer;

  const rand = createSeededRandom(20261225);
  const data = new Float32Array(TOTAL_PARTICLES * FLOATS_PER_VERTEX);
  let offset = 0;

  // 1. 6,400 颗 S 型流动水纹微粒（双层波峰集中 + 边缘柔和雾散）
  for (let i = 0; i < STREAM_PARTICLE_COUNT; i += 1) {
    const u = rand();
    // 叠加两个均匀随机数形成近高斯分布，让主水流波脊颗粒极密、外缘如水墨雾散
    const gauss = (rand() + rand() + rand() - 1.5) / 1.5; // -1..1
    // 约 72% 落在细腻平行水纹带内，28% 作为外围细微弥散星尘颗粒
    const v = rand() < 0.72 ? gauss * 0.78 : (rand() * 2 - 1) * 1.18;
    const seed = rand();
    const layer = rand();

    data[offset++] = u;
    data[offset++] = v;
    data[offset++] = seed;
    data[offset++] = layer;
    data[offset++] = 0.0; // aKind = 0 (flowing water stream)
  }

  // 2. 2,400 颗右上角「石落湖面」同心扩散涟漪微粒
  for (let i = 0; i < RIPPLE_PARTICLE_COUNT; i += 1) {
    const angle = rand() * Math.PI * 2;
    const baseRadius = rand();
    const seed = rand();
    const ringBand = rand();

    data[offset++] = angle;
    data[offset++] = baseRadius;
    data[offset++] = seed;
    data[offset++] = ringBand;
    data[offset++] = 1.0; // aKind = 1 (lake ripple)
  }

  cachedParticleBuffer = data;
  return data;
}

const VERTEX_SHADER_SRC = `
precision highp float;

attribute vec4 aParam0;
attribute float aKind;

uniform float uTime;
uniform float uEnergy;
uniform float uAspect;
uniform float uPixelRatio;
uniform vec3 uAccent;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 pos = vec2(0.0);
  float alpha = 0.0;
  float pointSize = 1.6;
  vec3 col = vec3(0.5, 0.72, 0.96);

  // 经典梦境暗夜水纹色板：由当前专辑封面主色动态浸染（深暮色 -> 雾感主色 -> 暖珍珠月光白）
  vec3 deepIndigo = mix(vec3(0.11, 0.21, 0.44), uAccent * 0.58, 0.42);
  vec3 mistBlue   = mix(vec3(0.42, 0.65, 0.92), uAccent, 0.48);
  vec3 warmPearl  = mix(vec3(1.00, 0.94, 0.85), uAccent * 0.35 + vec3(0.76), 0.22);

  if (aKind < 0.5) {
    // =========================================================================
    // A. 高密度流动 S 型水波纹粒子（真实层流推进 + 细密平行焦散波脊）
    // =========================================================================
    float u0    = aParam0.x;
    float v     = aParam0.y;
    float seed  = aParam0.z;
    float layer = aParam0.w;

    float absV = abs(v);
    // 真实流体剪切：波带中心流速略快，外缘水雾流速稍慢
    float flowSpeed = 0.036 + 0.024 * clamp(1.0 - absV * 0.75, 0.0, 1.0) + seed * 0.008;
    float u = fract(u0 + uTime * flowSpeed);

    // 横向铺满并略微出画（-1.14 .. +1.14），避免边缘硬截断
    float x = mix(-1.14, 1.14, u);

    // 优雅蜿蜒的 S 型主河道（由左下微倾缓缓漫向中右侧）
    float spineY = -0.34
      + 0.22 * u
      + 0.20 * sin(u * 4.8 - uTime * 0.42)
      + 0.08 * cos(u * 8.6 + uTime * 0.26);

    // 河道宽窄随蜿蜒自然呼吸（前景下方略宽、远处略收）
    float halfWidth = 0.34 + 0.12 * sin(u * 3.8 + 0.9 - uTime * 0.3);

    // 平行细密焦散水波脊（类似参考图里的多道丝绸般发光涟漪条纹）
    float ripplePhase = v * 28.0 + sin(u * 6.5 - uTime * 0.55) * 3.2 - uTime * 1.65;
    float causticRidge = pow(0.5 + 0.5 * sin(ripplePhase), 2.1);

    // 垂直于水流方向的轻柔波浪起伏 + 细微颗粒抖动
    float microWave = 0.028 * sin(u * 13.0 - uTime * 1.15 + v * 5.0);
    float grainJitter = (seed - 0.5) * 0.035;

    float y = spineY + v * halfWidth + microWave + grainJitter;
    pos = vec2(x, y);

    // 边缘自然淡入淡出（无硬边框）
    float edgeFadeX = smoothstep(0.0, 0.14, u) * smoothstep(1.0, 0.86, u);
    float edgeFadeV = exp(-absV * absV * 2.15);

    // 沿着水流波峰与焦散脊叠加高光
    float crestLight = exp(-absV * absV * 9.5) * 0.78 + causticRidge * edgeFadeV * 0.56;
    float twinkle = 0.70 + 0.30 * sin(uTime * (1.8 + layer * 2.2) + seed * 62.8318);

    // 颜色从边缘深靛蓝 -> 中间冰蓝 -> 波脊暖珍珠光平滑过渡
    vec3 baseTone = mix(deepIndigo, mistBlue, smoothstep(0.08, 0.72, edgeFadeV + causticRidge * 0.35));
    col = mix(baseTone, warmPearl, smoothstep(0.42, 1.05, crestLight));

    alpha = (0.08 + 0.34 * crestLight + 0.14 * causticRidge * edgeFadeV) * edgeFadeX * twinkle;
    alpha *= mix(0.44, 1.0, uEnergy);

    // 高颗粒感微粒尺寸：绝大多数为极细 1.2~2.1px 颗粒，少数波脊亮粒到 2.8px
    pointSize = (1.15 + layer * 1.05 + smoothstep(0.65, 1.1, crestLight) * 0.75) * uPixelRatio;
  } else {
    // =========================================================================
    // B. 右上角「石头落入湖面」高密度同心扩散涟漪粒子
    // =========================================================================
    float baseAngle = aParam0.x;
    float r0        = aParam0.y;
    float seed      = aParam0.z;
    float ringBand  = aParam0.w;

    // 连续从落水点向外匀速偏缓扩散
    float r = fract(r0 + uTime * 0.068);
    // 非线性径向拉伸，越靠近外圈波纹间距微舒展
    float radius = 0.025 + pow(r, 0.92) * 0.74;

    // 细微水面折射切向漂移
    float angle = baseAngle + uTime * (0.045 + 0.025 * ringBand) + sin(r * 14.0) * 0.08;

    // 同心细密水波波峰聚集（多道清晰的粒子波纹圈）
    float waveRing = pow(0.5 + 0.5 * sin(r * 44.0 - uTime * 2.8), 2.4);
    float radialJitter = (seed - 0.5) * 0.022;
    float finalR = radius + radialJitter;

    // 按画布宽高比修正为正圆，锚定在右上角留白区域
    vec2 center = vec2(0.58, 0.44);
    vec2 delta = vec2(cos(angle) * finalR / max(uAspect, 0.5), sin(angle) * finalR);
    pos = center + delta;

    // 中心轻启 -> 中段清晰 -> 外缘水墨般消散
    float radialFade = smoothstep(0.0, 0.10, r) * (1.0 - smoothstep(0.38, 0.98, r));
    float twinkle = 0.68 + 0.32 * sin(uTime * 2.4 + seed * 62.8318);

    col = mix(deepIndigo, mistBlue, 0.45 + 0.45 * waveRing);
    col = mix(col, warmPearl, smoothstep(0.58, 0.98, waveRing) * (1.0 - r * 0.45));

    alpha = (0.05 + 0.36 * waveRing) * radialFade * twinkle;
    alpha *= mix(0.38, 1.0, uEnergy);

    pointSize = (1.1 + ringBand * 0.95 + waveRing * 0.65) * uPixelRatio;
  }

  gl_Position = vec4(pos, 0.0, 1.0);
  gl_PointSize = clamp(pointSize, 1.0, 7.5);
  vColor = col;
  vAlpha = clamp(alpha, 0.0, 0.85);
}
`;

const FRAGMENT_SHADER_SRC = `
precision mediump float;

varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float r2 = dot(d, d);
  if (r2 > 0.25) discard;

  // 柔和发光微粒核：保留清晰细腻颗粒感，同时消除硬锯齿方块
  float core = exp(-r2 * 15.5);
  gl_FragColor = vec4(vColor, vAlpha * core);
}
`;

function compileShader(
  gl: ExpoWebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * 实时 GPU 高密度流体微粒引擎（8,800 颗独立运动微粒）：
 * - 基于 expo-gl (Android OpenGL ES / Web WebGL) 单 DrawCall 实时计算，60fps 零卡顿
 * - 下半部与右侧：6,400 颗 S 型层流光带水纹微粒（暖珍珠白 / 冰雾蓝 / 暮夜靛蓝）
 * - 右上角：2,400 颗石落湖面同心扩散涟漪微粒
 * - 播放时流动扩散，暂停时带惯性缓缓减速并彻底静止，并自动停掉渲染循环节省能耗
 */
export function SpotlightRhythmBackdrop({
  isPlaying,
  accentColor,
  bgColor,
}: SpotlightRhythmBackdropProps) {
  const [glFailed, setGlFailed] = useState(false);

  const isPlayingRef = useRef(isPlaying);
  const accentRgbRef = useRef<[number, number, number]>(
    hexToRgbUnit(accentColor, [0.4, 0.62, 0.96])
  );
  const bgRgbRef = useRef<[number, number, number]>(
    hexToRgbUnit(bgColor, [0.055, 0.07, 0.11])
  );

  const rafIdRef = useRef<number | null>(null);
  const wakeRenderLoopRef = useRef<(() => void) | null>(null);
  const unmountedRef = useRef(false);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    wakeRenderLoopRef.current?.();
  }, [isPlaying]);

  useEffect(() => {
    accentRgbRef.current = hexToRgbUnit(accentColor, [0.4, 0.62, 0.96]);
    bgRgbRef.current = hexToRgbUnit(bgColor, [0.055, 0.07, 0.11]);
    wakeRenderLoopRef.current?.();
  }, [accentColor, bgColor]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, []);

  const handleContextCreate = useCallback((gl: ExpoWebGLRenderingContext) => {
    try {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
      if (!vs || !fs) {
        setGlFailed(true);
        return;
      }

      const program = gl.createProgram();
      if (!program) {
        setGlFailed(true);
        return;
      }

      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        setGlFailed(true);
        return;
      }

      gl.useProgram(program);

      const vertexBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, getParticleVertexData(), gl.STATIC_DRAW);

      const stride = FLOATS_PER_VERTEX * Float32Array.BYTES_PER_ELEMENT;
      const aParam0Loc = gl.getAttribLocation(program, 'aParam0');
      const aKindLoc = gl.getAttribLocation(program, 'aKind');

      if (aParam0Loc >= 0) {
        gl.enableVertexAttribArray(aParam0Loc);
        gl.vertexAttribPointer(aParam0Loc, 4, gl.FLOAT, false, stride, 0);
      }
      if (aKindLoc >= 0) {
        gl.enableVertexAttribArray(aKindLoc);
        gl.vertexAttribPointer(
          aKindLoc,
          1,
          gl.FLOAT,
          false,
          stride,
          4 * Float32Array.BYTES_PER_ELEMENT
        );
      }

      const uTimeLoc = gl.getUniformLocation(program, 'uTime');
      const uEnergyLoc = gl.getUniformLocation(program, 'uEnergy');
      const uAspectLoc = gl.getUniformLocation(program, 'uAspect');
      const uPixelRatioLoc = gl.getUniformLocation(program, 'uPixelRatio');
      const uAccentLoc = gl.getUniformLocation(program, 'uAccent');

      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      // 加法光晕混合：暗底上高密度重叠加粒自然呈现月光波纹质感
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      let simTime = 1.4;
      let currentSpeed = isPlayingRef.current ? 1.0 : 0.0;
      let currentEnergy = isPlayingRef.current ? 1.0 : 0.35;
      let curAccent: [number, number, number] = [...accentRgbRef.current];
      let lastFrameTs = 0;

      const dpr = Math.min(2.4, Math.max(1, PixelRatio.get()));

      const renderFrame = (ts: number) => {
        if (unmountedRef.current) return;

        const dtSec = lastFrameTs > 0 ? Math.min(0.05, (ts - lastFrameTs) / 1000) : 0.016;
        lastFrameTs = ts;

        const playing = isPlayingRef.current;
        const targetSpeed = playing ? 1.0 : 0.0;
        const targetEnergy = playing ? 1.0 : 0.32;

        // 真实物理惯性加减速 + 专辑主色平滑浸染（切歌时粒子色调如墨汁缓缓晕开）
        const damping = 1 - Math.exp(-dtSec * (playing ? 3.8 : 2.8));
        const colorDamping = 1 - Math.exp(-dtSec * 2.2);
        currentSpeed += (targetSpeed - currentSpeed) * damping;
        currentEnergy += (targetEnergy - currentEnergy) * damping;
        const [tr, tg, tb] = accentRgbRef.current;
        curAccent[0] += (tr - curAccent[0]) * colorDamping;
        curAccent[1] += (tg - curAccent[1]) * colorDamping;
        curAccent[2] += (tb - curAccent[2]) * colorDamping;
        simTime += dtSec * currentSpeed;

        const w = gl.drawingBufferWidth || 1;
        const h = gl.drawingBufferHeight || 1;
        gl.viewport(0, 0, w, h);

        const [bgR, bgG, bgB] = bgRgbRef.current;
        gl.clearColor(bgR, bgG, bgB, 1.0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);

        if (uTimeLoc) gl.uniform1f(uTimeLoc, simTime);
        if (uEnergyLoc) gl.uniform1f(uEnergyLoc, currentEnergy);
        if (uAspectLoc) gl.uniform1f(uAspectLoc, w / Math.max(1, h));
        if (uPixelRatioLoc) gl.uniform1f(uPixelRatioLoc, dpr);
        if (uAccentLoc) {
          gl.uniform3f(uAccentLoc, curAccent[0], curAccent[1], curAccent[2]);
        }

        gl.drawArrays(gl.POINTS, 0, TOTAL_PARTICLES);
        if (typeof gl.endFrameEXP === 'function') {
          gl.endFrameEXP();
        }

        const colorSettled =
          Math.abs(curAccent[0] - tr) < 0.004 &&
          Math.abs(curAccent[1] - tg) < 0.004 &&
          Math.abs(curAccent[2] - tb) < 0.004;

        const settled =
          !playing &&
          colorSettled &&
          currentSpeed < 0.002 &&
          Math.abs(currentEnergy - targetEnergy) < 0.004;

        if (settled) {
          rafIdRef.current = null;
          lastFrameTs = 0;
          return;
        }

        rafIdRef.current = requestAnimationFrame(renderFrame);
      };

      const wakeLoop = () => {
        if (unmountedRef.current) return;
        if (rafIdRef.current === null) {
          lastFrameTs = 0;
          rafIdRef.current = requestAnimationFrame(renderFrame);
        }
      };

      wakeRenderLoopRef.current = wakeLoop;
      wakeLoop();
    } catch {
      setGlFailed(true);
    }
  }, []);

  const isJest =
    typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {!glFailed && !isJest ? (
        <GLView
          style={StyleSheet.absoluteFill}
          onContextCreate={handleContextCreate}
        />
      ) : null}

      {/* 极克制的左上柔暗护眼遮罩，保证封面与歌词清晰度，同时完整呈现右侧与下方流动微粒 */}
      <LinearGradient
        colors={[
          'rgba(5, 8, 14, 0.42)',
          'rgba(5, 8, 14, 0.08)',
          'rgba(5, 8, 14, 0.28)',
        ]}
        locations={[0, 0.55, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

interface MiniLiveEqualizerProps {
  isPlaying: boolean;
  color: string;
}

/**
 * 顶部「正在播放 / 已暂停」旁的 3 颗细粒律动指示点：播放时波浪起伏，暂停时静止。
 */
export function MiniLiveEqualizer({ isPlaying, color }: MiniLiveEqualizerProps) {
  const dots = useRef([
    new Animated.Value(0),
    new Animated.Value(0),
    new Animated.Value(0),
  ]).current;

  useEffect(() => {
    if (!isPlaying) {
      dots.forEach((d) => d.stopAnimation());
      Animated.parallel(
        dots.map((d) =>
          Animated.timing(d, {
            toValue: 0,
            duration: 240,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          })
        )
      ).start();
      return;
    }

    const loops = dots.map((d, i) =>
      Animated.sequence([
        Animated.delay(i * 140),
        Animated.loop(
          Animated.sequence([
            Animated.timing(d, {
              toValue: 1,
              duration: 520,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(d, {
              toValue: 0,
              duration: 520,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ])
        ),
      ])
    );

    loops.forEach((l) => l.start());
    return () => {
      loops.forEach((l) => l.stop());
    };
  }, [isPlaying, dots]);

  return (
    <View style={styles.miniDotWave}>
      {dots.map((val, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.miniDot,
            {
              backgroundColor: color,
              opacity: val.interpolate({
                inputRange: [0, 1],
                outputRange: [0.42, 1],
              }),
              transform: [
                {
                  translateY: val.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1.2, -2.2],
                  }),
                },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  miniDotWave: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    height: 12,
  },
  miniDot: {
    width: 2.6,
    height: 2.6,
    borderRadius: 1.3,
  },
});
