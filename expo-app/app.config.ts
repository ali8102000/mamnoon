import type { ExpoConfig, ConfigContext } from "expo/config";
import publicBackend from "../config/public-backend.json";
import { resolveMamnoonBuildConfig } from "./src/lib/app-build-variant.js";

export default ({ config }: ConfigContext): ExpoConfig => {
  const buildConfig = resolveMamnoonBuildConfig(process.env.MAMNOON_APP_VARIANT);
  const mapsKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_FILE ?? config.android?.googleServicesFile ?? "./google-services.json";
  // Web and Android share one committed public backend configuration.
  // Ignore stale EAS Supabase variables so an old project can never be baked into a new APK.
  const supabaseUrl = publicBackend.VITE_SUPABASE_URL.trim();
  const supabasePublishableKey = publicBackend.VITE_SUPABASE_PUBLISHABLE_KEY.trim();
  const easSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const easSupabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (easSupabaseUrl && easSupabaseUrl !== supabaseUrl) {
    console.warn("[Mamnoon] Ignoring stale EXPO_PUBLIC_SUPABASE_URL; using the verified shared backend config.");
  }
  if (easSupabaseKey && easSupabaseKey !== supabasePublishableKey) {
    console.warn("[Mamnoon] Ignoring stale EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY; using the verified shared backend config.");
  }
  const easProjectId = process.env.EAS_PROJECT_ID ?? process.env.EAS_BUILD_PROJECT_ID;
  const isProduction = process.env.APP_ENV === "production";
  const isEasBuild = process.env.EAS_BUILD === "true";

  // EAS supplies the Google Maps key and project ID. Supabase URL and
  // publishable key always come from the same verified config as the web app.
  const missingProductionConfig = [
    ...(!mapsKey ? ["EXPO_PUBLIC_GOOGLE_MAPS_API_KEY"] : []),
    ...(!easProjectId ? ["EAS_PROJECT_ID"] : []),
  ];
  if (isProduction && isEasBuild && missingProductionConfig.length) {
    throw new Error(
      `Production build is missing required Expo environment variables: ${missingProductionConfig.join(", ")}`,
    );
  }
  if (new URL(supabaseUrl).hostname.split(".")[0] !== "enteiolvirenbhkyskgb") {
    throw new Error("Mamnoon shared backend config must point to Supabase project enteiolvirenbhkyskgb.");
  }
  if (isProduction && supabaseUrl && !supabaseUrl.startsWith("https://")) {
    throw new Error("EXPO_PUBLIC_SUPABASE_URL must use HTTPS in production.");
  }
  if (
    isProduction &&
    easProjectId &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      easProjectId,
    )
  ) {
    throw new Error("EAS_PROJECT_ID must be a valid Expo project UUID.");
  }

  return {
    ...config,
    plugins: [
      ...(config.plugins ?? []),
      // MapLibre remains for legacy map contexts; customer request and tracking screens use Google Maps.
      "@maplibre/maplibre-react-native",
      [
        "react-native-maps",
        mapsKey
          ? { androidGoogleMapsApiKey: mapsKey, iosGoogleMapsApiKey: mapsKey }
          : {},
      ],
      "expo-image",
      "expo-font",
      "expo-secure-store",
      "expo-status-bar",
      [
        "expo-build-properties",
        {
          android: {
            compileSdkVersion: 37,
            buildToolsVersion: "37.0.0",
            targetSdkVersion: 36,
            // Keep constructors instantiated reflectively by Room/WorkManager.
            // Required by R8 full mode in Expo SDK 58 release builds.
            extraProguardRules: [
              "-keep class * extends androidx.room.RoomDatabase { <init>(); }",
              "-keep class * extends androidx.work.InputMerger { <init>(); }",
            ].join("\n"),
          },
        },
      ],
    ],
    name: buildConfig.displayName,
    slug: config.slug ?? "kfw",
    ios: {
      ...config.ios,
      bundleIdentifier: buildConfig.packageName,
      ...(mapsKey
        ? {
            config: {
              ...config.ios?.config,
              googleMapsApiKey: mapsKey,
            },
          }
        : {}),
    },
    android: {
      ...config.android,
      package: buildConfig.packageName,
      googleServicesFile,
      ...(mapsKey
        ? {
            config: {
              ...config.android?.config,
              googleMaps: { apiKey: mapsKey },
            },
          }
        : {}),
    },
    extra: {
      ...config.extra,
      appVariant: buildConfig.runtimeVariant,
      ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
      ...(supabaseUrl ? { supabaseUrl } : {}),
      ...(supabasePublishableKey ? { supabasePublishableKey } : {}),
    },
  };
};
