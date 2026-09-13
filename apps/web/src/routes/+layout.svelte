<script lang="ts">
  import "../app.css";
  import { page } from "$app/stores";
  import { onMount } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import type { LayoutData } from "./$types";

  export let data: LayoutData;
  $: currentUser = data?.user;
  $: isAuthPage = $page.url.pathname === "/login";

  const navItems = [
    { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
    { label: "Content", href: "/content", icon: "content" },
    { label: "Publishing", href: "/publishing", icon: "publishing" },
    { label: "Templates", href: "/templates", icon: "templates" },
    { label: "Caption Profiles", href: "/caption-profiles", icon: "captions" },
    { label: "Assets", href: "/assets", icon: "assets" },
    { label: "Jobs", href: "/jobs", icon: "jobs" },
    { label: "Settings", href: "/settings", icon: "settings" },
  ];

  let isDark = false;

  onMount(() => {
    const stored = localStorage.getItem("theme");
    if (stored) {
      isDark = stored === "dark";
    } else {
      isDark = false; // Default: White / Monochrome theme
    }
    applyTheme(isDark);
  });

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
  <div class="min-h-screen flex flex-col bg-[var(--bg-main)] text-[var(--text-main)] transition-colors duration-200">
    <!-- Top Navigation Bar -->
    <header class="h-16 border-b border-neutral-200 dark:border-white/10 bg-white/95 dark:bg-[#121214]/90 backdrop-blur sticky top-0 z-50 px-6 flex items-center justify-between">
      <div class="flex items-center gap-8">
        <a href="/dashboard" class="flex items-center gap-3">
          <div class="w-8 h-8 rounded-lg bg-black text-white dark:bg-white dark:text-black flex items-center justify-center font-black text-lg tracking-wider shadow-sm">
            M
          </div>
          <div class="flex flex-col">
            <span class="font-extrabold tracking-widest text-sm uppercase text-black dark:text-white leading-none">Mokusocial</span>
            <span class="text-[10px] text-neutral-500 font-medium tracking-tight">Editorial Content System</span>
          </div>
        </a>

        <nav class="hidden md:flex items-center gap-1">
          {#each navItems as item}
            <a
              href={item.href}
              class="px-3.5 py-1.5 rounded-lg text-sm font-medium transition-all flex items-center gap-2 {
                $page.url.pathname.startsWith(item.href)
                  ? 'bg-black text-white dark:bg-white dark:text-black font-bold shadow-xs'
                  : 'text-neutral-600 hover:text-black hover:bg-neutral-100 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-white/5'
              }"
            >
              <Icon name={item.icon} size={15} class="opacity-80" />
              <span>{item.label}</span>
            </a>
          {/each}
        </nav>
      </div>

      <div class="flex items-center gap-3">
        <!-- Light / Dark Theme Toggle Button -->
        <button
          type="button"
          on:click={toggleTheme}
          class="w-9 h-9 rounded-lg border border-neutral-200 dark:border-white/10 bg-neutral-100 hover:bg-neutral-200 dark:bg-[#18181B] dark:hover:bg-white/5 flex items-center justify-center text-neutral-700 hover:text-black dark:text-neutral-300 dark:hover:text-white transition-all shadow-sm"
          title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
          aria-label="Toggle Theme"
        >
          {#if isDark}
            <Icon name="sun" size={17} class="text-white" />
          {:else}
            <Icon name="moon" size={17} class="text-black" />
          {/if}
        </button>

        <a
          href="/content/new"
          class="bg-black hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-200 dark:text-black px-3.5 py-1.5 rounded-lg text-sm font-bold flex items-center gap-1.5 shadow-sm transition-colors"
        >
          <Icon name="plus" size={16} />
          <span>New Content</span>
        </a>

        {#if currentUser}
          <div class="flex items-center gap-2 pl-2 border-l border-neutral-200 dark:border-neutral-800">
            <div class="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-neutral-100 dark:bg-neutral-800/60 border border-neutral-200/80 dark:border-neutral-700/60">
              <div class="w-6 h-6 rounded-full bg-black text-white dark:bg-white dark:text-black flex items-center justify-center text-[10px] font-black uppercase">
                {currentUser.username ? currentUser.username.slice(0, 2).toUpperCase() : "BA"}
              </div>
              <span class="text-xs font-semibold font-mono text-neutral-800 dark:text-neutral-200 hidden sm:inline">
                @{currentUser.username}
              </span>
            </div>

            <a
              href="/api/auth/logout"
              class="w-8 h-8 rounded-lg border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 flex items-center justify-center text-neutral-600 hover:text-black dark:text-neutral-400 dark:hover:text-white transition-all shadow-xs"
              title="Keluar / Logout"
              aria-label="Logout"
            >
              <Icon name="log-out" size={15} />
            </a>
          </div>
        {:else}
          <a
            href="/login"
            class="px-3 py-1.5 rounded-lg text-xs font-bold bg-black text-white dark:bg-white dark:text-black hover:opacity-90 transition-opacity"
          >
            Login
          </a>
        {/if}
      </div>
    </header>

    <!-- Main Content Area -->
    <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
      <slot />
    </main>
  </div>
{/if}

