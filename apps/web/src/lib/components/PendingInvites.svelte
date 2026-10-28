<script lang="ts">
  import { toast } from "svelte-sonner";
  import Icon from "$lib/components/Icon.svelte";
  import { Button } from "$lib/components/ui/button/index.js";

  /** Workspace invites waiting for the signed-in account (dashboard, the no-workspace page). */
  type Invite = { workspaceId: string; workspaceName: string; role: "admin" | "creator"; invitedBy: string | null; invitedAt: string | Date };
  let { invites: initial }: { invites: Invite[] } = $props();

  let answered = $state<string[]>([]);
  let busy = $state("");
  const open = $derived(initial.filter((invite) => !answered.includes(invite.workspaceId)));

  async function answer(invite: Invite, accept: boolean) {
    busy = invite.workspaceId;
    try {
      const response = await fetch(`/api/invites/${encodeURIComponent(invite.workspaceId)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ accept }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Undangan gagal dijawab. Coba lagi.");
      answered = [...answered, invite.workspaceId];
      if (!accept) { toast.success(`Undangan ${invite.workspaceName} ditolak.`); return; }
      // Open the workspace just joined; the page reloads so the switcher lists it.
      await fetch("/api/workspaces/active", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspaceId: invite.workspaceId }) }).catch(() => null);
      toast.success(`Anda sekarang anggota ${invite.workspaceName}.`);
      window.location.assign("/dashboard");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Undangan gagal dijawab. Coba lagi.");
    } finally {
      busy = "";
    }
  }
</script>

{#if open.length}
  <section class="grid gap-2" aria-label="Undangan workspace">
    {#each open as invite (invite.workspaceId)}
      <div class="bg-card flex flex-wrap items-center gap-3 rounded-xl border p-4">
        <span class="bg-muted text-muted-foreground grid size-9 shrink-0 place-items-center rounded-lg"><Icon name="workspace" size={18} /></span>
        <span class="grid min-w-0 flex-1 basis-56 gap-0.5 text-start">
          <span class="font-medium">Undangan ke {invite.workspaceName}</span>
          <span class="text-muted-foreground text-sm">
            {invite.invitedBy ? `${invite.invitedBy} mengajak Anda` : "Anda diajak"} bergabung sebagai {invite.role === "admin" ? "Admin" : "Creator"}. Anda baru masuk setelah menerimanya.
          </span>
        </span>
        <span class="flex shrink-0 gap-2">
          <Button variant="ghost" size="sm" disabled={busy === invite.workspaceId} onclick={() => answer(invite, false)}>Tolak</Button>
          <Button size="sm" disabled={busy === invite.workspaceId} onclick={() => answer(invite, true)}><Icon name="check" />Terima</Button>
        </span>
      </div>
    {/each}
  </section>
{/if}
