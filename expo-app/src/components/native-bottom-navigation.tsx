import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, usePathname } from "expo-router";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { palette } from "@/styles/theme";
import { safeNavigate } from "@/lib/safe-navigation";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/language-preference";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Tab = { path: string; label: string; icon: "home" | "user" | "bell" | "grid" | "map" };

const tabs: Tab[] = [
  { path: "/profile", label: "حسابي", icon: "user" },
  { path: "/notifications", label: "الإشعارات", icon: "bell" },
  { path: "/home", label: "الرئيسية", icon: "home" },
  { path: "/discover/restaurant", label: "الأقسام", icon: "grid" },
  { path: "/request/taxi", label: "الخريطة", icon: "map" },
];

function NavigationIcon({ name, color }: { name: Tab["icon"]; color: string }) {
  const common = { stroke: color, strokeWidth: 1.9, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" as const };
  if (name === "bell") return <Svg width={26} height={26} viewBox="0 0 24 24"><Path {...common} d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></Svg>;
  if (name === "grid") return <Svg width={26} height={26} viewBox="0 0 24 24"><Rect {...common} x="3" y="3" width="7" height="7" rx="1.2" /><Rect {...common} x="14" y="3" width="7" height="7" rx="1.2" /><Rect {...common} x="3" y="14" width="7" height="7" rx="1.2" /><Rect {...common} x="14" y="14" width="7" height="7" rx="1.2" /></Svg>;
  if (name === "map") return <Svg width={26} height={26} viewBox="0 0 24 24"><Path {...common} d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><Circle {...common} cx="12" cy="10" r="2.5" /></Svg>;
  if (name === "home") return <Svg width={26} height={26} viewBox="0 0 24 24"><Path {...common} d="m3 10 9-7 9 7M5 9v12h14V9M9 21v-6h6v6" /></Svg>;
  return <Svg width={26} height={26} viewBox="0 0 24 24"><Circle {...common} cx="12" cy="8" r="4" /><Path {...common} d="M4 21a8 8 0 0 1 16 0" /></Svg>;
}

export function NativeBottomNavigation() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { activeRole, roles } = useAuth();
  const { language } = useLanguage();
  const labels = language === "en"
    ? { "/profile": "Account", "/notifications": "Notifications", "/home": "Home", "/discover/restaurant": "Categories", "/request/taxi": "Map" }
    : language === "ku"
      ? { "/profile": "هەژمارەکەم", "/notifications": "ئاگادارکردنەوەکان", "/home": "سەرەکی", "/discover/restaurant": "بەشەکان", "/request/taxi": "نەخشە" }
      : { "/profile": "حسابي", "/notifications": "الإشعارات", "/home": "الرئيسية", "/discover/restaurant": "الأقسام", "/request/taxi": "الخريطة" };
  const selectedRole = activeRole && roles.includes(activeRole) ? activeRole : roles.includes("customer") ? "customer" : roles[0] || "customer";
  const visible = pathname === "/subscriptions" || tabs.some((tab) => pathname === tab.path || pathname.startsWith(tab.path + "/"));
  const providerMapActive = pathname === "/home" && (selectedRole === "driver" || selectedRole === "large_driver" || selectedRole === "worker");
  if (!visible || providerMapActive) return null;

  return (
    <View pointerEvents="box-none" style={[styles.positioner, { bottom: Math.max(insets.bottom, 12) + 20 }]}>
      <View style={styles.bar}>
        {tabs.map((tab) => {
          const active = pathname === tab.path || pathname.startsWith(tab.path + "/");
          const color = active ? palette.brand : palette.muted;
          return (
            <Pressable
              key={tab.path}
              accessibilityRole="button"
              accessibilityLabel={labels[tab.path as keyof typeof labels]}
              accessibilityState={{ selected: active }}
              onPress={() => { if (!active) safeNavigate(tab.path as never); }}
              style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
            >
              <View style={active && tab.path === "/home" ? styles.homeActiveIcon : undefined}><NavigationIcon name={tab.icon} color={active && tab.path === "/home" ? "#FFFFFF" : color} /></View>
              <Text style={[styles.label, { color: active && tab.path === "/home" ? palette.brandDeep : color }, active && styles.activeLabel]}>{labels[tab.path as keyof typeof labels]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  positioner: { position: "absolute", left: 12, right: 12, bottom: 12, zIndex: 50, elevation: 50 },
  bar: {
    flexDirection: "row",
    direction: "ltr",
    alignItems: "center",
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.line,
    borderRadius: 16,
    overflow: "visible",
    shadowColor: "#08101A",
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 7,
  },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 6, minHeight: 78, paddingVertical: 15 },
  homeActiveIcon: { width: 54, height: 54, marginTop: -18, borderRadius: 27, backgroundColor: "#075A9A", alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "#FFFFFF", elevation: 8, shadowColor: "#075A9A", shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  pressed: { opacity: 0.72 },
  label: { fontSize: 13, lineHeight: 18, fontFamily: "Tajawal_700Bold", fontWeight: "700" },
  activeLabel: { fontFamily: "Tajawal_800ExtraBold", fontWeight: "800" },
});
