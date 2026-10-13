<script lang="ts">
  /**
   * Easy review while the worker prepares a new content: three plain steps (take the source,
   * write the caption, prepare the design), human status text, and a plain-language error with
   * a retry. Derived only from what the page already polls (content status, assets, captions).
   */
  import Icon from "./Icon.svelte";
  import { easyProgress } from "$lib/easy-progress";

  export let content: { sourceType?: string | null; contentStatus?: string | null };
  export let assets: Array<{ role?: string | null }> = [];
  export let captions: unknown[] = [];
  /** Technical message of the last failure (audit log), shown under "Detail teknis". */
  export let failureDetail = "";
  export let retrying = false;
  export let onRetry: () => Promise<void> | void = () => {};

  $: progress = easyProgress(content, assets, captions);
</script>

<section class="easy-progress card" aria-labelledby="easy-progress-title" data-state={progress.failed ? "failed" : "working"}>
  <div class="card-body">
    {#if progress.failed}
      <div class="easy-progress__icon is-failed" aria-hidden="true"><Icon name="alert-triangle" size={22} /></div>
      <h2 id="easy-progress-title" class="easy-progress__title">{progress.title}</h2>
      <p class="easy-progress__text" role="alert">{progress.message}</p>
      <div class="easy-progress__actions">
        <button type="button" class="btn btn-primary" on:click={() => onRetry()} disabled={retrying} aria-busy={retrying}>
          {#if retrying}<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>Menjadwalkan…{:else}<Icon name="refresh" size={16} class="me-1" />Coba lagi{/if}
        </button>
        <a class="btn btn-outline-secondary" href="/content/new">Pakai sumber lain</a>
      </div>
      {#if failureDetail}
        <details class="easy-progress__detail"><summary>Detail teknis</summary><p>{failureDetail}</p></details>
      {/if}
    {:else}
      <div class="easy-progress__icon" aria-hidden="true"><span class="spinner-border"></span></div>
      <h2 id="easy-progress-title" class="easy-progress__title">Menyiapkan konten…</h2>
      <p class="easy-progress__text" role="status" aria-live="polite">{progress.message}</p>
      <div class="progress progress-sm easy-progress__bar" aria-hidden="true"><div class="progress-bar progress-bar-indeterminate"></div></div>
    {/if}
    <ol class="easy-progress__steps" aria-label="Langkah persiapan">
      {#each progress.steps as step (step.id)}
        <li data-state={step.state} aria-current={step.state === "active" ? "step" : undefined}>
          <span class="easy-progress__dot" aria-hidden="true">
            {#if step.state === "done"}<Icon name="check" size={13} />{:else if step.state === "failed"}<Icon name="close" size={13} />{/if}
          </span>
          <span>{step.label}</span>
          <span class="visually-hidden">{step.state === "done" ? "selesai" : step.state === "active" ? "sedang berjalan" : step.state === "failed" ? "gagal" : "menunggu"}</span>
        </li>
      {/each}
    </ol>
    {#if !progress.failed}<p class="easy-progress__hint">Biasanya 1–2 menit. Editor muncul sendiri di halaman ini saat selesai, jadi halaman ini boleh ditinggal.</p>{/if}
  </div>
</section>

<style>
  .easy-progress { max-width: 36rem; width: 100%; margin: 1rem auto; text-align: center; }
  .easy-progress .card-body { display: grid; justify-items: center; gap: .75rem; padding: 2rem 1.5rem; }
  .easy-progress__icon { display: grid; width: 3rem; height: 3rem; place-items: center; border-radius: 999px; background: var(--tblr-bg-surface-secondary); color: var(--tblr-body-color); }
  .easy-progress__icon .spinner-border { width: 1.5rem; height: 1.5rem; border-width: .2em; }
  .easy-progress__icon.is-failed { color: var(--tblr-danger); }
  .easy-progress__title { margin: 0; font-size: 1.125rem; font-weight: 700; }
  .easy-progress__text { max-width: 28rem; margin: 0; color: var(--tblr-body-color); font-size: .9375rem; }
  .easy-progress__bar { width: min(18rem, 100%); }
  .easy-progress__actions { display: flex; flex-wrap: wrap; justify-content: center; gap: .5rem; }
  .easy-progress__actions .btn { min-height: 2.75rem; }
  .easy-progress__detail { max-width: 28rem; color: var(--tblr-secondary-color); font-size: .75rem; text-align: left; }
  .easy-progress__detail summary { min-height: 2.75rem; display: flex; align-items: center; justify-content: center; cursor: pointer; }
  .easy-progress__detail p { margin: 0; overflow-wrap: anywhere; font-family: var(--tblr-font-monospace); }
  .easy-progress__steps { display: grid; gap: .5rem; width: min(20rem, 100%); margin: .5rem 0 0; padding: 0; list-style: none; text-align: left; }
  .easy-progress__steps li { display: flex; align-items: center; gap: .6rem; color: var(--tblr-secondary-color); font-size: .875rem; font-weight: 600; }
  .easy-progress__steps li[data-state="active"], .easy-progress__steps li[data-state="done"] { color: var(--tblr-body-color); }
  .easy-progress__steps li[data-state="failed"] { color: var(--tblr-danger); }
  .easy-progress__dot { display: inline-grid; width: 1.35rem; height: 1.35rem; flex-shrink: 0; place-items: center; border: 1.5px solid var(--tblr-border-color-active); border-radius: 999px; }
  li[data-state="done"] .easy-progress__dot { border-color: var(--tblr-body-color); background: var(--tblr-body-color); color: var(--tblr-bg-surface); }
  li[data-state="active"] .easy-progress__dot { border-color: var(--tblr-body-color); box-shadow: inset 0 0 0 3px var(--tblr-bg-surface), inset 0 0 0 10px var(--tblr-body-color); }
  li[data-state="failed"] .easy-progress__dot { border-color: var(--tblr-danger); background: var(--tblr-danger); color: #fff; }
  .easy-progress__hint { margin: 0; color: var(--tblr-secondary-color); font-size: .75rem; }
</style>
