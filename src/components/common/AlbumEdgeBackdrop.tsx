import React, { useMemo, useState } from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useArtworkPalette } from '@/utils/artworkColor';
import { getOptimizedCoverUrl } from '@/utils/mediaHelpers';

interface AlbumEdgeBackdropProps {
  uri: string;
  blurRadius: number;
  opacity: number;
}

/** 每侧向内微裁 3.5%，自动裁掉老专辑/扫描封面自带的黑边或白边 */
const INNER_CROP_RATIO = 0.035;

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function rgbToRgba(rgb: [number, number, number], alpha: number): string {
  const safeAlpha = Math.max(0, Math.min(1, Number(alpha.toFixed(4))));
  return `rgba(${clampByte(rgb[0])}, ${clampByte(rgb[1])}, ${clampByte(rgb[2])}, ${safeAlpha})`;
}

/**
 * 外缘自然景深演色：保留边缘真实色相，向屏幕最外端做轻微沉降与柔和润色，避免死板平涂。
 */
function deepenEdgeColor(
  rgb: [number, number, number],
  factor = 0.72
): [number, number, number] {
  return [
    clampByte(rgb[0] * factor),
    clampByte(rgb[1] * factor),
    clampByte(rgb[2] * factor),
  ];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t = 0.5
): [number, number, number] {
  return [
    clampByte(a[0] * (1 - t) + b[0] * t),
    clampByte(a[1] * (1 - t) + b[1] * t),
    clampByte(a[2] * (1 - t) + b[2] * t),
  ];
}

/**
 * 专辑封面「微裁去黑边 + 沿对应边缘自然模糊拓展 + 1px 级分界线微融」背景组件：
 * - 专辑主体与镜像延伸区同步向内微裁 3.5%，彻底切除专辑自带黑边/白边，并保证两侧在干净画面像素上 1:1 严丝合缝对接；
 * - 竖屏（上下留白）：上方沿裁剪后的顶边镜像柔焦延展 + 顶边/左上/右上真实边缘色自然渐变；
 *   下方沿裁剪后的底边镜像柔焦延展 + 底边/左下/右下真实边缘色自然渐变；
 * - 横屏（左右留白）：左侧沿裁剪后的左边镜像柔焦延展 + 左边/左上/左下真实边缘色自然渐变；
 *   右侧沿裁剪后的右边镜像柔焦延展 + 右边/右上/右下真实边缘色自然渐变；
 * - 分界线仅做 1px 半径极细抗锯齿微融，完全不糊专辑封面主体。
 */
