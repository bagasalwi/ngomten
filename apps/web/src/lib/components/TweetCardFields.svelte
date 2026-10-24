<script lang="ts">
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  import { parseTweetUrl } from "@mokusocial/source-adapters/src/tweet";

  /**
   * The Tweet template's page fields: "Ambil tweet" fills the account (name, username, avatar,
   * badge), the text, the photo and the counts from the real post; each stays editable.
   */
  let { content, contentId, sourceUrl = "", photos = true, onField, onApply }: {
    content: Record<string, any>;
    contentId: string;
    /** The content's own link: an X link is offered when the page has none yet. */
    sourceUrl?: string;
    /** Import the tweet's photos into the content's images (image template); a reel keeps its video. */
    photos?: boolean;
    onField: (key: string, value: string) => void;
    onApply: (patch: Record<string, unknown>, assets: any[]) => void;
  } = $props();

  let typed = $state<string | null>(null);
  const link = $derived(typed ?? (content.tweetUrl || (parseTweetUrl(sourceUrl) ? sourceUrl : "")));
  let fetching = $state(false);
  let fetchError = $state("");

  async function fetchTweet() {
    fetchError = "";
    if (!parseTweetUrl(link)) { fetchError = "Tempel link tweet, misalnya https://x.com/akun/status/123…"; return; }
    fetching = true;
    try {
      const response = await fetch(`/api/content/${contentId}/tweet`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: link, photos }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || payload.message || "Tweet belum bisa diambil.");
      onApply({ ...payload.fields, ...(payload.imageAssetId ? { image: payload.imageAssetId } : {}) }, payload.assets || []);
      typed = null;
      toast.success(payload.imageAssetId ? "Tweet dan fotonya sudah masuk." : "Tweet sudah masuk.");
    } catch (error) {
      fetchError = error instanceof Error ? error.message : "Tweet belum bisa diambil.";
    } finally {
      fetching = false;
    }
  }

  const COUNTS = [
    { key: "tweetReplies", label: "Balasan" },
    { key: "tweetReposts", label: "Repost" },
    { key: "tweetLikes", label: "Suka" },
  ];
</script>

<div class="grid gap-2" data-task="sumber">
  <label for="tweet-url" class="ins-label">Link tweet
    <span class="flex gap-2">
      <input id="tweet-url" type="url" inputmode="url" class={ui.input} value={link} placeholder="https://x.com/akun/status/…"
        oninput={(event) => (typed = event.currentTarget.value)} onkeydown={(event) => { if (event.key === "Enter") { event.preventDefault(); void fetchTweet(); } }} />
      <Button variant="outline" onclick={fetchTweet} disabled={fetching} class="shrink-0">
        <Icon name={fetching ? "loader" : "download"} class={fetching ? "animate-spin" : ""} />{fetching ? "Mengambil…" : "Ambil tweet"}
      </Button>
    </span>
  </label>
  {#if fetchError}<p class="text-destructive text-xs" role="alert">{fetchError}</p>{/if}
  <p class="text-muted-foreground text-xs">Nama, username, foto profil, centang, teks, foto, dan angka diambil dari tweet aslinya. Semuanya tetap bisa diubah.</p>
</div>

<div class="grid grid-cols-2 gap-2" data-task="teks">
  <label for="tweet-name" class="ins-label">Nama akun
    <input id="tweet-name" type="text" maxlength="60" class={ui.input} value={content.tweetName || ""} oninput={(event) => onField("tweetName", event.currentTarget.value)} />
  </label>
  <label for="tweet-handle" class="ins-label">Username
    <input id="tweet-handle" type="text" maxlength="16" class={ui.input} value={content.tweetHandle || ""} placeholder="tanpa @" oninput={(event) => onField("tweetHandle", event.currentTarget.value.replace(/^@/, ""))} />
  </label>
  <label for="tweet-badge" class="ins-label">Centang
    <select id="tweet-badge" class={ui.select} value={content.tweetVerified || ""} onchange={(event) => onField("tweetVerified", event.currentTarget.value)}>
      <option value="">Tanpa centang</option>
      <option value="blue">Biru</option>
      <option value="gold">Emas (organisasi)</option>
      <option value="grey">Abu-abu (pemerintah)</option>
    </select>
  </label>
  <div class="ins-label">Foto profil
    <span class="flex h-9 items-center gap-2">
      {#if content.tweetAvatar}
        <img src={content.tweetAvatar} alt="" class="size-8 rounded-full border object-cover" />
        <button type="button" class="text-muted-foreground hover:text-foreground text-xs underline underline-offset-4" onclick={() => onField("tweetAvatar", "")}>Hapus</button>
      {:else}
        <span class="text-muted-foreground text-xs font-normal">Dari Ambil tweet; kosong: huruf awal nama.</span>
      {/if}
    </span>
  </div>
  <label for="tweet-date" class="ins-label">Waktu
    <input id="tweet-date" type="text" maxlength="40" class={ui.input} value={content.tweetDate || ""} placeholder="05.35 · 24 Okt 2026" oninput={(event) => onField("tweetDate", event.currentTarget.value)} />
  </label>
  <label for="tweet-views" class="ins-label">Tayangan
    <input id="tweet-views" type="text" maxlength="12" class={ui.input} value={content.tweetViews || ""} placeholder="87,2 rb" oninput={(event) => onField("tweetViews", event.currentTarget.value)} />
  </label>
</div>
<div class="grid grid-cols-3 gap-2" data-task="teks">
  {#each COUNTS as count (count.key)}
    <label for="tweet-{count.key}" class="ins-label">{count.label}
      <input id="tweet-{count.key}" type="text" maxlength="12" class={ui.input} value={content[count.key] || ""} oninput={(event) => onField(count.key, event.currentTarget.value)} />
    </label>
  {/each}
</div>
