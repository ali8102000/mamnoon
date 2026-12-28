export type MamnoonBuildVariant = "customer" | "captain" | "naql" | "usta";
export type MamnoonRuntimeVariant = "customer" | "driver" | "large_driver" | "worker";

export interface MamnoonBuildConfig {
  buildVariant: MamnoonBuildVariant;
  runtimeVariant: MamnoonRuntimeVariant;
  packageName: string;
  displayName: string;
}

const BUILD_VARIANTS: Record<MamnoonBuildVariant, MamnoonBuildConfig> = {
  customer: {
    buildVariant: "customer",
    runtimeVariant: "customer",
    packageName: "com.mamnoon.app",
    displayName: "ممنون",
  },
  captain: {
    buildVariant: "captain",
    runtimeVariant: "driver",
    packageName: "com.mamnoon.captain",
    displayName: "ممنون كابتن",
  },
  naql: {
    buildVariant: "naql",
    runtimeVariant: "large_driver",
    packageName: "com.mamnoon.naql",
    displayName: "ممنون الناقل",
  },
  usta: {
    buildVariant: "usta",
    runtimeVariant: "worker",
    packageName: "com.mamnoon.usta",
    displayName: "ممنون الأسطة",
  },
};

export function resolveMamnoonBuildConfig(value?: string): MamnoonBuildConfig {
  const selectedVariant = value?.trim() || "customer";
  if (!Object.hasOwn(BUILD_VARIANTS, selectedVariant)) {
    throw new Error(
      `Unsupported Mamnoon build variant "${selectedVariant}". Expected customer, captain, naql, or usta.`,
    );
  }

  return BUILD_VARIANTS[selectedVariant as MamnoonBuildVariant];
}
