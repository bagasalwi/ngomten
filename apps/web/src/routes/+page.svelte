<script lang="ts">
  import { onMount } from "svelte";
  import BotIcon from "@lucide/svelte/icons/bot";
  import CheckIcon from "@lucide/svelte/icons/check";
  import CloudUploadIcon from "@lucide/svelte/icons/cloud-upload";
  import FolderSearchIcon from "@lucide/svelte/icons/folder-search";
  import LibraryIcon from "@lucide/svelte/icons/library";
  import BrandMark from "$lib/components/shell/BrandMark.svelte";
  import NewspaperIcon from "@lucide/svelte/icons/newspaper";
  import PaletteIcon from "@lucide/svelte/icons/palette";
  import PlayIcon from "@lucide/svelte/icons/play";
  import ServerIcon from "@lucide/svelte/icons/server";
  import SmartphoneIcon from "@lucide/svelte/icons/smartphone";
  import TrendingUpIcon from "@lucide/svelte/icons/trending-up";
  import Undo2Icon from "@lucide/svelte/icons/undo-2";
  import UsersIcon from "@lucide/svelte/icons/users";
  import { inView } from "$lib/in-view";
  import { normalizeWaitlistEmail } from "$lib/waitlist";

  // --- Hero demo: plays by itself, hands over to the visitor on hover, focus or tap ---------
  type Ratio = "9:16" | "4:5" | "1:1";
  type Task = "image" | "title" | "template" | "caption" | "more";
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
    { id: "caption", label: "Caption", hint: "Three options, your voice" },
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
  /** The visitor stopped the demo with its Pause button. */
  let paused = $state(false);

  /** The script is playing. It stops while the demo is off screen or the tab is hidden. */
  let running = false;
  let onScreen = true;
  let timers: ReturnType<typeof setTimeout>[] = [];
  let renderTimer: ReturnType<typeof setInterval> | undefined;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;

  const card = $derived(CARD[ratio]);
  const cut = $derived(title.lastIndexOf(" "));
  const boldOn = $derived(bold && cut > 0);
  const head = $derived(boldOn ? title.slice(0, cut + 1) : title);
  const tail = $derived(boldOn ? title.slice(cut + 1) : "");
  const caret = $derived(!live && !still && !paused && task === "title" && title.length > 0 && title.length < FULL_TITLE.length);
  const statusText = $derived(status === "Rendering" ? `Rendering ${progress}%` : status === "Rendered" ? "Rendered" : status === "Saving" ? "Saving…" : "Saved");
  const demoHint = $derived(still ? "A still picture of the editor." : live ? "Your turn. Type a title, try Bold or a size." : paused ? "Demo paused." : "The editor, playing by itself. Hover or tap to take over.");

  function at(ms: number, fn: () => void) { timers.push(setTimeout(fn, ms)); }
  function stopScript() { timers.forEach(clearTimeout); timers = []; running = false; }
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
  /** A render that was cut short does not stay at "Rendering 40%". */
  function stopRender() {
    clearInterval(renderTimer);
    if (rendering) { rendering = false; progress = 0; status = "Saved"; }
  }

  function play() {
    stopScript();
    clearInterval(renderTimer);
    running = true;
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
  /** Starts the script when nothing holds it back: reduced motion, Pause, the visitor, the screen. */
  function resume() {
    if (running || still || paused || live || !onScreen || document.hidden) return;
    play();
  }
  function halt() { stopScript(); stopRender(); }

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
    idleTimer = setTimeout(() => { live = false; resume(); }, 6000);
  }
  function togglePause() {
    paused = !paused;
    clearTimeout(idleTimer);
    live = false;
    if (paused) halt(); else resume();
  }
  /** Off screen the demo stops; back in view it starts again from the top. */
  function demoSeen(visible: boolean) {
    onScreen = visible;
    if (visible) { resume(); return; }
    clearTimeout(idleTimer);
    live = false;
    halt();
  }

  onMount(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      still = true; title = FULL_TITLE; bold = true; task = "title"; status = "Rendered"; progress = 100;
    } else resume();
    const onVisibility = () => { if (document.hidden) halt(); else resume(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { halt(); clearTimeout(idleTimer); document.removeEventListener("visibilitychange", onVisibility); };
  });

  // --- Waitlist ------------------------------------------------------------------------------
  let email = $state("");
  let company = $state("");
  let sending = $state(false);
  let joined = $state(false);
  let error = $state("");

  /** Says what is wrong when the visitor leaves the field, not only on submit. */
  function checkEmail() {
    if (email.trim() && !normalizeWaitlistEmail(email)) error = "Enter a valid email address.";
    else if (error === "Enter a valid email address.") error = "";
  }

  async function join(event: SubmitEvent) {
    event.preventDefault();
    error = "";
    const address = normalizeWaitlistEmail(email);
    if (!address) { error = "Enter a valid email address."; (event.currentTarget as HTMLFormElement).querySelector<HTMLInputElement>("#try-email")?.focus(); return; }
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
  /** Active templates in the bank. Keep it current (DESIGN.md §12d). */
  const TEMPLATE_COUNT = 57;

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
    { name: "Quote and picture", size: "4:5 · 9:16", text: "A quote with one or two pictures: a post, a carousel or a one-page reel.", shape: "four", soon: false },
    { name: "Event recap", size: "4:5 · carousel", text: "Cover, photo recap, moments, numbers and rundown for live coverage.", shape: "stack", soon: false },
    { name: "Music lyrics", size: "9:16 · video", text: "Lyrics synced to the song, line by line, on a timeline.", shape: "dashed", soon: true },
  ];
  const liveFormats = formats.filter((format) => !format.soon).length;

  // The timeline, drawn: a 24-second reel with everything that appears on screen on its own row.
  const TL_SECONDS = 24;
  const TL_TRIM = { start: 3, end: 21 };
  const pct = (seconds: number) => `${(seconds / TL_SECONDS) * 100}%`;
  const tlTicks = [0, 5, 10, 15, 20];
  const tlRows = [
    { label: "Card", clips: [{ start: 3, end: 10.5, text: "Headline", on: true, tiny: false }] },
    { label: "Logo", clips: [{ start: 3, end: 21, text: "Logo", on: false, tiny: false }] },
    { label: "Pictures", clips: [{ start: 6.5, end: 10, text: "Photo 1", on: false, tiny: true }, { start: 14, end: 18.5, text: "Photo 2", on: false, tiny: true }] },
  ];
  const tlSubtitles = [[3.2, 5.4], [5.6, 8.2], [8.5, 10.4], [10.8, 13.9], [14.2, 16.3], [16.6, 19], [19.3, 20.8]];
  const tlWave = Array.from({ length: 72 }, (_, i) => Math.round(22 + 74 * Math.abs(Math.sin(i * 0.61) * Math.cos(i * 0.17 + 1))));
  let timelineLive = $state(false);

  const editing = [
    { title: "A row for every layer", text: "Card, logo, pictures, subtitles and video each get a row. Drag a clip to move it, pull an edge to trim it." },
    { title: "Trim the video", text: "Keep only the seconds you need. The cut parts stay dimmed, so you can bring them back." },
    { title: "Pictures over the video", text: "Show a photo from one second to another. Paste one with Ctrl+V and place it in the preview." },
    { title: "Subtitles from speech", text: "Indonesian subtitles are written from the audio and timed word by word. Fix a line where it sits." },
    { title: "Cut on the sound", text: "The video row shows the audio wave, so a cut lands between words." },
    { title: "Click what you see", text: "Click the title, the logo or a picture in the preview and its controls open." },
  ];

  const captionOptions = [
    { angle: "Straight to the point", text: "The weekend market opens on the riverside this Saturday. Forty stalls, live music, free entry." },
    { angle: "Story and mood", text: "Lanterns over the water and the smell of grilled corn. The riverside market is back this weekend." },
    { angle: "Discussion starter", text: "What would you eat first at the riverside market? Tell us before Saturday." },
  ];
  const captioning = [
    { title: "Three options, one picked", text: "Every caption comes in three angles. The first is chosen for you with the reason, and the other two stay one tap away." },
    { title: "Change one part", text: "Rewrite only the opening or the hashtags. The rest stays as it is." },
    { title: "It remembers your style", text: "Mark a caption as a good example or keep its style, and the next drafts follow it." },
    { title: "House rules", text: "Set what a content type must never say, and the copyright line each franchise needs." },
    { title: "Knows the subject", text: "Anime, film, series, music, games, people, events or general topics. Each has its own way of writing and its own hashtags." },
    { title: "Only what the source says", text: "Claims the source does not back are left out. Posts brought in from X keep where they came from." },
  ];

  const publishing = [
    { title: "Instagram and TikTok", text: "Photo, Reels, video and Story. Add collaborators and schedule up to 90 days ahead." },
    { title: "Your Facebook Pages, saved", text: "Save the Pages you share to once, then pick one per post." },
    { title: "Music on photos", text: "Search Instagram's library and choose the 30 seconds that play." },
    { title: "Nothing gets lost", text: "If a login expires, posts wait and go out together once you reconnect." },
    { title: "Or post it yourself", text: "Save to your gallery or open the share sheet with the caption copied. Mark it as posted and your library stays right." },
    { title: "Link in bio", text: "A public page per workspace with your links and latest posts." },
  ];

  const features = [
    { icon: NewspaperIcon, title: "From a link to slides", text: "Paste a news link. AI reads the article, checks the facts on the web and fills your slides and pictures.", wide: false, code: "" },
    { icon: TrendingUpIcon, title: "See what is trending", text: "Your news feeds land in one inbox. Stories that several sources cover rise to the top, and today's topics wait on your dashboard.", wide: false, code: "" },
    { icon: ServerIcon, title: "Rendered on our servers", text: "Press render and keep working. Progress shows in the editor, and the file is ready to download when it is done.", wide: false, code: "" },
    { icon: Undo2Icon, title: "Nothing is lost", text: "Changes save as you make them. The activity history shows before and after with an undo, and deleted content can be restored for 30 days.", wide: false, code: "" },
    { icon: FolderSearchIcon, title: "Find it again", text: "Filter by date, type or what is rendered but not downloaded yet. Download in bulk, or recycle an old content into a new one.", wide: false, code: "" },
    { icon: LibraryIcon, title: "A library for what you reuse", text: "Keep partner logos, stickers and b-roll in one library, sorted into collections, and pick them from any editor. Deleted files wait in the trash for 30 days.", wide: false, code: "" },
    { icon: PaletteIcon, title: "Brand kits", text: "Logos, colors and footers apply to every template in your workspace.", wide: false, code: "" },
    { icon: UsersIcon, title: "Workspaces and roles", text: "Each client gets a private workspace. Admins invite their team, and nobody sees another workspace's content.", wide: false, code: "" },
    { icon: BotIcon, title: "Let an agent do the routine", text: "Give an AI agent or a script its own token. It can create content from a link, choose a caption, render and download, and every step lands in the activity history.", wide: true, code: 'POST /api/content  { "sourceUrl": "https://…" }' },
    { icon: CloudUploadIcon, title: "Uploads that survive bad signal", text: "Photos shrink before they are sent and large videos go up in pieces, so a dropped connection picks up where it stopped.", wide: false, code: "" },
  ];
  const notifications = [
    { title: "Render finished", text: "Weekend market · Reels. Ready to download." },
    { title: "Post is live", text: "Instagram · @yourbrand" },
    { title: "Content ready", text: "Your link is processed and the caption is written." },
  ];

  const templates = [
    { name: "Headline card", ratio: "9:16", kind: "headline" },
    { name: "Classic white", ratio: "4:5", kind: "classic" },
    { name: "Quote", ratio: "9:16", kind: "quote" },
    { name: "Quote and picture", ratio: "4:5", kind: "quotepic" },
    { name: "Ranking", ratio: "4:5", kind: "ranking" },
    { name: "Highlight", ratio: "9:16", kind: "highlight" },
    { name: "Cover slide", ratio: "4:5", kind: "cover" },
    { name: "Event recap", ratio: "4:5", kind: "event" },
  ];
  const templating = [
    { title: "See it before you choose", text: "Every template shows a preview with your content. The ones you use most come first." },
    { title: "Fine-tune the details", text: "Category labels, fonts, sizes and positions can be adjusted to match your brand." },
    { title: "Build your own", text: "Design a single image, carousel pages or a reel in the template builder." },
  ];
  const earlyAccess = ["A private workspace for your team", "Your logo and colors on every template", "The same editor on phone and desktop"];
