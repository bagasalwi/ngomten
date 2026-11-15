<script lang="ts">
  import { SAFE_ZONES, safeZonePct, safeZonePlatform } from "$lib/reels-safe-zone";

  /**
   * Sits inside a 9:16 preview frame; all geometry is relative, so it fits any preview size.
   * Draws the guide chosen next to "Ruler caption" (Instagram or TikTok).
   */
  let { class: className = "" }: { class?: string } = $props();
  const guide = $derived(SAFE_ZONES[$safeZonePlatform]);
  const px = $derived(guide.zone);
  const p = $derived(safeZonePct(guide.zone));
</script>

<div class="safe-zone {className}" aria-hidden="true" data-testid="safe-zone" data-platform={$safeZonePlatform} style:--sz-top="{p.top}%" style:--sz-right="{p.right}%" style:--sz-bottom="{p.bottom}%" style:--sz-left="{p.left}%">
  <div class="safe-zone__band safe-zone__band--top"><span>{guide.bands.top} · {px.top}px</span></div>
  <div class="safe-zone__band safe-zone__band--bottom"><span>{guide.bands.bottom} · {px.bottom}px</span></div>
  <div class="safe-zone__band safe-zone__band--right"><span>{guide.bands.right} · {px.right}px</span></div>
  <div class="safe-zone__band safe-zone__band--left"></div>
  <div class="safe-zone__safe"><span>Area aman · {guide.label}{guide.estimate ? " (perkiraan)" : ""}</span></div>
  <div class="safe-zone__ticks"></div>
</div>

<style>
  /* Sizes in cqw (1% of the frame width) so the guide reads the same in 360px and 1080px stages. */
  .safe-zone { position: absolute; inset: 0; z-index: 30; container-type: size; pointer-events: none; }
  .safe-zone > * { font: 700 2.3cqw/1.2 system-ui, sans-serif; letter-spacing: .04em; text-transform: uppercase; }
  .safe-zone__band { position: absolute; display: flex; align-items: center; justify-content: center; background: rgb(0 0 0 / .32) repeating-linear-gradient(135deg, rgb(241 255 50 / .28) 0 .5cqw, transparent .5cqw 2cqw); }
  .safe-zone__band span, .safe-zone__safe span { padding: .3cqw 1.2cqw; border-radius: .6cqw; background: rgb(0 0 0 / .78); color: #F1FF32; white-space: nowrap; }
  .safe-zone__band--top { top: 0; right: 0; left: 0; height: var(--sz-top); }
  .safe-zone__band--bottom { right: 0; bottom: 0; left: 0; height: var(--sz-bottom); }
  .safe-zone__band--right { top: var(--sz-top); right: 0; bottom: var(--sz-bottom); width: var(--sz-right); }
  .safe-zone__band--right span { padding: 1.2cqw .3cqw; writing-mode: vertical-rl; }
  .safe-zone__band--left { top: var(--sz-top); bottom: var(--sz-bottom); left: 0; width: var(--sz-left); }
  .safe-zone__safe { position: absolute; top: var(--sz-top); right: var(--sz-right); bottom: var(--sz-bottom); left: var(--sz-left); display: flex; align-items: flex-start; justify-content: flex-start; padding: 1cqw; outline: .5cqw dashed #F1FF32; outline-offset: -.25cqw; }
  .safe-zone__safe span { color: #fff; }
  /* A tick every 10% of the height down the left edge. */
  .safe-zone__ticks { position: absolute; top: 0; bottom: 0; left: 0; width: 2cqw; background: repeating-linear-gradient(to bottom, #F1FF32 0 .3cqw, transparent .3cqw 10cqh); }
</style>
