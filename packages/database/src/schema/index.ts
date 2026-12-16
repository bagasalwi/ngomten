import {
  mysqlTable,
  varchar,
  text,
  mediumtext,
  timestamp,
  int,
  boolean,
  json,
  float,
  bigint,
  index,
  uniqueIndex,
  primaryKey,
  type AnyMySqlColumn,
} from "drizzle-orm/mysql-core";

// 1. users
export const users = mysqlTable("users", {
  id: varchar("id", { length: 128 }).primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  username: varchar("username", { length: 128 }).unique(),
  passwordHash: varchar("password_hash", { length: 255 }),
  name: varchar("name", { length: 255 }).notNull(),
  role: varchar("role", { length: 64 }).default("editor").notNull(),
  /** The workspace whose admin created this account (0036); only its admins may reset the password. */
  createdInWorkspaceId: varchar("created_in_workspace_id", { length: 128 }),
  sessionVersion: int("session_version").default(1).notNull(),
  /** 0050: the password is a temporary one an admin handed out; the owner must choose their own first. */
  mustChangePassword: boolean("must_change_password").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 1a. Akun & keamanan (0050).
/** One-time links sent by email: "reset" (Lupa password, 30 minutes) and "invite" (Buat password, 7 days). sha256 only. */
export const authTokens = mysqlTable("auth_tokens", {
  id: varchar("id", { length: 128 }).primaryKey(),
  userId: varchar("user_id", { length: 128 }).references((): AnyMySqlColumn => users.id, { onDelete: "cascade" }).notNull(),
  purpose: varchar("purpose", { length: 16 }).$type<"reset" | "invite">().notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  usedAt: timestamp("used_at"),
  createdBy: varchar("created_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("auth_tokens_hash_idx").on(table.tokenHash),
  index("auth_tokens_user_idx").on(table.userId, table.purpose),
]);

/** Two-step verification with an authenticator app (TOTP). secret is encrypted; recovery codes are sha256 hashes. */
export const userTwoFactor = mysqlTable("user_two_factor", {
  userId: varchar("user_id", { length: 128 }).primaryKey().references((): AnyMySqlColumn => users.id, { onDelete: "cascade" }),
  secret: text("secret").notNull(),
  /** null: set up started, not confirmed with a code yet. */
  enabledAt: timestamp("enabled_at"),
  recoveryCodes: json("recovery_codes").$type<string[]>().notNull(),
  /** The last accepted 30-second step: the same code never works twice. */
  lastStep: bigint("last_step", { mode: "number" }).default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/** Every sign-in: shown on the account page; a device seen for the first time sends a notice. */
export const loginEvents = mysqlTable("login_events", {
  id: varchar("id", { length: 128 }).primaryKey(),
  userId: varchar("user_id", { length: 128 }).references((): AnyMySqlColumn => users.id, { onDelete: "cascade" }).notNull(),
  /** "password", "two_factor" (code from the app) or "recovery" (a recovery code). */
  method: varchar("method", { length: 16 }).notNull(),
  ip: varchar("ip", { length: 64 }),
  userAgent: varchar("user_agent", { length: 255 }),
  /** sha256 of the device cookie (ngomten_device). */
  deviceHash: varchar("device_hash", { length: 64 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("login_events_user_idx").on(table.userId, table.createdAt),
  index("login_events_device_idx").on(table.userId, table.deviceHash),
]);

// 1b. workspaces — one per media. The App Admin (users.role "admin")
// can enter every workspace; other users only the ones they are members of.
export const workspaces = mysqlTable("workspaces", {
  id: varchar("id", { length: 128 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 128 }).notNull().unique(),
  /** Brand identity (WorkspaceBrand in @ngomten/template-engine without `name`); null = empty brand. */
  brand: json("brand").$type<Record<string, any>>(),
  /** Public link-in-bio page (/b/<slug>): { enabled, description, links, showPosts }. */
  linkBio: json("link_bio").$type<Record<string, any>>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 1c. workspace_members — role "admin" (workspace settings) or "creator" (content only).
export const workspaceMembers = mysqlTable("workspace_members", {
  workspaceId: varchar("workspace_id", { length: 128 }).references((): AnyMySqlColumn => workspaces.id, { onDelete: "cascade" }).notNull(),
  userId: varchar("user_id", { length: 128 }).references((): AnyMySqlColumn => users.id, { onDelete: "cascade" }).notNull(),
  role: varchar("role", { length: 32 }).default("creator").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.workspaceId, table.userId] }),
  index("workspace_members_user_idx").on(table.userId),
]);

// 1d. workspace_invites (0036) — an existing account a workspace admin added: it joins only once
// its owner accepts (then the row becomes a workspace_members row) or is gone when declined.
export const workspaceInvites = mysqlTable("workspace_invites", {
  workspaceId: varchar("workspace_id", { length: 128 }).references((): AnyMySqlColumn => workspaces.id, { onDelete: "cascade" }).notNull(),
  userId: varchar("user_id", { length: 128 }).references((): AnyMySqlColumn => users.id, { onDelete: "cascade" }).notNull(),
  role: varchar("role", { length: 32 }).default("creator").notNull(),
  invitedBy: varchar("invited_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.workspaceId, table.userId] }),
  index("workspace_invites_user_idx").on(table.userId),
]);

// 2. contents — one row per canonical source, per workspace
export const contents = mysqlTable("contents", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 }).references((): AnyMySqlColumn => workspaces.id).notNull(),
  sourceKey: varchar("source_key", { length: 320 }).notNull(),
  /** Null until the AI or a person names it (0045): the UI shows a placeholder, never stored. */
  title: varchar("title", { length: 512 }),
  /** Renamed by a person (Ganti nama, 0045); otherwise the title follows the first output's headline. */
  titleLocked: boolean("title_locked").default(false).notNull(),
  sourceType: varchar("source_type", { length: 64 }).notNull(),
  sourceUrl: text("source_url"),
  sourceExternalId: varchar("source_external_id", { length: 255 }),
  sourceText: text("source_text"),
  context: text("context"),
  contentStatus: varchar("content_status", { length: 64 }).default("draft").notNull(),
  /** "Tandai final" (0045): headline, category, source and caption declared final, by whom. */
  curatedAt: timestamp("curated_at"),
  curatedBy: varchar("curated_by", { length: 128 }),
  /** Tempat sampah (0045): soft-deleted, purged after 30 days. */
  deletedAt: timestamp("deleted_at"),
  deletedBy: varchar("deleted_by", { length: 128 }),
  /** Hapus file (0051): the files were removed from storage, the record kept for Buat ulang. */
  mediaPurgedAt: timestamp("media_purged_at"),
  mediaPurgedBy: varchar("media_purged_by", { length: 128 }),
  /** { outputs: ids rendered at the time, lost: source asset ids that cannot be fetched again }. */
  mediaPurge: json("media_purge"),
  createdBy: varchar("created_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  index("contents_created_idx").on(table.createdAt, table.id),
  uniqueIndex("contents_workspace_source_key_unique").on(table.workspaceId, table.sourceKey),
  index("contents_workspace_created_idx").on(table.workspaceId, table.createdAt, table.id),
  index("contents_workspace_deleted_idx").on(table.workspaceId, table.deletedAt),
  index("contents_workspace_purged_idx").on(table.workspaceId, table.mediaPurgedAt),
]);

// 3. templates (must be declared before content_outputs if referenced)
export const templates = mysqlTable("templates", {
  id: varchar("id", { length: 128 }).primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 255 }).notNull().unique(),
  type: varchar("type", { length: 64 }).notNull(), // 'carousel' | 'video'
  version: int("version").default(1).notNull(),
  renderer: varchar("renderer", { length: 64 }).notNull(), // 'html' | 'remotion'
  defaultConfig: json("default_config").$type<Record<string, any>>().notNull(),
  schema: json("schema").$type<Record<string, any>>().notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 3b. workspace_templates — the templates a workspace took from the bank (the global `templates`
// catalogue, managed by the App Admin): its defaults, order, own display name and on/off switch.
// A template is usable in a workspace when it is active in the bank AND has a row here with
// is_enabled = true. Code defaults (resolveTemplateConfig) still apply under default_config.
export const workspaceTemplates = mysqlTable("workspace_templates", {
  workspaceId: varchar("workspace_id", { length: 128 }).references(() => workspaces.id, { onDelete: "cascade" }).notNull(),
  templateId: varchar("template_id", { length: 128 }).references(() => templates.id, { onDelete: "cascade" }).notNull(),
  defaultConfig: json("default_config").$type<Record<string, any>>().notNull(),
  isEnabled: boolean("is_enabled").default(true).notNull(),
  sort: int("sort").default(0).notNull(),
  /** Name this workspace shows for the template; null = the bank name (templates.name). */
  displayName: varchar("display_name", { length: 255 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  primaryKey({ columns: [table.workspaceId, table.templateId] }),
  index("workspace_templates_template_idx").on(table.templateId),
]);

// 4. content_outputs
export const contentOutputs = mysqlTable("content_outputs", {
  id: varchar("id", { length: 128 }).primaryKey(),
  contentId: varchar("content_id", { length: 128 })
    .references(() => contents.id, { onDelete: "cascade" })
    .notNull(),
  type: varchar("type", { length: 64 }).notNull(), // 'video' | 'carousel'
  name: varchar("name", { length: 255 }).notNull(),
  status: varchar("status", { length: 64 }).default("draft").notNull(),
  templateId: varchar("template_id", { length: 128 }).references(() => templates.id),
  templateVersion: int("template_version"),
  config: json("config").$type<Record<string, any>>().notNull(),
  activeRenderId: varchar("active_render_id", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [index("outputs_content_status_idx").on(table.contentId, table.status)]);

// 5. media_assets
export const mediaAssets = mysqlTable("media_assets", {
  id: varchar("id", { length: 128 }).primaryKey(),
  contentId: varchar("content_id", { length: 128 })
    .references(() => contents.id, { onDelete: "cascade" })
    .notNull(),
  outputId: varchar("output_id", { length: 128 }),
  renderId: varchar("render_id", { length: 128 }),
  position: int("position"),
  role: varchar("role", { length: 64 }).notNull(),
  type: varchar("type", { length: 64 }).notNull(),
  mimeType: varchar("mime_type", { length: 128 }).notNull(),
  storageKey: text("storage_key").notNull(),
  originalFilename: varchar("original_filename", { length: 255 }),
  width: int("width"),
  height: int("height"),
  duration: float("duration"),
  /** The file's size, filled by the asset inventory scan (0047); null until the first scan. */
  sizeBytes: bigint("size_bytes", { mode: "number" }),
  metadata: json("metadata").$type<Record<string, any>>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("assets_created_idx").on(table.createdAt, table.id),
  index("assets_role_created_idx").on(table.role, table.createdAt, table.id),
  index("assets_render_position_idx").on(table.renderId, table.position),
  // One file per place in a render (migration 0005 added it in production).
  uniqueIndex("media_assets_render_artifact_unique").on(table.renderId, table.position),
]);

/**
 * Pustaka (0047): files a workspace keeps for reuse (logos, stickers, b-roll), not tied to a
 * content. A design never reads these directly: picking one copies it into the content's images.
 */
export const workspaceAssets = mysqlTable("workspace_assets", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 })
    .references(() => workspaces.id, { onDelete: "cascade" })
    .notNull(),
  type: varchar("type", { length: 64 }).notNull(), // 'image' | 'video'
  mimeType: varchar("mime_type", { length: 128 }).notNull(),
  storageKey: text("storage_key").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  /** Koleksi: one free-text group per file; null is "Tanpa koleksi". */
  folder: varchar("folder", { length: 120 }),
  width: int("width"),
  height: int("height"),
  duration: float("duration"),
  sizeBytes: bigint("size_bytes", { mode: "number" }).default(0).notNull(),
  fileDigest: varchar("file_digest", { length: 64 }).notNull(),
  createdBy: varchar("created_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  index("workspace_assets_workspace_idx").on(table.workspaceId, table.createdAt),
  uniqueIndex("workspace_assets_digest_idx").on(table.workspaceId, table.fileDigest),
]);

/**
 * Font sendiri (0048): a font file a workspace uploaded. `id` is the font id designs store
 * ("wsf-<workspace>-<digest16>-<ext>", template-engine custom-fonts.ts), so a document finds the
 * file without a lookup; this table is the list people pick from and its names.
 */
export const workspaceFonts = mysqlTable("workspace_fonts", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 })
    .references(() => workspaces.id, { onDelete: "cascade" })
    .notNull(),
  name: varchar("name", { length: 80 }).notNull(),
  storageKey: text("storage_key").notNull(),
  format: varchar("format", { length: 8 }).notNull(), // 'woff2' | 'woff' | 'ttf' | 'otf'
  sizeBytes: int("size_bytes").default(0).notNull(),
  createdBy: varchar("created_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [index("workspace_fonts_workspace_idx").on(table.workspaceId, table.name)]);

/**
 * Tempat sampah aset (0047): a deleted file's row moves here and its file stays in storage for
 * TRASH_DAYS, so Pulihkan puts back the very same asset (same id, same file). `payload` is the
 * row as it was; `kind` says which table it came from.
 */
export const assetTrash = mysqlTable("asset_trash", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 })
    .references(() => workspaces.id, { onDelete: "cascade" })
    .notNull(),
  kind: varchar("kind", { length: 16 }).notNull(), // 'content' | 'library'
  contentId: varchar("content_id", { length: 128 }),
  name: varchar("name", { length: 255 }).notNull(),
  type: varchar("type", { length: 64 }).notNull(),
  storageKey: text("storage_key").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).default(0).notNull(),
  payload: json("payload").$type<Record<string, any>>().notNull(),
  deletedBy: varchar("deleted_by", { length: 128 }),
  deletedAt: timestamp("deleted_at").defaultNow().notNull(),
}, (table) => [index("asset_trash_workspace_idx").on(table.workspaceId, table.deletedAt)]);

// 6. carousel_slides
export const carouselSlides = mysqlTable("carousel_slides", {
  id: varchar("id", { length: 128 }).primaryKey(),
  outputId: varchar("output_id", { length: 128 })
    .references(() => contentOutputs.id, { onDelete: "cascade" })
    .notNull(),
  position: int("position").notNull(),
  templateSlideType: varchar("template_slide_type", { length: 64 }).notNull(),
  content: json("content").$type<Record<string, any>>().notNull(),
  styleOverrides: json("style_overrides").$type<Record<string, any>>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [index("slides_output_position_idx").on(table.outputId, table.position)]);

// 7. renders
export const renders = mysqlTable("renders", {
  id: varchar("id", { length: 128 }).primaryKey(),
  outputId: varchar("output_id", { length: 128 })
    .references(() => contentOutputs.id, { onDelete: "cascade" })
    .notNull(),
  type: varchar("type", { length: 64 }).notNull(),
  templateId: varchar("template_id", { length: 128 }),
  templateVersion: int("template_version"),
  input: json("input").$type<Record<string, any>>().notNull(),
  status: varchar("status", { length: 64 }).default("pending").notNull(),
  executor: varchar("executor", { length: 32 }).default("client").notNull(),
  inputRevision: varchar("input_revision", { length: 128 }),
  ownerId: varchar("owner_id", { length: 128 }),
  leaseExpiresAt: timestamp("lease_expires_at"),
  progress: int("progress").default(0).notNull(),
  terminalReason: varchar("terminal_reason", { length: 128 }),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("renders_output_status_idx").on(table.outputId, table.status, table.createdAt),
]);

// 8. caption_profiles
export const captionProfiles = mysqlTable("caption_profiles", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 }).references(() => workspaces.id).notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  slug: varchar("slug", { length: 255 }).notNull(),
  trigger: varchar("trigger", { length: 255 }).notNull(),
  description: text("description"),
  language: varchar("language", { length: 32 }).default("id").notNull(),
  systemPrompt: text("system_prompt").notNull(),
  formatInstruction: text("format_instruction").notNull(),
  styleInstruction: text("style_instruction").notNull(),
  footerInstruction: text("footer_instruction").notNull(),
  /** Fixed closing line before the hashtags (also enforced on parsed captions); null = none. */
  disclaimer: text("disclaimer"),
  version: int("version").default(1).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [uniqueIndex("caption_profiles_workspace_slug_unique").on(table.workspaceId, table.slug)]);

// 9. captions
export const captions = mysqlTable("captions", {
  id: varchar("id", { length: 128 }).primaryKey(),
  contentId: varchar("content_id", { length: 128 })
    .references(() => contents.id, { onDelete: "cascade" })
    .notNull(),
  profileId: varchar("profile_id", { length: 128 }).references(() => captionProfiles.id),
  profileVersion: int("profile_version"),
  inputContext: text("input_context"),
  structuredContent: json("structured_content").$type<Record<string, any>>().notNull(),
  renderedContent: text("rendered_content").notNull(),
  generationMetadata: json("generation_metadata").$type<Record<string, any>>(),
  createdBy: varchar("created_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 9b. caption_generations (0042) — "Buat 3 pilihan": one run of the worker's caption.generate job.
// Holds what the person asked for (input), the stage while it runs, and the options once ready;
// only the option a person picks becomes a captions row (status "chosen", chosen_caption_id).
export const captionGenerations = mysqlTable("caption_generations", {
  id: varchar("id", { length: 128 }).primaryKey(),
  contentId: varchar("content_id", { length: 128 })
    .references(() => contents.id, { onDelete: "cascade" })
    .notNull(),
  workspaceId: varchar("workspace_id", { length: 128 }).notNull(),
  jobId: varchar("job_id", { length: 128 }),
  /** queued | running | ready | failed | chosen | discarded */
  status: varchar("status", { length: 32 }).default("queued").notNull(),
  /** queued | facts | writing | checking (while running) */
  stage: varchar("stage", { length: 32 }),
  /** CaptionGenerationRequest: context, trigger, editorialPrimary, style. */
  input: json("input").$type<Record<string, any>>().notNull(),
  /** StoredCaptionVariant[] */
  variants: json("variants").$type<Record<string, any>[]>(),
  /** Shared generation facts (facts used, research, web sources, tags, model). */
  report: json("report").$type<Record<string, any>>(),
  error: text("error"),
  chosenIndex: int("chosen_index"),
  chosenCaptionId: varchar("chosen_caption_id", { length: 128 }),
  createdBy: varchar("created_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [index("caption_generations_content_idx").on(table.contentId, table.createdAt)]);

// 9c. caption_style_defaults (0042) — "Ingat gaya ini": the caption panel's starting tones,
// length and notes for a workspace. Apart from caption_profiles (admin prompt documents), so any
// member can save it and generation never depends on it.
export const captionStyleDefaults = mysqlTable("caption_style_defaults", {
  workspaceId: varchar("workspace_id", { length: 128 }).references((): AnyMySqlColumn => workspaces.id, { onDelete: "cascade" }).primaryKey(),
  /** CaptionStyle: { tones, length, notes } */
  style: json("style").$type<Record<string, any>>().notNull(),
  updatedBy: varchar("updated_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 10. content_metadata
export const contentMetadata = mysqlTable("content_metadata", {
  id: varchar("id", { length: 128 }).primaryKey(),
  contentId: varchar("content_id", { length: 128 })
    .references(() => contents.id, { onDelete: "cascade" })
    .notNull(),
  category: varchar("category", { length: 64 }).notNull(),
  key: varchar("key", { length: 128 }).notNull(),
  value: text("value").notNull(),
  sourceName: varchar("source_name", { length: 255 }),
  sourceUrl: text("source_url"),
  confidence: float("confidence"),
  verifiedAt: timestamp("verified_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 11. social_accounts — one Instagram and one TikTok per workspace (0024). The secret (session,
// password, proxy) is AES-GCM encrypted by $lib/social-secrets; it never leaves the server.
export const socialAccounts = mysqlTable("social_accounts", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 }).references(() => workspaces.id).notNull(),
  platform: varchar("platform", { length: 64 }).notNull(),
  displayName: varchar("display_name", { length: 255 }).notNull(),
  username: varchar("username", { length: 255 }),
  externalAccountId: varchar("external_account_id", { length: 255 }).notNull(),
  /** Graph API token of the retired publishers; unused since 0024. */
  credentialData: text("credential_data"),
  secretData: mediumtext("secret_data"),
  /** Proxy host only, for display (the full proxy is in the secret). */
  proxyHint: varchar("proxy_hint", { length: 255 }),
  credentialExpiresAt: timestamp("credential_expires_at"),
  metadata: json("metadata").$type<Record<string, any>>(),
  isActive: boolean("is_active").default(true).notNull(),
  /** active | needs_login | restricted | disconnected */
  status: varchar("status", { length: 32 }).default("active").notNull(),
  statusMessage: varchar("status_message", { length: 500 }),
  lastUsedAt: timestamp("last_used_at"),
  lastPublishedAt: timestamp("last_published_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  index("social_accounts_workspace_idx").on(table.workspaceId),
  uniqueIndex("social_accounts_workspace_platform_unique").on(table.workspaceId, table.platform),
]);

// 11b. social_posts — what a member asked to publish; one publication per target platform.
export const socialPosts = mysqlTable("social_posts", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 }).references(() => workspaces.id, { onDelete: "cascade" }).notNull(),
  createdBy: varchar("created_by", { length: 128 }),
  caption: text("caption").notNull(),
  /** { kind: "image" | "carousel" | "video", files: [{ storageKey, mimeType, width?, height?, duration? }], uploaded: boolean } */
  media: json("media").$type<Record<string, any>>().notNull(),
  sourceOutputId: varchar("source_output_id", { length: 128 }).references(() => contentOutputs.id, { onDelete: "set null" }),
  /** UTC; null = as soon as possible. */
  scheduledAt: timestamp("scheduled_at"),
  status: varchar("status", { length: 32 }).default("queued").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [index("social_posts_workspace_created_idx").on(table.workspaceId, table.createdAt)]);

// 12. publications — one target of a social post (a platform account), with its own status:
// queued | processing | published | failed | needs_action | cancelled.
// A manual mark ("Tandai sudah diposting", 0041) is published with settings.manual and no account.
export const publications = mysqlTable("publications", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 }),
  postId: varchar("post_id", { length: 128 }).references(() => socialPosts.id, { onDelete: "cascade" }),
  contentId: varchar("content_id", { length: 128 }).references(() => contents.id, { onDelete: "cascade" }),
  outputId: varchar("output_id", { length: 128 }).references(() => contentOutputs.id, { onDelete: "cascade" }),
  captionId: varchar("caption_id", { length: 128 }).references(() => captions.id),
  /** Null for a manual mark (posted by hand, 0041). */
  socialAccountId: varchar("social_account_id", { length: 128 })
    .references(() => socialAccounts.id, { onDelete: "cascade" }),
  platform: varchar("platform", { length: 64 }).notNull(),
  status: varchar("status", { length: 64 }).default("pending").notNull(),
  attempts: int("attempts").default(0).notNull(),
  scheduledAt: timestamp("scheduled_at"),
  publishedAt: timestamp("published_at"),
  externalPostId: varchar("external_post_id", { length: 255 }),
  postUrl: varchar("post_url", { length: 500 }),
  settings: json("settings").$type<Record<string, any>>(),
  /** Platform options: IG kind/collaborators/share to Facebook; TikTok visibility, comments… */
  options: json("options").$type<Record<string, any>>(),
  responseMetadata: json("response_metadata").$type<Record<string, any>>(),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  index("publications_post_idx").on(table.postId),
  index("publications_workspace_status_idx").on(table.workspaceId, table.status),
]);

// 13. approvals
export const approvals = mysqlTable("approvals", {
  id: varchar("id", { length: 128 }).primaryKey(),
  contentId: varchar("content_id", { length: 128 })
    .references(() => contents.id, { onDelete: "cascade" })
    .notNull(),
  outputId: varchar("output_id", { length: 128 }),
  captionId: varchar("caption_id", { length: 128 }),
  approvedBy: varchar("approved_by", { length: 128 }).notNull(),
  approvedAt: timestamp("approved_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 14. jobs
export const jobs = mysqlTable("jobs", {
  id: varchar("id", { length: 128 }).primaryKey(),
  /** The content's workspace; null for system jobs (source-monitor.poll). */
  workspaceId: varchar("workspace_id", { length: 128 }),
  type: varchar("type", { length: 128 }).notNull(),
  status: varchar("status", { length: 64 }).default("pending").notNull(),
  payload: json("payload").$type<Record<string, any>>().notNull(),
  attempt: int("attempt").default(0).notNull(),
  maxAttempt: int("max_attempt").default(3).notNull(),
  scheduledAt: timestamp("scheduled_at").defaultNow().notNull(),
  lockedAt: timestamp("locked_at"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("jobs_status_scheduled_idx").on(table.status, table.scheduledAt),
  index("jobs_workspace_created_idx").on(table.workspaceId, table.createdAt),
]);

// 14b. transcripts — timed text for auto subtitles (speech) and music lyrics.
/**
 * Bedah: what was taken from a content's source article (fetched page, web check, AI), kept apart
 * from the caption as material to develop the content with. One row per content.
 */
export const contentBriefs = mysqlTable("content_briefs", {
  id: varchar("id", { length: 128 }).primaryKey(),
  contentId: varchar("content_id", { length: 128 })
    .references(() => contents.id, { onDelete: "cascade" })
    .notNull(),
  status: varchar("status", { length: 32 }).default("pending").notNull(), // 'pending' | 'ready' | 'failed'
  sourceUrl: text("source_url"),
  siteName: varchar("site_name", { length: 255 }),
  /** ContentBrief from @ngomten/shared (headline, summary, points, facts, quotes, images, web sources). */
  data: json("data").$type<Record<string, any>>(),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [uniqueIndex("content_briefs_content_idx").on(table.contentId)]);

export const transcripts = mysqlTable("transcripts", {
  id: varchar("id", { length: 128 }).primaryKey(),
  contentId: varchar("content_id", { length: 128 })
    .references(() => contents.id, { onDelete: "cascade" })
    .notNull(),
  /** Source media asset the timings belong to. */
  assetId: varchar("asset_id", { length: 128 }),
  kind: varchar("kind", { length: 32 }).notNull(), // 'speech' | 'lyrics'
  status: varchar("status", { length: 32 }).default("pending").notNull(), // 'pending' | 'ready' | 'failed'
  language: varchar("language", { length: 16 }),
  provider: varchar("provider", { length: 64 }),
  model: varchar("model", { length: 128 }),
  /** TimedLine[] from @ngomten/shared. */
  lines: json("lines").$type<Record<string, any>[]>(),
  /** SongInfo for lyrics; free-form engine details for speech. */
  details: json("details").$type<Record<string, any>>(),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [index("transcripts_content_kind_idx").on(table.contentId, table.kind)]);

/**
 * Unduhan (0044): one row per download of an output's render (editor, Konten list, bulk ZIP,
 * Simpan / Bagikan, or POST /api/content/<id>/downloads). render_id is the active render at that
 * moment, so a later edit or render shows "Versi yang diunduh sudah berbeda".
 * channel: web | share | api. kind: video | cover | carousel | image.
 */
export const contentDownloads = mysqlTable("content_downloads", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 }).notNull(),
  contentId: varchar("content_id", { length: 128 }).references(() => contents.id, { onDelete: "cascade" }).notNull(),
  outputId: varchar("output_id", { length: 128 }),
  renderId: varchar("render_id", { length: 128 }),
  userId: varchar("user_id", { length: 128 }),
  /** The API token a download was made with (0046); user_id is then the token's owner. */
  tokenId: varchar("token_id", { length: 128 }),
  channel: varchar("channel", { length: 16 }).notNull(),
  kind: varchar("kind", { length: 16 }).notNull(),
  note: varchar("note", { length: 1000 }),
  downloadedAt: timestamp("downloaded_at").defaultNow().notNull(),
}, (table) => [
  index("content_downloads_content_idx").on(table.contentId, table.downloadedAt),
  index("content_downloads_workspace_idx").on(table.workspaceId, table.downloadedAt),
]);

/**
 * Token API (0046): an agent works in one workspace with `Authorization: Bearer ngt_…` (older tokens: msk_…) instead of
 * a session. Only the sha256 is kept. scopes: content:read | content:write | render | delete |
 * publish. user_id is who the token acts as (the admin who made it); revoked tokens stop at once.
 */
export const apiTokens = mysqlTable("api_tokens", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 }).references((): AnyMySqlColumn => workspaces.id, { onDelete: "cascade" }).notNull(),
  userId: varchar("user_id", { length: 128 }).references((): AnyMySqlColumn => users.id, { onDelete: "cascade" }).notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  tokenPrefix: varchar("token_prefix", { length: 16 }).notNull(),
  scopes: json("scopes").$type<string[]>().notNull(),
  createdBy: varchar("created_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastUsedAt: timestamp("last_used_at"),
  revokedAt: timestamp("revoked_at"),
  revokedBy: varchar("revoked_by", { length: 128 }),
}, (table) => [
  uniqueIndex("api_tokens_hash_idx").on(table.tokenHash),
  index("api_tokens_workspace_idx").on(table.workspaceId, table.createdAt),
]);

// 15. audit_logs
export const auditLogs = mysqlTable("audit_logs", {
  id: varchar("id", { length: 128 }).primaryKey(),
  eventType: varchar("event_type", { length: 128 }).notNull(),
  entityType: varchar("entity_type", { length: 64 }).notNull(),
  entityId: varchar("entity_id", { length: 128 }).notNull(),
  actorId: varchar("actor_id", { length: 128 }),
  details: json("details").$type<Record<string, any>>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 16. app_settings
export const appSettings = mysqlTable("app_settings", {
  key: varchar("key", { length: 128 }).primaryKey(),
  value: json("value").$type<Record<string, any>>().notNull(),
  description: text("description"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 17. brand_kits — saved colour, font, logo and footer presets (BrandKit in @ngomten/template-engine).
export const brandKits = mysqlTable("brand_kits", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 }).references(() => workspaces.id).notNull(),
  name: varchar("name", { length: 128 }).notNull(),
  isDefault: boolean("is_default").default(false).notNull(),
  config: json("config").$type<Record<string, any>>().notNull(),
  createdBy: varchar("created_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [index("brand_kits_workspace_default_idx").on(table.workspaceId, table.isDefault)]);

// 18. source_monitors — watched channels/feeds/accounts that create Draft content automatically.
export const sourceMonitors = mysqlTable("source_monitors", {
  id: varchar("id", { length: 128 }).primaryKey(),
  /** Content created from this monitor lands in this workspace. */
  workspaceId: varchar("workspace_id", { length: 128 }).references(() => workspaces.id).notNull(),
  label: varchar("label", { length: 255 }).notNull(),
  kind: varchar("kind", { length: 32 }).notNull(), // 'youtube' | 'rss' | 'x' | 'tiktok'
  /** Normalized handle, channel id or feed URL. */
  target: varchar("target", { length: 1024 }).notNull(),
  isActive: boolean("is_active").default(true).notNull(),
  intervalMinutes: int("interval_minutes").default(60).notNull(),
  /** { maxPerRun, backfill, context, shortsOnly, includeReplies, channelId } */
  options: json("options").$type<Record<string, any>>().notNull(),
  nextCheckAt: timestamp("next_check_at"),
  lastCheckedAt: timestamp("last_checked_at"),
  /** Newest item publish time observed so far. */
  lastSeenAt: timestamp("last_seen_at"),
  lastError: text("last_error"),
  /** Set after the first successful fetch marked the existing items as seen. */
  initializedAt: timestamp("initialized_at"),
  createdBy: varchar("created_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  index("source_monitors_active_next_idx").on(table.isActive, table.nextCheckAt),
  index("source_monitors_workspace_idx").on(table.workspaceId, table.createdAt),
]);

// 19. source_monitor_items — every feed item a monitor has seen (de-duplication + history).
export const sourceMonitorItems = mysqlTable("source_monitor_items", {
  id: varchar("id", { length: 128 }).primaryKey(),
  monitorId: varchar("monitor_id", { length: 128 })
    .references(() => sourceMonitors.id, { onDelete: "cascade" })
    .notNull(),
  itemKey: varchar("item_key", { length: 255 }).notNull(),
  url: text("url"),
  title: varchar("title", { length: 512 }),
  publishedAt: timestamp("published_at"),
  status: varchar("status", { length: 32 }).notNull(), // 'seen' | 'inbox' | 'dismissed' | 'created' | 'existing' | 'skipped' | 'failed'
  /** Feed summary, kept for Draft sumber (inbox) items so they can become content later. */
  summary: text("summary"),
  /** Draft sumber: the same story from another site; this item shows under that first one. */
  duplicateOf: varchar("duplicate_of", { length: 128 }),
  contentId: varchar("content_id", { length: 128 }).references(() => contents.id, { onDelete: "set null" }),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("source_monitor_items_monitor_key_idx").on(table.monitorId, table.itemKey),
  index("source_monitor_items_monitor_status_idx").on(table.monitorId, table.status),
  index("source_monitor_items_duplicate_idx").on(table.duplicateOf),
]);

// 20. waitlist_signups — emails left on the public landing page ("Want to try it?").
export const waitlistSignups = mysqlTable("waitlist_signups", {
  id: varchar("id", { length: 128 }).primaryKey(),
  email: varchar("email", { length: 320 }).notNull(),
  source: varchar("source", { length: 64 }).notNull().default("landing"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("waitlist_signups_email_unique").on(table.email),
  index("waitlist_signups_created_idx").on(table.createdAt),
]);

/**
 * Template builder designs (template-engine layers.ts), owned by one workspace. Outputs render
 * them through the bank row "tmpl_layers" with a copy of `doc` in their config.
 */
export const layerTemplates = mysqlTable("layer_templates", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 }).references((): AnyMySqlColumn => workspaces.id, { onDelete: "cascade" }).notNull(),
  name: varchar("name", { length: 120 }).notNull(),
  doc: json("doc").$type<Record<string, any>>().notNull(),
  createdBy: varchar("created_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  index("layer_templates_workspace_idx").on(table.workspaceId, table.updatedAt),
]);

/**
 * Render nodes (0035): computers running the Ngomten render app. A node authenticates with a
 * token (only its sha256 is kept), reports itself every few seconds and may claim encode tasks.
 */
export const renderNodes = mysqlTable("render_nodes", {
  id: varchar("id", { length: 128 }).primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  createdBy: varchar("created_by", { length: 128 }),
  tokenHash: varchar("token_hash", { length: 128 }).notNull(),
  platform: varchar("platform", { length: 64 }),
  version: varchar("version", { length: 64 }),
  cores: int("cores"),
  ffmpeg: varchar("ffmpeg", { length: 255 }),
  paused: boolean("paused").default(false).notNull(),
  lastSeenAt: timestamp("last_seen_at"),
  tasksDone: int("tasks_done").default(0).notNull(),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("render_nodes_token_idx").on(table.tokenHash),
]);

/**
 * Encode tasks (0035): the ffmpeg step of a server render offered to a render node. `spec` is what
 * the node sees (the command with relative paths, the files with their sha256); `server_paths` maps
 * those files to the server's own paths and never leaves the server.
 */
export const encodeTasks = mysqlTable("encode_tasks", {
  id: varchar("id", { length: 128 }).primaryKey(),
  renderId: varchar("render_id", { length: 128 }).notNull(),
  outputId: varchar("output_id", { length: 128 }).notNull(),
  status: varchar("status", { length: 32 }).default("queued").notNull(),
  nodeId: varchar("node_id", { length: 128 }),
  spec: json("spec").$type<Record<string, any>>().notNull(),
  serverPaths: json("server_paths").$type<Record<string, string>>().notNull(),
  progress: int("progress").default(0).notNull(),
  error: text("error"),
  leaseExpiresAt: timestamp("lease_expires_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  claimedAt: timestamp("claimed_at"),
  completedAt: timestamp("completed_at"),
}, (table) => [
  index("encode_tasks_status_idx").on(table.status, table.createdAt),
  index("encode_tasks_node_idx").on(table.nodeId),
]);

/**
 * Rilis minggu ini (0037): per workspace, whether a weekly draft carousel of the anime airing that
 * week (AniList) is made, with which template, how many anime and when (weekday + time in WIB).
 * next_run_at is the next scheduled run, null while switched off.
 */
export const weeklyReleaseSettings = mysqlTable("weekly_release_settings", {
  workspaceId: varchar("workspace_id", { length: 128 }).references((): AnyMySqlColumn => workspaces.id, { onDelete: "cascade" }).primaryKey(),
  enabled: boolean("enabled").default(false).notNull(),
  /** WeeklyReleaseOptions in @ngomten/content-engine: { templateId, maxItems, skipSequels, titleLanguage, weekday, time }. */
  options: json("options").$type<Record<string, any>>().notNull(),
  nextRunAt: timestamp("next_run_at"),
  updatedBy: varchar("updated_by", { length: 128 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [index("weekly_release_settings_due_idx").on(table.enabled, table.nextRunAt)]);

/**
 * One row per workspace, kind and week: the week's draft is made once (the unique key), a failed
 * run is retried, and a draft a person deleted is not made again by the schedule.
 * status: running | created | empty | failed.
 */
export const weeklyReleaseRuns = mysqlTable("weekly_release_runs", {
  id: varchar("id", { length: 128 }).primaryKey(),
  workspaceId: varchar("workspace_id", { length: 128 }).references((): AnyMySqlColumn => workspaces.id, { onDelete: "cascade" }).notNull(),
  kind: varchar("kind", { length: 32 }).default("anime").notNull(),
  /** Monday of the week in WIB, "2026-10-26". */
  weekKey: varchar("week_key", { length: 16 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  /** schedule | manual */
  startedBy: varchar("started_by", { length: 16 }).default("schedule").notNull(),
  attempts: int("attempts").default(0).notNull(),
  contentId: varchar("content_id", { length: 128 }).references((): AnyMySqlColumn => contents.id, { onDelete: "set null" }),
  itemCount: int("item_count").default(0).notNull(),
  error: text("error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("weekly_release_runs_week_idx").on(table.workspaceId, table.kind, table.weekKey),
  index("weekly_release_runs_workspace_idx").on(table.workspaceId, table.createdAt),
]);

/**
 * Push notifications (0040): one row per browser a person turned notifications on in. The
 * endpoint (push service address) and keys come from the browser's PushSubscription; endpoint_hash
 * (sha256 hex) keeps one row per browser. preferences: { content, render, publication, account }.
 */
export const pushSubscriptions = mysqlTable("push_subscriptions", {
  id: varchar("id", { length: 128 }).primaryKey(),
  userId: varchar("user_id", { length: 128 }).references((): AnyMySqlColumn => users.id, { onDelete: "cascade" }).notNull(),
  /** The workspace that was open when it was turned on (shown in the device list only). */
  workspaceId: varchar("workspace_id", { length: 128 }).references((): AnyMySqlColumn => workspaces.id, { onDelete: "set null" }),
  endpoint: text("endpoint").notNull(),
  endpointHash: varchar("endpoint_hash", { length: 64 }).notNull(),
  p256dh: varchar("p256dh", { length: 255 }).notNull(),
  auth: varchar("auth", { length: 64 }).notNull(),
  /** A short label from the user agent: "Chrome · Android". */
  userAgent: varchar("user_agent", { length: 120 }),
  preferences: json("preferences").$type<Record<string, boolean>>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  lastSuccessAt: timestamp("last_success_at"),
}, (table) => [
  uniqueIndex("push_subscriptions_endpoint_idx").on(table.endpointHash),
  index("push_subscriptions_user_idx").on(table.userId),
]);

/**
 * Which SQL files in packages/database/drizzle have run on this database (scripts/db-migrate.ts).
 * `bun run db:push` on a new database marks all of them, so only later ones run on an update.
 */
export const schemaMigrations = mysqlTable("schema_migrations", {
  name: varchar("name", { length: 191 }).primaryKey(),
  appliedAt: timestamp("applied_at").defaultNow().notNull(),
  /** "run" when the runner applied it, "baseline" when it was marked as already in the schema. */
  how: varchar("how", { length: 16 }).notNull().default("run"),
});
