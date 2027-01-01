import { memo, useEffect } from "react";
import { Image, StyleSheet, View } from "react-native";
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";

// مشهد مُصيّر محلياً: لا خرائط حية ولا مفاتيح ولا اتصال بالشبكة.
const SCENE = require("../../../assets/search/najaf-scene.webp");
const PALM = require("../../../assets/search/palm-lens.png");
const PALM_SHADOW = require("../../../assets/search/palm-lens-shadow.png");
const GLASS = require("../../../assets/search/lens-glass.png");

const SCENE_RATIO = 1904 / 2800;
const MAGNIFICATION = 2.1;
const LOOP_MS = 16000;

type Props = { width: number; height: number; active?: boolean };

function SearchLensSceneBase({ width, height, active = true }: Props) {
  const reducedMotion = useReducedMotion();
  const progress = useSharedValue(0.08);

  useEffect(() => {
    if (!active || reducedMotion) return;
    // كل دوال الحركة دورية بطول 1، لذلك الاستئناف والتكرار بلا قفزات.
    progress.value = withRepeat(withTiming(progress.value + 1, { duration: LOOP_MS, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(progress);
  }, [active, reducedMotion, progress]);

  const mapWidth = width * 1.35;
  const mapHeight = mapWidth * SCENE_RATIO;
  const mapLeft = -(mapWidth - width) * 0.3;
  const mapTop = -(mapHeight - height) * 0.35;
  const sprite = width * 1.05; // عرض صورة الكف والعدسة، ومركز العدسة عند (0.3, 0.3) منه
  const radius = sprite * 0.121;

  const lensX = (p: number) => {
    "worklet";
    return width * (0.35 + 0.17 * Math.sin(p * Math.PI * 2));
  };
  const lensY = (p: number) => {
    "worklet";
    return height * (0.53 + 0.17 * Math.sin(p * Math.PI * 4 + 0.6));
  };

  const lensStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: lensX(progress.value) - radius }, { translateY: lensY(progress.value) - radius }],
  }));
  // إزاحة النسخة المكبرة بحيث تبقى النقطة تحت مركز العدسة هي نفسها تماماً.
  const magnifiedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: radius - (lensX(progress.value) - mapLeft) * MAGNIFICATION },
      { translateY: radius - (lensY(progress.value) - mapTop) * MAGNIFICATION },
    ],
  }));
  const palmStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: lensX(progress.value) - sprite * 0.3 },
      { translateY: lensY(progress.value) - sprite * 0.3 },
      { rotate: `${7 * Math.sin(progress.value * Math.PI * 6)}deg` },
    ],
  }));
  const shadowStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: lensX(progress.value) - sprite * 0.3 + 11 },
      { translateY: lensY(progress.value) - sprite * 0.3 + 15 },
      { rotate: `${7 * Math.sin(progress.value * Math.PI * 6)}deg` },
    ],
  }));

  const spriteBox = { position: "absolute" as const, left: 0, top: 0, width: sprite, height: sprite / 2, transformOrigin: "30% 60%" };

  return (
    <View style={[styles.scene, { width, height }]} accessible accessibilityLabel="كف يمسك عدسة مكبرة تبحث فوق خريطة مرسومة للنجف">
      <Image source={SCENE} fadeDuration={0} resizeMethod="scale" style={{ position: "absolute", left: mapLeft, top: mapTop, width: mapWidth, height: mapHeight }} />
      <Animated.Image source={PALM_SHADOW} fadeDuration={0} style={[spriteBox, shadowStyle]} />
      <Animated.View style={[styles.lens, { width: radius * 2, height: radius * 2, borderRadius: radius }, lensStyle]}>
        <Animated.Image source={SCENE} fadeDuration={0} resizeMethod="scale" style={[{ position: "absolute", left: 0, top: 0, width: mapWidth * MAGNIFICATION, height: mapHeight * MAGNIFICATION }, magnifiedStyle]} />
        <Image source={GLASS} fadeDuration={0} style={{ width: radius * 2, height: radius * 2 }} />
      </Animated.View>
      <Animated.Image source={PALM} fadeDuration={0} style={[spriteBox, palmStyle]} />
    </View>
  );
}

export const SearchLensScene = memo(SearchLensSceneBase);

const styles = StyleSheet.create({
  // direction: "ltr" حتى لا تنعكس الإحداثيات على الأجهزة العربية.
  scene: { direction: "ltr", overflow: "hidden", borderRadius: 20, backgroundColor: "#CDBC9E" },
  lens: { position: "absolute", left: 0, top: 0, overflow: "hidden" },
});
