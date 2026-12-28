import { describe, expect, it } from "bun:test";
import { resolveMamnoonBuildConfig } from "./app-build-variant.js";

describe("resolveMamnoonBuildConfig", () => {
  it("keeps the customer app as the default build", () => {
    expect(resolveMamnoonBuildConfig()).toEqual({
      buildVariant: "customer",
      runtimeVariant: "customer",
      packageName: "com.mamnoon.app",
      displayName: "ممنون",
    });
  });

  it.each([
    ["customer", "customer", "com.mamnoon.app"],
    ["captain", "driver", "com.mamnoon.captain"],
    ["naql", "large_driver", "com.mamnoon.naql"],
    ["usta", "worker", "com.mamnoon.usta"],
  ])("maps %s to runtime role %s and package %s", (buildVariant, runtimeVariant, packageName) => {
    const config = resolveMamnoonBuildConfig(buildVariant);
    expect(config.buildVariant).toBe(buildVariant);
    expect(config.runtimeVariant).toBe(runtimeVariant);
    expect(config.packageName).toBe(packageName);
  });

  it("rejects unknown variants instead of silently building the customer app", () => {
    expect(() => resolveMamnoonBuildConfig("unknown")).toThrow(
      "Unsupported Mamnoon build variant",
    );
  });
});
