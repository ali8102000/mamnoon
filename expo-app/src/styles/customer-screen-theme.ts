import { Appearance } from "react-native";
import { palette as appPalette } from "@/styles/theme";

const light = {
  ink: "#17231E",
  muted: "#68766F",
  canvas: "#F7F5EF",
  pageCanvas: "#F7F5EF",
  canvasSolid: "#F7F5EF",
  surface: "#FFFEFA",
  surfaceSoft: "#F0EEE6",
  line: "#E4DDCE",
  brand: "#0B5B47",
  brandDeep: "#064437",
  brandGlow: "#1B8063",
  brandSoft: "#E5F2EC",
  gold: "#C9A45C",
  goldSoft: "#F6F0E4",
  success: "#167A55",
  danger: "#B83B3B",
  dangerSoft: "#F8E9E5",
  white: "#FFFFFF",
  shadow: "rgba(20, 35, 28, 0.10)",
} as const;

const dark = {
  ink: "#F1F3EE",
  muted: "#B7C2BA",
  canvas: "#101A16",
  pageCanvas: "#101A16",
  canvasSolid: "#101A16",
  surface: "#192720",
  surfaceSoft: "#22342B",
  line: "#35483D",
  brand: "#55B38F",
  brandDeep: "#267A5B",
  brandGlow: "#73C6A2",
  brandSoft: "#1E3A2D",
  gold: "#D8B875",
  goldSoft: "#3B3324",
  success: "#58C18D",
  danger: "#F07870",
  dangerSoft: "#422A28",
  white: "#FFFFFF",
  shadow: "rgba(0, 0, 0, 0.34)",
} as const;

type PaletteKey = keyof typeof light;

export const customerScreenPalette = new Proxy(appPalette, {
  get(target, property: string | symbol) {
    if (typeof property === "string" && property in light) {
      const active = Appearance.getColorScheme() === "dark" ? dark : light;
      return active[property as PaletteKey];
    }
    return Reflect.get(target, property);
  },
}) as typeof appPalette;
