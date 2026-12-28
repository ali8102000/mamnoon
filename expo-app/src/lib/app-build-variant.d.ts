export type MamnoonBuildVariant = "customer" | "captain" | "naql" | "usta";
export type MamnoonRuntimeVariant = "customer" | "driver" | "large_driver" | "worker";

export interface MamnoonBuildConfig {
  buildVariant: MamnoonBuildVariant;
  runtimeVariant: MamnoonRuntimeVariant;
  packageName: string;
  displayName: string;
}

export declare function resolveMamnoonBuildConfig(value?: string): MamnoonBuildConfig;
