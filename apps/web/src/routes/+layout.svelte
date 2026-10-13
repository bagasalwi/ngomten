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

  // adminOnly items are hidden for other users; their pages and APIs refuse them on the server too.
  const navItems = [
    { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
    { label: "Content", href: "/content", icon: "content" },
    { label: "Sumber otomatis", href: "/sources", icon: "sources", adminOnly: true },
    { label: "Templates", href: "/templates", icon: "templates" },
    { label: "Caption Profiles", href: "/caption-profiles", icon: "captions", adminOnly: true },
    { label: "Assets", href: "/assets", icon: "assets" },
    { label: "Jobs", href: "/jobs", icon: "jobs" },
    { label: "Settings", href: "/settings", icon: "settings", adminOnly: true },
    { label: "Users", href: "/users", icon: "users", adminOnly: true },
  ];

  $: visibleNavItems = navItems.filter((item) => !item.adminOnly || currentUser?.role === "admin");

  const mobilePrimaryNav = [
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
  $: initials = currentUser?.username ? currentUser.username.slice(0, 2).toUpperCase() : "MS";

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
    isDark = localStorage.getItem("theme") === "dark";
    applyTheme(isDark);
    return () => window.removeEventListener("keydown", onKeydown);
  });

  $: if (activePathname) setMenuOpen(false);
  // The studio needs the width: fold the sidebar to icons there (Tabler reads this attribute).
  $: if (typeof document !== "undefined") {
    if (isContentWorkspace) document.documentElement.setAttribute("data-bs-sidebar", "folded");
    else document.documentElement.removeAttribute("data-bs-sidebar");
  }

  function setMenuOpen(open: boolean) {
    menuOpen = open;
    if (typeof window === "undefined") return;
    window.setTimeout(() => {
      if (open) document.querySelector<HTMLElement>("#sidebar-menu a, #sidebar-menu button")?.focus();
      else if (document.activeElement && document.getElementById("sidebar-menu")?.contains(document.activeElement)) menuButton?.focus();
    }, 0);
  }

  function toggleTheme() {
    isDark = !isDark;
    applyTheme(isDark);
    localStorage.setItem("theme", isDark ? "dark" : "light");
  }

  function applyTheme(dark: boolean) {
    document.documentElement.setAttribute("data-bs-theme", dark ? "dark" : "light");
  }
</script>

