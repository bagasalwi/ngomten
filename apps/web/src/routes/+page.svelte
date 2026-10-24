<script lang="ts">
  import { onMount } from "svelte";
  import { normalizeWaitlistEmail } from "$lib/waitlist";

  // --- Hero demo: plays by itself, hands over to the visitor on hover, focus or tap ---------
  type Ratio = "9:16" | "4:5" | "1:1";
  type Task = "image" | "title" | "template" | "more";
  type Status = "Saved" | "Saving" | "Rendering" | "Rendered";

  const FULL_TITLE = "Weekend market opens on the riverside";
  const CARD: Record<Ratio, { w: number; h: number; bottom: number }> = {
    "9:16": { w: 236, h: 420, bottom: 56 },
    "4:5": { w: 336, h: 420, bottom: 40 },
    "1:1": { w: 336, h: 336, bottom: 36 },
  };
  const SIZES: Ratio[] = ["9:16", "4:5", "1:1"];
  const WORD: Record<Ratio, string> = { "9:16": "Reels", "4:5": "carousels", "1:1": "posts" };
  const RAIL: Array<{ id: Task; label: string; hint: string }> = [
    { id: "image", label: "Image", hint: "Replace and set focus" },
    { id: "title", label: "Title", hint: "Text, size, color" },
    { id: "template", label: "Template", hint: "Design and size" },
    { id: "more", label: "More", hint: "Category, source, style" },
  ];

  let title = $state("");
  let bold = $state(false);
  let ratio = $state<Ratio>("9:16");
  let flip = $state(false);
  let task = $state<Task>("image");
  let status = $state<Status>("Saved");
  let progress = $state(0);
  let rendering = $state(false);
  let cursor = $state({ x: 40, y: 70, press: false });
  /** The visitor is driving the demo. */
  let live = $state(false);
  /** Reduced motion: the demo shows its finished state and never moves. */
  let still = $state(false);

  let timers: ReturnType<typeof setTimeout>[] = [];
  let renderTimer: ReturnType<typeof setInterval> | undefined;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  const card = $derived(CARD[ratio]);
  const cut = $derived(title.lastIndexOf(" "));
  const boldOn = $derived(bold && cut > 0);
  const head = $derived(boldOn ? title.slice(0, cut + 1) : title);
  const tail = $derived(boldOn ? title.slice(cut + 1) : "");
  const caret = $derived(!live && !still && task === "title" && title.length > 0 && title.length < FULL_TITLE.length);
  const statusText = $derived(status === "Rendering" ? `Rendering ${progress}%` : status === "Rendered" ? "Rendered ✓" : status === "Saving" ? "Saving…" : "Saved");

  function at(ms: number, fn: () => void) { timers.push(setTimeout(fn, ms)); }
  function stopScript() { timers.forEach(clearTimeout); timers = []; }
  function setRatio(next: Ratio) { if (next !== ratio) { ratio = next; flip = !flip; } }
  function move(x: number, y: number) { cursor = { x, y, press: false }; }
  function click(fn: () => void) { cursor = { ...cursor, press: true }; at(170, () => { cursor = { ...cursor, press: false }; fn(); }); }

  function startRender() {
    clearInterval(renderTimer);
    rendering = true; progress = 0; status = "Rendering";
    renderTimer = setInterval(() => {
      progress = Math.min(100, progress + 4);
      if (progress >= 100) { clearInterval(renderTimer); rendering = false; status = "Rendered"; }
    }, 70);
  }

  function play() {
    stopScript();
    clearInterval(renderTimer);
    title = ""; bold = false; task = "image"; status = "Saved"; progress = 0; rendering = false;
    move(40, 70);
    setRatio("9:16");
    at(400, () => move(8, 31));
    at(1100, () => click(() => (task = "title")));
    at(1500, () => move(72, 30));
    for (let n = 1; n <= FULL_TITLE.length; n++) at(2000 + n * 45, () => { title = FULL_TITLE.slice(0, n); status = "Saving"; });
    const t = 2000 + FULL_TITLE.length * 45;
    at(t + 200, () => { status = "Saved"; move(95, 19); });
    at(t + 900, () => click(() => (bold = true)));
    at(t + 1600, () => move(8, 42));
    at(t + 2300, () => click(() => { task = "template"; setRatio("4:5"); }));
    at(t + 3600, () => setRatio("1:1"));
    at(t + 4800, () => setRatio("9:16"));
    at(t + 5400, () => move(94, 6));
    at(t + 6100, () => click(startRender));
    at(t + 10200, play);
  }

  function takeOver() {
    clearTimeout(idleTimer);
    if (still || live) return;
    stopScript();
    live = true;
    cursor = { ...cursor, press: false };
    if (!rendering) status = "Saved";
    if (!title) title = FULL_TITLE;
    if (task === "image") task = "title";
  }
  function release() {
    if (!live) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { live = false; play(); }, 6000);
  }

  onMount(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      still = true; title = FULL_TITLE; bold = true; task = "title"; status = "Rendered"; progress = 100;
    } else play();
    return () => { stopScript(); clearInterval(renderTimer); clearTimeout(idleTimer); };
  });

  // --- Waitlist ------------------------------------------------------------------------------
  let email = $state("");
  let company = $state("");
  let sending = $state(false);
  let joined = $state(false);
  let error = $state("");

  async function join(event: SubmitEvent) {
    event.preventDefault();
    error = "";
    const address = normalizeWaitlistEmail(email);
    if (!address) { error = "Enter a valid email address."; return; }
    sending = true;
    try {
      const res = await fetch("/api/waitlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: address, company }) });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "Something went wrong. Please try again.");
      email = address;
      joined = true;
    } catch (e) {
      error = e instanceof Error ? e.message : "Something went wrong. Please try again.";
    } finally {
      sending = false;
    }
  }

  // --- Static content ---------------------------------------------------------------------------
  const formats = [
    { name: "Reels", size: "9:16 · video", text: "Your video with a headline card, logo and source.", shape: "tall", soon: false },
    { name: "Carousel", size: "4:5 · up to 10 slides", text: "A cover and slides that keep one look from start to end.", shape: "stack", soon: false },
    { name: "Single post", size: "4:5 · 1:1", text: "One image and a clear title, ready for the feed.", shape: "four", soon: false },
    { name: "Quote reel", size: "9:16 · video", text: "A line from a scene, timed to the dialogue.", shape: "tall", soon: false },
    { name: "Highlight", size: "9:16 · video", text: "Short facts over moving footage.", shape: "tall", soon: false },
    { name: "Ranking list", size: "4:5 · 1:1", text: "Top five, top ten, with an image for every entry.", shape: "square", soon: false },
    { name: "Compare", size: "9:16 · 4:5", text: "Two pictures side by side, before and after.", shape: "four", soon: false },
    { name: "Article carousel", size: "3:4 · 4:5", text: "Paste a news link. AI reads it and fills the slides and pictures.", shape: "stack", soon: false },
    { name: "Tweet card", size: "4:5 · 9:16", text: "A post from X as an image, or over your video.", shape: "four", soon: false },
    { name: "Music lyrics", size: "9:16 · video", text: "Lyrics synced to the song, line by line.", shape: "dashed", soon: true },
  ];
  const features = [
    { tag: "Publish", title: "Post without downloading", text: "Send to Instagram and TikTok from the editor, now or on a schedule. Share to your Facebook Page and Story too." },
    { tag: "Article", title: "From a link to slides", text: "Paste a news link. AI reads the article, checks the facts on the web and fills your slides and pictures." },
    { tag: "Trends", title: "See what is trending", text: "Your news feeds land in one inbox. Stories that three or more sources cover rise to the top." },
    { tag: "AI", title: "Captions and titles in your voice", text: "AI drafts the caption from your source and offers three title ideas, in your workspace's tone." },
    { tag: "Render", title: "Rendered on our servers", text: "Press render and keep working. MP4s and images land in your library when they are done." },
    { tag: "Save", title: "Saved while you edit", text: "Every change is stored as you make it, with undo. Close the tab and pick up where you stopped." },
    { tag: "Phone", title: "Phone and desktop", text: "The same editor on both. Replace an image or fix a title from your phone." },
    { tag: "Brand", title: "Brand kits", text: "Logos, colors and footers apply to every template in your workspace." },
    { tag: "Team", title: "Workspaces and roles", text: "Each client gets a private workspace. Admins and creators only see their own content." },
  ];
  const publishing = [
    { title: "Instagram and TikTok", text: "Photo, carousel, Reels, video and Story. Add collaborators and schedule up to 90 days ahead." },
    { title: "Your Facebook Pages, saved", text: "Save the Pages you share to once, then pick one per post." },
    { title: "Music on photos and carousels", text: "Search Instagram's library and choose the 30 seconds that play." },
    { title: "Nothing gets lost", text: "If a login expires, posts wait and go out together once you reconnect." },
    { title: "Link in bio", text: "A public page per workspace with your links and latest posts." },
  ];
  const templates = [
    { name: "Headline card", ratio: "9:16", kind: "headline" },
    { name: "Classic white", ratio: "4:5", kind: "classic" },
    { name: "Quote", ratio: "9:16", kind: "quote" },
    { name: "Ranking", ratio: "4:5", kind: "ranking" },
    { name: "Cover slide", ratio: "4:5", kind: "cover" },
    { name: "Highlight", ratio: "9:16", kind: "highlight" },
  ];
</script>

<svelte:head>
  <title>MokuSocial · Manage your content in one space</title>
  <meta name="description" content="MokuSocial turns links, news articles, photos and videos into Reels, carousels and posts. Edit, render and publish to Instagram and TikTok in one space. Coming soon." />
  <meta property="og:title" content="MokuSocial" />
  <meta property="og:description" content="Manage your content in one space. Render and save in a click." />
  <link rel="stylesheet" href="/fonts/google/landing.css" />
</svelte:head>

<div class="landing">
  <header class="nav">
    <div class="wrap nav__row">
      <a href="#top" class="logo" aria-label="MokuSocial home"><span class="logo__moku">Moku</span>Social</a>
      <nav class="nav__links" aria-label="Sections">
        <a href="#formats">Formats</a>
        <a href="#features">Features</a>
        <a href="#publish">Publishing</a>
        <a href="#templates">Templates</a>
      </nav>
      <a href="#try" class="btn btn--dark btn--sm">Get early access</a>
    </div>
  </header>

  <main>
    <section id="top" class="wrap hero">
      <div class="hero__copy">
        <span class="eyebrow">Content studio for social teams</span>
        <h1>Manage your content in <em>one space.</em> Render {#key ratio}<em class="hero__word">{WORD[ratio]}</em>{/key} and save in a click.</h1>
        <p class="lead">Bring a link, a photo or a video. Pick a template, tidy the title and render. Then post it to Instagram and TikTok, now or on a schedule, without leaving the editor.</p>
        <div class="row">
          <a href="#try" class="btn btn--dark">Get early access</a>
          <a href="#formats" class="btn btn--line">See what you can make</a>
        </div>
      </div>

      <!-- The editor, as a demo. Hover, focus or tap hands it to the visitor. -->
      <div class="mock" role="group" aria-label="Editor demo" onmouseenter={takeOver} onmouseleave={release} onpointerdown={takeOver} onfocusin={takeOver} onfocusout={release}>
        <div class="mock__head">
          <div class="mock__meta">
            <span class="muted">← Content</span>
            <span class="mock__title">{title || "Untitled content"}</span>
            <span class="mono mock__status" role="status">{statusText}</span>
          </div>
          <div class="row row--tight">
            <span class="mock__btn">Caption</span>
            <button type="button" class="mock__btn mock__btn--dark" onclick={() => { takeOver(); if (!rendering) startRender(); }}>{rendering ? "Rendering…" : "Render video"}</button>
          </div>
        </div>
        <div class="mock__bar" aria-hidden="true" style:opacity={rendering || status === "Rendered" ? 1 : 0}><span style:width="{progress}%"></span></div>
        <div class="mock__grid">
          <div class="mock__rail">
            {#each RAIL as item (item.id)}
              <button type="button" class="rail-item" aria-pressed={task === item.id} onclick={() => { takeOver(); task = item.id; }}>
                <strong>{item.label}</strong><span>{item.hint}</span>
              </button>
            {/each}
          </div>
          <div class="mock__stage">
            <div class="card" style:width="{card.w}px" style:height="{card.h}px">
              <div class="card__photo"></div>
              <div class="card__logo"></div>
              <div class="card__box" style:bottom="{card.bottom}px">
                <span class="mono card__tag">CITY</span>
                <span class="card__title">{head}{#if tail}<em>{tail}</em>{/if}{#if caret}<span class="caret" aria-hidden="true"></span>{/if}</span>
                <span class="card__line"></span>
              </div>
              {#if ratio === "4:5"}
                <div class="card__dots" aria-hidden="true"><span class="on"></span><span></span><span></span><span></span></div>
              {/if}
            </div>
          </div>
          <div class="mock__panel">
            <div class="panel-row">
              <label for="demo-title"><strong>Title</strong></label>
              <span class="row row--tight">
                <button type="button" class="chip" onclick={() => { takeOver(); task = "title"; title = title.replace(/\b([a-z])/g, (m) => m.toUpperCase()); }}>Aa Capitalize</button>
                <button type="button" class="chip chip--b" aria-pressed={bold} onclick={() => { takeOver(); task = "title"; bold = !bold; }}>B Bold</button>
              </span>
            </div>
            <input id="demo-title" class="field" bind:value={title} oninput={() => { takeOver(); task = "title"; }} maxlength="80" autocomplete="off" />
            <div class="panel-row small muted"><span>{bold ? "The last word is bold." : "Bold makes the last word stand out."}</span><span class="mono">{title.length}/80</span></div>
            <div class="stack">
              <strong class="small">Template size</strong>
              <div class="row row--tight" role="group" aria-label="Template size">
                {#each SIZES as r (r)}
                  <button type="button" class="pill" aria-pressed={ratio === r} onclick={() => { takeOver(); task = "template"; setRatio(r); }}>{r}</button>
                {/each}
              </div>
            </div>
            <div class="stack">
              <strong class="small">Title color</strong>
              <div class="row row--tight"><span class="pill pill--on-line">● Black</span><span class="pill">○ White</span></div>
            </div>
            <span class="small muted mock__note">{live ? "Your turn. Type a title, try Bold or a size." : "Hover or tap to try it yourself."}</span>
          </div>
        </div>
        <div class="cursor" aria-hidden="true" style:left="{cursor.x}%" style:top="{cursor.y}%" style:opacity={live || still ? 0 : 1} style:transform="scale({cursor.press ? 0.82 : 1})">
          <svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2 L3 17 L7.5 13 L10.5 20 L13 19 L10 12 L16 12 Z" fill="#0B0B0C" stroke="#FFFFFF" stroke-width="1.5" stroke-linejoin="round" /></svg>
        </div>
      </div>
    </section>

    <section id="formats" class="band band--soft">
      <div class="wrap section">
        <div class="section__head">
          <div class="section__intro">
            <span class="eyebrow">Formats</span>
            <h2>Supports <em>whatever</em> you post.</h2>
            <p class="muted">Start from a link, an upload or a blank template. The same content can become a Reel, a carousel and a single post.</p>
          </div>
          <div class="row row--tight">
            <span class="tag">From a link</span><span class="tag">From a news article</span><span class="tag">From photos or video</span><span class="tag">From a template</span>
          </div>
        </div>
        <ul class="formats">
          {#each formats as f (f.name)}
            <li class="format">
              <span class="shape shape--{f.shape}" aria-hidden="true"></span>
              <div class="stack stack--tight">
                <div class="row row--tight"><h3>{f.name}</h3>{#if f.soon}<span class="mono soon">In development</span>{/if}</div>
                <span class="mono small muted">{f.size}</span>
                <p class="muted">{f.text}</p>
              </div>
            </li>
          {/each}
        </ul>
      </div>
    </section>

    <section id="features" class="band">
      <div class="wrap section">
        <div class="section__intro">
          <span class="eyebrow">Features</span>
          <h2>Less time in tools, <em>more posts</em> out the door.</h2>
        </div>
        <ul class="features">
          {#each features as feat (feat.tag)}
            <li class="feature">
              <span class="mono small muted">{feat.tag}</span>
              <h3>{feat.title}</h3>
              <p class="muted">{feat.text}</p>
            </li>
          {/each}
        </ul>
      </div>
    </section>

    <section id="publish" class="band band--soft">
      <div class="wrap section">
        <div class="section__intro">
          <span class="eyebrow">Publishing</span>
          <h2>From the editor <em>straight</em> to the feed.</h2>
          <p class="muted">Render, then publish. No downloads, no re-uploading, no copying the caption across apps.</p>
        </div>
        <div class="publish">
          <ul class="publish__list">
            {#each publishing as item (item.title)}
              <li><h3>{item.title}</h3><p class="muted">{item.text}</p></li>
            {/each}
          </ul>
          <!-- The composer, drawn: what one post sends where. -->
          <div class="post-mock" aria-label="Publish dialog example" role="img">
            <div class="post-mock__head"><strong>Publish</strong><span class="mono small muted">Carousel · 6 slides</span></div>
            <div class="post-mock__targets">
              <span class="post-mock__target"><span class="tick" aria-hidden="true">✓</span>Instagram<span class="muted">@yourbrand</span></span>
              <span class="post-mock__target"><span class="tick" aria-hidden="true">✓</span>TikTok<span class="muted">@yourbrand</span></span>
            </div>
            <dl class="post-mock__rows">
              <div><dt>Facebook</dt><dd>Your Page</dd></div>
              <div><dt>Story</dt><dd>After it is live</dd></div>
              <div><dt>Music</dt><dd>0:42 – 1:12</dd></div>
              <div><dt>When</dt><dd>Fri, 19:00</dd></div>
            </dl>
            <span class="post-mock__caption"><span></span><span></span><span class="short"></span></span>
            <span class="btn btn--dark post-mock__btn">Schedule</span>
          </div>
        </div>
      </div>
    </section>

    <section id="templates" class="band band--dark">
      <div class="wrap section">
        <div class="section__head">
          <div class="section__intro">
            <span class="eyebrow">Templates</span>
            <h2>Your brand on <em>every</em> template.</h2>
            <p>Logos, colors and footers come from your brand kit. Switch templates and your content stays where it is.</p>
          </div>
          <span class="mono small">49 templates · 9:16 · 4:5 · 3:4 · 1:1</span>
        </div>
        <ul class="gallery">
          {#each templates as t (t.name)}
            <li>
              <figure>
                <div class="thumb thumb--{t.kind}" style:aspect-ratio={t.ratio.replace(":", " / ")}>
                  <div class="thumb__card"><span class="thumb__tag"></span><span></span><span class="short"></span></div>
                </div>
                <figcaption><span>{t.name}</span><span class="mono">{t.ratio}</span></figcaption>
              </figure>
            </li>
          {/each}
        </ul>
      </div>
    </section>

    <section id="try" class="band">
      <div class="wrap section">
        <div class="try">
          <span class="eyebrow">Coming soon</span>
          <h2>Want to <em>try</em> it?</h2>
          <p class="muted">MokuSocial is opening to new teams soon. Leave your email and we will write when your access is ready.</p>
          {#if joined}
            <p class="done" role="status">Thanks. We will email <strong>{email}</strong> when MokuSocial is ready for you.</p>
          {:else}
            <form class="try__form" onsubmit={join} novalidate>
              <label for="try-email" class="sr-only">Work email</label>
              <input id="try-email" class="field field--lg" type="email" autocomplete="email" placeholder="you@company.com" bind:value={email} aria-invalid={error ? "true" : undefined} aria-describedby="try-note" required />
              <!-- Left empty by people; bots fill it. -->
              <input class="trap" tabindex="-1" autocomplete="off" aria-hidden="true" name="company" bind:value={company} />
              <button type="submit" class="btn btn--dark" disabled={sending}>{sending ? "Sending…" : "Notify me"}</button>
            </form>
            <p id="try-note" class={error ? "small error" : "small muted"} role={error ? "alert" : undefined}>{error || "One email when access opens. No newsletter."}</p>
          {/if}
        </div>
      </div>
    </section>
  </main>

  <footer class="band">
    <div class="wrap footer">
      <span class="row row--tight footer__brand"><span class="logo logo--sm"><span class="logo__moku">Moku</span>Social</span><span class="muted">© 2026 · Powered by <a href="https://mokultur.com" class="footer__mokultur">Mokultur</a></span></span>
      <nav class="row" aria-label="Footer">
        <a href="#formats">Formats</a><a href="#features">Features</a><a href="#templates">Templates</a><a href="/login">Team sign in</a>
      </nav>
    </div>
  </footer>
</div>

<style>
  /* One look in every theme: ink on paper, a serif voice for headings, Inter for the rest. */
  .landing {
    --ink: #0b0b0c; --paper: #ffffff; --soft: #fafafa; --wash: #f4f4f5; --line: #e4e4e7; --line-strong: #d4d4d8;
    --muted: #52525b; --faint: #71717a; --serif: "Newsreader", Georgia, "Times New Roman", serif;
    --sans: "Inter", system-ui, "Segoe UI", Helvetica, Arial, sans-serif; --mono: "JetBrains Mono", ui-monospace, monospace;
    color-scheme: light; min-height: 100dvh; background: var(--paper); color: var(--ink); font-family: var(--sans); font-size: 16px; line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }
  .landing :global(a) { color: inherit; }
  .landing :global(a:focus-visible), .landing :global(button:focus-visible), .landing :global(input:focus-visible) { outline: 2px solid var(--ink); outline-offset: 2px; }
  .wrap { box-sizing: border-box; width: 100%; max-width: 1200px; margin-inline: auto; padding-inline: 24px; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .row--tight { gap: 8px; }
  .stack { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .stack--tight { gap: 6px; }
  .muted { color: var(--muted); }
  .small { font-size: 13px; }
  .mono { font-family: var(--mono); }
  h1, h2, h3 { margin: 0; font-family: var(--serif); font-weight: 400; text-wrap: balance; }
  em { font-family: var(--serif); font-style: italic; font-weight: 600; }
  p { margin: 0; }
  ul { margin: 0; padding: 0; list-style: none; }
  .eyebrow { font-family: var(--mono); font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }

  .btn { display: inline-flex; align-items: center; justify-content: center; height: 48px; padding: 0 22px; border-radius: 10px; font: 500 15px/1 var(--sans); text-decoration: none; cursor: pointer; white-space: nowrap; }
  .btn--sm { height: 40px; padding: 0 16px; font-size: 14px; border-radius: 8px; }
  .btn--dark { border: 0; background: var(--ink); color: var(--paper) !important; }
  .btn--dark:hover { background: #27272a; }
  .btn--dark:disabled { opacity: .6; cursor: default; }
  .btn--line { border: 1px solid var(--line-strong); background: var(--paper); }
  .btn--line:hover { border-color: var(--ink); }

  .logo { font-family: var(--sans); font-size: 22px; font-weight: 400; line-height: 1; letter-spacing: -.01em; text-decoration: none; }
  .logo--sm { font-size: 16px; color: var(--ink); }
  .logo__moku { font-family: var(--serif); font-style: italic; font-weight: 600; }

  .nav { position: sticky; top: 0; z-index: 20; border-bottom: 1px solid var(--line); background: rgb(255 255 255 / .92); backdrop-filter: blur(8px); }
  .nav__row { display: flex; height: 64px; align-items: center; justify-content: space-between; gap: 16px; }
  .nav__links { display: flex; gap: 28px; font-size: 14px; }
  .nav__links a, .footer nav a { color: var(--muted); text-decoration: none; }
  .nav__links a:hover, .footer nav a:hover { color: var(--ink); }

  .hero { display: flex; flex-direction: column; gap: 44px; padding-block: 64px 72px; }
  .hero__copy { display: flex; max-width: 820px; flex-direction: column; gap: 24px; }
  .hero h1 { font-size: clamp(40px, 5vw, 64px); line-height: 1.02; letter-spacing: -.025em; }
  .hero__word { display: inline-block; animation: word-in .5s cubic-bezier(.2, .7, .2, 1); }
  @keyframes word-in { from { opacity: 0; transform: translateY(.25em); } }
  .lead { max-width: 600px; color: var(--muted); font-size: 18px; line-height: 1.6; }

  /* Editor demo */
  .mock { position: relative; display: flex; flex-direction: column; gap: 12px; padding: 14px; border: 1px solid var(--line); border-radius: 16px; background: var(--soft); font-size: 14px; }
  .mock__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 4px 6px; }
  .mock__meta { display: flex; min-width: 0; align-items: center; gap: 12px; font-size: 13px; }
  .mock__title { max-width: 360px; overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
  .mock__status { font-size: 11px; color: var(--muted); }
  .mock__btn { display: inline-flex; height: 34px; align-items: center; padding: 0 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--paper); font: 13px var(--sans); color: var(--ink); }
  .mock__btn--dark { border: 0; background: var(--ink); color: var(--paper); cursor: pointer; }
  .mock__bar { height: 2px; margin: -8px 6px 0; overflow: hidden; border-radius: 1px; background: var(--line); transition: opacity .3s; }
  .mock__bar span { display: block; height: 100%; background: var(--ink); transition: width .1s linear; }
  .mock__grid { display: grid; min-height: 460px; grid-template-columns: 25fr 35fr 40fr; gap: 12px; }
  .mock__rail, .mock__panel { border: 1px solid var(--line); border-radius: 12px; background: var(--paper); }
  .mock__rail { display: flex; flex-direction: column; gap: 4px; padding: 8px; }
  .rail-item { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 10px 12px; border: 0; border-radius: 8px; background: transparent; color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: background .3s, box-shadow .3s; }
  .rail-item span { color: var(--faint); font-size: 12px; }
  .rail-item:hover { background: var(--soft); }
  .rail-item[aria-pressed="true"] { background: var(--wash); box-shadow: inset 3px 0 0 var(--ink); }
  .mock__stage { display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 20px; border: 1px solid var(--line); border-radius: 12px; background: var(--wash); }
  .card { position: relative; max-width: 100%; overflow: hidden; border-radius: 14px; background: #27272a; transition: width .45s cubic-bezier(.2, .7, .2, 1), height .45s cubic-bezier(.2, .7, .2, 1); }
  .card__photo { position: absolute; inset: 0; background: repeating-linear-gradient(135deg, #3f3f46 0 18px, #333338 18px 36px); }
  .card__logo { position: absolute; top: 22px; left: 50%; width: 56px; height: 8px; border-radius: 4px; background: var(--paper); transform: translateX(-50%); }
  .card__box { position: absolute; right: 12px; left: 12px; display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 10px; background: var(--paper); transition: bottom .45s cubic-bezier(.2, .7, .2, 1); }
  .card__tag { align-self: flex-start; padding: 2px 6px; border-radius: 3px; background: var(--ink); color: var(--paper); font-size: 8px; letter-spacing: .06em; }
  .card__title { min-height: 1.12em; font-family: var(--serif); font-size: 18px; font-weight: 500; line-height: 1.12; overflow-wrap: anywhere; }
  .card__line { width: 60%; height: 4px; border-radius: 2px; background: var(--line-strong); }
  .card__dots { position: absolute; right: 0; bottom: 14px; left: 0; display: flex; justify-content: center; gap: 5px; }
  .card__dots span { width: 5px; height: 5px; border-radius: 3px; background: #a1a1aa; }
  .card__dots .on { width: 14px; background: var(--paper); }
  .caret { display: inline-block; width: 1.5px; height: 1.05em; margin-left: 1px; vertical-align: -.15em; background: currentColor; animation: blink 1s steps(1) infinite; }
  @keyframes blink { 50% { opacity: 0; } }
  .mock__panel { display: flex; min-width: 0; flex-direction: column; gap: 14px; padding: 18px; }
  .panel-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .chip, .pill { padding: 6px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--paper); color: var(--ink); font: 12px var(--sans); cursor: pointer; transition: all .25s; }
  .chip:hover, .pill:hover { border-color: var(--ink); }
  .chip--b { font-weight: 700; }
  .chip[aria-pressed="true"], .pill[aria-pressed="true"] { border-color: var(--ink); background: var(--ink); color: var(--paper); }
  .pill { padding: 7px 14px; border-radius: 999px; font-size: 13px; cursor: default; }
  button.pill { cursor: pointer; }
  .pill--on-line { border: 2px solid var(--ink); }
  .field { box-sizing: border-box; min-width: 0; height: 46px; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); font: 14px var(--sans); }
  .field--lg { flex: 1 1 240px; height: 48px; padding: 0 14px; border-radius: 10px; font-size: 15px; }
  .field[aria-invalid="true"] { border-color: #b91c1c; }
  .mock__note { margin-top: auto; color: var(--faint); }
  .cursor { position: absolute; z-index: 5; width: 22px; height: 22px; pointer-events: none; transform-origin: 0 0; transition: left .6s cubic-bezier(.2, .7, .2, 1), top .6s cubic-bezier(.2, .7, .2, 1), transform .15s ease, opacity .3s ease; }

  /* Sections */
  .band { border-top: 1px solid var(--line); }
  .band--soft { background: var(--soft); }
  .band--dark { background: var(--ink); color: #fafafa; }
  .band--dark .eyebrow, .band--dark .section__intro p, .band--dark .mono { color: #a1a1aa; }
  .section { display: flex; flex-direction: column; gap: 40px; padding-block: 88px; }
  .section__head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 24px; }
  .section__intro { display: flex; max-width: 640px; flex-direction: column; gap: 14px; }
  .section h2 { font-size: clamp(34px, 4.4vw, 52px); line-height: 1.08; letter-spacing: -.02em; }
  .tag { padding: 8px 14px; border: 1px solid var(--line-strong); border-radius: 999px; background: var(--paper); font-size: 13px; }

  .formats { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 16px; }
  .format { display: flex; align-items: flex-start; gap: 16px; padding: 20px; border: 1px solid var(--line); border-radius: 14px; background: var(--paper); }
  .format h3 { font-size: 20px; font-weight: 500; line-height: 1.5rem; letter-spacing: -.01em; }
  .format p { font-size: 14px; }
  .soon { padding: 3px 7px; border: 1px dashed var(--faint); border-radius: 4px; color: var(--muted); font-size: 10px; letter-spacing: .06em; text-transform: uppercase; }
  .shape { flex: none; display: block; box-sizing: border-box; margin: 3px 8px 0 0; border: 2px solid var(--ink); border-radius: 5px; }
  .shape--tall { width: 28px; height: 50px; }
  .shape--four { width: 36px; height: 45px; }
  .shape--square { width: 40px; height: 40px; }
  .shape--stack { width: 34px; height: 42px; box-shadow: 5px -5px 0 -2px var(--paper), 5px -5px 0 0 var(--ink); }
  .shape--dashed { width: 28px; height: 50px; border-style: dashed; border-color: var(--faint); }

  .features { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); border-top: 1px solid var(--ink); }
  .feature { display: flex; flex-direction: column; gap: 10px; padding: 28px 28px 32px 0; border-bottom: 1px solid var(--line); }
  .feature h3 { font-size: 24px; line-height: 1.5rem; letter-spacing: -.01em; }
  .feature p { max-width: 340px; font-size: 15px; line-height: 1.6; }

  .publish { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 420px); align-items: start; gap: 48px; }
  .publish__list { display: grid; border-top: 1px solid var(--ink); }
  .publish__list li { display: flex; flex-direction: column; gap: 6px; padding: 20px 0; border-bottom: 1px solid var(--line); }
  .publish__list h3 { font-size: 22px; line-height: 1.3; letter-spacing: -.01em; }
  .publish__list p { max-width: 520px; font-size: 15px; line-height: 1.6; }
  .post-mock { display: flex; flex-direction: column; gap: 16px; padding: 20px; border: 1px solid var(--line); border-radius: 16px; background: var(--paper); box-shadow: 0 24px 48px -32px rgb(0 0 0 / .25); font-size: 14px; }
  .post-mock__head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  .post-mock__targets { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .post-mock__target { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 10px 12px; border: 1px solid var(--ink); border-radius: 10px; font-weight: 500; }
  .post-mock__target .muted { width: 100%; padding-left: 26px; font-size: 12px; font-weight: 400; }
  .tick { display: inline-grid; width: 18px; height: 18px; place-items: center; border-radius: 4px; background: var(--ink); color: var(--paper); font-size: 11px; }
  .post-mock__rows { display: grid; margin: 0; }
  .post-mock__rows div { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--line); }
  .post-mock__rows dt { color: var(--muted); }
  .post-mock__rows dd { margin: 0; font-weight: 500; }
  .post-mock__caption { display: flex; flex-direction: column; gap: 7px; padding: 12px; border-radius: 10px; background: var(--soft); }
  .post-mock__caption span { display: block; width: 100%; height: 7px; border-radius: 2px; background: var(--line-strong); }
  .post-mock__caption .short { width: 55%; }
  .post-mock__btn { cursor: default; }

  .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 16px; }
  .gallery figure { display: flex; flex-direction: column; gap: 10px; margin: 0; }
  .gallery figcaption { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; }
  .thumb { position: relative; max-width: 100%; overflow: hidden; border: 1px solid #3f3f46; border-radius: 12px; background: repeating-linear-gradient(135deg, #2f2f35 0 14px, #27272a 14px 28px); }
  .thumb__card { position: absolute; display: flex; flex-direction: column; gap: 6px; }
  .thumb__card span { display: block; width: 92%; height: 9px; border-radius: 2px; background: #d4d4d8; }
  .thumb__card .short { width: 70%; }
  .thumb__card .thumb__tag { width: 40%; height: 7px; background: #fafafa; }
  .thumb--headline .thumb__card { right: 8%; bottom: 12%; left: 8%; padding: 10px; border-radius: 8px; background: #fff; }
  .thumb--headline .thumb__card span, .thumb--classic .thumb__card span { background: var(--ink); }
  .thumb--classic .thumb__card { right: 0; bottom: 0; left: 0; padding: 12px; background: #fff; }
  .thumb--classic .thumb__card .thumb__tag { background: #a1a1aa; }
  .thumb--quote .thumb__card { top: 55%; right: 10%; left: 10%; }
  .thumb--ranking .thumb__card { top: 10%; left: 8%; width: 60%; }
  .thumb--ranking .thumb__card span { background: #a1a1aa; }
  .thumb--cover .thumb__card { top: 40%; right: 8%; left: 8%; }
  .thumb--cover .thumb__card span { background: #fafafa; }
  .thumb--highlight .thumb__card { top: 8%; right: 8%; left: 8%; padding: 10px; border: 1px solid #52525b; border-radius: 8px; background: var(--ink); }

  .try { display: flex; max-width: 720px; flex-direction: column; gap: 16px; margin-inline: auto; padding: 40px; border: 1px solid var(--ink); border-radius: 16px; }
  .try h2 { font-size: clamp(34px, 4.4vw, 48px); line-height: 1.08; letter-spacing: -.02em; }
  .try__form { display: flex; flex-wrap: wrap; gap: 10px; }
  .trap { position: absolute; left: -10000px; width: 1px; height: 1px; opacity: 0; }
  .done { padding: 14px 16px; border-radius: 10px; background: var(--wash); font-size: 15px; }
  .error { color: #b91c1c; }

  .footer { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px; padding-block: 28px; font-size: 13px; }
  .footer__brand { gap: 12px; align-items: baseline; }
  .footer__mokultur { color: var(--ink); font-weight: 500; text-underline-offset: 3px; }
  .footer nav { gap: 20px; }

  @media (max-width: 760px) {
    .nav__links, .mock__rail, .mock__panel, .cursor, .mock__title { display: none; }
    .hero { padding-block: 56px 48px; gap: 40px; }
    .mock__grid { min-height: 0; grid-template-columns: minmax(0, 1fr); }
    .mock__stage { height: 400px; }
    .card { zoom: .8; }
    .section { padding-block: 64px; }
    .try { padding: 28px 20px; }
    .publish { grid-template-columns: minmax(0, 1fr); gap: 32px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .card, .card__box, .cursor, .rail-item, .chip, .pill, .mock__bar, .mock__bar span { transition: none; }
    .hero__word, .caret { animation: none; }
  }
</style>
