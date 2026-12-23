<script lang="ts">
  // The engine's own files, not its index: the index would send every design to every page.
  import { customFontFace } from "@ngomten/template-engine/src/custom-fonts";
  import { setAppTimeZone } from "@ngomten/shared/src/timezone";
  import "../app.css";
  import { navigating, page } from "$app/stores";
  import { goto } from "$app/navigation";
  import { untrack, type Snippet } from "svelte";
  import { ModeWatcher } from "mode-watcher";
  import * as Sidebar from "$lib/components/ui/sidebar/index.js";
  import { Toaster } from "$lib/components/ui/sonner/index.js";
  import ShortcutHelp from "$lib/components/ShortcutHelp.svelte";
  import ConfirmHost from "$lib/components/ConfirmHost.svelte";
  import UploadTray from "$lib/components/UploadTray.svelte";
  import AppSidebar, { type NavGroup } from "$lib/components/shell/AppSidebar.svelte";
  import BottomNav from "$lib/components/shell/BottomNav.svelte";
  import PhoneBar from "$lib/components/shell/PhoneBar.svelte";
  import SkipLink from "$lib/components/shell/SkipLink.svelte";
  import { GO_TARGETS, QUICK_ACTIONS, isTypingTarget } from "$lib/shortcuts";
  import type { LayoutData } from "./$types";
  import { EMPTY_BRAND } from "@ngomten/template-engine/src/brand";
  import { provideWorkspaceBrand } from "$lib/workspace-brand";
  import { onMount } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { startPwa } from "$lib/pwa";
  import { automaticSidebarCookie, SIDEBAR_FOLDS_BELOW } from "$lib/sidebar-state";

  let { data, children }: { data: LayoutData; children: Snippet } = $props();
  // The app's time zone (APP_TIMEZONE) for every date helper the browser runs; same on the server.
  // One value per server (it never changes while a page is open), so the first read is the value.
  setAppTimeZone(untrack(() => (data as { timeZone?: string }).timeZone ?? null));

  // Installable app: the service worker (push and share target only, no caching) and the install prompt.
  onMount(startPwa);

  // Previews and editors read the workspace brand from context (useWorkspaceBrand).
  const brandStore = provideWorkspaceBrand(untrack(() => data?.brand));
  $effect.pre(() => { brandStore.set(data?.brand ?? EMPTY_BRAND); });

  const activePathname = $derived($page.url.pathname);
  // The sign-in pages (Masuk, Lupa password, password links, Amankan akun), public link-in-bio pages and,
  // "/" (it only redirects) draw their own layout.
  const isAuthPage = $derived(
    activePathname === "/login" || activePathname === "/lupa-password" || activePathname.startsWith("/atur-password/") || activePathname === "/amankan-akun"
    || activePathname.startsWith("/b/") || (activePathname === "/" && !data?.user),
  );
  const isContentWorkspace = $derived(/^\/content\/[^/]+$/.test(activePathname) && activePathname !== "/content/new");
  // The content editor is a page of its own: no sidebar, no app bar, its own header.
  const isFullEditor = $derived(isContentWorkspace);
  /** The template builder takes the whole window (no sidebar, no page padding). */
  // … and so does "Edit desain konten ini": the same builder on one content's own copy of a design.
  const isTemplateBuilder = $derived(activePathname.startsWith("/templates/builder/") || /^\/content\/[^/]+\/design\/[^/]+$/.test(activePathname));

  type Access = "member" | "workspaceAdmin" | "appAdmin";
  // Each item shows for one level and above; the pages and APIs refuse lower roles on the server too.
  // Creator: Dashboard, Konten, Aset (+ the create button). Workspace admin: + the workspace group. App Admin: + the app group.
  // Groups get a heading only when more than one group is visible, so a creator sees a plain list.
  // Akun publikasi (/publishing) has no item of its own: Publikasi's header opens it, and Publikasi stays marked there.
  const navItems: Array<{ label: string; href: string; icon: string; access: Access }> = [
    { label: "Dashboard", href: "/dashboard", icon: "dashboard", access: "member" },
    { label: "Konten", href: "/content", icon: "content", access: "member" },
    { label: "Draft sumber", href: "/source-drafts", icon: "inbox", access: "member" },
    { label: "Aset", href: "/assets", icon: "assets", access: "member" },
    { label: "Publikasi", href: "/posts", icon: "send", access: "member" },
    { label: "Aplikasi Android", href: "/aplikasi", icon: "download", access: "member" },
    { label: "Sumber otomatis", href: "/sources", icon: "sources", access: "workspaceAdmin" },
    { label: "Template", href: "/templates", icon: "templates", access: "workspaceAdmin" },
    { label: "Brand", href: "/brand", icon: "brand", access: "workspaceAdmin" },
    { label: "Anggota", href: "/members", icon: "users", access: "workspaceAdmin" },
    { label: "Profil caption", href: "/caption-profiles", icon: "captions", access: "workspaceAdmin" },
    { label: "Link in bio", href: "/link-bio", icon: "link", access: "workspaceAdmin" },
    { label: "Token API", href: "/api-tokens", icon: "lock", access: "workspaceAdmin" },
    { label: "Antrian proses", href: "/jobs", icon: "jobs", access: "appAdmin" },
    { label: "Workspace", href: "/workspaces", icon: "workspaces", access: "appAdmin" },
    { label: "Pengguna", href: "/users", icon: "users", access: "appAdmin" },
    { label: "Mesin render", href: "/render-nodes", icon: "monitor", access: "appAdmin" },
    { label: "Bank template", href: "/template-bank", icon: "bank", access: "appAdmin" },
    { label: "Status sistem", href: "/status", icon: "activity", access: "appAdmin" },
    { label: "Pengaturan", href: "/settings", icon: "settings", access: "appAdmin" },
  ];
  const navGroupHeading: Record<Access, string> = { member: "", workspaceAdmin: "Workspace", appAdmin: "Admin aplikasi" };

  const activeWorkspace = $derived(data?.workspace ?? null);
  const isAppAdmin = $derived(Boolean(data?.isAppAdmin));
  const isWorkspaceAdmin = $derived(data?.workspaceRole === "admin");
  const navGroups = $derived.by((): NavGroup[] => {
    const visible = navItems.filter((item) => item.href === "/aplikasi" && !data?.androidApp && !isAppAdmin ? false
      : item.access === "appAdmin" ? isAppAdmin
      : item.access === "workspaceAdmin" ? Boolean(activeWorkspace) && isWorkspaceAdmin
      : Boolean(activeWorkspace));
    const groups = (["member", "workspaceAdmin", "appAdmin"] as Access[])
      .map((access) => ({ key: access, heading: navGroupHeading[access], items: visible.filter((item) => item.access === access) }))
      .filter((group) => group.items.length);
    return groups.length > 1 ? groups : groups.map((group) => ({ ...group, heading: "" }));
  });

  const mobilePrimaryNav = [
    { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
    { label: "Konten", href: "/content", icon: "content" },
    { label: "Buat", href: "/content/new", icon: "plus" },
  ];

  const isContentRoute = () => activePathname === "/content" || activePathname.startsWith("/content/");
  function isDesktopActive(href: string): boolean {
    if (href === "/content") return isContentRoute() && activePathname !== "/content/new";
    // Brand kit has its own item under /templates.
    if (href === "/templates") return ["/templates", "/templates/pilih", "/templates/logo"].includes(activePathname);
    if (href === "/posts" && (activePathname === "/publishing" || activePathname.startsWith("/publishing/"))) return true;
    return activePathname === href || activePathname.startsWith(`${href}/`);
  }
  function isMobileActive(href: string): boolean {
    if (href === "/content") return isContentRoute() && activePathname !== "/content/new";
    if (href === "/content/new") return activePathname === "/content/new";
    return activePathname === href || activePathname.startsWith(`${href}/`);
  }

  // The sidebar: as the person left it, or by width until they choose (folded to icons on a tablet).
  const kept = untrack(() => data?.sidebar);
  let sidebarChoice = $state<boolean | null>(kept?.chosen ? kept.open : null);
  // On the server the width is not known: it draws what this browser had last.
  const narrow = new MediaQuery(`max-width: ${SIDEBAR_FOLDS_BELOW - 1}px`, kept ? !kept.open : false);
  const sidebarOpen = $derived(sidebarChoice ?? !narrow.current);
  $effect(() => { if (sidebarChoice === null) document.cookie = automaticSidebarCookie(!narrow.current); });

  let helpOpen = $state(false);
  let pendingGo = 0;

  /** Single-key shortcuts. Off in the studio (it owns its keys), while typing, and under any open dialog or sheet. */
  /** Shortcuts skip pages the role cannot open (Antrian proses: App Admin; Template: workspace admin). */
  const mayOpen = (href: string) => (href === "/jobs" ? isAppAdmin : href === "/templates" ? isWorkspaceAdmin || isAppAdmin : true);

  function handleShortcut(event: KeyboardEvent) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isAuthPage || isContentWorkspace || isTypingTarget(event.target)) return;
    if (document.querySelector("dialog[open], [aria-modal='true'], [role='menu']")) return;
    const key = event.key.toLowerCase();
    if (pendingGo && Date.now() - pendingGo < 1200) {
      pendingGo = 0;
      if (GO_TARGETS[key] && mayOpen(GO_TARGETS[key])) { event.preventDefault(); void goto(GO_TARGETS[key]); }
      return;
    }
    if (event.key === "?") { event.preventDefault(); helpOpen = true; return; }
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
      if (action && mayOpen(action.href)) { event.preventDefault(); void goto(action.href); }
    }
  }

  // Font sendiri (0048): the workspace's uploaded faces, declared for the app's own pages (the
  // builder's canvas text, the samples on Brand). Preview and render documents declare their own.
  const workspaceFontCss = $derived(((data as any)?.workspaceFonts || []).map((font: { id: string }) => customFontFace(font.id)).join(""));
