import { useEffect, useRef } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

const AnimatedPath = Animated.createAnimatedComponent(Path);

const STROKES = [
  { d: "M258 62 C253 43 239 36 227 43 C215 50 219 66 234 67 C247 68 254 57 248 47 C242 37 228 39 219 49 C213 56 211 63 202 67", length: 112, x: 202, y: 67, pause: 90 },
  { d: "M202 67 C194 45 180 39 168 47 C157 55 163 68 178 69 C191 69 198 58 192 48 C186 39 172 40 163 50 C157 57 155 64 147 67", length: 108, x: 147, y: 67, pause: 100 },
  { d: "M147 67 C134 66 125 63 116 55 C108 48 102 43 94 47 C83 52 84 66 97 68 C108 69 115 59 110 50", length: 86, x: 110, y: 50, pause: 130 },
  { d: "M78 49 C68 42 57 44 53 54 C48 65 60 72 71 67 C81 63 81 54 73 50 C65 47 57 51 54 59 C51 69 43 77 34 80", length: 75, x: 34, y: 80, pause: 120 },
  { d: "M28 59 C20 48 9 49 7 59 C5 68 16 72 23 67 C29 63 27 55 22 52", length: 42, x: 22, y: 52, pause: 120 },
  { d: "M100 34 C101 29 103 27 105 24", length: 13, x: 105, y: 24, pause: 70 },
  { d: "M20 37 C21 32 23 30 25 27", length: 13, x: 25, y: 27, pause: 70 },
  { d: "M16 88 C69 96 160 96 248 85", length: 238, x: 248, y: 85, pause: 0 },
] as const;

export function AnimatedMamnoonSplash() {
  const dashOffsets = useRef(STROKES.map((stroke) => new Animated.Value(stroke.length))).current;
  const penX = useRef(new Animated.Value(258)).current;
  const penY = useRef(new Animated.Value(62)).current;
  const penOpacity = useRef(new Animated.Value(1)).current;
  const glowOpacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const drawing = Animated.sequence([
      Animated.delay(220),
      ...STROKES.flatMap((stroke, index) => [
        Animated.parallel([
          Animated.timing(dashOffsets[index], {
            toValue: 0,
            duration: index === STROKES.length - 1 ? 620 : 440,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: false,
          }),
          Animated.timing(penX, {
            toValue: stroke.x,
            duration: index === STROKES.length - 1 ? 620 : 440,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(penY, {
            toValue: stroke.y,
            duration: index === STROKES.length - 1 ? 620 : 440,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
        ...(stroke.pause ? [Animated.delay(stroke.pause)] : []),
      ]),
      Animated.delay(140),
      Animated.timing(penOpacity, {
        toValue: 0,
        duration: 320,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]);

    const glow = Animated.loop(
      Animated.sequence([
        Animated.timing(glowOpacity, { toValue: 0.8, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(glowOpacity, { toValue: 0.25, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    drawing.start();
    glow.start();
    return () => {
      drawing.stop();
      glow.stop();
      [...dashOffsets, penX, penY, penOpacity, glowOpacity].forEach((value) => value.stopAnimation());
    };
  }, [dashOffsets, glowOpacity, penOpacity, penX, penY]);

  return (
    <View style={styles.root}>
      <Animated.View pointerEvents="none" style={[styles.halo, { opacity: glowOpacity }]} />
      <View style={styles.canvas}>
        <Svg width={270} height={112} viewBox="0 0 270 112">
          {STROKES.map((stroke, index) => (
            <AnimatedPath
              key={index}
              d={stroke.d}
              fill="none"
              stroke={index === STROKES.length - 1 ? "#F6C84B" : "#FFFFFF"}
              strokeWidth={index === STROKES.length - 1 ? 3.2 : 7.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={stroke.length}
              strokeDashoffset={dashOffsets[index]}
            />
          ))}
        </Svg>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.pen,
            {
              opacity: penOpacity,
              transform: [
                { translateX: penX },
                { translateY: penY },
                { rotate: "38deg" },
              ],
            },
          ]}
        >
          <View style={styles.penBody} />
          <View style={styles.penBand} />
          <View style={styles.penNib} />
          <Animated.View style={[styles.nibGlow, { opacity: glowOpacity }]} />
        </Animated.View>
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
    width: 260,
    height: 130,
    borderRadius: 100,
    backgroundColor: "#D4AF37",
    shadowColor: "#FFD76A",
    shadowOpacity: 0.8,
    shadowRadius: 34,
  },
  canvas: {
    width: 270,
    height: 126,
    alignItems: "flex-start",
    justifyContent: "flex-start",
    position: "relative",
  },
  pen: {
    position: "absolute",
    left: -7,
    top: -28,
    zIndex: 3,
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
});
