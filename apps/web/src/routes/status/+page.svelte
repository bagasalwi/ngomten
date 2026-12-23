<script lang="ts">
  import { goto } from "$app/navigation";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import StatusBadge, { type StatusTone } from "$lib/components/StatusBadge.svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button } from "$lib/components/ui/button/index.js";

  let { data } = $props();
  const status = $derived(data.status);
  const GROUPS = ["Server", "Alat", "Layanan"] as const;
  const GROUP_NOTE: Record<(typeof GROUPS)[number], string> = {
    Server: "Yang wajib jalan: tanpa ini Ngomten tidak bisa dipakai.",
    Alat: "Program di server untuk render, impor link, dan subtitle.",
    Layanan: "Fitur yang tersambung ke layanan lain. Yang \"Mati\" opsional.",
  };
  const STATE: Record<string, { tone: StatusTone; label: string }> = {
    ok: { tone: "success", label: "OK" },
    warn: { tone: "warning", label: "Perlu dicek" },
    fail: { tone: "danger", label: "Bermasalah" },
    off: { tone: "neutral", label: "Mati" },
  };
  const checkedAt = $derived(new Date(status.checkedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).replaceAll(":", "."));
  let refreshing = $state(false);
  async function refresh() {
    refreshing = true;
    try { await goto("/status?fresh=1", { invalidateAll: true, replaceState: true, noScroll: true }); } finally { refreshing = false; }
  }
</script>

<svelte:head><title>Status sistem · Ngomten</title></svelte:head>

<div data-slot="page" class="grid gap-6">
  <PageHeader title="Status sistem" description="Apa yang sudah siap di server ini dan apa yang belum, lengkap dengan cara membereskannya.">
    {#snippet actions()}
      <Button variant="outline" onclick={refresh} disabled={refreshing}><Icon name={refreshing ? "loader" : "refresh"} class={refreshing ? "animate-spin" : ""} />Periksa lagi</Button>
    {/snippet}
  </PageHeader>

  <p class="text-muted-foreground text-sm" role="status">
    {#if status.problems === 0}Semua yang wajib sudah siap.{:else}{status.problems} hal perlu dibereskan.{/if}
    Diperiksa {checkedAt}{#if status.version}{" · "}versi <span class="font-mono">{status.version}</span>{/if}.
  </p>

  {#each GROUPS as group (group)}
    {@const checks = status.checks.filter((check) => check.group === group)}
    {#if checks.length}
      <Card.Root class="gap-0 py-0" role="region" aria-labelledby={`status-${group}`}>
        <Card.Header class="border-b py-4">
          <Card.Title id={`status-${group}`} class="text-base">{group}</Card.Title>
          <Card.Description>{GROUP_NOTE[group]}</Card.Description>
        </Card.Header>
        <ul class="divide-y">
          {#each checks as check (check.id)}
            <li class="grid gap-1.5 px-6 py-4 sm:grid-cols-[14rem_1fr_auto] sm:items-start sm:gap-4" data-check={check.id}>
              <span class="font-medium">{check.label}</span>
              <div class="grid min-w-0 gap-1">
                <p class="text-sm break-words">{check.detail}</p>
                {#if check.fix && check.state !== "ok"}<p class="text-muted-foreground text-sm break-words">{check.fix}</p>{/if}
                {#if check.href && check.state !== "ok"}<a class="w-fit text-sm" href={check.href}>Buka pengaturannya</a>{/if}
              </div>
              <StatusBadge class="w-fit sm:justify-self-end" tone={STATE[check.state].tone} label={STATE[check.state].label} />
            </li>
          {/each}
        </ul>
      </Card.Root>
    {/if}
  {/each}
</div>