</script>

<svelte:head>{#if workspaceFontCss}{@html `<style id="workspace-fonts">${workspaceFontCss}</style>`}{/if}</svelte:head>

<svelte:window onkeydown={handleShortcut} />
<!-- "theme" (light/dark) was the storage key before mode-watcher; app.html carries it over once. -->
<ModeWatcher defaultMode="system" themeColors={{ light: "#fffbf3", dark: "#121212" }} />
<Toaster richColors closeButton position="top-center" />
<ConfirmHost />
<UploadTray />

{#if isAuthPage}
  {@render children()}
{:else if isTemplateBuilder}
  {#if $navigating}
    <div class="bg-primary/15 pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden" role="status" aria-live="polite">
      <div class="app-route-loading__bar bg-primary h-full w-1/3"></div>
      <span class="sr-only">Memuat</span>
    </div>
  {/if}
  <main class="min-h-dvh" aria-busy={$navigating ? "true" : undefined}>
    {@render children()}
  </main>
{:else if isFullEditor}
  {#if $navigating}
    <div class="bg-primary/15 pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden" role="status" aria-live="polite">
      <div class="app-route-loading__bar bg-primary h-full w-1/3"></div>
      <span class="sr-only">Memuat</span>
    </div>
  {/if}
  <main class="page--workspace page--full min-h-dvh px-[calc(var(--page-gutter-x)/2)] py-(--page-padding-y)" aria-busy={$navigating ? "true" : undefined}>
    {@render children()}
  </main>
  <ShortcutHelp bind:open={helpOpen} />
{:else}
  <Sidebar.Provider bind:open={() => sidebarOpen, (open) => (sidebarChoice = open)}>
    <SkipLink to="isi" label="Lewati ke isi" />
    <AppSidebar
      groups={navGroups}
      isActive={isDesktopActive}
      pathname={activePathname}
      workspace={activeWorkspace}
      workspaces={data?.workspaces ?? []}
      user={data?.user}
      onShortcutHelp={() => (helpOpen = true)}
    />

    <!-- --bottom-nav: how much of the screen the phone's bottom bar takes; sticky bars stay above it. -->
    <Sidebar.Inset class="min-w-0 max-md:[--bottom-nav:calc(max(0.375rem,env(safe-area-inset-bottom))+3.375rem)]">
      <PhoneBar workspace={activeWorkspace} workspaces={data?.workspaces ?? []} pathname={activePathname} user={data?.user} />

      {#if $navigating}
        <div class="bg-primary/15 pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden" role="status" aria-live="polite">
          <div class="app-route-loading__bar bg-primary h-full w-1/3"></div>
          <span class="sr-only">Memuat workspace</span>
        </div>
      {/if}

      <main id="isi" tabindex="-1" class="page-body my-(--page-padding-y) outline-none max-md:pb-18" aria-busy={$navigating ? "true" : undefined}>
        <div class="mx-auto w-full max-w-[1320px] px-[calc(var(--page-gutter-x)/2)]">
          {@render children()}
        </div>
      </main>
    </Sidebar.Inset>

    <BottomNav items={mobilePrimaryNav} isActive={isMobileActive} />
  </Sidebar.Provider>

  <ShortcutHelp bind:open={helpOpen} />
{/if}

<style>
  /* Studio workspace: tighter page padding so the one-screen grid keeps its height. */
  :global(.page--workspace) { --page-padding-y: .75rem; }
  /* The full-page editor's header sits at the very top on phones. */
  @media (max-width: 767px) { :global(.page--full) { padding-top: 0; } }
  .app-route-loading__bar { animation: app-route-loading 1.1s ease-in-out infinite; }
  @keyframes app-route-loading { from { transform: translateX(-100%); } to { transform: translateX(300%); } }
  @media (prefers-reduced-motion: reduce) { .app-route-loading__bar { animation: none; width: 100%; opacity: .6; } }
</style>
