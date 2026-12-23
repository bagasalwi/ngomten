<script lang="ts">
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import FoldCard from "$lib/components/FoldCard.svelte";
  import Icon from "$lib/components/Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Switch } from "$lib/components/ui/switch/index.js";

  /** Pengaturan (App Admin): email from the server (status + test) and the two-step rule for App Admins. */
  let { mail, security }: {
    mail: { enabled: true; host: string; port: number; secure: boolean; from: string } | { enabled: false };
    security: { requireTwoFactorForAdmins: boolean };
  } = $props();

  let required = $state(untrack(() => security.requireTwoFactorForAdmins));
  let saving = $state(false);
  let testing = $state(false);

  async function setRequired(next: boolean) {
    const before = required;
    required = next;
    saving = true;
    try {
      const response = await fetch("/api/settings/security", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requireTwoFactorForAdmins: next }) });
      if (!response.ok) throw new Error();
      toast.success(next ? "Verifikasi dua langkah wajib untuk App Admin." : "Verifikasi dua langkah tidak lagi wajib.");
    } catch {
      required = before;
      toast.error("Pengaturan gagal disimpan. Coba lagi.");
    } finally {
      saving = false;
    }
  }

  async function sendTest() {
    testing = true;
    try {
      const response = await fetch("/api/settings/mail-test", { method: "POST" });
      const result = await response.json().catch(() => ({}));
      if (result.ok) toast.success(`Email uji terkirim ke ${result.to}.`);
      else toast.error(result.error || "Email uji gagal dikirim.");
    } finally {
      testing = false;
    }
  }
</script>

<FoldCard flush title="Akun & keamanan" titleId="security-title" status={mail.enabled ? { tone: "success", label: "Email aktif" } : { label: "Email belum diatur" }}
  description="Email untuk Lupa password, undangan anggota, dan pemberitahuan masuk dari perangkat baru.">
  <div class="divide-y">
    <div class="grid gap-2 px-(--card-spacing) py-4" data-testid="security-mail">
      {#if mail.enabled}
        <p class="text-sm">Dikirim dari <span class="font-medium">{mail.from}</span> lewat <span class="font-mono text-xs">{mail.host}:{mail.port}</span>{mail.secure ? " (TLS)" : ""}.</p>
        <div><Button variant="outline" size="sm" onclick={sendTest} disabled={testing} aria-busy={testing}>{#if testing}<Icon name="loader" class="animate-spin" />{:else}<Icon name="mail" />{/if}Kirim email uji ke saya</Button></div>
      {:else}
        <p class="text-muted-foreground text-sm">Isi <span class="font-mono text-xs">SMTP_HOST</span>, <span class="font-mono text-xs">SMTP_USER</span>, <span class="font-mono text-xs">SMTP_PASSWORD</span> dan <span class="font-mono text-xs">MAIL_FROM</span> di <span class="font-mono text-xs">.env</span> server, lalu jalankan ulang aplikasi. Tanpa email, admin membagikan password sementara seperti sekarang.</p>
      {/if}
    </div>
    <div class="flex items-start justify-between gap-4 px-(--card-spacing) py-4">
      <div class="grid gap-1">
        <Label for="require-two-factor" class="leading-snug">Wajibkan verifikasi dua langkah untuk App Admin</Label>
        <p class="text-muted-foreground text-xs">App Admin yang belum mengaktifkannya diminta menyiapkannya sebelum bisa membuka halaman lain.</p>
      </div>
      <Switch id="require-two-factor" checked={required} disabled={saving} onCheckedChange={setRequired} data-testid="require-two-factor" />
    </div>
  </div>
</FoldCard>
