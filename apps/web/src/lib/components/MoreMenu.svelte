<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { onMount } from "svelte";
  import Icon from "./Icon.svelte";

  /** Accessible name for the trigger, e.g. "Opsi lain untuk content". */
  export let label = "Opsi lain";
  export let align: "start" | "end" = "end";
  export let direction: "down" | "up" = "down";

  let open = false;
  let root: HTMLDivElement;
  let trigger: HTMLButtonElement;
  const menuId = `more-menu-${Math.random().toString(36).slice(2, 8)}`;

  function close(returnFocus = false) {
    open = false;
    if (returnFocus) trigger?.focus();
  }

  function onKeydown(event: KeyboardEvent) {
    if (!open) return;
    if (event.key === "Escape") { event.preventDefault(); close(true); return; }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const items = Array.from(root.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])'));
    if (!items.length) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
    items[next].focus();
  }

  onMount(() => {
    const onPointer = (event: PointerEvent) => { if (open && !root.contains(event.target as Node)) close(); };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  });
</script>

<!-- A menu painted like shadcn DropdownMenu; Svelte owns the open state. -->
<!-- svelte-ignore a11y-no-static-element-interactions -->
<div class="more-menu" class:dropup={direction === "up"} bind:this={root} on:keydown={onKeydown}>
  <button
    bind:this={trigger}
    type="button"
    class={buttonVariants({ variant: "outline", class: "more-menu__trigger" })}
    data-state={open ? "open" : "closed"}
    aria-label={label}
    aria-haspopup="menu"
    aria-expanded={open}
    aria-controls={menuId}
    on:click={() => (open = !open)}
  >
    <slot name="trigger"><Icon name="more" size={18} /></slot>
  </button>
  {#if open}
    <!-- svelte-ignore a11y-click-events-have-key-events -->
    <div id={menuId} class="more-menu__panel" class:more-menu__panel--end={align === "end"} role="menu" tabindex="-1" on:click={() => close()}>
      <slot {close} />
    </div>
  {/if}
</div>

<style>
  .more-menu { display: inline-flex; }
  .more-menu__trigger { min-width: 2.75rem; min-height: 2.75rem; padding-inline: .5rem; gap: .4rem; }
  .more-menu { position: relative; }
  .more-menu__trigger[data-state="open"] { background: var(--accent); color: var(--accent-foreground); }
  .more-menu__panel { position: absolute; z-index: 50; top: calc(100% + .35rem); left: 0; right: auto; min-width: 15rem; max-width: min(20rem, calc(100vw - 2rem)); padding: .25rem; border: 1px solid var(--border); border-radius: calc(var(--radius) * .8); background: var(--popover); color: var(--popover-foreground); box-shadow: 0 4px 16px rgb(0 0 0 / .1); max-height: min(44rem, calc(100dvh - 6rem)); overflow-y: auto; overscroll-behavior: contain; }
  .more-menu.dropup .more-menu__panel { top: auto; bottom: calc(100% + .35rem); }
  .more-menu__panel--end { left: auto; right: 0; }
  .more-menu :global([role="menuitem"]) { display: flex; align-items: center; gap: .6rem; width: 100%; min-height: 2.75rem; padding: .5rem .75rem; border: 0; border-radius: calc(var(--radius) * .6); background: transparent; color: inherit; font-size: .875rem; font-weight: 500; text-align: left; text-decoration: none; cursor: pointer; }
  .more-menu :global([role="menuitem"]:hover), .more-menu :global([role="menuitem"]:focus-visible) { background: var(--accent); color: var(--accent-foreground); outline: none; }
  .more-menu :global([role="menuitem"][disabled]) { opacity: .5; cursor: not-allowed; }
  .more-menu :global([role="menuitem"] small) { margin-left: auto; color: var(--muted-foreground); font-size: .75rem; font-weight: 500; }
  /* A group's name above its items (role="group" around them carries it for screen readers). */
  .more-menu :global(.more-menu__label) { margin: 0; padding: .375rem .75rem .125rem; color: var(--muted-foreground); font-size: .75rem; font-weight: 500; }
  .more-menu :global(hr) { margin: .25rem -.25rem; opacity: 1; border-top: 1px solid var(--border); }
</style>
