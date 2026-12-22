<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import type { WorkspaceBrand } from "@ngomten/template-engine";

  type Post = { id: string; text: string; publishedAt: string; kind: string; links: Array<{ platform: string; url: string }> };
  let { data }: { data: { workspace: { name: string; slug: string }; brand: WorkspaceBrand; bio: { description: string; links: Array<{ label: string; url: string }> }; posts: Post[] } } = $props();

  const PROFILE: Array<{ key: "instagram" | "tiktok" | "youtube" | "x" | "website"; label: string; url: (handle: string) => string }> = [
    { key: "instagram", label: "Instagram", url: (h) => `https://www.instagram.com/${h}/` },
    { key: "tiktok", label: "TikTok", url: (h) => `https://www.tiktok.com/@${h}` },
    { key: "youtube", label: "YouTube", url: (h) => `https://www.youtube.com/@${h}` },
    { key: "x", label: "X", url: (h) => `https://x.com/${h}` },
    { key: "website", label: "Situs web", url: (h) => `https://${h}` },
  ];
  /** The brand's accounts as links: a handle ("@kabarin") becomes the profile address; a full address stays. */
  const socials = $derived(PROFILE.flatMap(({ key, label, url }) => {
    const value = (data.brand[key] || "").trim();
    if (!value) return [];
    return [{ key, label, href: /^https?:\/\//i.test(value) ? value : url(value.replace(/^@/, "")) }];
  }));
  const platformLabel: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok" };
  const postLink = (post: Post) => post.links.find((link) => link.platform === "instagram") ?? post.links[0];
  const title = $derived(data.workspace.name);
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={data.bio.description || `Tautan dan post terbaru ${title}.`} />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={data.bio.description || `Tautan dan post terbaru ${title}.`} />
  {#if data.brand.primaryLogoUrl}<meta property="og:image" content={data.brand.primaryLogoUrl} />{/if}
</svelte:head>

<main class="bg-background text-foreground min-h-dvh px-4 py-10">
  <div class="mx-auto grid w-full max-w-md gap-8">
    <header class="grid justify-items-center gap-3 text-center">
      {#if data.brand.primaryLogoUrl}
        <img src={data.brand.primaryLogoUrl} alt={data.brand.primaryLogoName || title} class="bg-muted size-20 rounded-full border object-contain p-2" />
      {/if}
      <h1 class="text-xl font-semibold tracking-tight text-balance">{title}</h1>
      {#if data.bio.description}<p class="text-muted-foreground text-sm text-pretty">{data.bio.description}</p>{/if}
      {#if socials.length}
        <ul class="flex flex-wrap justify-center gap-1" aria-label="Akun">
          {#each socials as social (social.key)}
            <li>
              <a href={social.href} target="_blank" rel="noopener" class="text-muted-foreground hover:text-foreground hover:bg-muted inline-flex size-10 items-center justify-center rounded-full" aria-label={social.label}>
                <Icon name={social.key} size={20} />
              </a>
            </li>
          {/each}
        </ul>
      {/if}
    </header>

    {#if data.bio.links.length}
      <ul class="grid gap-3">
        {#each data.bio.links as link, index (index)}
          <li>
            <a href={link.url} target="_blank" rel="noopener" class="bg-card hover:bg-muted focus-visible:ring-ring flex min-h-12 items-center justify-center rounded-lg border px-4 py-3 text-center text-sm font-medium shadow-xs transition-colors focus-visible:ring-2 focus-visible:outline-none">
              {link.label}
            </a>
          </li>
        {/each}
      </ul>
    {/if}

    {#if data.posts.length}
      <section class="grid gap-3" aria-labelledby="bio-posts">
        <h2 id="bio-posts" class="text-muted-foreground text-xs font-medium tracking-wide uppercase">Post terbaru</h2>
        <ul class="grid grid-cols-3 gap-1.5">
          {#each data.posts as post (post.id)}
            {@const link = postLink(post)}
            <li>
              <a href={link.url} target="_blank" rel="noopener" class="bg-muted group relative block aspect-[3/4] overflow-hidden rounded-md" title={post.text || platformLabel[link.platform]}>
                <img src="/b/{data.workspace.slug}/p/{post.id}" alt={post.text || `Post di ${platformLabel[link.platform] ?? link.platform}`} loading="lazy" class="size-full object-cover transition-transform group-hover:scale-[1.03]" />
                <span class="absolute right-1 bottom-1 inline-flex gap-0.5 rounded bg-black/55 p-0.5 text-white">
                  {#each post.links as other (other.platform)}<Icon name={other.platform} size={12} />{/each}
                </span>
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <footer class="text-muted-foreground text-center text-xs">Dibuat dengan Ngomten</footer>
  </div>
</main>
