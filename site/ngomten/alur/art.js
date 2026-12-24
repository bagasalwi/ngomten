// The sample content's picture: pour-over coffee, drawn by the graphics card so it stays sharp at
// every size and can move like the video it stands for. `fill` is the coffee in the glass: it rises
// from the first step to the last, so the cup is ready when the content is live.
import { Color, MeshLambertMaterial, Vector2, Vector3 } from "three";

const ART = /* glsl */ `
uniform vec2 uSize;
uniform vec3 uView;
uniform float uTime, uFill, uPour;
uniform vec3 uBg, uSun, uTable, uPot, uSpout, uWater, uCoffee;

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
// Upright trapezoid: half width a at the foot, b at the top, half height h.
float cone(vec2 p, float a, float b, float h) {
  vec2 k1 = vec2(b, h), k2 = vec2(b - a, 2.0 * h);
  p.x = abs(p.x);
  vec2 ca = vec2(p.x - min(p.x, p.y < 0.0 ? a : b), abs(p.y) - h);
  vec2 cb = p - k1 + k2 * clamp(dot(k1 - p, k2) / dot(k2, k2), 0.0, 1.0);
  float s = cb.x < 0.0 && ca.y < 0.0 ? -1.0 : 1.0;
  return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
}
float rod(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}
float blend(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
vec3 pour(vec2 at) {
  vec2 p = (at - uView.xy) / uView.z;
  float aa = max(fwidth(p.y), 0.0015);
  #define INK(d) (1.0 - smoothstep(-aa, aa, d))
  // The light comes from the upper left: the right side of a thing is a little darker.
  float side = smoothstep(0.02, 0.05, p.x) * 0.13;

  vec3 c = uBg;
  c = mix(c, uSun, INK(length(p - vec2(0.0, 0.62)) - 1.0));
  float table = p.y + 0.34;
  c = mix(c, uTable, INK(table));
  c = mix(c, c * 0.8, INK(length((p - vec2(0.1, -0.4)) * vec2(0.42, 2.6)) - 0.3) * 0.7);

  // The glass
  vec2 g = p - vec2(0.0, 0.0);
  float body = blend(box(g, vec2(0.46, 0.36), 0.15), box(g - vec2(0.0, 0.33), vec2(0.27, 0.09), 0.05), 0.12);
  float grip = abs(box(p - vec2(0.52, 0.0), vec2(0.17, 0.2), 0.12)) - 0.034;
  c = mix(c, mix(c, uWater, 0.92), INK(max(grip, -body)));
  c = mix(c, mix(c, uWater, 0.3), INK(body));
  float level = -0.31 + uFill * 0.5;
  float wave = 0.006 * sin(p.x * 14.0 + uTime * 3.0) * uPour;
  float coffee = max(body + 0.055, p.y - level - wave);
  c = mix(c, uCoffee * (1.0 - side), INK(coffee));
  c = mix(c, mix(uCoffee, uSun, 0.4), INK(max(coffee, level + wave - 0.028 - p.y)));
  c = mix(c, uWater, INK(abs(body) - 0.016) * 0.9);
  c = mix(c, uWater, INK(box(p - vec2(-0.32, 0.03), vec2(0.022, 0.17), 0.022)) * 0.55);

  // Drops on their way to the glass
  for (int i = 0; i < 2; i++) {
    float f = fract(uTime * 1.25 + float(i) * 0.5);
    float y = mix(0.34, level, f * f);
    c = mix(c, uCoffee, INK(length((p - vec2(0.0, y)) * vec2(1.0, 0.8)) - 0.028) * uPour);
  }

  // Paper filter, cone, rim and foot
  c = mix(c, uWater * (1.0 - side * 0.6), INK(cone(p - vec2(0.0, 0.98), 0.56, 0.64, 0.12)));
  float half_ = mix(0.15, 0.6, clamp((p.y - 0.42) / 0.5, 0.0, 1.0));
  float rib = smoothstep(0.40, 0.44, abs(fract(p.x / half_ * 2.5) - 0.5)) * 0.1;
  c = mix(c, uPot * (1.0 - side - rib), INK(cone(p - vec2(0.0, 0.67), 0.15, 0.6, 0.25)));
  c = mix(c, uPot * (1.0 - side), INK(box(p - vec2(0.0, 0.93), vec2(0.68, 0.05), 0.05)));
  c = mix(c, uPot * (0.94 - side), INK(box(p - vec2(0.0, 0.405), vec2(0.36, 0.04), 0.04)));

  // Water, then the kettle's spout over it
  float x = 0.012 * sin(p.y * 7.0 - uTime * 7.0) * smoothstep(1.62, 1.1, p.y);
  float jet = max(abs(p.x - x) - mix(0.02, 0.03, smoothstep(1.0, 1.6, p.y)), max(p.y - 1.62, 1.09 - p.y));
  c = mix(c, uWater, INK(jet) * uPour);
  float spout = blend(rod(p, vec2(1.55, 0.98), vec2(0.62, 1.72), 0.15, 0.088), rod(p, vec2(0.62, 1.72), vec2(0.03, 1.6), 0.085, 0.05), 0.16);
  c = mix(c, uSpout * (1.0 - 0.12 * smoothstep(-0.02, 0.05, dot(p - vec2(0.62, 1.72), vec2(0.5, -0.86)))), INK(spout));
  return c;
}
`;

/** One face with the picture on it. `view` places the picture: its middle and its scale. */
export function artMaterial(palette, view = [0, 0, 1]) {
  const material = new MeshLambertMaterial();
  const uniforms = {
    uSize: { value: new Vector2(1, 1) },
    uView: { value: new Vector3(...view) },
    uTime: { value: 0 },
    uFill: { value: 0 },
    uPour: { value: 1 },
  };
  for (const name of ["Bg", "Sun", "Table", "Pot", "Spout", "Water", "Coffee"]) uniforms[`u${name}`] = { value: new Color() };
  material.defines = { USE_UV: "" };
  material.customProgramCacheKey = () => "pour";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${ART}`)
      .replace("#include <map_fragment>", "diffuseColor.rgb = pour((vUv - 0.5) * uSize);");
  };
  material.art = uniforms;
  material.paint = (colours) => {
    for (const [name, colour] of Object.entries(colours)) uniforms[`u${name}`].value.set(colour);
  };
  material.paint(palette);
  return material;
}
