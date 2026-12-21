<script lang="ts">
  /**
   * Siapkan publikasi: a simple drawing of Meta's page for a guide step (Graph API Explorer or the
   * Access Token Debugger), the control to use outlined in the primary colour. Drawn, not a
   * screenshot: Ngomten cannot sign in to Meta, and Meta changes its pages often.
   */
  export type GuideStep = "explorer" | "app" | "permissions" | "generate" | "copy" | "debugger";
  let { step }: { step: GuideStep } = $props();

  const titles: Record<GuideStep, string> = {
    explorer: "Graph API Explorer di developers.facebook.com",
    app: "Kolom Meta App di kanan atas Graph API Explorer",
    permissions: "Daftar Permissions dan tombol Add a Permission",
    generate: "Tombol Generate Access Token",
    copy: "Kolom Access Token yang diawali EAA",
    debugger: "Access Token Debugger: Debug, lalu Extend Access Token",
  };
  const on = (wanted: GuideStep) => step === wanted;
</script>

<svg viewBox="0 0 480 300" role="img" aria-label={titles[step]} class="h-auto w-full" data-testid={`guide-art-${step}`}>
  <rect x="1" y="1" width="478" height="298" rx="12" fill="var(--card)" stroke="var(--border)" stroke-width="2" />
  <path d="M1 13a12 12 0 0 1 12-12h454a12 12 0 0 1 12 12v19H1z" fill="var(--muted)" />
  <circle cx="18" cy="17" r="4" fill="var(--border)" /><circle cx="32" cy="17" r="4" fill="var(--border)" /><circle cx="46" cy="17" r="4" fill="var(--border)" />
  <rect x="66" y="9" width="300" height="16" rx="8" fill="var(--card)" />
  <text x="76" y="21" font-size="9" fill="var(--muted-foreground)" font-family="ui-monospace, monospace">developers.facebook.com/tools/{step === "debugger" ? "debug/accesstoken" : "explorer"}</text>

  {#if step === "debugger"}
    <text x="24" y="62" font-size="15" font-weight="600" fill="var(--foreground)">Access Token Debugger</text>
    <rect x="24" y="78" width="330" height="30" rx="6" fill="var(--background)" stroke="var(--border)" />
    <text x="34" y="97" font-size="11" fill="var(--muted-foreground)" font-family="ui-monospace, monospace">EAAJ••••••••••••••••••••</text>
    <rect x="364" y="78" width="92" height="30" rx="6" fill="var(--foreground)" />
    <text x="410" y="97" font-size="11" text-anchor="middle" fill="var(--background)" font-weight="600">Debug</text>
    <rect x="24" y="126" width="432" height="96" rx="8" fill="var(--muted)" opacity=".6" />
    <text x="38" y="150" font-size="10" fill="var(--muted-foreground)">Expires · 1 hour</text>
    <text x="38" y="168" font-size="10" fill="var(--muted-foreground)">Scopes · instagram_basic, instagram_content_publish …</text>
    <rect x="24" y="236" width="170" height="34" rx="6" fill="var(--primary)" fill-opacity=".12" stroke="var(--primary)" stroke-width="2.5" />
    <text x="109" y="257" font-size="11" text-anchor="middle" fill="var(--foreground)" font-weight="600">Extend Access Token</text>
  {:else}
    <text x="24" y="62" font-size="15" font-weight="600" fill="var(--foreground)">Graph API Explorer</text>
    <!-- Left: the query area. Right: the token panel. -->
    <rect x="24" y="78" width="250" height="196" rx="8" fill="var(--muted)" opacity=".55" />
    <text x="38" y="100" font-size="10" fill="var(--muted-foreground)" font-family="ui-monospace, monospace">GET  me?fields=id,name</text>

    <rect x="288" y="78" width="168" height="196" rx="8" fill="var(--background)" stroke="var(--border)" />
    <text x="300" y="96" font-size="9" fill="var(--muted-foreground)">Meta App</text>
    <rect x="298" y="101" width="148" height="22" rx="5" fill="var(--card)" stroke={on("app") ? "var(--primary)" : "var(--border)"} stroke-width={on("app") ? 2.5 : 1} />
    <text x="306" y="116" font-size="10" fill="var(--foreground)">Aplikasi Anda ▾</text>

    <text x="300" y="138" font-size="9" fill="var(--muted-foreground)">Permissions</text>
    <rect x="298" y="143" width="148" height="50" rx="5" fill="var(--card)" stroke={on("permissions") ? "var(--primary)" : "var(--border)"} stroke-width={on("permissions") ? 2.5 : 1} />
    <text x="306" y="158" font-size="8.5" fill="var(--foreground)" font-family="ui-monospace, monospace">instagram_basic ×</text>
    <text x="306" y="171" font-size="8.5" fill="var(--foreground)" font-family="ui-monospace, monospace">pages_show_list ×</text>
    <text x="306" y="186" font-size="8.5" fill="var(--muted-foreground)">+ Add a Permission</text>

    <rect x="298" y="203" width="148" height="24" rx="5" fill={on("generate") ? "var(--primary)" : "var(--foreground)"} fill-opacity={on("generate") ? 0.9 : 1} />
    <text x="372" y="219" font-size="9.5" text-anchor="middle" fill="var(--background)" font-weight="600">Generate Access Token</text>

    <text x="300" y="242" font-size="9" fill="var(--muted-foreground)">Access Token</text>
    <rect x="298" y="247" width="148" height="20" rx="5" fill="var(--card)" stroke={on("copy") ? "var(--primary)" : "var(--border)"} stroke-width={on("copy") ? 2.5 : 1} />
    <text x="306" y="261" font-size="9" fill="var(--foreground)" font-family="ui-monospace, monospace">EAAJ••••••••••••</text>

    {#if on("explorer")}
      <rect x="20" y="44" width="174" height="26" rx="6" fill="none" stroke="var(--primary)" stroke-width="2.5" />
    {/if}
  {/if}
</svg>
