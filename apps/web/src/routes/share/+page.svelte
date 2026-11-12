<script lang="ts">
  import { enhance } from "$app/forms";
  import { goto } from "$app/navigation";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import PasteLinkButton from "$lib/components/PasteLinkButton.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Spinner } from "$lib/components/ui/spinner/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import type { ActionData, PageData } from "./$types";

  /** Share target: one question, then the new content's editor. */
  let { data, form }: { data: PageData; form: ActionData } = $props();

  const ICON: Record<string, string> = { x: "x", tiktok: "tiktok", facebook: "facebook", youtube: "youtube", article: "newspaper" };
  const link = $derived(data.link);
  const usable = $derived(Boolean(link && !link.problem));
  // The usual template of this link (another link pasted here starts from its own); a choice overrides it.
  let output = $derived(form?.output || data.selected);
  let submitting = $state(false);
</script>

<svelte:head><title>Bagikan ke Mokusocial · Mokusocial</title></svelte:head>

<div data-slot="page" class="mx-auto grid w-full max-w-xl gap-6">
  {#if link && usable}
    <PageHeader title="Buat konten dari link ini?" description={`Di workspace ${data.workspaceName}. Caption dan desain dibuat otomatis, lalu bisa diubah di editor.`} />

    {#if form?.message}
      <Alert.Root variant="destructive" aria-live="polite"><Icon name="alert-triangle" /><Alert.Description>{form.message}</Alert.Description></Alert.Root>
    {/if}

    <form method="POST" use:enhance={() => {
      submitting = true;
      return async ({ result, update }) => {
        if (result.type !== "redirect") submitting = false;
        await update();
      };
    }}>
      <input type="hidden" name="link" value={link.url} />
      <Card.Root>
        <Card.Content class="grid gap-5">
          <div class="bg-muted/40 flex min-w-0 items-center gap-3 rounded-lg border p-3">
            <span class="bg-background grid size-10 shrink-0 place-items-center rounded-lg border" aria-hidden="true"><Icon name={ICON[link.kind] || "link"} size={18} /></span>
            <div class="grid min-w-0 gap-0.5">
              <span class="text-sm font-medium">{link.label}</span>
              <a href={link.url} target="_blank" rel="noopener noreferrer" class="text-muted-foreground truncate font-mono text-xs underline-offset-2 hover:underline">{link.url.replace(/^https?:\/\//, "")}</a>
            </div>
          </div>
          {#if link.kind === "article"}
            <p class="text-xs"><Icon name="sparkles" size={13} class="me-1 inline" />Link artikel: dibedah dengan AI. Teks halaman, fakta, dan gambar diambil dari artikel, lalu caption ditulis.</p>
          {/if}

          <div class="grid gap-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <Label for="share-context">Referensi</Label>
              <span class="text-muted-foreground text-xs">Opsional</span>
            </div>
            <Textarea id="share-context" name="context" rows={3} value={form?.context ?? ""} placeholder={"Tulis atau tempel bahan caption dan judul.\nNama karya dan tipe boleh ditulis di sini, misalnya:\nAnime: Frieren\nTipe: berita"} class="min-h-24" />
            <p class="text-muted-foreground text-xs">Diisi: caption pertama mengikuti teks ini. Kosong: caption ditulis dari sumbernya.</p>
          </div>

          {#if data.groups.length}
            <div class="grid gap-2">
              <Label for="share-output">Jadi</Label>
              <NativeSelect.Root id="share-output" name="output" value={output} onchange={(event) => (output = event.currentTarget.value)} class="w-full">
                {#each data.groups as group (group.format)}
                  <NativeSelect.OptGroup label={group.label}>
                    {#each group.templates as template (template.id)}
                      <NativeSelect.Option value={`${group.format}:${template.id}`}>{template.name}</NativeSelect.Option>
                    {/each}
                  </NativeSelect.OptGroup>
                {/each}
              </NativeSelect.Root>
              <p class="text-muted-foreground text-xs">{link.kind === "article" ? "Artikel tidak punya video, jadi mulai sebagai carousel." : "Mulai dengan template reels yang biasa dipakai workspace ini."} Output lain bisa ditambah di editor.</p>
            </div>
          {/if}

          <div class="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <Button variant="ghost" href="/dashboard" class="text-muted-foreground">Batal</Button>
            <Button type="submit" class="min-h-11" disabled={submitting} aria-busy={submitting}>
              {#if submitting}<Spinner aria-hidden="true" />Menyimpan sumber…{:else}<Icon name="sparkles" size={16} />Mulai{/if}
            </Button>
          </div>
        </Card.Content>
      </Card.Root>
    </form>
  {:else}
    <Card.Root>
      <Empty.Root class="border-0">
        <Empty.Header>
          <Empty.Media variant="icon"><Icon name="link" /></Empty.Media>
          <Empty.Title>{link ? "Link ini belum bisa dipakai" : "Tidak ada link di sini"}</Empty.Title>
          <Empty.Description>
            {link?.problem || "Bagikan post dari X, TikTok, atau Facebook, atau sebuah artikel, ke Mokusocial. Bisa juga salin link-nya lalu tempel di sini."}
          </Empty.Description>
          {#if link}<p class="text-muted-foreground max-w-full font-mono text-xs break-all">{link.url}</p>{/if}
        </Empty.Header>
        <Empty.Content class="flex-row flex-wrap justify-center gap-2">
          <PasteLinkButton label="Tempel link" onlink={(pasted) => goto(`/share?url=${encodeURIComponent(pasted)}`)} />
          <Button href="/content/new"><Icon name="plus" />Buat konten</Button>
        </Empty.Content>
      </Empty.Root>
    </Card.Root>
  {/if}
</div>
