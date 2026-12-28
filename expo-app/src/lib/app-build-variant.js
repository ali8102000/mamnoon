const BUILD_VARIANTS = {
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

exports.resolveMamnoonBuildConfig = function resolveMamnoonBuildConfig(value) {
  const selectedVariant = value?.trim() || "customer";
  if (!Object.hasOwn(BUILD_VARIANTS, selectedVariant)) {
    throw new Error(
      `Unsupported Mamnoon build variant "${selectedVariant}". Expected customer, captain, naql, or usta.`,
    );
  }

  return BUILD_VARIANTS[selectedVariant];
};
