import { z } from "zod";
import { WorkIdentitySchema } from "../work-identity";
import { ContentType, ContentStatus, Platform } from "../constants";

export const CreateContentSchema = z.object({
  sourceType: z.enum(["x", "url", "upload", "text"]).default("x"),
  sourceUrl: z.string().url().optional().or(z.literal("")),
  sourceText: z.string().optional(),
  context: z.string().optional(),
  workIdentity: WorkIdentitySchema.optional(),
  originalFilename: z.string().optional(),
});

export type CreateContentInput = z.infer<typeof CreateContentSchema>;

export const UpdateContentSchema = z.object({
  title: z.string().min(1).optional(),
  context: z.string().optional(),
  workIdentity: WorkIdentitySchema.optional(),
  contentStatus: z.string().optional(),
});

export const CreateOutputSchema = z.object({
  type: z.enum([ContentType.VIDEO, ContentType.CAROUSEL]),
  name: z.string().min(1, "Name is required"),
  templateId: z.string().optional(),
  config: z.record(z.unknown()).default({}),
});

export type CreateOutputInput = z.infer<typeof CreateOutputSchema>;

export const CreateSlideSchema = z.object({
  templateSlideType: z.enum(["cover", "textImage", "fullImage", "quote", "closing"]),
  position: z.number().int().optional(),
  content: z.record(z.unknown()).default({}),
  styleOverrides: z.record(z.unknown()).optional(),
});

export const UpdateSlideSchema = z.object({
  templateSlideType: z.enum(["cover", "textImage", "fullImage", "quote", "closing"]).optional(),
  position: z.number().int().optional(),
  content: z.record(z.unknown()).optional(),
  styleOverrides: z.record(z.unknown()).optional(),
});

export const ReorderSlidesSchema = z.object({
  slideIds: z.array(z.string()).min(1),
});

export const GenerateCaptionSchema = z.object({
  trigger: z.string().optional(),
  context: z.string().optional(),
  sourceText: z.string().optional(),
  profileId: z.string().optional(),
  additionalInstruction: z.string().optional(),
});

export const CreatePublicationSchema = z.object({
  outputId: z.string().min(1),
  captionId: z.string().optional(),
  socialAccountId: z.string().min(1),
  platform: z.enum([Platform.INSTAGRAM, Platform.FACEBOOK, Platform.TIKTOK]),
  scheduledAt: z.string().datetime().optional().nullable(),
  settings: z.record(z.unknown()).optional(),
});

export const ApproveContentSchema = z.object({
  outputId: z.string().optional(),
  captionId: z.string().optional(),
  approvedBy: z.string().default("User"),
});
