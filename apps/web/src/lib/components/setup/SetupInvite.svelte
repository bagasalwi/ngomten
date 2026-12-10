<script lang="ts">
  /**
   * "Undang tim" on the Siapkan workspace done card: add members by email, like Anggota. An
   * existing account is invited (it joins once its owner accepts); a new address gets an account
   * with a one-time password, shown here once to pass on.
   */
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";

  type Added = { email: string; name: string; note: string; password?: string };
  let email = $state("");
  let role = $state<"creator" | "admin">("creator");
  let busy = $state(false);
  let error = $state("");
  let added = $state<Added[]>([]);

  async function invite(event: SubmitEvent) {
    event.preventDefault();
    if (!email.trim()) return;
    busy = true;
    error = "";
    try {
      const response = await fetch("/api/members", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), role }) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) { error = result.error || "Anggota gagal ditambahkan."; return; }
      const label = role === "admin" ? "Admin" : "Creator";
      added = [...added, {
        email: email.trim().toLowerCase(), name: result.name || email.trim(), password: result.temporaryPassword,
        note: result.invited ? `Diundang sebagai ${label}; bergabung setelah menerima.`
          : result.created && result.emailed ? `Akun baru, ${label}. Link untuk membuat password dikirim ke emailnya.`
          : result.created ? `Akun baru, ${label}.${result.emailError ? " Email gagal terkirim: bagikan password sementara ini." : ""}` : `Ditambahkan sebagai ${label}.`,
      }];
      email = "";
    } catch {
      error = "Anggota gagal ditambahkan. Periksa koneksi lalu coba lagi.";
    } finally {
      busy = false;
    }
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); toast.success("Password disalin."); } catch { toast.error("Tidak bisa menyalin. Salin manual."); }
  }
</script>

<section class="grid gap-3" aria-labelledby="setup-invite-title" data-testid="setup-invite">
  <div class="grid gap-0.5">
    <h2 id="setup-invite-title" class="flex items-center gap-2 text-sm font-medium"><Icon name="users" size={15} />Undang tim</h2>
    <p class="text-muted-foreground text-xs">Creator membuat konten; Admin juga mengatur brand, template, dan anggota.</p>
  </div>
  <form class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-end" onsubmit={invite}>
    <div class="grid gap-1.5">
      <Label for="setup-invite-email" class="text-xs">Email</Label>
      <Input id="setup-invite-email" type="email" bind:value={email} placeholder="nama@media.com" autocomplete="off" required />
    </div>
    <div class="grid gap-1.5">
      <Label for="setup-invite-role" class="text-xs">Peran</Label>
      <NativeSelect.Root id="setup-invite-role" class="w-full" bind:value={role}>
        <NativeSelect.Option value="creator">Creator</NativeSelect.Option>
        <NativeSelect.Option value="admin">Admin</NativeSelect.Option>
      </NativeSelect.Root>
    </div>
    <Button type="submit" variant="outline" disabled={busy || !email.trim()}><Icon name="plus" size={15} />{busy ? "Mengundang…" : "Undang"}</Button>
  </form>
  {#if error}<p class="text-destructive text-sm" role="alert">{error}</p>{/if}
  {#if added.length}
    <ul class="divide-y rounded-lg border text-sm" aria-live="polite">
      {#each added as person (person.email)}
        <li class="grid gap-1.5 px-3 py-2">
          <span class="flex flex-wrap items-baseline gap-x-2"><span class="font-medium">{person.name}</span><span class="text-muted-foreground text-xs">{person.note}</span></span>
          {#if person.password}
            <span class="flex flex-wrap items-center gap-2">
              <code class="bg-muted rounded px-2 py-1 font-mono text-xs">{person.password}</code>
              <Button variant="ghost" size="sm" onclick={() => copy(person.password ?? "")}><Icon name="copy" size={14} />Salin</Button>
              <span class="text-muted-foreground text-xs">Password sementara, hanya tampil sekali. Kirim ke {person.email}.</span>
            </span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>
