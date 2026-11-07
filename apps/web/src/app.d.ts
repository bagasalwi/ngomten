// See https://svelte.dev/docs/kit/types#app.d.ts
import type { AuthUser } from "$lib/server/auth";
import type { Membership, WorkspaceInfo } from "$lib/server/workspace";
import type { WorkspaceRole } from "@mokusocial/database";

declare global {
  /** The Bun runtime's password hashing (the app runs on Bun; only this part is used). */
  const Bun: {
    password: {
      hash(password: string, options?: { algorithm?: "argon2id" | "argon2i" | "argon2d" | "bcrypt" }): Promise<string>;
      verify(password: string, hash: string): Promise<boolean>;
    };
  };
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
      /** Set when the request came with an API token (Authorization: Bearer); user is its owner. */
      apiToken?: { id: string; name: string; scopes: string[] } | null;
    }
  }
}

export {};
