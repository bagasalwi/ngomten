<script lang="ts">
  import { page } from "$app/stores";
  import Icon from "$lib/components/Icon.svelte";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import PendingInvites from "$lib/components/PendingInvites.svelte";

  let { data } = $props();
</script>

<svelte:head><title>Belum ada workspace · Ngomten</title></svelte:head>

<div data-slot="page" class="grid min-h-[60vh] place-items-center">
  {#if data.invites.length}
    <div class="grid w-full max-w-lg gap-4">
      <div class="grid gap-1 text-center">
        <h1 class="text-xl font-semibold tracking-tight">Ada undangan untuk Anda</h1>
        <p class="text-muted-foreground text-sm">Terima undangan untuk mulai bekerja di workspace itu.</p>
      </div>
      <PendingInvites invites={data.invites} />
      <form method="POST" action="/api/auth/logout" class="justify-self-center"><Button type="submit" variant="ghost"><Icon name="log-out" />Keluar</Button></form>
    </div>
  {:else}
    <Empty.Root class="max-w-lg">
      <Empty.Header>
        <Empty.Media variant="icon"><Icon name="workspace" /></Empty.Media>
        <Empty.Title>Akun Anda belum tergabung di workspace</Empty.Title>
        <Empty.Description>
          Halo{$page.data.user?.name ? `, ${$page.data.user.name}` : ""}. Untuk mulai membuat konten, minta admin Ngomten menambahkan
          akun <span class="font-mono">@{$page.data.user?.username}</span> ke workspace media Anda. Setelah itu muat ulang halaman ini.
        </Empty.Description>
      </Empty.Header>
      <Empty.Content class="flex-row flex-wrap justify-center">
        <Button variant="outline" href="/tanpa-workspace" data-sveltekit-reload><Icon name="refresh" />Muat ulang</Button>
        <form method="POST" action="/api/auth/logout"><Button type="submit" variant="ghost"><Icon name="log-out" />Keluar</Button></form>
        <Button variant="ghost" href="/akun"><Icon name="user" />Akun</Button>
      </Empty.Content>
    </Empty.Root>
  {/if}
</div>