{#if isAuthPage}
  <slot />
{:else}
  <div class="page" class:page--workspace={isContentWorkspace}>
    <aside class="navbar navbar-vertical navbar-expand-lg" aria-label="Primary navigation">
      <div class="container-fluid">
        <button bind:this={menuButton} type="button" class="navbar-toggler" class:collapsed={!menuOpen} aria-expanded={menuOpen} aria-controls="sidebar-menu" aria-label={menuOpen ? "Close navigation" : "Menu"} on:click={() => setMenuOpen(!menuOpen)}>
          <span class="navbar-toggler-icon"></span>
        </button>

        <h1 class="navbar-brand navbar-brand-autodark">
          <a href="/dashboard" class="app-brand" aria-label="Mokusocial dashboard">
            <span class="app-brand__mark">M</span>
            <span class="app-brand__copy nav-link-title">Mokusocial</span>
          </a>
        </h1>

        <!-- Phone / tablet header actions; the sidebar footer covers these on desktop. -->
        <div class="navbar-nav flex-row d-lg-none align-items-center gap-1">
          <button type="button" class="btn btn-icon btn-ghost-secondary" on:click={toggleTheme} title={isDark ? "Switch to light mode" : "Switch to dark mode"} aria-label="Toggle theme">
            <Icon name={isDark ? "sun" : "moon"} size={18} />
          </button>
          <a href="/content/new" class="btn btn-icon btn-primary" aria-current={isCreateActive ? "page" : undefined} aria-label="New content" title="New content"><Icon name="plus" size={18} /></a>
        </div>

        <div id="sidebar-menu" class="collapse navbar-collapse" class:show={menuOpen}>
          <ul class="navbar-nav pt-lg-3">
            {#each visibleNavItems as item (item.href)}
              <li class="nav-item" class:active={isDesktopActive(item.href)}>
                <a class="nav-link" href={item.href} aria-current={isDesktopActive(item.href) ? "page" : undefined} title={item.label}>
                  <span class="nav-link-icon d-md-none d-lg-inline-block"><Icon name={item.icon} size={20} /></span>
                  <span class="nav-link-title">{item.label}</span>
                </a>
              </li>
            {/each}
          </ul>

          <div class="navbar-footer app-sidebar-footer">
            <a href="/content/new" class="btn btn-primary w-100 app-sidebar-create" aria-current={isCreateActive ? "page" : undefined} title="New content">
              <Icon name="plus" size={16} /><span class="app-sidebar-label">New content</span>
            </a>
            <button type="button" class="btn btn-ghost-secondary w-100 justify-content-start" on:click={toggleTheme} title={isDark ? "Switch to light mode" : "Switch to dark mode"} aria-label="Toggle theme">
              <Icon name={isDark ? "sun" : "moon"} size={16} /><span class="app-sidebar-label">{isDark ? "Light mode" : "Dark mode"}</span>
            </button>
            <button type="button" class="btn btn-ghost-secondary w-100 justify-content-start" on:click={() => { setMenuOpen(false); shortcutHelp?.open(); }} title="Pintasan keyboard">
              <Icon name="zap" size={16} /><span class="app-sidebar-label">Pintasan keyboard</span>
            </button>
            {#if currentUser}
              <a href="/api/auth/logout" class="btn btn-ghost-secondary w-100 justify-content-start app-sidebar-user" title={`Log out @${currentUser.username}`}>
                <span class="avatar avatar-xs">{initials}</span>
                <span class="app-sidebar-label text-truncate">@{currentUser.username}</span>
                <Icon name="log-out" size={16} class="ms-auto app-sidebar-label" />
              </a>
            {:else}
              <a href="/login" class="btn btn-ghost-secondary w-100 justify-content-start"><Icon name="user" size={16} /><span class="app-sidebar-label">Log in</span></a>
            {/if}
          </div>
        </div>
      </div>
    </aside>

    <div class="page-wrapper">
      {#if $navigating}
        <div class="progress progress-sm app-route-loading" role="status" aria-live="polite">
          <div class="progress-bar progress-bar-indeterminate"></div>
          <span class="visually-hidden">Memuat workspace</span>
        </div>
      {/if}

      <main class="page-body" aria-busy={$navigating ? "true" : undefined}>
        <div class={isContentWorkspace ? "container-fluid" : "container-xl"}>
          <slot />
        </div>
      </main>
    </div>

    <ShortcutHelp bind:this={shortcutHelp} />

    {#if !isContentWorkspace}
      <nav class="app-bottom-nav" aria-label="Mobile primary navigation">
        <div class="app-bottom-nav__inner">
          {#each mobilePrimaryNav as item (item.href)}
            <a href={item.href} aria-current={isMobileActive(item.href) ? "page" : undefined} class:is-active={isMobileActive(item.href)} class="app-bottom-nav__item">
              <Icon name={item.icon} size={20} /><span>{item.label}</span>
            </a>
          {/each}
          <button type="button" on:click={() => { window.scrollTo({ top: 0 }); setMenuOpen(true); }} class:is-active={isMoreActive} class="app-bottom-nav__item" aria-expanded={menuOpen} aria-controls="sidebar-menu">
            <Icon name="menu" size={20} /><span>More</span>
          </button>
        </div>
      </nav>
    {/if}
  </div>
{/if}

<style>
  /* Hallmark · genre: editorial · macrostructure: workbench · tone: warm operational · anchor hue: terracotta */
  .page { min-height: 100dvh; }

  .app-brand { display: inline-flex; align-items: center; gap: .6rem; color: inherit; text-decoration: none; }
  .app-brand__mark { display: grid; width: 2.25rem; height: 2.25rem; flex: 0 0 auto; place-items: center; border-radius: .6rem; background: var(--tblr-primary); color: var(--tblr-primary-fg); font-size: 1.1rem; font-weight: 900; letter-spacing: -.08em; }
  .app-brand__copy { font-size: .95rem; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; }

  .app-sidebar-footer { display: grid; gap: .25rem; padding: 1rem; }
  .app-sidebar-user .avatar { flex: 0 0 auto; }
  /* Folded (icon-only) sidebar hides the footer labels, same as Tabler does for nav titles. */
  @media (min-width: 992px) { :global(html[data-bs-sidebar="folded"]) .app-sidebar-footer :global(.app-sidebar-label) { display: none; } }

  /* Phones and tablets: the sidebar becomes a sticky top bar; the menu drops below it. */
  @media (max-width: 991.98px) {
    .navbar-vertical { position: sticky; top: 0; z-index: 1030; min-height: var(--app-topbar-height); }
    .navbar-collapse.show { max-height: calc(100dvh - var(--app-topbar-height)); overflow-y: auto; }
    .app-sidebar-footer { padding-inline: 0; }
  }

  /* Route change: a thin indeterminate bar pinned to the top of the content column. */
  .app-route-loading { position: fixed; top: 0; right: 0; left: 0; z-index: 1040; height: 3px; border-radius: 0; pointer-events: none; }
  @media (min-width: 992px) { .app-route-loading { left: var(--tblr-sidebar-width); } }

  /* Phone bottom nav: the four most used destinations in thumb reach. */
  .app-bottom-nav { position: fixed; right: 0; bottom: 0; left: 0; z-index: 1020; border-top: 1px solid var(--tblr-border-color); padding: .4rem .5rem max(.4rem, env(safe-area-inset-bottom)); background: color-mix(in srgb, var(--tblr-bg-surface) 94%, transparent); backdrop-filter: blur(16px); }
  .app-bottom-nav__inner { display: grid; max-width: 32rem; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .25rem; margin: 0 auto; }
  .app-bottom-nav__item { min-height: 3rem; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .2rem; border: 0; border-radius: .55rem; background: transparent; color: var(--tblr-secondary-color); cursor: pointer; font: inherit; font-size: .6875rem; font-weight: 700; text-decoration: none; }
  .app-bottom-nav__item:hover { background: var(--tblr-bg-surface-secondary); color: var(--tblr-body-color); }
  .app-bottom-nav__item.is-active { background: var(--tblr-primary); color: var(--tblr-primary-fg); }
  @media (min-width: 576px) { .app-bottom-nav { display: none; } }
  @media (max-width: 575.98px) { .page:not(.page--workspace) .page-body { padding-bottom: 4.5rem; } }

  /* Studio workspace: tighter page padding so the one-screen grid keeps its height. */
  .page--workspace { --tblr-page-padding-y: .75rem; }
</style>
