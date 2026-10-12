<script lang="ts">
  import { onMount } from "svelte";
  import { needsSpaceBetween, type TimedLine } from "@mokusocial/shared/src/timed-text";
  import { activeSubtitleLine, subtitleStyle, ASS_TO_CSS_FONT, type SubtitleBlock } from "$lib/subtitles";

  /**
   * Live subtitle preview drawn over the studio canvas. It mounts itself into the preview's
   * `.scaled-outer` box, so it works for every layout without touching their markup, and reads
   * playback time from `video` (or the canvas' main <video> when none is given).
   */
  export let block: SubtitleBlock;
  export let lines: TimedLine[] = [];
  export let video: HTMLVideoElement | null = null;
  /** Line to show while paused (the row being edited). */
  export let pinned: TimedLine | null = null;

  let anchor: HTMLSpanElement;
  let overlay: HTMLDivElement;
  let frame = 0;
  let time = 0;
  let playing = false;
  let scale = 1 / 3;

  function host(): HTMLElement | null {
    const panel = anchor?.closest<HTMLElement>("[data-preview-panel]") ?? anchor?.parentElement;
    return panel?.querySelector<HTMLElement>(".scaled-outer") ?? null;
  }

  function tick() {
    frame = requestAnimationFrame(tick);
    const target = host();
    if (!target || !overlay) return;
    if (overlay.parentElement !== target) target.appendChild(overlay);
    scale = (target.clientWidth || 360) / 1080;
    if (!block.enabled) return;
    const source = video?.isConnected ? video : target.querySelector<HTMLVideoElement>('video:not([aria-hidden="true"])');
    if (source) {
      time = source.currentTime;
      playing = !source.paused;
    } else {
      playing = false;
    }
  }

  // Cleanup lives in onMount's return: onDestroy also runs during server rendering, where
  // cancelAnimationFrame does not exist (that crashed /content/[id] with a 500).
  onMount(() => {
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      overlay?.remove();
    };
  });

  $: style = subtitleStyle(block);
  $: live = activeSubtitleLine(lines, time, block.offsetSeconds);
  $: line = playing ? live : (pinned ?? live);
  $: spoken = (word: { start: number }) => block.karaoke && playing && time - block.offsetSeconds >= word.start;
  $: outline = Math.max(0, style.outlineWidth) * scale;
  $: boxPad = Math.max(8, style.outlineWidth * 3) * scale;
  $: font = style.fontSize * ASS_TO_CSS_FONT * scale;
  $: maxWidth = (1080 - style.marginH * 2) * scale;
  $: placement = style.position === "top"
    ? `top:${style.marginV * scale}px`
    : style.position === "middle"
      ? `top:50%;transform:translateY(-50%)`
      : `bottom:${style.marginV * scale}px`;
  $: boxColor = `${style.boxColor}${Math.round(style.boxOpacity * 255).toString(16).padStart(2, "0")}`;
  $: textCss = [
    `font-size:${font}px`,
    `font-weight:${style.bold ? 700 : 400}`,
    `color:${style.textColor}`,
    style.uppercase ? "text-transform:uppercase" : "",
    style.box
      ? `background:${boxColor};padding:${boxPad * 0.35}px ${boxPad}px`
      : `-webkit-text-stroke:${outline * 2}px ${style.outlineColor};paint-order:stroke fill`,
  ].filter(Boolean).join(";");
</script>

<span bind:this={anchor} hidden></span>
<div bind:this={overlay} class="subtitle-overlay" aria-hidden="true">
  {#if block.enabled && line}
    <div class="subtitle-overlay__line" style="{placement};max-width:{maxWidth}px">
      <span class="subtitle-overlay__text" style={textCss}>
        {#if block.karaoke && line.words?.length}
          {#each line.words as word, index}<span style={spoken(word) ? `color:${style.highlightColor}` : ""}>{word.text}</span>{needsSpaceBetween(word.text, line.words[index + 1]?.text ?? "") ? " " : ""}{/each}
        {:else}
          {line.text}
        {/if}
      </span>
    </div>
  {/if}
</div>

<style>
  .subtitle-overlay { position: absolute; inset: 0; z-index: 40; overflow: hidden; pointer-events: none; }
  .subtitle-overlay__line { position: absolute; right: 0; left: 0; margin-inline: auto; text-align: center; text-wrap: balance; }
  .subtitle-overlay__text { font-family: Inter, system-ui, sans-serif; line-height: 1.2; white-space: pre-line; overflow-wrap: anywhere; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
</style>
