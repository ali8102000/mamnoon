import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PanResponder, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSpring, withTiming } from "react-native-reanimated";
import { SearchLensScene } from "./search-lens-scene";
import { nextSearchSheetMode, type SearchSheetMode } from "./search-sheet-state";

export type MamnoonSearchSheetProps = {
  title: string;
  status: string;
  urgentLabel: string;
  urgentDisabled?: boolean;
  onUrgent: () => void;
  cancelLabel: string;
  onCancel: () => void;
  /** false يوقف حركة العدسة (مثلاً عند توقف البحث مؤقتاً). */
  active?: boolean;
  /** عند تغيّرها (طلب جديد) ترجع اللوحة إلى الوضع الاعتيادي. */
  resetKey?: string;
  bottomOffset?: number;
  /** تفاصيل إضافية تظهر في الوضع المضغوط فقط. */
  children?: ReactNode;
};

const SPRING = { damping: 24, stiffness: 190, mass: 0.8 };

export function MamnoonSearchSheet({
  title, status, urgentLabel, urgentDisabled, onUrgent, cancelLabel, onCancel,
  active = true, resetKey, bottomOffset = 12, children,
}: MamnoonSearchSheetProps) {
  const window = useWindowDimensions();
  const sceneWidth = Math.min(window.width - 44, 460);
  const sceneHeight = Math.round(Math.min(sceneWidth * 0.66, window.height * 0.27));
  const normalHeight = sceneHeight + 176;
  const compactHeight = Math.max(normalHeight + 80, Math.min(window.height * 0.86, 820));

  const [mode, setMode] = useState<SearchSheetMode>("normal");
  const modeRef = useRef<SearchSheetMode>("normal");
  const heights = useRef({ hidden: 0, normal: normalHeight, compact: compactHeight });
  heights.current = { hidden: 0, normal: normalHeight, compact: compactHeight };
  const height = useSharedValue(normalHeight);

  const snapTo = useCallback((next: SearchSheetMode) => {
    modeRef.current = next;
    setMode(next);
    height.value = withSpring(heights.current[next], SPRING);
  }, [height]);

  useEffect(() => { snapTo("normal"); }, [resetKey, snapTo]);
  useEffect(() => { height.value = withSpring(heights.current[modeRef.current], SPRING); }, [normalHeight, compactHeight, height]);

  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.15,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_e, g) => {
      if (modeRef.current === "hidden") return;
      const { compact } = heights.current;
      height.value = Math.max(0, Math.min(compact, heights.current[modeRef.current] - g.dy));
    },
    onPanResponderRelease: (_e, g) => snapTo(nextSearchSheetMode(modeRef.current, g.dy, g.vy)),
    onPanResponderTerminate: () => snapTo(modeRef.current),
  })).current;

  const sheetStyle = useAnimatedStyle(() => ({ height: height.value, opacity: Math.min(1, height.value / 120) }));

  const sweep = useSharedValue(0);
  useEffect(() => {
    sweep.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.ease) }), -1, true);
  }, [sweep]);
  const sweepStyle = useAnimatedStyle(() => ({ transform: [{ translateX: sweep.value * 120 }] }));

  if (mode === "hidden") {
    return (
      <View {...pan.panHandlers} style={[styles.restoreWrap, { bottom: bottomOffset }]} pointerEvents="box-none">
        <TouchableOpacity onPress={() => snapTo("normal")} activeOpacity={0.88} style={styles.restore} accessibilityRole="button" accessibilityLabel="إظهار لوحة البحث" testID="search-restore">
          <View style={styles.dot} />
          <Text style={styles.restoreText}>البحث مستمر · إظهار</Text>
          <Text style={styles.restoreText}>⌃</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const compact = mode === "compact";
  return (
    <Animated.View style={[styles.sheet, { bottom: bottomOffset }, sheetStyle]} accessibilityLabel="لوحة البحث القابلة للسحب">
      <View {...pan.panHandlers} style={styles.dragArea} testID="search-drag-area">
        <TouchableOpacity onPress={() => snapTo(compact ? "normal" : "compact")} style={styles.handleArea} accessibilityRole="button" accessibilityLabel={compact ? "تصغير لوحة البحث" : "توسيع لوحة البحث"}>
          <View style={styles.handle} />
        </TouchableOpacity>
        <SearchLensScene width={sceneWidth} height={sceneHeight} active={active} />
        <Text numberOfLines={1} style={styles.title}>{title}</Text>
        <View style={styles.track}>{active && <Animated.View style={[styles.bar, sweepStyle]} />}</View>
        <Text numberOfLines={1} style={styles.status}>{status}</Text>
      </View>

      <TouchableOpacity activeOpacity={0.88} disabled={urgentDisabled} onPress={onUrgent} style={[styles.urgent, urgentDisabled && { opacity: 0.58 }]} accessibilityRole="button">
        <Text style={styles.urgentText}>{urgentLabel}</Text>
      </TouchableOpacity>

      {compact && (
        <>
          <TouchableOpacity onPress={onCancel} style={styles.cancel} accessibilityRole="button" testID="search-cancel">
            <Text style={styles.cancelText}>{cancelLabel}</Text>
          </TouchableOpacity>
          <ScrollView style={styles.details} contentContainerStyle={styles.detailsContent} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { position: "absolute", left: 0, right: 0, backgroundColor: "#FFFFFF", borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 22, paddingBottom: 12, zIndex: 40, elevation: 24, shadowColor: "#0F172A", shadowOpacity: 0.14, shadowRadius: 16, overflow: "hidden" },
  dragArea: { alignItems: "center" },
  handleArea: { alignSelf: "stretch", alignItems: "center", paddingTop: 10, paddingBottom: 10 },
  handle: { width: 46, height: 5, borderRadius: 5, backgroundColor: "#CBD5E1" },
  title: { color: "#111827", fontSize: 21, fontWeight: "900", textAlign: "center", marginTop: 10 },
  track: { width: 200, height: 5, borderRadius: 5, backgroundColor: "#E8F2EE", overflow: "hidden", marginTop: 8, direction: "ltr" },
  bar: { width: 80, height: 5, borderRadius: 5, backgroundColor: "#0D9B70" },
  status: { color: "#0D8060", fontSize: 12, fontWeight: "700", textAlign: "center", marginTop: 7 },
  urgent: { backgroundColor: "#063D32", borderRadius: 16, paddingVertical: 15, alignItems: "center", marginTop: 12 },
  urgentText: { color: "#FFFFFF", fontSize: 16, fontWeight: "900" },
  cancel: { borderRadius: 16, borderWidth: 1.5, borderColor: "#DC2626", backgroundColor: "#FEF2F2", paddingVertical: 13, alignItems: "center", marginTop: 10 },
  cancelText: { color: "#B91C1C", fontSize: 15, fontWeight: "900" },
  details: { flex: 1, marginTop: 6 },
  detailsContent: { paddingBottom: 16 },
  restoreWrap: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 40 },
  restore: { flexDirection: "row-reverse", alignItems: "center", gap: 10, backgroundColor: "#063D32", borderRadius: 26, paddingHorizontal: 22, paddingVertical: 14, elevation: 10, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 8 },
  restoreText: { color: "#FFFFFF", fontSize: 14, fontWeight: "900" },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#4ADE80" },
});
