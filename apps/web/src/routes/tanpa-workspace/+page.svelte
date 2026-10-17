<script lang="ts">
  import { page } from "$app/stores";
  import Icon from "$lib/components/Icon.svelte";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
</script>

<svelte:head><title>Belum ada workspace · Mokusocial</title></svelte:head>

<div data-slot="page" class="grid min-h-[60vh] place-items-center">
  <Empty.Root class="max-w-lg">
    <Empty.Header>
      <Empty.Media variant="icon"><Icon name="workspace" /></Empty.Media>
      <Empty.Title>Akun Anda belum tergabung di workspace</Empty.Title>
      <Empty.Description>
        Halo{$page.data.user?.name ? `, ${$page.data.user.name}` : ""}. Untuk mulai membuat konten, minta admin Mokusocial menambahkan
        akun <span class="font-mono">@{$page.data.user?.username}</span> ke workspace media Anda. Setelah itu muat ulang halaman ini.
      </Empty.Description>
    </Empty.Header>
    <Empty.Content class="flex-row flex-wrap justify-center">
      <Button variant="outline" href="/tanpa-workspace" data-sveltekit-reload><Icon name="refresh" />Muat ulang</Button>
      <Button variant="ghost" href="/api/auth/logout"><Icon name="log-out" />Keluar</Button>
    </Empty.Content>
  </Empty.Root>
</div>
