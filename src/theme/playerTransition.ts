import { Animated } from 'react-native';

/**
 * 播放页与主界面的共享物理转场进度值：
 * - 0：主界面完全在前台清晰静止，播放页完全收起
 * - 1：全屏播放页完全展开，主界面在底层轻退入景深模糊态
 * 双方由同一个 Animated.Value 驱动（含跟手下拉手势），确保两个界面的速度、位移与清晰度 100% 物理咬合。
 */
export const playerOverlayProgress = new Animated.Value(0);
