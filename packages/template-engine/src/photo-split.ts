import { IMAGE_SLOT_MESSAGE } from "./image-slots";
import { PHOTO_SPLIT, PHOTO_SPLIT_MESSAGE } from "./clean-templates";

/**
 * The split line of picture pages (clean.ts and ngobrolin-pages.ts), editor preview only: a handle
 * on the edge after the first picture of a `.pgrid[data-split-axis]` (data-slide, data-split-tracks)
 * whose cells are `.pic`, its CSS (sizes on the 1080-wide canvas) and the script that drags it.
 */
const u = (px: number) => `${+(px / 10.8).toFixed(4)}cqw`;

/** The handle inside the grid: a separator with the split as its value and a "50%" pill. */
export function photoSplitHandle(axis: "x" | "y", split: number): string {
  return `<div class="psplit psplit--${axis}" role="separator" aria-orientation="${axis === "y" ? "horizontal" : "vertical"}" aria-label="Seret untuk mengubah pembagian gambar" aria-valuenow="${split}" aria-valuemin="${PHOTO_SPLIT.min}" aria-valuemax="${PHOTO_SPLIT.max}"><span>${split}%</span></div>`;
}

/** The handle's CSS: a line that shows on hover or while dragged, and its pill. */
export function photoSplitCss(): string {
  return `.psplit{position:absolute;z-index:4;display:grid;place-items:center;touch-action:none}
  .psplit--y{left:0;right:0;height:${u(56)};margin-top:${u(-28)};cursor:row-resize}
  .psplit--x{top:0;bottom:0;width:${u(56)};margin-left:${u(-28)};cursor:col-resize}
  .psplit::before{content:"";position:absolute;background:rgba(255,255,255,.95);box-shadow:0 0 0 ${u(2)} rgba(17,17,15,.55);border-radius:${u(4)};opacity:0;transition:opacity .15s}
  .psplit--y::before{left:0;right:0;top:50%;height:${u(6)};margin-top:${u(-3)}}
  .psplit--x::before{top:0;bottom:0;left:50%;width:${u(6)};margin-left:${u(-3)}}
  .psplit span{position:relative;padding:${u(6)} ${u(16)};border-radius:999px;background:#141414;color:#fff;font:700 ${u(22)}/1.2 'Plus Jakarta Sans',Inter,Arial,sans-serif;box-shadow:0 ${u(4)} ${u(14)} rgba(0,0,0,.3)}
  .pgrid:hover .psplit::before,.psplit.is-dragging::before,.psplit:focus-visible::before{opacity:1}`;
}

/**
 * Editor preview only: places the split line on the edge after the first picture and lets a person
 * drag it (or use the arrow keys); the new split goes to the editor (PHOTO_SPLIT_MESSAGE). The
 * preview updates by morphing the body and running its scripts again, so everything is read from
 * the document when used and each element is bound once (a property, which a morph keeps). Grabbing
 * the line drops the editor's picture selection, whose outline would cover it.
 */
export const PHOTO_SPLIT_SCRIPT = `<script data-photo-split>(()=>{const T=${JSON.stringify(PHOTO_SPLIT_MESSAGE)},SLOT=${JSON.stringify(IMAGE_SLOT_MESSAGE)},MIN=${PHOTO_SPLIT.min},MAX=${PHOTO_SPLIT.max};const parts=()=>{const grid=document.querySelector(".pgrid[data-split-axis]"),h=grid&&grid.querySelector(".psplit");return grid&&h?{grid,h,y:grid.dataset.splitAxis==="y",tracks:Math.max(2,Number(grid.dataset.splitTracks)||2)}:null};const gapOf=(p)=>parseFloat(getComputedStyle(p.grid)[p.y?"rowGap":"columnGap"])||0;const place=()=>{const p=parts();if(!p)return;const first=p.grid.querySelector(".pic");if(!first)return;const gap=gapOf(p);if(p.y)p.h.style.top=(first.offsetTop+first.offsetHeight+gap/2)+"px";else p.h.style.left=(first.offsetLeft+first.offsetWidth+gap/2)+"px"};const fr=(s,tracks)=>{const rest=+((100-s)/(tracks-1)).toFixed(3);return[s+"fr"].concat(Array.from({length:tracks-1},()=>rest+"fr")).join(" ")};const set=(p,s)=>{const v=Math.round(Math.max(MIN,Math.min(MAX,s)));p.grid.style[p.y?"gridTemplateRows":"gridTemplateColumns"]=fr(v,p.tracks);p.h.setAttribute("aria-valuenow",String(v));const label=p.h.querySelector("span");if(label)label.textContent=v+"%";place();return v};const now=(p)=>Number(p.h.getAttribute("aria-valuenow"))||50;const send=(p,v)=>{try{if(parent!==window)parent.postMessage({type:T,slide:p.grid.dataset.slide||"",split:v},"*")}catch{}};const p0=parts();if(p0&&!p0.h.__psplit){const h=p0.h;h.__psplit=true;h.tabIndex=0;h.addEventListener("click",e=>e.stopPropagation());h.addEventListener("pointerdown",e=>{const p=parts();if(!p||p.h!==h||e.button>0)return;e.preventDefault();e.stopPropagation();try{if(parent!==window)parent.postMessage({type:SLOT,action:"select",slot:null,rect:null,width:innerWidth},"*")}catch{}h.setPointerCapture(e.pointerId);h.classList.add("is-dragging");const r=p.grid.getBoundingClientRect(),gap=gapOf(p),span=(p.y?r.height:r.width)-gap*(p.tracks-1),start=now(p);let v=start;const move=ev=>{const at=(p.y?ev.clientY-r.top:ev.clientX-r.left)-gap/2;if(span>0)v=set(p,at/span*100)};const end=()=>{h.removeEventListener("pointermove",move);h.removeEventListener("pointerup",end);h.removeEventListener("pointercancel",end);h.classList.remove("is-dragging");if(v!==start)send(p,v)};h.addEventListener("pointermove",move);h.addEventListener("pointerup",end);h.addEventListener("pointercancel",end)});h.addEventListener("keydown",e=>{const p=parts();if(!p||p.h!==h)return;const step=e.shiftKey?10:2;const d={ArrowUp:-step,ArrowLeft:-step,ArrowDown:step,ArrowRight:step}[e.key];if(!d)return;e.preventDefault();e.stopPropagation();send(p,set(p,now(p)+d))})}if(!window.__psplitResize){window.__psplitResize=true;addEventListener("resize",place)}place();if(document.fonts)document.fonts.ready.then(place);if(p0&&window.ResizeObserver)new ResizeObserver(place).observe(p0.grid)})();</script>`;
