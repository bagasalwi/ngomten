<script lang="ts">
  import "../app.css";
  import { navigating, page } from "$app/stores";
  import { onMount } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import ShortcutHelp from "$lib/components/ShortcutHelp.svelte";
  import { goto } from "$app/navigation";
  import { GO_TARGETS, QUICK_ACTIONS, isTypingTarget } from "$lib/shortcuts";
  import type { LayoutData } from "./$types";

  export let data: LayoutData;

  $: currentUser = data?.user;
  $: activePathname = $page.url.pathname;
  $: isAuthPage = activePathname === "/login";
  $: isContentWorkspace = /^\/content\/[^/]+$/.test(activePathname) && activePathname !== "/content/new";

  const navItems = [
    { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
    { label: "Content", href: "/content", icon: "content" },
    { label: "Templates", href: "/templates", icon: "templates" },
    { label: "Caption Profiles", href: "/caption-profiles", icon: "captions" },
    { label: "Assets", href: "/assets", icon: "assets" },
    { label: "Jobs", href: "/jobs", icon: "jobs" },
    { label: "Settings", href: "/settings", icon: "settings" },
  ];

  $: visibleNavItems = currentUser?.role === "admin"
    ? [...navItems, { label: "Users", href: "/users", icon: "users" }]
    : navItems;

  $: mobilePrimaryNav = [
    { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
    { label: "Content", href: "/content", icon: "content" },
    { label: "Create", href: "/content/new", icon: "plus" },
  ];

  let menuOpen = false;
  let menuButton: HTMLButtonElement;
  let isDark = false;

  function isContentRoute(): boolean {
    return activePathname === "/content" || activePathname.startsWith("/content/");
  }

  function isDesktopActive(href: string): boolean {
    if (href === "/content") return isContentRoute() && activePathname !== "/content/new";
    return activePathname === href || activePathname.startsWith(`${href}/`);
  }

  function isMobileActive(href: string): boolean {
    if (href === "/content") return isContentRoute() && activePathname !== "/content/new";
    if (href === "/content/new") return activePathname === "/content/new";
    return activePathname === href || activePathname.startsWith(`${href}/`);
  }

  $: isCreateActive = activePathname === "/content/new";
  $: isMoreActive = !mobilePrimaryNav.some((item) => isMobileActive(item.href));

  let shortcutHelp: ShortcutHelp;
  let pendingGo = 0;

  /** Single-key shortcuts. Off in the studio (it owns its keys), while typing, and under any open dialog. */
  function handleShortcut(event: KeyboardEvent) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isAuthPage || isContentWorkspace || menuOpen || isTypingTarget(event.target)) return;
    if (document.querySelector("dialog[open], [aria-modal='true']")) return;
    const key = event.key.toLowerCase();
    if (pendingGo && Date.now() - pendingGo < 1200) {
      pendingGo = 0;
      if (GO_TARGETS[key]) { event.preventDefault(); void goto(GO_TARGETS[key]); }
      return;
    }
    if (event.key === "?") { event.preventDefault(); shortcutHelp?.open(); return; }
    if (event.key === "/") {
      event.preventDefault();
      const search = document.getElementById("content-search");
      if (search) search.focus();
      else void goto("/content?focus=search");
      return;
    }
    if (key === "g") { pendingGo = Date.now(); return; }
    if (key === "n") { event.preventDefault(); void goto("/content/new"); return; }
    if (activePathname === "/dashboard" || activePathname === "/content") {
      const action = QUICK_ACTIONS.find((item) => item.key === key);
      if (action) { event.preventDefault(); void goto(action.href); }
    }
  }

  onMount(() => {
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
      else handleShortcut(event);
    };
    window.addEventListener("keydown", onKeydown);

    const stored = localStorage.getItem("theme");
    isDark = stored === "dark";
    applyTheme(isDark);

    return () => window.removeEventListener("keydown", onKeydown);
  });

  $: if (activePathname) setMenuOpen(false);

  function setMenuOpen(open: boolean) {
    menuOpen = open;
    if (typeof document !== "undefined") document.body.style.overflow = open ? "hidden" : "";
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        if (open) document.querySelector<HTMLElement>("#mobile-navigation a, #mobile-navigation button")?.focus();
        else menuButton?.focus();
      }, 0);
    }
  }

  function trapMenuFocus(event: KeyboardEvent) {
    if (event.key !== "Tab") return;
    const menu = document.getElementById("mobile-navigation");
    if (!menu) return;
    const focusable = Array.from(menu.querySelectorAll<HTMLElement>("a, button, input, select, textarea, [tabindex]:not([tabindex='-1'])"))
      .filter((node) => !node.hasAttribute("disabled"));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function toggleTheme() {
    isDark = !isDark;
    applyTheme(isDark);
    localStorage.setItem("theme", isDark ? "dark" : "light");
  }

  function applyTheme(dark: boolean) {
    if (dark) {
      document.documentElement.classList.add("dark");
      document.documentElement.classList.remove("light");
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.classList.add("light");
      document.documentElement.classList.remove("dark");
      document.documentElement.setAttribute("data-theme", "light");
    }
  }
</script>

{#if isAuthPage}
  <slot />
{:else}
  <div class="app-shell">
    <header class="app-topbar">
      <div class="app-topbar__left">
        <a href="/dashboard" class="app-brand" aria-label="Mokusocial dashboard">
          <span class="app-brand__mark">M</span>
          <span class="app-brand__copy">
            <strong>Mokusocial</strong>
            <small>Editorial content system</small>
          </span>
        </a>

        <nav class="app-desktop-nav" aria-label="Primary navigation">
          {#each visibleNavItems as item}
            <a href={item.href} aria-current={isDesktopActive(item.href) ? "page" : undefined} class:app-nav-link--active={isDesktopActive(item.href)} class="app-nav-link">
              <Icon name={item.icon} size={15} />
              <span>{item.label}</span>
            </a>
          {/each}
        </nav>
      </div>

      <div class="app-topbar__actions">
        <button type="button" class="app-icon-button app-theme-toggle" on:click={toggleTheme} title={isDark ? "Switch to light mode" : "Switch to dark mode"} aria-label="Toggle theme">
          {#if isDark}<Icon name="sun" size={17} />{:else}<Icon name="moon" size={17} />{/if}
        </button>

        <a href="/content/new" aria-current={isCreateActive ? "page" : undefined} class:app-create-link--active={isCreateActive} class="app-create-link"><Icon name="plus" size={16} /><span>New content</span></a>

        {#if currentUser}
          <div class="app-user">
            <span class="app-user__avatar">{currentUser.username ? currentUser.username.slice(0, 2).toUpperCase() : "MS"}</span>
            <span class="app-user__name">@{currentUser.username}</span>
            <a href="/api/auth/logout" class="app-icon-button" title="Log out" aria-label="Log out"><Icon name="log-out" size={15} /></a>
          </div>
        {:else}
          <a href="/login" class="app-login-link">Log in</a>
        {/if}

        <button bind:this={menuButton} type="button" class:app-menu-button--active={menuOpen || isMoreActive} class="app-menu-button" aria-expanded={menuOpen} aria-controls="mobile-navigation" on:click={() => setMenuOpen(!menuOpen)}>
          <span>{menuOpen ? "Close" : "Menu"}</span>
          <Icon name={menuOpen ? "close" : "settings"} size={15} />
        </button>
      </div>
    </header>

    {#if menuOpen}
      <div class="app-menu-backdrop" role="presentation" on:click={() => setMenuOpen(false)}></div>
      <div id="mobile-navigation" class="app-menu-panel" role="dialog" aria-modal="true" aria-label="More navigation" tabindex="-1" on:keydown={trapMenuFocus}>
        <div class="app-menu-panel__header">
          <div><span class="app-menu-panel__kicker">Workspace</span><strong>Navigate</strong></div>
          <button type="button" class="app-icon-button" on:click={() => setMenuOpen(false)} aria-label="Close navigation"><Icon name="close" size={17} /></button>
        </div>
        <a href="/content/new" aria-current={isCreateActive ? "page" : undefined} class:app-menu-create--active={isCreateActive} class="app-menu-create"><Icon name="plus" size={16} /> Create content</a>
        <nav class="app-menu-links" aria-label="More navigation links">
          {#each visibleNavItems.filter((item) => !mobilePrimaryNav.some((primary) => primary.href === item.href)) as item}
            <a href={item.href} aria-current={isDesktopActive(item.href) ? "page" : undefined} class:app-menu-link--active={isDesktopActive(item.href)} class="app-menu-link">
              <Icon name={item.icon} size={17} /><span>{item.label}</span>
            </a>
          {/each}
        </nav>
        <div class="app-menu-footer">
          <button type="button" class="app-menu-setting app-menu-shortcuts" on:click={() => { setMenuOpen(false); shortcutHelp?.open(); }}><Icon name="zap" size={16} /> Pintasan keyboard</button>
          <button type="button" class="app-menu-setting" on:click={toggleTheme}><Icon name={isDark ? "sun" : "moon"} size={16} /> {isDark ? "Switch to light mode" : "Switch to dark mode"}</button>
          {#if currentUser}<a href="/api/auth/logout" class="app-menu-setting"><Icon name="log-out" size={16} /> Log out @{currentUser.username}</a>{/if}
        </div>
      </div>
    {/if}

    {#if $navigating}
      <div class="app-route-loading" role="status" aria-live="polite">
        <span class="app-route-loading__bar" aria-hidden="true"></span>
        <span class="app-route-loading__label">Memuat workspace</span>
      </div>
    {/if}

    <main class="app-main" class:app-main--workspace={isContentWorkspace} aria-busy={$navigating ? "true" : undefined}>
      <slot />
    </main>

    <ShortcutHelp bind:this={shortcutHelp} />

    {#if !isContentWorkspace}
      <nav class="app-bottom-nav" aria-label="Mobile primary navigation">
        <div class="app-bottom-nav__inner">
          {#each mobilePrimaryNav as item}
            <a href={item.href} aria-current={isMobileActive(item.href) ? "page" : undefined} class:app-bottom-nav__item--active={isMobileActive(item.href)} class="app-bottom-nav__item">
              <Icon name={item.icon} size={18} /><span>{item.label}</span>
            </a>
          {/each}
          <button type="button" on:click={() => setMenuOpen(true)} class:app-bottom-nav__item--active={isMoreActive} class="app-bottom-nav__item" aria-expanded={menuOpen} aria-controls="mobile-navigation">
            <Icon name="settings" size={18} /><span>More</span>
          </button>
        </div>
      </nav>
    {/if}
  </div>
{/if}

<style>
  /* Hallmark · pre-emit critique: P4 H5 E4 S5 R5 V4 */
  /* Hallmark · genre: editorial · macrostructure: workbench · tone: warm operational · anchor hue: terracotta */
  .app-shell {
    min-height: 100vh;
    background: var(--dashboard-bg);
    color: var(--dashboard-ink);
  }

  .app-topbar {
    position: sticky;
    top: 0;
    z-index: 50;
    display: flex;
    min-height: 4.25rem;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    border-bottom: 1px solid var(--dashboard-line);
    padding: 0.65rem clamp(0.85rem, 3vw, 2rem);
    background: color-mix(in srgb, var(--dashboard-surface) 94%, transparent);
    backdrop-filter: blur(16px);
  }

  .app-topbar__left,
  .app-topbar__actions,
  .app-brand,
  .app-user,
  .app-desktop-nav,
  .app-nav-link,
  .app-create-link,
  .app-icon-button,
  .app-menu-button {
    display: flex;
    align-items: center;
  }

  .app-topbar__left { min-width: 0; gap: clamp(1rem, 2.5vw, 2rem); }
  .app-topbar__actions { flex-shrink: 0; gap: 0.45rem; }
  .app-brand { min-width: 2.75rem; gap: 0.7rem; color: var(--dashboard-ink); text-decoration: none; }
  .app-brand__mark { display: grid; width: 2.35rem; height: 2.35rem; flex: 0 0 auto; place-items: center; border-radius: 0.65rem; background: var(--dashboard-focus-surface); color: var(--dashboard-focus-ink); font-size: 1.15rem; font-weight: 900; letter-spacing: -0.08em; }
  .app-brand__copy { display: grid; gap: 0.18rem; min-width: 0; }
  .app-brand__copy strong { color: var(--dashboard-ink); font-size: 0.78rem; font-weight: 900; letter-spacing: 0.12em; line-height: 1; text-transform: uppercase; }
  .app-brand__copy small { color: var(--dashboard-muted); font-size: 0.59rem; white-space: nowrap; }

  .app-desktop-nav { display: none; gap: 0.25rem; }
  .app-nav-link { min-height: 2.75rem; gap: 0.45rem; border-radius: 0.55rem; padding: 0.55rem 0.7rem; color: var(--dashboard-muted); font-size: 0.72rem; font-weight: 750; text-decoration: none; white-space: nowrap; transition: background-color 160ms ease, color 160ms ease; }
  .app-nav-link:hover { background: var(--dashboard-surface-alt); color: var(--dashboard-ink); }
  .app-nav-link--active { background: var(--dashboard-accent); color: var(--dashboard-accent-ink); }
  .app-nav-link--active:hover { background: var(--dashboard-focus-surface); color: var(--dashboard-focus-ink); }

  .app-icon-button,
  .app-menu-button { min-width: 2.75rem; min-height: 2.75rem; justify-content: center; border: 1px solid var(--dashboard-line); border-radius: 0.55rem; background: var(--dashboard-surface-alt); color: var(--dashboard-ink-soft); cursor: pointer; text-decoration: none; transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease, transform 160ms ease; }
  .app-icon-button:hover,
  .app-menu-button:hover { border-color: var(--dashboard-line-strong); background: var(--dashboard-surface); color: var(--dashboard-ink); }
  .app-menu-button--active { border-color: var(--dashboard-accent); background: var(--dashboard-accent-soft); color: var(--dashboard-accent); }
  .app-icon-button:active,
  .app-menu-button:active { transform: translateY(1px); }
  .app-create-link { min-height: 2.75rem; gap: 0.45rem; border-radius: 0.55rem; padding: 0.55rem 0.8rem; background: var(--dashboard-accent); color: var(--dashboard-accent-ink); font-size: 0.72rem; font-weight: 850; text-decoration: none; white-space: nowrap; }
  .app-create-link:hover { background: var(--dashboard-focus-surface); color: var(--dashboard-focus-ink); }
  .app-create-link--active { background: var(--dashboard-focus-surface); color: var(--dashboard-focus-ink); box-shadow: inset 0 0 0 1px var(--dashboard-on-ink-accent); }
  .app-user { gap: 0.45rem; padding-left: 0.55rem; border-left: 1px solid var(--dashboard-line); }
  .app-user__avatar { display: grid; width: 1.85rem; height: 1.85rem; place-items: center; border-radius: 50%; background: var(--dashboard-accent-soft); color: var(--dashboard-accent); font-size: 0.59rem; font-weight: 900; }
  .app-user__name { max-width: 8rem; overflow: hidden; color: var(--dashboard-muted); font-family: var(--font-mono); font-size: 0.62rem; text-overflow: ellipsis; white-space: nowrap; }
  .app-login-link { min-height: 2.75rem; display: inline-flex; align-items: center; border-radius: 0.55rem; padding: 0.5rem 0.75rem; background: var(--dashboard-accent); color: var(--dashboard-accent-ink); font-size: 0.72rem; font-weight: 850; text-decoration: none; }
  .app-menu-button { display: inline-flex; gap: 0.45rem; padding-inline: 0.8rem; font-size: 0.72rem; font-weight: 800; }

  .app-main { width: 100%; min-width: 0; margin: 0; padding: 1.35rem 1rem 5.75rem; }
  .app-main--workspace { padding-bottom: 1.35rem; }
  .app-menu-backdrop { position: fixed; inset: 0; z-index: 60; background: color-mix(in srgb, var(--dashboard-focus-surface) 48%, transparent); }
  .app-menu-panel { position: fixed; top: 0; right: 0; bottom: 0; z-index: 70; display: flex; width: min(24rem, calc(100vw - 1rem)); flex-direction: column; overflow-y: auto; border-left: 1px solid var(--dashboard-line); padding: 1rem; background: var(--dashboard-surface); box-shadow: var(--dashboard-shadow); }
  .app-menu-panel__header { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding-bottom: 1rem; border-bottom: 1px solid var(--dashboard-line); }
  .app-menu-panel__header div { display: grid; gap: 0.2rem; }
  .app-menu-panel__kicker { color: var(--dashboard-muted); font-family: var(--font-mono); font-size: 0.58rem; letter-spacing: 0.08em; text-transform: uppercase; }
  .app-menu-panel__header strong { font-size: 1.15rem; letter-spacing: -0.03em; }
  .app-menu-create { min-height: 2.9rem; display: flex; align-items: center; justify-content: center; gap: 0.5rem; margin-top: 1rem; border-radius: 0.6rem; background: var(--dashboard-accent); color: var(--dashboard-accent-ink); font-size: 0.75rem; font-weight: 850; text-decoration: none; }
  .app-menu-create--active { background: var(--dashboard-focus-surface); color: var(--dashboard-focus-ink); box-shadow: inset 0 0 0 1px var(--dashboard-on-ink-accent); }
  .app-menu-links { display: grid; gap: 0.2rem; margin-top: 1rem; }
  .app-menu-link { min-height: 2.8rem; display: flex; align-items: center; gap: 0.7rem; border-radius: 0.55rem; padding: 0.6rem 0.7rem; color: var(--dashboard-muted); font-size: 0.78rem; font-weight: 750; text-decoration: none; }
  .app-menu-link:hover { background: var(--dashboard-surface-alt); color: var(--dashboard-ink); }
  .app-menu-link--active { background: var(--dashboard-accent); color: var(--dashboard-accent-ink); }
  .app-menu-footer { display: grid; gap: 0.35rem; margin-top: auto; padding-top: 1rem; border-top: 1px solid var(--dashboard-line); }
  .app-menu-setting { min-height: 2.8rem; display: flex; align-items: center; gap: 0.65rem; border: 0; border-radius: 0.55rem; padding: 0.6rem 0.7rem; background: transparent; color: var(--dashboard-muted); cursor: pointer; font: inherit; font-size: 0.76rem; text-align: left; text-decoration: none; }
  .app-menu-setting:hover { background: var(--dashboard-surface-alt); color: var(--dashboard-ink); }

  .app-bottom-nav { position: fixed; right: 0; bottom: 0; left: 0; z-index: 40; border-top: 1px solid var(--dashboard-line); padding: 0.5rem 0.5rem max(0.5rem, env(safe-area-inset-bottom)); background: color-mix(in srgb, var(--dashboard-surface) 94%, transparent); backdrop-filter: blur(16px); }
  .app-bottom-nav__inner { display: grid; max-width: 32rem; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0.25rem; margin: 0 auto; }
  .app-bottom-nav__item { min-height: 3rem; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.25rem; border: 0; border-radius: 0.55rem; background: transparent; color: var(--dashboard-muted); cursor: pointer; font: inherit; font-size: 0.62rem; font-weight: 800; text-decoration: none; }
  .app-bottom-nav__item:hover { background: var(--dashboard-surface-alt); color: var(--dashboard-ink); }
  .app-bottom-nav__item--active { background: var(--dashboard-accent); color: var(--dashboard-accent-ink); }

  .app-route-loading { position: fixed; top: 4.25rem; right: 0; left: 0; z-index: 45; display: grid; gap: 0.35rem; pointer-events: none; }
  .app-route-loading__bar { height: 3px; width: 38%; border-radius: 0 999px 999px 0; background: var(--dashboard-accent); animation: route-loading 900ms var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)) infinite; }
  .app-route-loading__label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap; }

  :where(a, button):focus-visible { outline: 2px solid var(--dashboard-focus); outline-offset: 3px; }

  @keyframes route-loading {
    from { transform: translateX(-105%); }
    to { transform: translateX(365%); }
  }

  @media (min-width: 640px) {
    .app-main { padding-inline: 1.5rem; }
    .app-bottom-nav { display: none; }
  }

  @media (min-width: 1100px) {
    .app-desktop-nav { display: flex; }
    .app-menu-button { display: none; }
    .app-main { padding-top: 1.6rem; padding-bottom: 2rem; }
  }

  @media (max-width: 640px) {
    .app-brand__copy,
    .app-create-link,
    .app-user__name { display: none; }
    .app-topbar__left { gap: 0; }
    .app-user { padding-left: 0.2rem; border-left: 0; }
    .app-menu-button { padding-inline: 0.65rem; }
  }

  @media (prefers-reduced-motion: reduce) {
    .app-nav-link,
    .app-icon-button,
    .app-menu-button,
    .app-create-link { transition: none; }
    .app-route-loading__bar { animation: none; width: 100%; }
  }
</style>
