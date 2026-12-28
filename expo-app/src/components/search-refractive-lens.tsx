import { useMemo } from "react";
import {
  Canvas,
  Circle,
  ImageShader,
  Shader,
  Skia,
} from "@shopify/react-native-skia";
import {
  interpolate,
  useDerivedValue,
  type SharedValue,
} from "react-native-reanimated";
import { TREASURE_MAP_IMAGE } from "../../assets/treasure-map-image";

const LENS_RADIUS = 40;
const LENS_ZOOM = 2.25;

const refractiveLensEffect = Skia.RuntimeEffect.Make(`
  uniform shader map;
  uniform float2 lensCenter;
  uniform float zoom;
  uniform float radius;
  uniform float refraction;

  half4 main(float2 point) {
    float2 delta = point - lensCenter;
    float distanceFromCenter = length(delta);
    float normalizedRadius = clamp(distanceFromCenter / radius, 0.0, 1.0);
    float2 direction = delta / max(distanceFromCenter, 0.001);

    // Convex-lens magnification with a radial coordinate warp near the glass edge.
    float edgeWeight = smoothstep(0.38, 0.98, normalizedRadius);
    float centerWeight = 1.0 - smoothstep(0.0, 0.78, normalizedRadius);
    float2 samplePoint = lensCenter + delta / zoom;
    samplePoint += direction * refraction * edgeWeight * centerWeight;

    // Small wavelength separation reproduces the chromatic fringe of real glass.
    float dispersion = 0.32 * edgeWeight;
    half4 redSample = map.eval(samplePoint + direction * dispersion);
    half4 greenSample = map.eval(samplePoint);
    half4 blueSample = map.eval(samplePoint - direction * dispersion);
    return half4(redSample.r, greenSample.g, blueSample.b, 1.0);
  }
`);

type RefractiveMagnifierProps = {
  width: number;
  height: number;
  progress: SharedValue<number>;
};

export function RefractiveMagnifier({
  width,
  height,
  progress,
}: RefractiveMagnifierProps) {
  const mapImage = useMemo(() => {
    const encodedMap = TREASURE_MAP_IMAGE.slice(TREASURE_MAP_IMAGE.indexOf(",") + 1);
    return Skia.Image.MakeImageFromEncoded(Skia.Data.fromBase64(encodedMap));
  }, []);
  const left = useDerivedValue(() =>
    interpolate(progress.value, [0, 0.25, 0.5, 0.75, 1], [8, width - 94, width - 94, 8, 8]),
  );
  const top = useDerivedValue(() =>
    interpolate(progress.value, [0, 0.25, 0.5, 0.75, 1], [8, 8, 154, 154, 8]),
  );
  const centerX = useDerivedValue(() => left.value + LENS_RADIUS + 2);
  const centerY = useDerivedValue(() => top.value + LENS_RADIUS + 2);
  const uniforms = useDerivedValue(() => ({
    lensCenter: [centerX.value, centerY.value],
    zoom: LENS_ZOOM,
    radius: LENS_RADIUS,
    refraction: 3.2,
  }));

  if (!mapImage || !refractiveLensEffect) return null;

  return (
    <Canvas
      pointerEvents="none"
      style={{ position: "absolute", left: 0, top: 0, width, height }}
    >
      <Circle cx={centerX} cy={centerY} r={LENS_RADIUS}>
        <Shader source={refractiveLensEffect} uniforms={uniforms}>
          <ImageShader
            image={mapImage}
            fit="cover"
            rect={{ x: 0, y: 0, width, height }}
          />
        </Shader>
      </Circle>
    </Canvas>
  );
}