export const AlbumEdgeBackdrop = React.memo(function AlbumEdgeBackdrop({
  uri,
  blurRadius,
  opacity,
}: AlbumEdgeBackdropProps) {
  const windowDims = useWindowDimensions();
  const [boxSize, setBoxSize] = useState({
    width: windowDims.width,
    height: windowDims.height,
  });

  const palette = useArtworkPalette(uri);
  const edges = palette.edges;
  const edgeBlurUri = useMemo(() => getOptimizedCoverUrl(uri, 160) || uri, [uri]);

  const width = boxSize.width > 0 ? boxSize.width : windowDims.width;
  const height = boxSize.height > 0 ? boxSize.height : windowDims.height;
  const squareSize = Math.max(1, Math.min(width, height));
  const isPortrait = height > width + 2;
  const isLandscape = width > height + 2;
  const gapY = Math.max(0, (height - squareSize) / 2);
  const gapX = Math.max(0, (width - squareSize) / 2);

  // 向内微裁 3.5% 的实际绘制尺寸与偏移（彻底去掉专辑自带黑边，且居中封面与镜像延伸区像素级对齐）
  const croppedImgSize = Math.round(squareSize / (1 - INNER_CROP_RATIO * 2));
  const cropOffset = Math.round((croppedImgSize - squareSize) / 2);

  // 延伸区镜像底图尺寸与裁切偏移：翻转后黑边落到接缝侧，再用负边距裁除，确保干净边缘像素紧贴分界线
  const extImgH = Math.max(croppedImgSize, Math.round((gapY + cropOffset) * 1.3));
  const extCropY = Math.round(extImgH * INNER_CROP_RATIO);
  const extImgW = Math.max(croppedImgSize, Math.round((gapX + cropOffset) * 1.3));
  const extCropX = Math.round(extImgW * INNER_CROP_RATIO);

  // 延伸区采用大半径柔焦，让镜像边缘像素自然化开成雾面光感
  const extensionBlur =
    Platform.OS === 'web'
      ? Math.max(38, blurRadius + 28)
      : Math.max(22, Math.min(34, blurRadius + 16));

  // 1px 级分界线微融带（左右/上下各仅 ~1px 像素点扩散，总厚 2.5px，零模糊侵入封面）
  const seamHalf = 1.25;
  const seamThickness = 2.5;

  const topDeep = deepenEdgeColor(edges.top, 0.68);
  const bottomDeep = deepenEdgeColor(edges.bottom, 0.68);
  const leftDeep = deepenEdgeColor(edges.left, 0.68);
  const rightDeep = deepenEdgeColor(edges.right, 0.68);
  const midBlend = isLandscape
    ? mixRgb(edges.left, edges.right, 0.5)
    : mixRgb(edges.top, edges.bottom, 0.5);

  const seamLineColors = (rgb: [number, number, number]) =>
    [
      rgbToRgba(rgb, 0),
      rgbToRgba(rgb, 0.45),
      rgbToRgba(rgb, 0.72),
      rgbToRgba(rgb, 0.45),
      rgbToRgba(rgb, 0),
    ] as const;
  const seamLineLocs = [0, 0.3, 0.5, 0.7, 1] as const;

  return (
    <View
      pointerEvents="none"
      renderToHardwareTextureAndroid
      style={[StyleSheet.absoluteFill, { opacity, overflow: 'hidden' }]}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        const h = Math.round(e.nativeEvent.layout.height);
        if (
          w > 0 &&
          h > 0 &&
          (Math.abs(w - boxSize.width) > 1 || Math.abs(h - boxSize.height) > 1)
        ) {
          setBoxSize({ width: w, height: h });
        }
      }}
    >
      {/* 1. 底层方向性真实边缘色柔和底幕 */}
      <LinearGradient
        colors={
          isLandscape
            ? [
                rgbToRgba(leftDeep, 1),
                rgbToRgba(edges.left, 1),
                rgbToRgba(midBlend, 1),
                rgbToRgba(edges.right, 1),
                rgbToRgba(rightDeep, 1),
              ]
            : [
                rgbToRgba(topDeep, 1),
                rgbToRgba(edges.top, 1),
                rgbToRgba(midBlend, 1),
                rgbToRgba(edges.bottom, 1),
                rgbToRgba(bottomDeep, 1),
              ]
        }
        locations={[0, 0.22, 0.5, 0.78, 1]}
        start={isLandscape ? { x: 0, y: 0.5 } : { x: 0.5, y: 0 }}
        end={isLandscape ? { x: 1, y: 0.5 } : { x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* 2. 竖屏模式：顶/底边同步去黑边裁剪后镜像柔焦拓展 */}
      {isPortrait && gapY > 0 ? (
        <>
          <View
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: gapY,
              overflow: 'hidden',
            }}
          >
            <Image
              source={{ uri: edgeBlurUri }}
              blurRadius={extensionBlur}
              resizeMode="cover"
              resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
              style={{
                position: 'absolute',
                left: -cropOffset,
                bottom: -extCropY,
                width: croppedImgSize,
                height: extImgH,
                transform: [{ scaleY: -1 }],
              }}
            />
            <LinearGradient
              colors={[
                rgbToRgba(topDeep, 0.74),
                rgbToRgba(edges.top, 0.28),
                rgbToRgba(edges.top, 0.04),
              ]}
              locations={[0, 0.56, 1]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={[
                rgbToRgba(edges.topLeft, 0.34),
                'rgba(0,0,0,0)',
                rgbToRgba(edges.topRight, 0.34),
              ]}
              locations={[0, 0.5, 1]}
              start={{ x: 0, y: 0.25 }}
              end={{ x: 1, y: 0.75 }}
              style={StyleSheet.absoluteFill}
            />
          </View>

          <View
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              height: gapY,
              overflow: 'hidden',
            }}
          >
            <Image
              source={{ uri: edgeBlurUri }}
              blurRadius={extensionBlur}
              resizeMode="cover"
              resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
              style={{
                position: 'absolute',
                left: -cropOffset,
                top: -extCropY,
                width: croppedImgSize,
                height: extImgH,
                transform: [{ scaleY: -1 }],
              }}
            />
            <LinearGradient
              colors={[
                rgbToRgba(edges.bottom, 0.04),
                rgbToRgba(edges.bottom, 0.28),
                rgbToRgba(bottomDeep, 0.76),
              ]}
              locations={[0, 0.44, 1]}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={[
                rgbToRgba(edges.bottomLeft, 0.34),
                'rgba(0,0,0,0)',
                rgbToRgba(edges.bottomRight, 0.34),
              ]}
              locations={[0, 0.5, 1]}
              start={{ x: 0, y: 0.75 }}
              end={{ x: 1, y: 0.25 }}
              style={StyleSheet.absoluteFill}
            />
          </View>
        </>
      ) : null}

      {/* 3. 横屏模式：左/右边同步去黑边裁剪后镜像柔焦拓展 */}
      {isLandscape && gapX > 0 ? (
        <>
          <View
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: 0,
              width: gapX,
              overflow: 'hidden',
            }}
          >
            <Image
              source={{ uri: edgeBlurUri }}
              blurRadius={extensionBlur}
              resizeMode="cover"
              resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
              style={{
                position: 'absolute',
                top: -cropOffset,
                right: -extCropX,
                width: extImgW,
                height: croppedImgSize,
                transform: [{ scaleX: -1 }],
              }}
            />
            <LinearGradient
              colors={[
                rgbToRgba(leftDeep, 0.74),
                rgbToRgba(edges.left, 0.28),
                rgbToRgba(edges.left, 0.04),
              ]}
              locations={[0, 0.56, 1]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={[
                rgbToRgba(edges.topLeft, 0.34),
                'rgba(0,0,0,0)',
                rgbToRgba(edges.bottomLeft, 0.34),
              ]}
              locations={[0, 0.5, 1]}
              start={{ x: 0.25, y: 0 }}
              end={{ x: 0.75, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </View>

          <View
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              right: 0,
              width: gapX,
              overflow: 'hidden',
            }}
          >
            <Image
              source={{ uri: edgeBlurUri }}
              blurRadius={extensionBlur}
              resizeMode="cover"
              resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
              style={{
                position: 'absolute',
                top: -cropOffset,
                left: -extCropX,
                width: extImgW,
                height: croppedImgSize,
                transform: [{ scaleX: -1 }],
              }}
            />
            <LinearGradient
              colors={[
                rgbToRgba(edges.right, 0.04),
                rgbToRgba(edges.right, 0.28),
                rgbToRgba(rightDeep, 0.74),
              ]}
              locations={[0, 0.44, 1]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
            <LinearGradient
              colors={[
                rgbToRgba(edges.topRight, 0.34),
                'rgba(0,0,0,0)',
                rgbToRgba(edges.bottomRight, 0.34),
              ]}
              locations={[0, 0.5, 1]}
              start={{ x: 0.75, y: 0 }}
              end={{ x: 0.25, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
          </View>
        </>
      ) : null}

      {/* 4. 居中清晰专辑封面（四边向内微裁 3.5% 自动去黑边，保持清晰原貌） */}
      <View
        style={{
          position: 'absolute',
          left: gapX,
          top: gapY,
          width: squareSize,
          height: squareSize,
          overflow: 'hidden',
        }}
      >
        <Image
          source={{ uri }}
          blurRadius={blurRadius}
          resizeMode="cover"
          resizeMethod={Platform.OS === 'android' ? 'resize' : undefined}
          style={{
            position: 'absolute',
            left: -cropOffset,
            top: -cropOffset,
            width: croppedImgSize,
            height: croppedImgSize,
          }}
        />
      </View>

      {/* 5. 1px 级超细微融分界线（仅覆盖约 1 个像素半径抗锯齿过渡） */}
      {isPortrait && gapY > 0 ? (
        <>
          <LinearGradient
            colors={seamLineColors(edges.top)}
            locations={seamLineLocs}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: gapY - seamHalf,
              height: seamThickness,
            }}
          />
          <LinearGradient
            colors={seamLineColors(edges.bottom)}
            locations={seamLineLocs}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: gapY - seamHalf,
              height: seamThickness,
            }}
          />
        </>
      ) : null}

      {isLandscape && gapX > 0 ? (
        <>
          <LinearGradient
            colors={seamLineColors(edges.left)}
            locations={seamLineLocs}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: gapX - seamHalf,
              width: seamThickness,
            }}
          />
          <LinearGradient
            colors={seamLineColors(edges.right)}
            locations={seamLineLocs}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              right: gapX - seamHalf,
              width: seamThickness,
            }}
          />
        </>
      ) : null}
    </View>
  );
});
