// See https://svelte.dev/docs/kit/types#app.d.ts
import type { AuthUser } from "$lib/server/auth";
import type { Membership, WorkspaceInfo } from "$lib/server/workspace";
import type { WorkspaceRole } from "@mokusocial/database";

declare global {
  namespace App {
    interface Error {
      message: string;
      /** Machine-readable code for API callers, e.g. "Forbidden", "NotFound", "NoWorkspace". */
      error?: string;
    }
    interface Locals {
      user: AuthUser | null;
      /** Active workspace (cookie mokusocial_workspace, else the user's first). */
      workspace: WorkspaceInfo | null;
      /** The user's effective role in the active workspace. */
      membership: Membership | null;
      /** Workspaces the user may switch to. */
      workspaces: Array<WorkspaceInfo & { role: WorkspaceRole }>;
    }
  }
}

export {};
