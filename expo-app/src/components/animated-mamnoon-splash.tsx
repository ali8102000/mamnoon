import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";

const LETTER_STROKES = [
  { width: 43, pause: 110 },
  { width: 86, pause: 150 },
  { width: 129, pause: 95 },
  { width: 172, pause: 145 },
  { width: 215, pause: 105 },
  { width: 258, pause: 0 },
] as const;

export function AnimatedMamnoonSplash() {
  const revealWidth = useRef(new Animated.Value(0)).current;
  const penOffset = useRef(new Animated.Value(0)).current;
  const penLean = useRef(new Animated.Value(0)).current;
  const underlineWidth = useRef(new Animated.Value(0)).current;
  const penOpacity = useRef(new Animated.Value(1)).current;
  const glowOpacity = useRef(new Animated.Value(0.22)).current;
  const tipGlowOpacity = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    const writingStrokes = LETTER_STROKES.flatMap((stroke, index) => {
      const targetOffset = -stroke.width;
      const leanTarget = index % 2 === 0 ? 1 : -1;
      return [
        Animated.parallel([
          Animated.timing(revealWidth, {
            toValue: stroke.width,
            duration: 285,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: false,
          }),
          Animated.timing(penOffset, {
            toValue: targetOffset,
            duration: 285,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(penLean, {
            toValue: leanTarget,
            duration: 285,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
        ...(stroke.pause > 0 ? [Animated.delay(stroke.pause)] : []),
      ];
    });

    const writing = Animated.sequence([
      Animated.delay(180),
      ...writingStrokes,
      Animated.delay(100),
      Animated.timing(underlineWidth, {
        toValue: 232,
        duration: 780,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]);

    const finish = Animated.sequence([
      Animated.delay(3550),
      Animated.timing(penOpacity, {
        toValue: 0,
        duration: 320,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    const glow = Animated.loop(
      Animated.sequence([
        Animated.timing(glowOpacity, {
          toValue: 0.62,
          duration: 1250,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(glowOpacity, {
          toValue: 0.22,
          duration: 1250,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );

    const tipGlow = Animated.loop(
      Animated.sequence([
        Animated.timing(tipGlowOpacity, {
          toValue: 1,
          duration: 420,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(tipGlowOpacity, {
          toValue: 0.48,
          duration: 520,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );

    writing.start();
    finish.start();
    glow.start();
    tipGlow.start();

    return () => {
      writing.stop();
      finish.stop();
      glow.stop();
      tipGlow.stop();
      [
        revealWidth,
        penOffset,
        penLean,
        underlineWidth,
        penOpacity,
        glowOpacity,
        tipGlowOpacity,
      ].forEach((value) => value.stopAnimation());
    };
  }, [
    glowOpacity,
    penOffset,
    penLean,
    penOpacity,
    revealWidth,
    tipGlowOpacity,
    underlineWidth,
  ]);

  const penRotation = penLean.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ["35deg", "38deg", "41deg"],
  });

  return (
    <View style={styles.root}>
      <View style={styles.brandStage}>
        <Animated.View
          pointerEvents="none"
          style={[styles.halo, { opacity: glowOpacity }]}
        />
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
                transform: [
                  { translateX: penOffset },
                  { rotate: penRotation },
                ],
              },
            ]}
          >
            <View style={styles.penBody} />
            <View style={styles.penBand} />
            <View style={styles.penNib} />
            <Animated.View
              style={[styles.nibGlow, { opacity: tipGlowOpacity }]}
            />
          </Animated.View>
          <Animated.View
            style={[styles.goldStroke, { width: underlineWidth }]}
          />
        </View>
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
  brandStage: {
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
  },
  halo: {
    position: "absolute",
    width: 260,
    height: 130,
    borderRadius: 100,
    backgroundColor: "#D4AF37",
    shadowColor: "#FFD76A",
    shadowOpacity: 0.8,
    shadowRadius: 34,
  },
  wordCanvas: {
    width: 270,
    height: 126,
    justifyContent: "center",
    position: "relative",
  },
  revealWindow: {
    position: "absolute",
    right: 0,
    top: 5,
    height: 88,
    overflow: "hidden",
    alignItems: "flex-end",
    justifyContent: "center",
  },
  brandName: {
    width: 270,
    color: "#FFFFFF",
    fontFamily: "Tajawal_900Black",
    fontSize: 76,
    lineHeight: 92,
    fontWeight: "900",
    textAlign: "right",
    includeFontPadding: false,
    textShadowColor: "rgba(255,255,255,0.35)",
    textShadowRadius: 12,
  },
  pen: {
    position: "absolute",
    zIndex: 3,
    right: -8,
    top: 2,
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
    top: 101,
    height: 4,
    borderRadius: 3,
    backgroundColor: "#F6C84B",
    shadowColor: "#FFD76A",
    shadowOpacity: 0.9,
    shadowRadius: 8,
    elevation: 5,
  },
});
