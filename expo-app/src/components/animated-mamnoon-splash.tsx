import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

const WRITING_STEPS = [
  { width: 45, pause: 110 },
  { width: 90, pause: 140 },
  { width: 135, pause: 100 },
  { width: 180, pause: 130 },
  { width: 225, pause: 110 },
  { width: 270, pause: 0 },
] as const;

export function AnimatedMamnoonSplash() {
  const revealWidth = useRef(new Animated.Value(0)).current;
  const penOffset = useRef(new Animated.Value(0)).current;
  const penLean = useRef(new Animated.Value(0)).current;
  const underlineWidth = useRef(new Animated.Value(0)).current;
  const penOpacity = useRef(new Animated.Value(1)).current;
  const glowOpacity = useRef(new Animated.Value(0.25)).current;
  const nibGlowOpacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const writingSteps = WRITING_STEPS.flatMap((step, index) => [
      Animated.parallel([
        Animated.timing(revealWidth, {
          toValue: step.width,
          duration: 390,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(penOffset, {
          toValue: -step.width,
          duration: 390,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(penLean, {
          toValue: index % 2 === 0 ? 1 : -1,
          duration: 390,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
      ...(step.pause ? [Animated.delay(step.pause)] : []),
    ]);

    const writing = Animated.sequence([
      Animated.delay(180),
      ...writingSteps,
      Animated.delay(120),
      Animated.timing(underlineWidth, {
        toValue: 242,
        duration: 720,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.delay(180),
      Animated.timing(penOpacity, {
        toValue: 0,
        duration: 300,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    const glow = Animated.loop(
      Animated.sequence([
        Animated.timing(glowOpacity, { toValue: 0.62, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(glowOpacity, { toValue: 0.25, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    const nibGlow = Animated.loop(
      Animated.sequence([
        Animated.timing(nibGlowOpacity, { toValue: 1, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(nibGlowOpacity, { toValue: 0.45, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );

    writing.start();
    glow.start();
    nibGlow.start();
    return () => {
      writing.stop();
      glow.stop();
      nibGlow.stop();
      [revealWidth, penOffset, penLean, underlineWidth, penOpacity, glowOpacity, nibGlowOpacity]
        .forEach((value) => value.stopAnimation());
    };
  }, [glowOpacity, nibGlowOpacity, penLean, penOffset, penOpacity, revealWidth, underlineWidth]);

  const penRotation = penLean.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ["35deg", "38deg", "41deg"],
  });

  return (
    <View style={styles.root}>
      <Animated.View pointerEvents="none" style={[styles.halo, { opacity: glowOpacity }]} />
      <View style={styles.wordCanvas}>
        <Animated.View style={[styles.revealWindow, { width: revealWidth }]}>
          <Text
            accessible
            accessibilityLabel="ممنون"
            style={styles.brandName}
            numberOfLines={1}
          >
            ممنون
          </Text>
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.pen,
            {
              opacity: penOpacity,
              transform: [{ translateX: penOffset }, { rotate: penRotation }],
            },
          ]}
        >
          <View style={styles.penBody} />
          <View style={styles.penBand} />
          <View style={styles.penNib} />
          <Animated.View style={[styles.nibGlow, { opacity: nibGlowOpacity }]} />
        </Animated.View>
        <Animated.View style={[styles.goldStroke, { width: underlineWidth }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "#0800FF",
  },
  halo: {
    position: "absolute",
    width: 280,
    height: 150,
    borderRadius: 100,
    backgroundColor: "#D4AF37",
    shadowColor: "#FFD76A",
    shadowOpacity: 0.8,
    shadowRadius: 34,
  },
  wordCanvas: {
    width: 300,
    height: 140,
    justifyContent: "center",
    position: "relative",
  },
  revealWindow: {
    position: "absolute",
    right: 0,
    top: 4,
    height: 100,
    overflow: "hidden",
    alignItems: "flex-end",
    justifyContent: "center",
  },
  brandName: {
    width: 300,
    color: "#FFFFFF",
    fontFamily: "Tajawal_900Black",
    fontSize: 82,
    lineHeight: 100,
    fontWeight: "900",
    textAlign: "right",
    includeFontPadding: false,
    textShadowColor: "rgba(255,255,255,0.3)",
    textShadowRadius: 10,
  },
  pen: {
    position: "absolute",
    zIndex: 3,
    right: -8,
    top: 3,
    width: 18,
    height: 66,
    alignItems: "center",
  },
  penBody: {
    width: 10,
    height: 43,
    borderRadius: 5,
    backgroundColor: "#101827",
    borderWidth: 1,
    borderColor: "#E8C45A",
  },
  penBand: {
    position: "absolute",
    top: 10,
    width: 13,
    height: 4,
    backgroundColor: "#F3C64E",
    borderRadius: 2,
  },
  penNib: {
    width: 0,
    height: 0,
    marginTop: -1,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderTopWidth: 20,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderTopColor: "#E7B83D",
  },
  nibGlow: {
    position: "absolute",
    bottom: 0,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#FFF2B2",
    shadowColor: "#FFD76A",
    shadowOpacity: 1,
    shadowRadius: 9,
    elevation: 6,
  },
  goldStroke: {
    position: "absolute",
    right: 15,
    top: 112,
    height: 4,
    borderRadius: 3,
    backgroundColor: "#F6C84B",
    shadowColor: "#FFD76A",
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 5,
  },
});