</script>

<svelte:head>
  <title>Mokusocial · Manage your content in one space</title>
  <meta name="description" content="Mokusocial turns links, news articles, photos and videos into Reels, carousels and posts. Trim on a timeline, pick one of three AI captions, render and publish to Instagram and TikTok in one space. Coming soon." />
  <meta property="og:title" content="Mokusocial" />
  <meta property="og:image" content="/brand/og.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta property="og:description" content="Manage your content in one space. Render and save in a click." />
  <link rel="stylesheet" href="/fonts/google/landing.css" />
</svelte:head>

<div class="landing">
  <a class="skip" href="#main">Skip to content</a>
  <header class="nav">
    <div class="wrap nav__row">
      <a href="#top" class="logo" aria-label="Mokusocial home"><BrandMark tight class="logo__mark" /><span class="logo__moku">Mokusocial</span></a>
      <nav class="nav__links" aria-label="Sections">
        <a href="#formats">Formats</a>
        <a href="#editor">Editor</a>
        <a href="#captions">Captions</a>
        <a href="#publish">Publishing</a>
        <a href="#features">Features</a>
        <a href="#templates">Templates</a>
      </nav>
      <a href="#try" class="btn btn--dark btn--sm">Get early access</a>
    </div>
  </header>

  <main id="main">
    <section id="top" class="wrap hero">
      <div class="hero__copy">
        <span class="eyebrow">Content studio for social teams</span>
        <h1>Manage your content in <em class="pen">one space.</em> Render {#key ratio}<em class="hero__word">{WORD[ratio]}</em>{/key} and save in a click.</h1>
        <p class="lead">Bring a link, a photo or a video. Pick a template, trim on the timeline, choose one of three captions and render. Then post to Instagram and TikTok without leaving the editor.</p>
        <div class="row">
          <a href="#try" class="btn btn--dark">Get early access</a>
          <a href="#formats" class="btn btn--line">See what you can make</a>
        </div>
        <ul class="facts" aria-label="Mokusocial at a glance">
          <li><strong>{TEMPLATE_COUNT}</strong><span>templates</span></li>
          <li><strong>{liveFormats}</strong><span>formats</span></li>
          <li><strong>4</strong><span>sizes, 9:16 to 1:1</span></li>
          <li><strong>3</strong><span>captions per content</span></li>
        </ul>
      </div>

      <!-- The editor, as a demo. Hover, focus or tap hands it to the visitor; off screen it stops. -->
      <div class="demo">
        <div class="mock" role="group" aria-label="Editor demo" use:inView={{ onChange: demoSeen, margin: "0px" }} onmouseenter={takeOver} onmouseleave={release} onpointerdown={takeOver} onfocusin={takeOver} onfocusout={release}>
          <div class="mock__head">
            <div class="mock__meta">
              <span class="muted">Content</span>
              <span class="mock__title">{title || "Untitled content"}</span>
              <span class="mono mock__status" role="status">{statusText}</span>
            </div>
            <button type="button" class="mock__btn mock__btn--dark" onclick={() => { takeOver(); if (!rendering) startRender(); }}>{rendering ? "Rendering…" : "Render video"}</button>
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
                <div class="row row--tight"><span class="pill pill--on-line">Black</span><span class="pill">White</span></div>
              </div>
            </div>
          </div>
          <div class="cursor" aria-hidden="true" style:left="{cursor.x}%" style:top="{cursor.y}%" style:opacity={live || still || paused ? 0 : 1} style:transform="scale({cursor.press ? 0.82 : 1})">
            <svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2 L3 17 L7.5 13 L10.5 20 L13 19 L10 12 L16 12 Z" fill="#0B0B0C" stroke="#FFFFFF" stroke-width="1.5" stroke-linejoin="round" /></svg>
          </div>
        </div>
        <div class="demo__foot">
          <span class="small muted">{demoHint}</span>
          {#if !still}
            <button type="button" class="demo__toggle" onclick={togglePause}>{paused ? "Play demo" : "Pause demo"}</button>
          {/if}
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

    <section id="editor" class="band">
      <div class="wrap section">
        <div class="section__intro">
          <span class="eyebrow">Editor</span>
          <h2>A timeline, <em>right under</em> the preview.</h2>
          <p class="muted">Reels with a headline card get a row for everything that appears on screen. Move, trim and time each one without leaving the editor.</p>
        </div>
        <!-- The timeline, drawn. The playhead runs once each time it comes into view. -->
        <div class="tl" class:tl--live={timelineLive} role="img" aria-label="Timeline example: a 24-second reel with rows for the card, logo, pictures, subtitles and video. The video is trimmed from 0:03 to 0:21 and shows its audio wave." use:inView={{ onChange: (visible) => (timelineLive = visible), margin: "0px" }}>
          <div class="tl__bar">
            <span class="tl__play"><PlayIcon size={13} aria-hidden="true" /></span>
            <span class="mono tl__time">0:24 · 9:16</span>
            <span class="mono tl__trim">Trim 0:03 – 0:21</span>
          </div>
          <div class="tl__grid">
            <div class="tl__line">
              <span></span>
              <div class="tl__ruler">
                {#each tlTicks as tick (tick)}<span class="mono" style:left={pct(tick)}>0:{String(tick).padStart(2, "0")}</span>{/each}
              </div>
            </div>
            {#each tlRows as row (row.label)}
              <div class="tl__line">
                <span class="tl__label">{row.label}</span>
                <div class="tl__track">
                  {#each row.clips as clip (clip.text)}
                    <span class="clip" class:clip--on={clip.on} class:clip--tiny={clip.tiny} style:left={pct(clip.start)} style:width={pct(clip.end - clip.start)}>{clip.text}</span>
                  {/each}
                </div>
              </div>
            {/each}
            <div class="tl__line">
              <span class="tl__label">Subtitles</span>
              <div class="tl__track">
                {#each tlSubtitles as [start, end] (start)}<span class="clip clip--sub" style:left={pct(start)} style:width={pct(end - start)}></span>{/each}
              </div>
            </div>
            <div class="tl__line">
              <span class="tl__label">Video</span>
              <div class="tl__track tl__track--video">
                <div class="wave">{#each tlWave as height, i (i)}<span style:height="{height}%"></span>{/each}</div>
                <span class="tl__cut" style:left="0" style:width={pct(TL_TRIM.start)}></span>
                <span class="tl__cut" style:left={pct(TL_TRIM.end)} style:width={pct(TL_SECONDS - TL_TRIM.end)}></span>
                <span class="tl__keep" style:left={pct(TL_TRIM.start)} style:width={pct(TL_TRIM.end - TL_TRIM.start)}></span>
              </div>
            </div>
            <div class="tl__sweep"><span class="tl__head"></span></div>
          </div>
        </div>
        <ul class="points">
          {#each editing as item (item.title)}
            <li><h3>{item.title}</h3><p class="muted">{item.text}</p></li>
          {/each}
        </ul>
      </div>
    </section>

    <section id="captions" class="band band--soft">
      <div class="wrap section">
        <div class="section__intro">
          <span class="eyebrow">Captions</span>
          <h2>Three drafts, <em>your</em> voice.</h2>
          <p class="muted">AI reads the source, checks the facts and writes three captions. You pick one, adjust a part, and it learns what you keep.</p>
        </div>
        <div class="split split--flip">
          <!-- The caption panel, drawn: three angles, one picked with its reason. -->
          <div class="cap" role="img" aria-label="Caption panel example: three caption options with different angles. The first one is picked automatically, with the reason, and its parts can be rewritten one by one.">
            <div class="cap__head"><strong>Caption</strong><span class="mono small muted">3 options</span></div>
            {#each captionOptions as option, i (option.angle)}
              <div class="cap__opt" class:cap__opt--on={i === 0}>
                <div class="cap__meta">
                  <span class="mono">Option {i + 1} · {option.angle}</span>
                  {#if i === 0}<span class="cap__pick"><CheckIcon size={12} strokeWidth={3} aria-hidden="true" />Picked for you</span>{/if}
                </div>
                <p>{option.text}</p>
                {#if i === 0}
                  <span class="small muted">Reason: closest to the source, nothing unverified.</span>
                  <div class="cap__parts"><span>Opening</span><span>Body</span><span>Hashtags</span><span class="act">Rewrite</span></div>
                {/if}
              </div>
            {/each}
            <div class="cap__foot"><span class="tick"><CheckIcon size={12} strokeWidth={3} aria-hidden="true" /></span>Remember this style</div>
          </div>
          <ul class="list">
            {#each captioning as item (item.title)}
              <li><h3>{item.title}</h3><p class="muted">{item.text}</p></li>
            {/each}
          </ul>
        </div>
      </div>
    </section>

    <section id="publish" class="band">
      <div class="wrap section">
        <div class="section__intro">
          <span class="eyebrow">Publishing</span>
          <h2>From the editor <em>straight</em> to the feed.</h2>
          <p class="muted">Render, then publish. No downloads, no re-uploading, no copying the caption across apps.</p>
        </div>
        <div class="split">
          <ul class="list">
            {#each publishing as item (item.title)}
              <li><h3>{item.title}</h3><p class="muted">{item.text}</p></li>
            {/each}
          </ul>
          <!-- The composer, drawn: what one post sends where. -->
          <div class="post-mock" aria-label="Publish dialog example: one photo post sent to Instagram and TikTok, shared to a Facebook Page and Story, with music, scheduled for Friday 19:00." role="img">
            <div class="post-mock__head"><strong>Publish</strong><span class="mono small muted">Photo · 4:5</span></div>
            <div class="post-mock__targets">
              <span class="post-mock__target"><span class="tick"><CheckIcon size={12} strokeWidth={3} aria-hidden="true" /></span>Instagram<span class="muted">@yourbrand</span></span>
              <span class="post-mock__target"><span class="tick"><CheckIcon size={12} strokeWidth={3} aria-hidden="true" /></span>TikTok<span class="muted">@yourbrand</span></span>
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

    <section id="features" class="band band--soft">
      <div class="wrap section">
        <div class="section__intro">
          <span class="eyebrow">Features</span>
          <h2>Less time in tools, <em>more posts</em> out the door.</h2>
        </div>
        <ul class="bento">
          <li class="tile tile--phone">
            <span class="tile__icon"><SmartphoneIcon size={18} aria-hidden="true" /></span>
            <h3>An app on your phone</h3>
            <p class="muted">Install Mokusocial from your browser. On Android, share a link from another app straight into a new content. A notification tells you when a render is done or a post is live.</p>
            <div class="phone" aria-hidden="true">
              <span class="phone__notch"></span>
              {#each notifications as note (note.title)}
                <div class="note"><span class="note__dot"></span><div class="stack stack--note"><strong>{note.title}</strong><span>{note.text}</span></div></div>
              {/each}
            </div>
          </li>
          {#each features as feat (feat.title)}
            {@const Icon = feat.icon}
            <li class="tile" class:tile--wide={feat.wide}>
              <span class="tile__icon"><Icon size={18} aria-hidden="true" /></span>
              <h3>{feat.title}</h3>
              <p class="muted">{feat.text}</p>
              {#if feat.code}<code class="code">{feat.code}</code>{/if}
            </li>
          {/each}
        </ul>
        <div class="cta-row">
          <p>Want this for your team?</p>
          <a href="#try" class="btn btn--line">Get early access</a>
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
          <span class="mono small">{TEMPLATE_COUNT} templates · 9:16 · 4:5 · 3:4 · 1:1</span>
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
        <ul class="points">
          {#each templating as item (item.title)}
            <li><h3>{item.title}</h3><p>{item.text}</p></li>
          {/each}
        </ul>
      </div>
    </section>

    <section id="try" class="band">
      <div class="wrap section">
        <div class="try">
          <span class="eyebrow">Coming soon</span>
          <h2>Want to <em>try</em> it?</h2>
          <p class="muted">Mokusocial is opening to new teams soon. Leave your email and we will write when your access is ready.</p>
          <ul class="try__gets" aria-label="What early access includes">
            {#each earlyAccess as item (item)}
              <li><span class="tick"><CheckIcon size={12} strokeWidth={3} aria-hidden="true" /></span>{item}</li>
            {/each}
          </ul>
          {#if joined}
            <p class="done" role="status">Thanks. We will email <strong>{email}</strong> when Mokusocial is ready for you.</p>
          {:else}
            <form class="try__form" onsubmit={join} novalidate>
              <label for="try-email" class="try__label">Work email</label>
              <div class="try__fields">
                <input id="try-email" class="field field--lg" type="email" inputmode="email" autocomplete="email" placeholder="you@company.com" bind:value={email} onblur={checkEmail} aria-invalid={error ? "true" : undefined} aria-describedby="try-note" required />
                <!-- Left empty by people; bots fill it. -->
                <input class="trap" tabindex="-1" autocomplete="off" aria-hidden="true" name="company" bind:value={company} />
                <button type="submit" class="btn btn--dark" disabled={sending}>{sending ? "Sending…" : "Notify me"}</button>
              </div>
            </form>
            <p id="try-note" class={error ? "small error" : "small muted"} role={error ? "alert" : undefined}>{error || "One email when access opens. No newsletter."}</p>
          {/if}
        </div>
      </div>
    </section>
  </main>

  <footer class="band">
    <div class="wrap footer">
      <span class="row row--tight footer__brand"><span class="logo logo--sm"><BrandMark tight class="logo__mark" /><span class="logo__moku">Mokusocial</span></span><span class="muted">© 2026 · Powered by <a href="https://mokultur.com" class="footer__mokultur">Mokultur</a></span></span>
      <nav class="row" aria-label="Footer">
        <a href="#formats">Formats</a><a href="#editor">Editor</a><a href="#captions">Captions</a><a href="#publish">Publishing</a><a href="#features">Features</a><a href="#templates">Templates</a><a href="/login">Team sign in</a>
      </nav>
    </div>
  </footer>
</div>

<style>
  /* One look in every theme: ink on paper, a serif voice for headings, Inter for the rest. */
  .landing {
    --ink: #0b0b0c; --paper: #ffffff; --soft: #fafafa; --wash: #f4f4f5; --line: #e4e4e7; --line-strong: #d4d4d8;
    --muted: #52525b; --faint: #67676f; --serif: "Newsreader", Georgia, "Times New Roman", serif;
    --sans: "Inter", system-ui, "Segoe UI", Helvetica, Arial, sans-serif; --mono: "JetBrains Mono", ui-monospace, monospace;
    --ease: cubic-bezier(.2, .7, .2, 1); --brand: #e5482d;
    color-scheme: light; min-height: 100dvh; background: var(--paper); color: var(--ink); font-family: var(--sans); font-size: 16px; line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }
  /* Section links land below the sticky bar, and a focused control is never under it. */
  :global(html:has(.landing)) { scroll-padding-top: 80px; }
  @media (prefers-reduced-motion: no-preference) {
    :global(html:has(.landing)) { scroll-behavior: smooth; }
  }
  .landing :global(a) { color: inherit; }
  .landing :global(a:focus-visible), .landing :global(button:focus-visible), .landing :global(input:focus-visible) { outline: 2px solid var(--ink); outline-offset: 2px; }
  .skip { position: absolute; top: 8px; left: 8px; z-index: 30; display: inline-flex; min-height: 44px; align-items: center; padding: 0 14px; border-radius: 8px; background: var(--ink); color: var(--paper) !important; font-size: 14px; text-decoration: none; transform: translateY(-200%); }
  .skip:focus { transform: none; }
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

  .btn { display: inline-flex; align-items: center; justify-content: center; height: 48px; padding: 0 22px; border-radius: 10px; font: 500 15px/1 var(--sans); text-decoration: none; cursor: pointer; white-space: nowrap; touch-action: manipulation; transition: background-color .18s var(--ease), border-color .18s var(--ease); }
  .btn--sm { height: 44px; padding: 0 16px; font-size: 14px; border-radius: 8px; }
  .btn--dark { border: 0; background: var(--ink); color: var(--paper) !important; }
  .btn--dark:hover { background: #27272a; }
  .btn--dark:disabled { opacity: .6; cursor: default; }
  .btn--line { border: 1px solid var(--line-strong); background: var(--paper); }
  .btn--line:hover { border-color: var(--ink); }

  .logo { display: inline-flex; align-items: center; gap: .38em; font-family: var(--sans); font-size: 22px; font-weight: 400; line-height: 1; letter-spacing: -.01em; text-decoration: none; }
  .logo :global(.logo__mark) { width: auto; height: .9em; flex: none; }
  /* Merah pena: the editor's red line. Once in the hero, and the timeline's playhead; nowhere else. */
  .pen { background: linear-gradient(var(--brand), var(--brand)) 0 100% / 100% .07em no-repeat; padding-bottom: .05em; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
  .logo--sm { font-size: 16px; color: var(--ink); }
  .logo__moku { font-family: var(--serif); font-style: italic; font-weight: 600; }

  .nav { position: sticky; top: 0; z-index: 20; border-bottom: 1px solid var(--line); background: rgb(255 255 255 / .92); backdrop-filter: blur(8px); }
  .nav__row { display: flex; height: 64px; align-items: center; justify-content: space-between; gap: 16px; }
  .nav .logo { display: inline-flex; min-height: 44px; align-items: center; }
  .nav__links { display: flex; gap: 24px; font-size: 14px; }
  .nav__links a, .footer nav a { display: inline-flex; min-height: 44px; align-items: center; color: var(--muted); text-decoration: none; transition: color .18s var(--ease); }
  .nav__links a:hover, .footer nav a:hover { color: var(--ink); }

  .hero { display: flex; flex-direction: column; gap: 44px; padding-block: 64px 72px; }
  .hero__copy { display: flex; max-width: 820px; flex-direction: column; gap: 24px; }
  .hero h1 { font-size: clamp(40px, 5vw, 64px); line-height: 1.02; letter-spacing: -.025em; }
  .hero__word { display: inline-block; animation: word-in .5s var(--ease); }
  @keyframes word-in { from { opacity: 0; transform: translateY(.25em); } }
  .lead { max-width: 620px; color: var(--muted); font-size: 18px; line-height: 1.6; }
  .facts { display: flex; flex-wrap: wrap; gap: 12px 32px; padding-top: 4px; }
  .facts li { display: flex; align-items: baseline; gap: 8px; color: var(--muted); font-size: 14px; }
  .facts strong { color: var(--ink); font: 500 26px/1 var(--serif); font-variant-numeric: tabular-nums; }

  /* Editor demo */
  .demo { display: flex; flex-direction: column; gap: 10px; }
  .demo__foot { display: flex; min-height: 44px; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 16px; padding-inline: 6px; }
  .demo__toggle { min-height: 44px; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); font: 500 13px var(--sans); cursor: pointer; touch-action: manipulation; transition: border-color .18s var(--ease); }
  .demo__toggle:hover { border-color: var(--ink); }
  .mock { position: relative; display: flex; flex-direction: column; gap: 12px; padding: 14px; border: 1px solid var(--line); border-radius: 16px; background: var(--soft); font-size: 14px; }
  .mock__head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 4px 6px; }
  .mock__meta { display: flex; min-width: 0; align-items: center; gap: 12px; font-size: 13px; }
  .mock__title { max-width: 360px; overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
  .mock__status { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
  .mock__btn { display: inline-flex; height: 34px; align-items: center; padding: 0 12px; border: 1px solid var(--line); border-radius: 8px; background: var(--paper); font: 13px var(--sans); color: var(--ink); }
  .mock__btn--dark { border: 0; background: var(--ink); color: var(--paper); cursor: pointer; touch-action: manipulation; transition: background-color .18s var(--ease); }
  .mock__btn--dark:hover { background: #27272a; }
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
  /* The frame itself changes shape here: that change is what the demo shows. */
  .card { position: relative; max-width: 100%; overflow: hidden; border-radius: 14px; background: #27272a; transition: width .45s var(--ease), height .45s var(--ease); }
  .card__photo { position: absolute; inset: 0; background: repeating-linear-gradient(135deg, #3f3f46 0 18px, #333338 18px 36px); }
  .card__logo { position: absolute; top: 22px; left: 50%; width: 56px; height: 8px; border-radius: 4px; background: var(--paper); transform: translateX(-50%); }
  .card__box { position: absolute; right: 12px; left: 12px; display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 10px; background: var(--paper); transition: bottom .45s var(--ease); }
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
  .chip, .pill { padding: 6px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--paper); color: var(--ink); font: 12px var(--sans); cursor: pointer; transition: border-color .2s var(--ease), background-color .2s var(--ease), color .2s var(--ease); }
  .chip:hover, button.pill:hover { border-color: var(--ink); }
  .chip--b { font-weight: 700; }
  .chip[aria-pressed="true"], .pill[aria-pressed="true"] { border-color: var(--ink); background: var(--ink); color: var(--paper); }
  .pill { padding: 7px 14px; border-radius: 999px; font-size: 13px; cursor: default; }
  button.pill { cursor: pointer; }
  .pill--on-line { border: 2px solid var(--ink); }
  .field { box-sizing: border-box; min-width: 0; height: 46px; padding: 0 12px; border: 1px solid var(--line-strong); border-radius: 8px; background: var(--paper); color: var(--ink); font: 16px var(--sans); }
  .field--lg { flex: 1 1 240px; height: 48px; padding: 0 14px; border-radius: 10px; }
  .field[aria-invalid="true"] { border-color: #b91c1c; }
  .cursor { position: absolute; z-index: 5; width: 22px; height: 22px; pointer-events: none; transform-origin: 0 0; transition: left .6s var(--ease), top .6s var(--ease), transform .15s ease, opacity .3s ease; }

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
  .soon { padding: 3px 7px; border: 1px dashed var(--faint); border-radius: 4px; color: var(--muted); font-size: 11px; letter-spacing: .06em; text-transform: uppercase; }
  .shape { flex: none; display: block; box-sizing: border-box; margin: 3px 8px 0 0; border: 2px solid var(--ink); border-radius: 5px; }
  .shape--tall { width: 28px; height: 50px; }
  .shape--four { width: 36px; height: 45px; }
  .shape--square { width: 40px; height: 40px; }
  .shape--stack { width: 34px; height: 42px; box-shadow: 5px -5px 0 -2px var(--paper), 5px -5px 0 0 var(--ink); }
  .shape--dashed { width: 28px; height: 50px; border-style: dashed; border-color: var(--faint); }

  /* A ruled list of short points: three columns under a picture. */
  .points { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-top: 1px solid var(--ink); }
  .points li { display: flex; flex-direction: column; gap: 6px; padding: 20px 28px 22px 0; border-bottom: 1px solid var(--line); }
  .points h3 { font-size: 22px; line-height: 1.3; letter-spacing: -.01em; }
  .points p { max-width: 44ch; font-size: 15px; line-height: 1.6; }
  .band--dark .points { border-top-color: #52525b; }
  .band--dark .points li { border-bottom-color: #27272a; }
  .band--dark .points p { color: #a1a1aa; }

  /* Timeline */
  .tl { --tl-label: 84px; display: flex; flex-direction: column; gap: 12px; padding: 14px; border: 1px solid var(--line); border-radius: 16px; background: var(--soft); font-size: 13px; }
  .tl__bar { display: flex; align-items: center; gap: 10px; padding: 2px 4px; }
  .tl__play { display: inline-grid; flex: none; width: 30px; height: 30px; place-items: center; border-radius: 50%; background: var(--ink); color: var(--paper); }
  .tl__time, .tl__trim { font-size: 12px; font-variant-numeric: tabular-nums; }
  .tl__time { color: var(--muted); }
  .tl__trim { margin-left: auto; padding: 5px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--paper); }
  .tl__grid { position: relative; display: grid; gap: 6px; overflow: hidden; padding: 10px 12px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--paper); }
  .tl__line { display: grid; grid-template-columns: var(--tl-label) minmax(0, 1fr); align-items: center; }
  .tl__label { color: var(--muted); font-size: 12px; }
  .tl__ruler { position: relative; height: 20px; }
  .tl__ruler span { position: absolute; top: 0; bottom: 0; padding-left: 5px; border-left: 1px solid var(--line-strong); color: var(--faint); font-size: 10px; line-height: 20px; font-variant-numeric: tabular-nums; }
  .tl__track { position: relative; height: 30px; overflow: hidden; border-radius: 6px; background: var(--wash); }
  .tl__track--video { height: 40px; }
  .clip { position: absolute; top: 3px; bottom: 3px; box-sizing: border-box; overflow: hidden; padding: 0 8px; border: 1px solid var(--line-strong); border-radius: 5px; background: var(--paper); font-size: 11px; line-height: 22px; text-overflow: ellipsis; white-space: nowrap; }
  .clip--on { border-color: var(--ink); background: var(--ink); color: var(--paper); }
  .clip--sub { top: 8px; bottom: 8px; padding: 0; border: 0; border-radius: 3px; background: #a1a1aa; }
  .wave { position: absolute; inset: 5px 0; display: flex; align-items: center; gap: 1px; padding: 0 2px; }
  .wave span { flex: 1 1 0; min-width: 0; border-radius: 1px; background: var(--faint); }
  .tl__cut { position: absolute; top: 0; bottom: 0; background: rgb(244 244 245 / .82); }
  .tl__keep { position: absolute; top: 0; bottom: 0; box-sizing: border-box; border: 2px solid var(--ink); border-radius: 6px; }
  .tl__sweep { position: absolute; top: 8px; right: 12px; bottom: 10px; left: calc(12px + var(--tl-label)); pointer-events: none; transform: translateX(54.2%); }
  .tl__head { position: absolute; top: 0; bottom: 0; left: -1px; width: 2px; border-radius: 1px; background: var(--brand); }
  .tl__head::before { content: ""; position: absolute; top: 0; left: -4px; width: 10px; height: 10px; border-radius: 2px 2px 5px 5px; background: var(--brand); }
  .tl--live .tl__sweep { animation: sweep 4.2s cubic-bezier(.35, .1, .25, 1) both; }
  @keyframes sweep { from { transform: translateX(12.5%); } }

  /* A ruled list beside a drawn picture of the app. */
  .split { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 420px); align-items: start; gap: 48px; }
  .split--flip { grid-template-columns: minmax(0, 440px) minmax(0, 1fr); }
  .list { display: grid; border-top: 1px solid var(--ink); }
  .list li { display: flex; flex-direction: column; gap: 6px; padding: 20px 0; border-bottom: 1px solid var(--line); }
  .list h3 { font-size: 22px; line-height: 1.3; letter-spacing: -.01em; }
  .list p { max-width: 520px; font-size: 15px; line-height: 1.6; }
  @media (min-width: 981px) {
    .split > .cap, .split > .post-mock { position: sticky; top: 96px; }
  }
  .tick { display: inline-grid; flex: none; width: 18px; height: 18px; place-items: center; border-radius: 4px; background: var(--ink); color: var(--paper); }

  .cap, .post-mock { display: flex; flex-direction: column; padding: 20px; border: 1px solid var(--line); border-radius: 16px; background: var(--paper); box-shadow: 0 24px 48px -32px rgb(0 0 0 / .25); font-size: 14px; }
  .cap { gap: 12px; }
  .cap__head, .post-mock__head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
  .cap__opt { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border: 1px solid var(--line); border-radius: 12px; }
  .cap__opt--on { border-color: var(--ink); }
  .cap__opt:not(.cap__opt--on) p { color: var(--muted); }
  .cap__opt p { line-height: 1.5; }
  .cap__meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; color: var(--muted); font-size: 12px; }
  .cap__pick { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border-radius: 999px; background: var(--ink); color: var(--paper); font-size: 12px; font-weight: 500; }
  .cap__parts { display: flex; flex-wrap: wrap; gap: 6px; }
  .cap__parts span { padding: 4px 9px; border: 1px solid var(--line); border-radius: 6px; font-size: 12px; }
  .cap__parts .act { border-color: var(--ink); font-weight: 500; }
  .cap__foot { display: flex; align-items: center; gap: 8px; font-size: 13px; }

  .post-mock { gap: 16px; }
  .post-mock__targets { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .post-mock__target { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 10px 12px; border: 1px solid var(--ink); border-radius: 10px; font-weight: 500; }
  .post-mock__target .muted { width: 100%; padding-left: 26px; font-size: 12px; font-weight: 400; }
  .post-mock__rows { display: grid; margin: 0; }
  .post-mock__rows div { display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--line); }
  .post-mock__rows dt { color: var(--muted); }
  .post-mock__rows dd { margin: 0; font-weight: 500; font-variant-numeric: tabular-nums; }
  .post-mock__caption { display: flex; flex-direction: column; gap: 7px; padding: 12px; border-radius: 10px; background: var(--soft); }
  .post-mock__caption span { display: block; width: 100%; height: 7px; border-radius: 2px; background: var(--line-strong); }
  .post-mock__caption .short { width: 55%; }
  .post-mock__btn { cursor: default; }

  /* Features: one message per tile, the phone as the tall one. */
  .bento { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-flow: row dense; gap: 16px; }
  .tile { display: flex; min-width: 0; flex-direction: column; gap: 10px; overflow: hidden; padding: 24px; border: 1px solid var(--line); border-radius: 14px; background: var(--paper); }
  .tile--phone { grid-row: span 2; padding-bottom: 0; }
  .tile--wide { grid-column: span 2; }
  .tile__icon { display: inline-grid; width: 36px; height: 36px; margin-bottom: 4px; place-items: center; border: 1px solid var(--line); border-radius: 10px; }
  .tile h3 { font-size: 22px; line-height: 1.25; letter-spacing: -.01em; }
  .tile p { max-width: 56ch; font-size: 15px; line-height: 1.6; }
  .code { align-self: flex-start; max-width: 100%; margin-top: 6px; padding: 8px 12px; border-radius: 8px; background: var(--wash); color: var(--ink); font: 12.5px/1.5 var(--mono); overflow-wrap: anywhere; white-space: pre-wrap; }
  .phone { display: flex; width: min(100%, 260px); flex-direction: column; gap: 8px; align-self: center; margin-top: auto; padding: 14px 12px 22px; border: 1px solid var(--line-strong); border-bottom: 0; border-radius: 28px 28px 0 0; background: var(--soft); }
  .tile--phone p { margin-bottom: 14px; }
  .phone__notch { width: 56px; height: 6px; margin: 0 auto 6px; border-radius: 3px; background: var(--line-strong); }
  .note { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 12px; background: var(--paper); font-size: 12px; line-height: 1.4; }
  .note__dot { flex: none; width: 8px; height: 8px; margin-top: 4px; border-radius: 50%; background: var(--ink); }
  .stack--note { gap: 1px; color: var(--muted); }
  .stack--note strong { color: var(--ink); font-weight: 600; }
  .cta-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; padding-top: 28px; border-top: 1px solid var(--ink); }
  .cta-row p { font-family: var(--serif); font-size: 26px; line-height: 1.2; letter-spacing: -.01em; }

  .gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); align-items: end; gap: 16px; }
  .gallery figure { display: flex; flex-direction: column; gap: 10px; margin: 0; }
  .gallery figcaption { display: flex; flex-direction: column; gap: 2px; font-size: 13px; }
  .thumb { position: relative; max-width: 100%; overflow: hidden; border: 1px solid #3f3f46; border-radius: 12px; background: repeating-linear-gradient(135deg, #2f2f35 0 14px, #27272a 14px 28px); }
  .thumb__card { position: absolute; display: flex; flex-direction: column; gap: 6px; }
  .thumb__card span { display: block; width: 92%; height: 9px; border-radius: 2px; background: #d4d4d8; }
  .thumb__card .short { width: 70%; }
  .thumb__card .thumb__tag { width: 40%; height: 7px; background: #fafafa; }
  .thumb--headline .thumb__card { right: 8%; bottom: 12%; left: 8%; padding: 10px; border-radius: 8px; background: #fff; }
  .thumb--headline .thumb__card span, .thumb--classic .thumb__card span, .thumb--quotepic .thumb__card span { background: var(--ink); }
  .thumb--classic .thumb__card { right: 0; bottom: 0; left: 0; padding: 12px; background: #fff; }
  .thumb--classic .thumb__card .thumb__tag, .thumb--quotepic .thumb__card .thumb__tag { background: #a1a1aa; }
  .thumb--quote .thumb__card { top: 55%; right: 10%; left: 10%; }
  .thumb--quotepic { background: #fafafa; }
  .thumb--quotepic .thumb__card { top: 10%; right: 10%; left: 10%; }
  .thumb--quotepic::after { content: ""; position: absolute; right: 10%; bottom: 9%; left: 10%; height: 40%; border: 1px solid var(--ink); border-radius: 6px; background: repeating-linear-gradient(135deg, #d4d4d8 0 10px, #e4e4e7 10px 20px); }
  .thumb--ranking .thumb__card { top: 10%; left: 8%; width: 60%; }
  .thumb--ranking .thumb__card span { background: #a1a1aa; }
  .thumb--cover .thumb__card { top: 40%; right: 8%; left: 8%; }
  .thumb--cover .thumb__card span { background: #fafafa; }
  .thumb--highlight .thumb__card { top: 8%; right: 8%; left: 8%; padding: 10px; border: 1px solid #52525b; border-radius: 8px; background: var(--ink); }
  /* A tall photo beside two: the recap page's mosaic. */
  .thumb--event::before, .thumb--event::after { content: ""; position: absolute; background: var(--ink); }
  .thumb--event::before { top: 0; bottom: 0; left: 58%; width: 3px; }
  .thumb--event::after { top: 50%; right: 0; left: 58%; height: 3px; }
  .thumb--event .thumb__card { bottom: 8%; left: 7%; width: 40%; }
  .thumb--event .thumb__card span { background: #fafafa; }

  .try { display: flex; max-width: 720px; flex-direction: column; gap: 16px; margin-inline: auto; padding: 40px; border: 1px solid var(--ink); border-radius: 16px; }
  .try h2 { font-size: clamp(34px, 4.4vw, 48px); line-height: 1.08; letter-spacing: -.02em; }
  .try__gets { display: flex; flex-direction: column; gap: 8px; padding-block: 4px; }
  .try__gets li { display: flex; align-items: flex-start; gap: 10px; font-size: 15px; }
  .try__gets .tick { margin-top: 2px; }
  .try__form { display: flex; flex-direction: column; gap: 8px; }
  .try__label { font-size: 14px; font-weight: 500; }
  .try__fields { display: flex; flex-wrap: wrap; gap: 10px; }
  .trap { position: absolute; left: -10000px; width: 1px; height: 1px; opacity: 0; }
  .done { padding: 14px 16px; border-radius: 10px; background: var(--wash); font-size: 15px; }
  .error { color: #b91c1c; }

  .footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px; padding-block: 20px; font-size: 13px; }
  .footer__brand { gap: 12px; align-items: baseline; }
  .footer__mokultur { color: var(--ink); font-weight: 500; text-underline-offset: 3px; }
  .footer nav { gap: 0 20px; }

  @media (max-width: 980px) {
    .bento { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .tile--phone { grid-row: auto; grid-column: span 2; }
    .split, .split--flip { grid-template-columns: minmax(0, 1fr); gap: 32px; }
    .cap, .post-mock { width: 100%; max-width: 480px; box-sizing: border-box; }
  }
  @media (max-width: 900px) {
    .nav__links { display: none; }
    .points { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 760px) {
    .mock__rail, .mock__panel, .cursor, .mock__title { display: none; }
    .hero { padding-block: 56px 48px; gap: 40px; }
    .mock__grid { min-height: 0; grid-template-columns: minmax(0, 1fr); }
    .mock__stage { height: 400px; }
    .card { zoom: .8; }
    .section { padding-block: 64px; }
    .try { padding: 28px 20px; }
    .tl { --tl-label: 62px; padding: 10px; }
    .tl__grid { padding: 8px 10px 10px; }
    .tl__sweep { right: 10px; left: calc(10px + var(--tl-label)); }
    .clip { padding: 0 5px; }
    .clip--tiny { font-size: 0; }
  }
  @media (max-width: 640px) {
    .bento { grid-template-columns: minmax(0, 1fr); }
    .tile--phone, .tile--wide { grid-column: auto; }
    .tile { padding: 20px; }
    .tile--phone { padding-bottom: 0; }
    .cta-row p { font-size: 22px; }
    .cta-row .btn, .try__fields .btn { flex: 1 1 100%; }
    .points { grid-template-columns: minmax(0, 1fr); }
    .points li { padding-right: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .card, .card__box, .cursor, .rail-item, .chip, .pill, .mock__bar, .mock__bar span, .btn, .demo__toggle, .mock__btn--dark, .nav__links a, .footer nav a { transition: none; }
    .hero__word, .caret, .tl--live .tl__sweep { animation: none; }
  }
</style>
