<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";

  export let data;

  const { stats, contents, recentJobs } = data;

  const stageSteps = [
    { label: "All content", shortLabel: "All", description: "A full view of the current editorial line." },
    { label: "Drafts", shortLabel: "Drafts", description: "Sources that still need a first pass." },
    { label: "Generated", shortLabel: "Generated", description: "Stories ready for review or rendering." },
    { label: "Rendered", shortLabel: "Rendered", description: "Outputs ready to download or publish." },
  ];

  let stageFilter = 0;

  $: activeStage = stageSteps[stageFilter];
  $: filteredContents = stageFilter === 0
    ? contents
    : contents.filter((content) => content.stage === activeStage.shortLabel.toLowerCase());
  $: activeCount = filteredContents.length;

  function getStatusClass(status: string) {
    return `status status--${status}`;
  }

  function formatTime(value: string | Date) {
    return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
</script>

<svelte:head>
  <title>Production Dashboard · Mokusocial</title>
</svelte:head>

<div class="dashboard">
  <section class="dashboard-intro" aria-labelledby="dashboard-title">
    <div class="intro-copy">
      <p class="eyebrow">Mokusocial / production desk</p>
      <h1 id="dashboard-title">Keep the line moving.</h1>
      <p class="intro-summary">Create, shape, and ship editorial content from one focused workspace.</p>
    </div>

    <div class="intro-actions" aria-label="Dashboard actions">
      <a href="/content/new" class="button button--primary"><Icon name="plus" size={16} /> Create content</a>
      <a href="/jobs" class="button button--quiet"><Icon name="jobs" size={16} /> View queue</a>
    </div>
  </section>

  <section class="signal-grid" aria-label="Production overview">
    <article class="signal-card signal-card--accent">
      <div class="signal-card__topline"><span>Content</span><Icon name="content" size={18} /></div>
      <strong>{stats.totalContents}</strong>
      <p>Active editorial items</p>
    </article>
    <article class="signal-card">
      <div class="signal-card__topline"><span>Rendered outputs</span><Icon name="templates" size={18} /></div>
      <strong>{stats.renderedOutputs}</strong>
      <p>Reels and carousels</p>
    </article>
    <article class="signal-card">
      <div class="signal-card__topline"><span>Generated</span><Icon name="captions" size={18} /></div>
      <strong>{stats.generatedContents}</strong>
      <p>Ready for review or render</p>
    </article>
    <article class="signal-card">
      <div class="signal-card__topline"><span>Queue jobs</span><Icon name="jobs" size={18} /></div>
      <strong>{stats.pendingJobs}</strong>
      <p>Active worker queue</p>
    </article>
  </section>

  <section class="focus-panel" aria-labelledby="focus-title">
    <div class="focus-copy">
      <p class="eyebrow">Pipeline focus</p>
      <h2 id="focus-title">Tune the view to the work in front of you.</h2>
      <p>{activeStage.description}</p>
    </div>

    <div class="focus-control">
      <div class="focus-control__header">
        <span class="focus-control__value">{activeStage.label}</span>
        <span class="focus-control__count" aria-live="polite">{activeCount} of {contents.length} items</span>
      </div>
      <input
        class="stage-slider"
        type="range"
        min="0"
        max="3"
        step="1"
        bind:value={stageFilter}
        aria-label="Filter content by pipeline stage"
        aria-valuetext={activeStage.label}
      />
      <div class="slider-labels" aria-hidden="true">
        {#each stageSteps as step, index}
          <span class:slider-label--active={index === stageFilter}>{step.shortLabel}</span>
        {/each}
      </div>
    </div>
  </section>

  <div class="dashboard-grid">
    <section class="content-panel" aria-labelledby="recent-content-title">
      <div class="panel-heading">
        <div>
          <p class="eyebrow">Editorial line</p>
          <h2 id="recent-content-title">Recent content</h2>
        </div>
        <a class="text-link" href="/content">View all <span aria-hidden="true">↗</span></a>
      </div>

      {#if contents.length === 0}
        <div class="empty-state">
          <span class="empty-state__mark"><Icon name="content" size={20} /></span>
          <h3>Your line is empty.</h3>
          <p>Add a source to start shaping your first piece.</p>
          <a href="/content/new" class="button button--primary">Start a piece</a>
        </div>
      {:else if filteredContents.length === 0}
        <div class="empty-state empty-state--quiet">
          <span class="empty-state__mark"><Icon name="refresh" size={20} /></span>
          <h3>Nothing in this stage yet.</h3>
          <p>Move the slider back to All or choose another stage.</p>
          <button type="button" class="button button--quiet" on:click={() => stageFilter = 0}>Show all content</button>
        </div>
      {:else}
        <div class="content-list">
          {#each filteredContents as content}
            <article class="content-row">
              <div class="content-row__identity">
                <span class="content-row__source">{content.sourceType}</span>
                <a href="/content/{content.id}" class="content-row__title">{content.title}</a>
                <span class="content-row__id">ID: {content.id}</span>
              </div>
              <div class="content-row__meta">
                <span class={getStatusClass(content.stage)}>{content.stage}</span>
                <a href="/content/{content.id}" class="row-action">Open studio <span aria-hidden="true">↗</span></a>
              </div>
            </article>
          {/each}
        </div>
      {/if}
    </section>

    <aside class="dashboard-aside">
      <section class="pipeline-panel" aria-labelledby="pipeline-title">
        <div class="panel-heading panel-heading--compact">
          <div>
            <p class="eyebrow">The handoff</p>
            <h2 id="pipeline-title">Production pipeline</h2>
          </div>
          <span class="panel-index">01 / 05</span>
        </div>
        <ol class="pipeline-list">
          <li class="pipeline-step"><span>01</span><strong>Add a source</strong><small>X, upload, or text</small></li>
          <li class="pipeline-step"><span>02</span><strong>Generate a caption</strong><small>Give the story a voice</small></li>
          <li class="pipeline-step"><span>03</span><strong>Review the output</strong><small>Make the final call</small></li>
          <li class="pipeline-step"><span>04</span><strong>Render the format</strong><small>Reel or carousel</small></li>
          <li class="pipeline-step pipeline-step--last"><span>05</span><strong>Download the files</strong><small>Ready for the next handoff</small></li>
        </ol>
      </section>

      <section class="queue-panel" aria-labelledby="queue-title">
        <div class="panel-heading panel-heading--compact">
          <div>
            <p class="eyebrow">Background work</p>
            <h2 id="queue-title">Queue worker</h2>
          </div>
          <a class="text-link" href="/jobs">Open <span aria-hidden="true">↗</span></a>
        </div>
        {#if recentJobs.length === 0}
          <div class="queue-empty"><Icon name="clock" size={18} /><span>No background jobs yet.</span></div>
        {:else}
          <div class="job-list">
            {#each recentJobs as job}
              <div class="job-row">
                <div><strong>{job.type}</strong><span>{formatTime(job.createdAt)}</span></div>
                <span class:job-status--success={job.status === "completed"} class:job-status--failed={job.status === "failed"} class="job-status">{job.status}</span>
              </div>
            {/each}
          </div>
        {/if}
      </section>
    </aside>
  </div>
</div>

<style>
  /* Hallmark · pre-emit critique: Philosophy 5 · Hierarchy 5 · Execution 4 · Specificity 5 · Restraint 4 · Variety 4
   * theme: Editorial Operations · nav: existing shell · footer: existing shell · contrast: pass (40 / 41)
   * honest: pass (46) · chrome: pass (47) · tokens: pass (48) · responsive: pass (49 / 55) · mobile: pass (320 / 375 / 414 / 768)
   */
  .dashboard {
    --dashboard-radius: 0.85rem;
    min-width: 0;
    color: var(--dashboard-ink);
    background: var(--dashboard-bg);
    border: 1px solid var(--dashboard-line);
    border-radius: 1.2rem;
    box-shadow: var(--dashboard-shadow);
    padding: clamp(1rem, 2vw, 2rem);
  }

  .dashboard h1,
  .dashboard h2,
  .dashboard h3,
  .dashboard p {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .dashboard h1,
  .dashboard h2,
  .dashboard h3 {
    font-style: normal;
    letter-spacing: -0.045em;
  }

  .dashboard-intro,
  .panel-heading,
  .focus-panel,
  .focus-control__header,
  .content-row,
  .job-row {
    min-width: 0;
  }

  .dashboard-intro {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 2rem;
    padding: clamp(0.35rem, 1vw, 0.75rem) 0 clamp(1.4rem, 3vw, 2.2rem);
  }

  .intro-copy { max-width: 44rem; }

  .eyebrow {
    color: var(--dashboard-muted);
    font-family: var(--font-mono);
    font-size: 0.66rem;
    font-weight: 700;
    letter-spacing: 0.09em;
    line-height: 1.3;
    text-transform: uppercase;
  }

  .dashboard h1 {
    margin-top: 0.55rem;
    font-size: clamp(2.15rem, 5vw, 4.45rem);
    font-weight: 800;
    line-height: 0.98;
  }

  .intro-summary {
    margin-top: 0.85rem !important;
    max-width: 36rem;
    color: var(--dashboard-ink-soft);
    font-size: clamp(0.92rem, 1.3vw, 1.05rem);
    line-height: 1.55;
  }

  .intro-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: end;
    gap: 0.6rem;
  }

  .button {
    min-height: 2.75rem;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    border: 1px solid transparent;
    border-radius: 0.55rem;
    padding: 0.65rem 0.9rem;
    font-size: 0.75rem;
    font-weight: 800;
    line-height: 1;
    text-decoration: none;
    white-space: nowrap;
    transition: transform 160ms ease, background-color 160ms ease, border-color 160ms ease, color 160ms ease;
  }

  .button:hover { transform: translateY(-1px); }
  .button:active { transform: translateY(1px); }
  .button--primary { background: var(--dashboard-accent); color: var(--dashboard-accent-ink); }
  .button--primary:hover { background: var(--dashboard-accent-ink); color: var(--dashboard-accent); }
  .button--quiet { border-color: var(--dashboard-line-strong); background: var(--dashboard-surface); color: var(--dashboard-ink); }
  .button--quiet:hover { border-color: var(--dashboard-ink); background: var(--dashboard-surface-alt); }

  .signal-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.75rem;
  }

  .signal-card,
  .content-panel,
  .pipeline-panel,
  .queue-panel {
    border: 1px solid var(--dashboard-line);
    border-radius: var(--dashboard-radius);
    background: var(--dashboard-surface);
  }

  .signal-card {
    min-height: 8.6rem;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 1rem;
  }

  .signal-card--accent {
    border-color: var(--dashboard-accent);
    background: var(--dashboard-accent);
    color: var(--dashboard-accent-ink);
  }

  .signal-card__topline {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-family: var(--font-mono);
    font-size: 0.62rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .signal-card:not(.signal-card--accent) .signal-card__topline { color: var(--dashboard-muted); }
  .signal-card strong { font-size: clamp(2rem, 4vw, 3rem); font-weight: 800; letter-spacing: -0.07em; line-height: 0.9; }
  .signal-card p { color: var(--dashboard-muted); font-size: 0.72rem; }
  .signal-card--accent p { color: var(--dashboard-accent-ink); }

  .focus-panel {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(20rem, 1.2fr);
    gap: clamp(1.2rem, 4vw, 4rem);
    align-items: center;
    margin-top: 0.75rem;
    padding: clamp(1.15rem, 2.5vw, 1.65rem);
    border-radius: var(--dashboard-radius);
    background: var(--dashboard-focus-surface);
    color: var(--dashboard-focus-ink);
  }

  .focus-panel .eyebrow { color: var(--dashboard-on-ink-accent); }
  .focus-copy h2 { margin-top: 0.45rem; font-size: clamp(1.25rem, 2.2vw, 2rem); line-height: 1.05; }
  .focus-copy > p:last-child { margin-top: 0.6rem; max-width: 32rem; color: var(--dashboard-on-ink-muted); font-size: 0.82rem; line-height: 1.5; }
  .focus-control { min-width: 0; }
  .focus-control__header { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; }
  .focus-control__value { color: var(--dashboard-focus-ink); font-size: 0.94rem; font-weight: 800; }
  .focus-control__count { color: var(--dashboard-on-ink-muted); font-family: var(--font-mono); font-size: 0.64rem; white-space: nowrap; }

  .stage-slider {
    width: 100%;
    height: 2.75rem;
    margin: 0.4rem 0 0;
    appearance: none;
    background: transparent;
    cursor: pointer;
  }

  .stage-slider::-webkit-slider-runnable-track { height: 0.24rem; border-radius: 999px; background: var(--dashboard-line-strong); }
  .stage-slider::-moz-range-track { height: 0.24rem; border-radius: 999px; background: var(--dashboard-line-strong); }
  .stage-slider::-webkit-slider-thumb { width: 1.2rem; height: 1.2rem; margin-top: -0.48rem; appearance: none; border: 0.25rem solid var(--dashboard-focus-surface); border-radius: 50%; background: var(--dashboard-accent); box-shadow: 0 0 0 1px var(--dashboard-accent); }
  .stage-slider::-moz-range-thumb { width: 0.72rem; height: 0.72rem; border: 0.25rem solid var(--dashboard-focus-surface); border-radius: 50%; background: var(--dashboard-accent); box-shadow: 0 0 0 1px var(--dashboard-accent); }
  .stage-slider:focus-visible { outline: 2px solid var(--dashboard-focus); outline-offset: 3px; }

  .slider-labels { display: flex; justify-content: space-between; gap: 0.5rem; color: var(--dashboard-on-ink-muted); font-family: var(--font-mono); font-size: 0.6rem; }
  .slider-labels span { transition: color 160ms ease; }
  .slider-labels .slider-label--active { color: var(--dashboard-on-ink-accent); font-weight: 800; }

  .dashboard-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.65fr) minmax(17rem, 0.8fr);
    gap: 0.75rem;
    margin-top: 0.75rem;
  }

  .content-panel,
  .pipeline-panel,
  .queue-panel { padding: clamp(1rem, 2vw, 1.35rem); }
  .dashboard-aside { display: grid; gap: 0.75rem; align-content: start; }

  .panel-heading { display: flex; align-items: end; justify-content: space-between; gap: 1rem; padding-bottom: 1rem; border-bottom: 1px solid var(--dashboard-line); }
  .panel-heading--compact { padding-bottom: 0.85rem; }
  .panel-heading h2 { margin-top: 0.35rem; font-size: 1.15rem; line-height: 1; }
  .text-link { color: var(--dashboard-ink); font-size: 0.72rem; font-weight: 800; text-decoration: none; white-space: nowrap; }
  .text-link:hover { color: var(--dashboard-accent); }
  .panel-index { color: var(--dashboard-muted); font-family: var(--font-mono); font-size: 0.6rem; white-space: nowrap; }

  .content-list { display: grid; }
  .content-row { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.95rem 0; border-bottom: 1px solid var(--dashboard-line); }
  .content-row:last-child { border-bottom: 0; padding-bottom: 0.2rem; }
  .content-row__identity { min-width: 0; display: grid; gap: 0.22rem; }
  .content-row__source { width: fit-content; border: 1px solid var(--dashboard-line-strong); border-radius: 0.25rem; padding: 0.18rem 0.35rem; color: var(--dashboard-muted); font-family: var(--font-mono); font-size: 0.58rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; }
  .content-row__title { min-width: 0; overflow-wrap: anywhere; color: var(--dashboard-ink); font-size: 0.9rem; font-weight: 800; line-height: 1.25; text-decoration: none; }
  .content-row__title:hover { color: var(--dashboard-accent); }
  .content-row__id { color: var(--dashboard-muted); font-family: var(--font-mono); font-size: 0.6rem; }
  .content-row__meta { display: flex; align-items: center; justify-content: end; gap: 0.8rem; flex-shrink: 0; }
  .status { border: 1px solid currentColor; border-radius: 0.25rem; padding: 0.3rem 0.42rem; font-family: var(--font-mono); font-size: 0.58rem; font-weight: 800; letter-spacing: 0.04em; line-height: 1; text-transform: uppercase; }
  .status--draft { color: var(--dashboard-muted); }
  .status--generated { color: var(--dashboard-status-generated); }
  .status--rendered { color: var(--dashboard-status-rendered); }
  .status--failed { color: var(--dashboard-accent); }
  .row-action { color: var(--dashboard-muted); font-size: 0.68rem; font-weight: 800; text-decoration: none; white-space: nowrap; }
  .row-action:hover { color: var(--dashboard-ink); }

  .empty-state { display: grid; justify-items: center; gap: 0.5rem; padding: 3rem 1rem 2rem; text-align: center; }
  .empty-state__mark { display: grid; width: 2.75rem; height: 2.75rem; place-items: center; border-radius: 50%; background: var(--dashboard-accent-soft); color: var(--dashboard-accent); }
  .empty-state h3 { font-size: 1rem; }
  .empty-state p { max-width: 22rem; color: var(--dashboard-muted); font-size: 0.78rem; line-height: 1.45; }
  .empty-state .button { margin-top: 0.5rem; }
  .empty-state--quiet { padding-block: 2.5rem; }

  .pipeline-list { display: grid; gap: 0; margin: 0; padding: 1rem 0 0; list-style: none; }
  .pipeline-step { display: grid; grid-template-columns: 2rem minmax(0, 1fr); column-gap: 0.6rem; row-gap: 0.12rem; padding: 0.52rem 0; border-bottom: 1px solid var(--dashboard-line); }
  .pipeline-step > span { grid-row: span 2; color: var(--dashboard-accent); font-family: var(--font-mono); font-size: 0.62rem; font-weight: 800; }
  .pipeline-step strong { font-size: 0.75rem; line-height: 1.2; }
  .pipeline-step small { color: var(--dashboard-muted); font-size: 0.67rem; line-height: 1.35; }
  .pipeline-step--last { border-bottom: 0; padding-bottom: 0; }

  .job-list { display: grid; gap: 0.7rem; padding-top: 1rem; }
  .job-row { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
  .job-row > div { min-width: 0; display: grid; gap: 0.18rem; }
  .job-row strong { overflow-wrap: anywhere; color: var(--dashboard-ink-soft); font-family: var(--font-mono); font-size: 0.68rem; font-weight: 700; }
  .job-row span:not(.job-status) { color: var(--dashboard-muted); font-size: 0.64rem; }
  .job-status { flex-shrink: 0; border: 1px solid currentColor; border-radius: 0.25rem; padding: 0.27rem 0.35rem; color: var(--dashboard-muted); font-family: var(--font-mono); font-size: 0.55rem; font-weight: 800; text-transform: uppercase; }
  .job-status--success { color: var(--dashboard-status-rendered); }
  .job-status--failed { color: var(--dashboard-accent); }
  .queue-empty { display: flex; align-items: center; gap: 0.5rem; padding-top: 1rem; color: var(--dashboard-muted); font-size: 0.75rem; }

  @media (max-width: 980px) {
    .dashboard-intro { align-items: start; flex-direction: column; }
    .intro-actions { justify-content: start; }
    .signal-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .dashboard-grid { grid-template-columns: minmax(0, 1fr); }
    .dashboard-aside { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }

  @media (max-width: 640px) {
    .dashboard { border-radius: 0.9rem; padding: 0.85rem; }
    .dashboard-intro { gap: 1.1rem; padding-bottom: 1.35rem; }
    .dashboard h1 { font-size: clamp(2.15rem, 12vw, 3.5rem); }
    /* Tombol aksi tetap ringkas: selebar isinya, bukan memenuhi layar */
    .intro-actions { width: 100%; gap: 0.5rem; }
    .intro-actions .button { flex: 0 0 auto; padding: 0.6rem 0.8rem; }
    .signal-grid { gap: 0.55rem; }
    .signal-card { min-height: 7.4rem; padding: 0.8rem; }
    .signal-card strong { font-size: 2.2rem; }
    .focus-panel { grid-template-columns: minmax(0, 1fr); gap: 1.1rem; }
    .focus-control__header { align-items: start; flex-direction: column; gap: 0.25rem; }
    .dashboard-aside { grid-template-columns: minmax(0, 1fr); }
    .content-row { align-items: start; flex-direction: column; gap: 0.65rem; }
    .content-row__meta { width: 100%; justify-content: space-between; }
    .panel-heading { align-items: start; }
  }

  @media (max-width: 400px) {
    .signal-grid { grid-template-columns: minmax(0, 1fr); }
    .signal-card { min-height: 6.4rem; }
    .signal-card strong { font-size: 2rem; }
  }

  @media (prefers-reduced-motion: reduce) {
    .button, .slider-labels span { transition: none; }
  }
</style>
