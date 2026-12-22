/**
 * The Cahaya family's light, drawn with CSS and SVG instead of pictures: the beam (one tilted line
 * with its glow), the glass edge's line, the plain page's soft light and the film grain. Every
 * effect works in the server render, the preview and the browser export (an SVG foreignObject).
 *
 * The beam's numbers are measured from the design (22 Dec 2026): BEAM_ACROSS is the glow's alpha by
 * distance from the line (px of a 1080 wide page), BEAM_ALONG its strength from the left end to the
 * right (brightest a little past the middle). Their product is within 2 % of the drawn beam.
 */

/** Sizes are px on the 1080-wide canvas; the document scales with its width (cqw). */
export const u = (px: number) => `${+(px / 10.8).toFixed(5)}cqw`;
/** Text sizes shrink together (--k, per text box) when a long text would overflow its box. */
export const t = (px: number) => `calc(var(--k, 1) * ${+(px / 10.8).toFixed(5)}cqw)`;

/** Every line rises 102 px from left to right. */
export const LINE_TILT = 5.4;
export const LINE_RISE = 102;

export type Rgb = readonly [number, number, number];
export const rgba = (color: Rgb, alpha: number) => `rgba(${color.join(",")},${+alpha.toFixed(4)})`;
export function hexRgb(hex: string): Rgb {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
/** A colour moved towards white: the beam's core is the glow colour, brighter in the middle. */
const lighter = (color: Rgb, amount: number): Rgb => color.map((c) => Math.round(c + (255 - c) * amount)) as unknown as Rgb;

const ACROSS_AT = [0, 5, 10, 16, 24, 34, 48, 68, 95, 130, 175, 230, 300];
const BEAM = {
  gelap: {
    across: [222, 159, 120, 89, 65, 48, 35, 24, 15.5, 8.3, 3.9, 0.8, 0],
    along: [17, 17, 18, 20, 24, 33, 47, 67, 87, 100, 99, 85, 65, 45, 31, 23, 21],
  },
  terang: {
    across: [230, 187, 154, 126, 102, 83, 67, 52, 38, 26, 16, 6.6, 0],
    along: [31, 35, 37, 41, 47, 57, 69, 82, 94, 100, 100, 93, 81, 68, 56, 47, 37],
  },
} as const;
/** A grey beam on a light page is a shadow, not a glow: weaker than the coloured ones. */
const GREY_ACROSS = [150, 114, 91, 71, 53, 41, 31, 24, 17.5, 11.6, 6.8, 2.9, 0];

/**
 * The beam: `top` is where its 720 px high picture starts (its middle lies 360 px lower). Dark
 * pages: a near-white core in the glow's colour. Light pages: a solid 4 px line in `line`.
 */
export function lightBeam(input: { top: number; theme: "gelap" | "terang"; glow: Rgb; line?: Rgb; opacity?: number }): string {
  const { along } = BEAM[input.theme];
  const grey = Math.max(...input.glow) - Math.min(...input.glow) < 10;
  const across: readonly number[] = grey && input.theme === "terang" ? GREY_ACROSS : BEAM[input.theme].across;
  const stops = [
    ...ACROSS_AT.map((at, i) => [360 - at, across[i]] as const).reverse(),
    ...ACROSS_AT.map((at, i) => [360 + at, across[i]] as const).slice(1),
  ].map(([at, alpha]) => `${rgba(input.glow, alpha / 255)} ${u(at)}`).join(",");
  const mask = along.map((value, i) => `rgba(0,0,0,${value / 100}) ${+((i / (along.length - 1)) * 100).toFixed(2)}%`).join(",");
  const core = input.theme === "terang"
    ? { height: 4, color: rgba(input.line || input.glow, 1), fade: "" }
    : {
      height: 6,
      color: `linear-gradient(90deg,${([[0, 0.45, 0.46], [30, 0.5, 0.64], [44, 0.71, 0.9], [54, 0.88, 1], [66, 0.88, 1], [78, 0.7, 0.9], [90, 0.48, 0.64], [100, 0.45, 0.52]] as const).map(([at, white, alpha]) => `${rgba(lighter(input.glow, white), alpha)} ${at}%`).join(",")})`,
      fade: "linear-gradient(180deg,transparent,rgba(0,0,0,.22) 25%,#000 44%,#000 56%,rgba(0,0,0,.22) 75%,transparent)",
    };
  const masked = (value: string) => `-webkit-mask-image:${value};mask-image:${value}`;
  return `<div class="sinar" aria-hidden="true" style="top:${u(input.top)}${input.opacity !== undefined && input.opacity !== 1 ? `;opacity:${input.opacity}` : ""}">`
    + `<i style="top:0;height:${u(720)};background:linear-gradient(180deg,${stops});${masked(`linear-gradient(90deg,${mask})`)}"></i>`
    + `<i style="top:${u(360 - core.height / 2)};height:${u(core.height)};background:${core.color}${core.fade ? `;${masked(core.fade)}` : ""}"></i></div>`;
}

/** A tilted strip from `top` (its right end) as a clip: the glass panel's edge or the line on it. */
export const tiltedLine = (input: { top: number; width: number; background: string }) =>
  `<div class="garis" aria-hidden="true" style="top:${u(input.top)};height:${u(LINE_RISE + input.width)};background:${input.background};clip-path:polygon(0 ${u(LINE_RISE)},100% 0,100% ${u(input.width)},0 ${u(LINE_RISE + input.width)})"></div>`;

/**
 * Film grain: black and white specks, about 4 % strong, each pixel on its own. One octave of
 * noise at almost one speck per pixel; its red channel picks black or white, its green the strength.
 */
export function filmGrain(input: { width: number; height: number; opacity: number }): string {
  return `<svg class="butir" aria-hidden="true" viewBox="0 0 ${input.width} ${input.height}" preserveAspectRatio="none" style="opacity:${input.opacity}">`
    + `<filter id="butir" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".84" numOctaves="1" seed="11"></feTurbulence>`
    + `<feColorMatrix type="matrix" values="60 0 0 0 -29.5 60 0 0 0 -29.5 60 0 0 0 -29.5 0 .112 0 0 -.0125"></feColorMatrix></filter>`
    + `<rect width="${input.width}" height="${input.height}" filter="url(#butir)"></rect></svg>`;
}

/** The page without a photo: near-black with a soft light from the top right, or warm white. */
export const PLAIN_PAGE = {
  gelap: `radial-gradient(ellipse 110% 100% at 77% 0,rgb(29,29,27) 0,rgb(28,28,26) 18%,rgb(26,26,24) 35%,rgb(24,24,22) 50%,rgb(22,22,20) 63%,rgb(20,20,18) 78%,rgb(18,18,16) 94%,rgb(17,17,15) 110%)`,
  terang: `linear-gradient(174.6deg,#FFFFFA 0%,#F6F6F0 48%,#E9E9E2 100%)`,
} as const;

/** Styles of the pieces above. */
export const LIGHT_EFFECTS_CSS = `.sinar,.garis,.butir{position:absolute;left:0;width:100%;pointer-events:none}
  .sinar{height:${u(720)};transform:translateY(${u(0.5)}) rotate(-${LINE_TILT}deg)}
  .sinar i{position:absolute;left:-5.5556%;width:111.1111%}
  .butir{top:0;height:100%}`;

/**
 * Shrinks each text box's own type (--k on the box) until its text fits, then marks the document
 * ready. A box may list its steps (data-steps: a pixel face stays on its grid). A box marked
 * data-above ends above the bottom line (.kaki): a line that wraps takes room from the texts over it
 * instead of covering them. One bottom line leaves every box as designed (the gap is under 22 px).
 */
export function fitTextScript(autoFit: boolean): string {
  return `<script>(async()=>{try{await document.fonts.ready;const foot=document.querySelector('.kaki'),page=document.querySelector('main');if(foot&&page){const m=page.getBoundingClientRect(),px=m.width/1080,limit=foot.getBoundingClientRect().top-20*px,cq=(v)=>(v/m.width*100).toFixed(4)+'cqw';for(const box of document.querySelectorAll('[data-above]')){const b=box.getBoundingClientRect();if(b.bottom<=limit)continue;if(box.dataset.above==='bawah')box.style.bottom=cq(m.bottom-limit);else box.style.height=cq(Math.max(60*px,limit-b.top));}}if(${autoFit})for(const box of document.querySelectorAll('[data-fit]')){const inner=box.firstElementChild;if(!inner)continue;const over=()=>inner.offsetHeight>box.clientHeight+1||inner.scrollWidth>box.clientWidth+1;const steps=box.dataset.steps?box.dataset.steps.split(',').map(Number):Array.from({length:36},(_,i)=>1-i*.02);box.style.removeProperty('--k');for(const k of steps){if(k!==1)box.style.setProperty('--k',k.toFixed(4));if(!over())break;}}}finally{document.body.dataset.layoutReady='true';}})();</script>`;
}
