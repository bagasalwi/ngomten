# Technical Specification  
## Multi Format Content Production & Publishing Tool

**Version:** 1.0  
**Status:** Draft  
**Primary Stack:** Bun, SvelteKit, MySQL, Drizzle ORM  
**Primary Outputs:** Video / Reel, Carousel  
**Primary Sources:** X, Manual Upload, Manual Text  
**Primary Destinations:** Instagram, Facebook, TikTok

---

# 1. System Overview

Aplikasi ini adalah internal content production system untuk mengubah source eksternal dan user context menjadi social media content siap publish.

System bukan hanya video automation.

System harus mendukung beberapa jenis content output:

```text
VIDEO
CAROUSEL
```

Future:

```text
STATIC_POST
STORY
SHORT
THREAD
ARTICLE
```

Core workflow:

```text
SOURCE
↓
CONTENT
↓
CONTENT PREPARATION
↓
AI CAPTION (AUTOMATIC FOR EVERY SOURCE)
↓
VIDEO DETECTED?
├── YES → CREATE STUDIO & REELS DRAFT
└── NO  → CAPTION READY
↓
MANUAL EDIT / RENDER
↓
PUBLISH
```

---

# 2. Main Architecture Principle

Entity utama aplikasi adalah:

```text
Content
```

Bukan:

```text
Video
```

Bukan:

```text
XPost
```

Bukan:

```text
InstagramPost
```

Satu source hanya boleh memiliki satu Content. Identitas source dijaga oleh `source_key` yang unik.

Satu Content dapat menghasilkan beberapa output manual, tetapi pipeline awal hanya membuat satu draft Reels otomatis untuk video pertama dari source.

Example:

```text
Content
"Perfect Blue 1997"

├── Carousel Instagram
├── Reel Instagram
├── Video TikTok
└── Caption
```

Dengan demikian satu source tidak membuat Content duplikat, sementara variasi format tetap disimpan sebagai output dari Content yang sama.

---

# 3. Supported Content Types

Gunakan enum:

```ts
export const ContentType = {
  VIDEO: "video",
  CAROUSEL: "carousel",
} as const;
```

Future:

```ts
export const ContentType = {
  VIDEO: "video",
  CAROUSEL: "carousel",
  STATIC_IMAGE: "static_image",
  STORY: "story",
  THREAD: "thread",
} as const;
```

---

# 4. Application Architecture

Recommended monorepo:

```text
apps/

  web/
    SvelteKit application

  worker/
    background jobs

  video-renderer/
    Remotion renderer

  image-renderer/
    carousel/image renderer


packages/

  database/

  shared/

  storage/

  source-adapters/

  publishing/

  caption-engine/

  template-engine/

  media-processing/

  content-engine/
```

Recommended package manager/runtime:

```text
Bun
```

---

# 5. Core Technology Stack

## Application

```text
Bun
TypeScript
SvelteKit
```

## Database

```text
PostgreSQL
Drizzle ORM
```

## Storage

Recommended:

```text
Cloudflare R2
```

Alternative:

```text
S3
MinIO
```

## Video

```text
FFmpeg
Remotion
```

## Carousel / Image Rendering

Recommended:

```text
Svelte / HTML / CSS Template
+
Playwright
```

Rendering process:

```text
Carousel JSON
↓
Svelte Template
↓
HTML
↓
Playwright Screenshot
↓
PNG / JPG
```

Alternative future renderer:

```text
SVG
Satori
Canvas
Sharp
```

Untuk MVP, HTML/CSS screenshot lebih disarankan karena jauh lebih mudah ketika mereplikasi layout Canva.

---

# 6. Content Model

Main entity:

```text
contents
```

Suggested schema:

```text
id
source_key (unique)
title
source_type
source_url
source_external_id
source_text
context
content_status
created_by
created_at
updated_at
```

Example:

```json
{
  "id": "cnt_123",
  "sourceKey": "x:1234567890",
  "title": "Perfect Blue Anniversary",
  "sourceType": "x",
  "sourceUrl": "https://x.com/...",
  "context": "Perfect Blue dan relevansinya terhadap budaya idol",
  "contentStatus": "draft"
}
```

`source_key` dibentuk sebagai berikut:

```text
X status    → x:{status_id}
Upload file → upload:sha256:{file_hash}
Manual text → text:sha256:{normalized_text_hash}
```

Jika `POST /api/content` menerima source dengan key yang sudah ada, API mengembalikan Content existing dengan `created: false` dan tidak membuat row baru.

---

# 7. Content Output Model

Jangan simpan video dan carousel langsung dalam `contents`.

Gunakan:

```text
content_outputs
```

Schema:

```text
id
content_id
type
name
status
template_id
template_version
config
created_at
updated_at
```

Possible type:

```text
video
carousel
```

Example:

```text
Content

├── Output #1
│   Type: carousel
│
└── Output #2
    Type: video
```

---

# 8. Source Architecture

Gunakan adapter pattern.

```ts
export interface SourceAdapter {
  canHandle(input: string): boolean;

  fetch(input: string): Promise<SourceResult>;
}
```

Normalized interface:

```ts
export interface SourceResult {
  platform: string;
  externalId?: string;
  url?: string;

  author?: {
    name?: string;
    username?: string;
  };

  text?: string;

  media: SourceMedia[];

  metadata?: Record<string, unknown>;
}
```

---

# 9. Initial Source Adapters

MVP:

```text
XSourceAdapter
UploadSourceAdapter
```

Future:

```text
InstagramSourceAdapter
TikTokSourceAdapter
YouTubeSourceAdapter
RSSSourceAdapter
URLSourceAdapter
```

---

# 10. Media Entity

Gunakan entity:

```text
media_assets
```

Schema:

```text
id
content_id
output_id
role
type
mime_type
storage_key
original_filename
width
height
duration
metadata
created_at
```

Possible roles:

```text
source
normalized
render
thumbnail
carousel_slide
uploaded_asset
logo
background
```

---

# 11. Storage Structure

Gunakan storage key yang konsisten.

```text
content/
  {content_id}/

    source/

    assets/

    normalized/

    outputs/

      {output_id}/

        video/

        carousel/

          slide-01.png
          slide-02.png
          slide-03.png

    thumbnails/
```

Example:

```text
content/cnt_123/outputs/out_456/carousel/slide-01.png
```

Database hanya menyimpan:

```text
storage_key
```

Jangan simpan provider specific URL sebagai source of truth.

---

# 12. Content Workflow

Overall workflow:

```text
DRAFT
↓
PREPARING
↓
SOURCE INGESTED
↓
AI CAPTION
├── VIDEO    → EDITING → manual RENDERING → RENDERED
├── NONVIDEO → CAPTION_READY
└── FAILURE  → CAPTION_FAILED → retry

RENDERED → manual PUBLISHING → PUBLISHED
```

Error state:

```text
INGEST_FAILED
PROCESSING_FAILED
RENDER_FAILED
CAPTION_FAILED
PUBLISH_FAILED
```

---

# 13. Multi Format Content Creation

Setelah source berhasil diimport:

```text
Content Workspace
```

User dapat memilih:

```text
Create Output

[ Video / Reel ]

[ Carousel ]
```

Satu content boleh memiliki keduanya.

Example:

```text
Perfect Blue

Outputs

1. Instagram Carousel
2. Instagram Reel
```

---

# 14. Carousel System

Carousel harus menggantikan workflow Canva yang sekarang digunakan.

Carousel terdiri dari:

```text
Carousel
↓
Slides
↓
Blocks
```

---

# 15. Carousel Data Structure

Example:

```json
{
  "format": "instagram_portrait",
  "width": 1080,
  "height": 1350,

  "slides": [
    {
      "id": "slide_1",
      "type": "cover",

      "data": {
        "title": "Perfect Blue",
        "subtitle": "Reality, identity and performance",
        "image": "asset://abc"
      }
    },

    {
      "id": "slide_2",
      "type": "text_image",

      "data": {
        "heading": "The Pressure of Perfection",
        "body": "..."
      }
    }
  ]
}
```

---

# 16. Carousel Slide Model

Database:

```text
carousel_slides
```

Schema:

```text
id
output_id
position
template_slide_type
content
style_overrides
created_at
updated_at
```

`content` menggunakan JSONB.

Example:

```json
{
  "title": "The Pressure of Perfection",
  "body": "Mima mulai mempertanyakan...",
  "image": "asset_123"
}
```

---

# 17. Carousel Block Types

Template carousel dapat memiliki reusable block.

Initial blocks:

```text
Heading
Subheading
Paragraph
Image
Source
Logo
Page Number
Quote
Badge
Gradient Overlay
Footer
```

Future:

```text
Icon
Stats
Timeline
Comparison
Callout
```

---

# 18. Carousel Template

Gunakan entity:

```text
templates
```

Template berlaku untuk video maupun carousel.

Schema:

```text
id
name
slug
type
version
renderer
default_config
schema
is_active
created_at
updated_at
```

Example:

```json
{
  "name": "Mokultur Editorial V1",
  "slug": "mokultur-editorial-v1",
  "type": "carousel",
  "renderer": "html"
}
```

---

# 19. Carousel Template Schema

Template menentukan data apa yang dapat diedit.

Example:

```json
{
  "fields": [
    {
      "key": "title",
      "type": "text",
      "required": true
    },
    {
      "key": "image",
      "type": "asset"
    },
    {
      "key": "body",
      "type": "textarea"
    }
  ]
}
```

Dengan demikian UI dapat membuat form berdasarkan template.

---

# 20. Carousel Editing UX

Editor MVP tidak perlu seperti Canva.

Jangan langsung membuat freeform drag and drop editor.

Gunakan:

```text
Template Driven Editor
```

UI:

```text
┌──────────────────────────────────────┐
│ Slides                               │
│                                      │
│ [01] Cover                           │
│ [02] Text + Image                    │
│ [03] Quote                           │
│ [04] Closing                         │
└──────────────────────────────────────┘


Selected Slide

Template:
Text + Image

Heading
[........................]

Body
[........................]
[........................]

Image
[ Select Asset ]

Alignment
[ Left ]

             [ Preview ]
```

Preview di sisi kanan:

```text
┌─────────────────────┐
│                     │
│    Render Preview   │
│                     │
└─────────────────────┘
```

---

# 21. Carousel Operations

User harus dapat:

```text
Add Slide
Delete Slide
Duplicate Slide
Move Slide Up
Move Slide Down
Change Slide Layout
Edit Text
Change Image
Edit Source
Preview
Render
```

Future:

```text
Drag and Drop
Resize Elements
Custom Positioning
```

---

# 22. Carousel Rendering

Recommended pipeline:

```text
Carousel Data
↓
Template Resolver
↓
Svelte Component
↓
HTML
↓
Playwright
↓
PNG
↓
R2
```

Setiap slide dirender secara independen.

Example:

```text
renderCarousel(outputId)

↓

Slide 1 → 01.png
Slide 2 → 02.png
Slide 3 → 03.png
```

---

# 23. Carousel Sizes

Initial presets:

```text
Instagram Portrait
1080 × 1350

Instagram Square
1080 × 1080
```

Recommended default:

```text
1080 × 1350
```

Future:

```text
Instagram Story
1080 × 1920
```

---

# 24. Video Output

Video tetap menggunakan:

```text
Remotion
```

Pipeline:

```text
Source Video
↓
FFmpeg Normalize
↓
Video Output Config
↓
Remotion
↓
MP4
```

---

# 25. Video Configuration

Example:

```json
{
  "headline": "Nintendo announces...",
  "category": "Gaming",
  "source": "@Nintendo",
  "sourceVideo": "asset_123",
  "layout": "news-v1"
}
```

---

# 26. Video and Carousel Shared Architecture

Keduanya menggunakan:

```text
Content Output
```

Tetapi renderer berbeda.

```text
ContentOutput
│
├── video
│    ↓
│  RemotionRenderer
│
└── carousel
     ↓
   HTMLRenderer
```

Interface:

```ts
export interface ContentRenderer {
  render(
    output: ContentOutput
  ): Promise<RenderResult>;
}
```

---

# 27. Render Entity

```text
renders
```

Schema:

```text
id
output_id
type
template_id
template_version
input
status
started_at
completed_at
error
created_at
```

Render result assets disimpan di:

```text
media_assets
```

---

# 28. Render Versioning

Jangan overwrite output sebelumnya.

Example:

```text
Carousel

Render 1
├── 01.png
├── 02.png
└── 03.png

Render 2
├── 01.png
├── 02.png
└── 03.png
```

Video:

```text
render-v1.mp4
render-v2.mp4
```

---

# 29. Caption Engine

Caption generation menjadi service terpisah.

```text
packages/caption-engine
```

Interface:

```ts
export interface CaptionEngine {
  generate(
    input: CaptionGenerationInput
  ): Promise<CaptionResult>;
}
```

---

# 30. Caption Generation Input

```ts
export interface CaptionGenerationInput {
  trigger?: string;

  sourceText?: string;

  context?: string;

  contentType?: string;

  profileId?: string;

  additionalInstruction?: string;
}
```

---

# 31. Caption Profiles

Caption rules tidak boleh berada di hardcoded UI logic.

Gunakan:

```text
caption_profiles
```

Schema:

```text
id
name
slug
trigger
description
language
system_prompt
format_instruction
style_instruction
footer_instruction
version
is_active
created_at
updated_at
```

---

# 32. MOKULTUR CAPTION Trigger

Buat built in profile:

```text
Name:
MOKULTUR CAPTION

Trigger:
MOKULTUR CAPTION
```

Caption engine harus mendeteksi trigger secara case insensitive.

Examples:

```text
MOKULTUR CAPTION Perfect Blue
```

```text
buat caption MOKULTUR CAPTION dari context ini
```

```text
mokultur caption
```

Semua harus mengaktifkan profile:

```text
mokultur-caption
```

---

# 33. MOKULTUR CAPTION Specification

Jika prompt mengandung:

```text
MOKULTUR CAPTION
```

gunakan format berikut.

## 33.1 Headline

Gunakan Markdown:

```text
## Headline
```

Headline harus:

```text
Menarik

Memiliki konteks yang jelas

Ditujukan kepada audience yang memahami konteks topik

Tidak clickbait berlebihan
```

---

# 33.2 Hook

Setelah headline, buat opening paragraph.

Hook harus:

```text
Menarik

Relate dengan konteks

Natural

Tidak terlalu formal
```

---

# 33.3 Main Paragraph

Isi berupa:

```text
Analisis singkat
+
Sinopsis sangat singkat
```

Jangan gunakan wording:

```text
Secara Analitis
```

atau bentuk heading serupa.

---

# 33.4 Technical Metadata

Metadata ditampilkan langsung.

Jangan gunakan heading:

```text
Data Teknis:
```

Format:

```text
Anime/Film: [Judul]
Studio: [Studio]
Genre/Status: [Kategori]
Release: [Tanggal]
```

---

# 33.5 Studio Research

Jika studio tidak diberikan dalam context:

```text
Caption Engine
↓
Metadata Resolver
↓
External Research
```

Metadata research harus menjadi service terpisah.

Example:

```ts
interface MetadataResolver {
  resolveAnime(...)
  resolveFilm(...)
}
```

Hasil research sebaiknya disimpan untuk caching.

Example:

```text
content_metadata
```

Schema:

```text
id
content_id
key
value
source
source_url
verified_at
```

---

# 33.6 Engagement

Setelah metadata:

buat satu pertanyaan interaktif singkat.

Jangan tampilkan:

```text
Engagement:
```

Example:

```text
Kalau kamu pertama kali nonton Perfect Blue, bagian mana yang paling membekas?
```

---

# 33.7 Disclaimer

Sebelum hashtag selalu tampilkan:

```text
This content is for informational and entertainment purposes only.
```

---

# 33.8 Hashtag

Generate:

```text
5 hashtag
```

Rules:

```text
Relevant

Lowercase

Maksimal 5

Tidak random

Tidak menggunakan uppercase
```

Example:

```text
#perfectblue #satoshikon #animefilm #animeclassic #mokultur
```

---

# 33.9 Copyright Source

Caption harus menampilkan sumber/copyright yang lengkap jika tersedia.

Example format:

```text
© Matsuki Ikka / Shogakukan / Nippon Sangoku Production Committee
© Eiichiro Oda / Shueisha
© Tomorrow Studios / Netflix
```

Copyright metadata harus dapat berasal dari:

```text
Manual Context
Metadata Research
Saved Content Metadata
```

Jangan mengarang copyright holder jika informasi belum terverifikasi.

---

# 33.10 MOKULTUR Tone

Wording harus mengikuti karakter:

```text
Santai
Nostalgik
Modern
Melankolis
Detail
Tidak terlalu formal
```

---

# 33.11 Forbidden Character / Style

Caption tidak boleh menggunakan:

```text
—
```

Em dash tidak diizinkan.

Sebaiknya caption normalizer melakukan final validation.

Example:

```ts
caption = caption.replaceAll("—", ",");
```

Tetapi preference utama adalah meminta model tidak menghasilkannya sejak awal.

---

# 34. MOKULTUR Caption Internal Prompt

Recommended stored prompt:

```text
Trigger: MOKULTUR CAPTION

Generate an Indonesian social media caption using the following format.

1. Headline

Use Markdown ##.

Create a complete and attractive headline targeted toward readers who understand the subject context.

2. Hook

Write an opening paragraph that is engaging, relatable, and connected directly to the context.

3. Main Paragraph

Provide a very concise combination of analysis and synopsis.

Never use the phrase "Secara Analitis" or label the paragraph as analysis.

4. Metadata

Do not add a "Data Teknis" heading.

Use:

Anime/Film: [Title]
Studio: [Studio]
Genre/Status: [Category]
Release: [Date]

When metadata such as studio or release date is unknown, use verified metadata provided by the research layer. Do not fabricate information.

5. Engagement

Write one short interactive question for followers.

Do not write "Engagement:".

6. Copyright

Include complete copyright or source attribution when available.

Example:

© Matsuki Ikka / Shogakukan / Nippon Sangoku Production Committee
© Eiichiro Oda / Shueisha
© Tomorrow Studios / Netflix

Never fabricate copyright attribution.

7. Disclaimer

Before hashtags always add exactly:

This content is for informational and entertainment purposes only.

8. Hashtags

Generate exactly 5 relevant hashtags.

All hashtags must use lowercase letters.

Style:

Santai
Nostalgik
Modern
Melankolis
Detail
Tidak terlalu formal

Never use the em dash character "—".
```

---

# 35. Caption Output Model

Jangan hanya menghasilkan satu plain string dari LLM.

Gunakan structured output.

```ts
export interface MokulturCaptionResult {
  headline: string;
  hook: string;
  body: string;

  metadata: {
    title?: string;
    studio?: string;
    genreStatus?: string;
    release?: string;
  };

  engagement: string;

  copyright: string[];

  disclaimer: string;

  hashtags: string[];

  renderedCaption: string;
}
```

---

# 36. Caption Rendering

Structured data kemudian digabungkan oleh application.

Jangan biarkan LLM menentukan final spacing sepenuhnya.

Example:

```ts
function renderMokulturCaption(
  value: MokulturCaptionResult
) {
  return `
## ${value.headline}

${value.hook}

${value.body}

Anime/Film: ${value.metadata.title}
Studio: ${value.metadata.studio}
Genre/Status: ${value.metadata.genreStatus}
Release: ${value.metadata.release}

${value.engagement}

${value.copyright.join("\n")}

${value.disclaimer}

${value.hashtags.join(" ")}
`.trim();
}
```

Keuntungan:

```text
Format konsisten

Mudah divalidasi

Mudah diedit

Tidak tergantung perilaku formatting model
```

---

# 37. Caption Validation

Setelah generation lakukan validation.

Checks:

```text
Headline tersedia

Hook tersedia

Body tersedia

Metadata valid

Disclaimer exact match

Hashtag count = 5

Hashtag lowercase

Tidak ada em dash

Tidak ada "Engagement:"

Tidak ada "Data Teknis:"

Tidak ada "Secara Analitis"
```

Example:

```ts
validateMokulturCaption(result);
```

---

# 38. Caption Versioning

Table:

```text
captions
```

Schema:

```text
id
content_id
profile_id
profile_version
input_context
structured_content
rendered_content
generation_metadata
created_by
created_at
```

Setiap regenerate membuat record baru.

Jangan overwrite caption sebelumnya.

---

# 39. Caption Editor

UI:

```text
Caption Profile

[ MOKULTUR CAPTION ▼ ]


Context

[....................................]
[....................................]


Additional Instruction

[....................................]


[ Generate Caption ]
```

Result:

```text
Preview

## Perfect Blue dan Ketakutan Menjadi Versi Diri yang Diinginkan Orang Lain

...

[ Edit ]

[ Regenerate ]

[ Save ]
```

---

# 40. Research Layer

Karena `MOKULTUR CAPTION` membutuhkan informasi seperti:

```text
Studio
Release
Copyright
```

buat service:

```text
research-service
```

Responsibility:

```text
Fetch metadata

Normalize metadata

Save source

Cache result
```

LLM jangan diberi tanggung jawab untuk menebak factual metadata.

---

# 41. Content Metadata

Table:

```text
content_metadata
```

Schema:

```text
id
content_id
category
key
value
source_name
source_url
confidence
verified_at
created_at
```

Example:

```text
studio
Madhouse
```

```text
release_date
1997-02-28
```

---

# 42. Background Jobs

Gunakan PostgreSQL job queue untuk MVP.

Table:

```text
jobs
```

Schema:

```text
id
type
status
payload
attempt
max_attempt
scheduled_at
locked_at
started_at
completed_at
error
created_at
```

---

# 43. Job Types

Initial jobs:

```text
source.ingest

media.download

media.normalize

video.render

carousel.render

caption.generate

metadata.resolve

publication.instagram

publication.facebook

publication.tiktok
```

---

# 44. Worker Architecture

```text
Bun Worker
│
├── IngestWorker
├── MediaWorker
├── RenderWorker
├── CaptionWorker
├── MetadataWorker
└── PublishWorker
```

---

# 45. Job Dependency

Example carousel:

```text
source.ingest
↓
media.download
↓
carousel.render
```

Caption:

```text
metadata.resolve
↓
caption.generate
```

Publishing:

```text
carousel.render
+
caption.generate
+
approval
↓
publication.instagram
```

---

# 46. Application Pages

Recommended navigation:

```text
Dashboard

Content

Create

Publishing

Templates

Caption Profiles

Assets

Jobs

Settings
```

---

# 47. Content Workspace

Route:

```text
/content/{contentId}
```

Tabs:

```text
Overview

Source

Outputs

Caption

Publishing

Activity
```

---

# 48. Output Workspace

Example:

```text
Outputs
```

Cards:

```text
┌──────────────────────────┐
│ Instagram Carousel       │
│                          │
│ 7 Slides                 │
│ Rendered                 │
│                          │
│ [ Edit ] [ Preview ]     │
└──────────────────────────┘

┌──────────────────────────┐
│ Instagram Reel           │
│                          │
│ 00:42                    │
│ Rendered                 │
│                          │
│ [ Edit ] [ Preview ]     │
└──────────────────────────┘
```

Button:

```text
+ Create Output
```

---

# 49. New Output Dialog

```text
Create Output

Format

○ Carousel

○ Video


Platform Preset

[ Instagram ▼ ]


Template

[ Mokultur Editorial V1 ▼ ]


[ Create ]
```

---

# 50. Asset Library

Content membutuhkan asset manager sederhana.

Asset types:

```text
Image
Video
Logo
Background
Screenshot
```

User dapat:

```text
Upload

Use Source Media

Replace

Delete

Reuse
```

---

# 51. Carousel Asset Picker

Pada slide:

```text
Image

[ Select Asset ]
```

Asset modal:

```text
Content Assets

[ Source Screenshot ]
[ Poster ]
[ Character Image ]
[ Uploaded Image ]

+ Upload
```

---

# 52. Publishing Model

Gunakan:

```text
publications
```

Schema:

```text
id
content_id
output_id
caption_id
social_account_id
platform
status
scheduled_at
published_at
external_post_id
settings
response_metadata
error
created_at
updated_at
```

---

# 53. Platform Compatibility

Tidak semua output bisa digunakan di semua platform.

Example:

```text
Carousel

Instagram:
YES

Facebook:
YES

TikTok:
Future / depends on supported publishing mode
```

Video:

```text
Instagram:
YES

Facebook:
YES

TikTok:
YES
```

Gunakan compatibility layer:

```ts
supportsOutput(
  platform,
  outputType
)
```

---

# 54. Instagram Carousel Publishing

Untuk carousel, publication mempunyai child media.

Conceptual flow:

```text
slide-01.png
slide-02.png
slide-03.png
↓
Upload Child Media
↓
Create Carousel Container
↓
Publish
```

Publisher module bertanggung jawab atas platform specific flow.

---

# 55. Publisher Interface

```ts
export interface Publisher {
  validate(
    publication: Publication
  ): Promise<ValidationResult>;

  publish(
    publication: Publication
  ): Promise<PublishResult>;
}
```

Implementations:

```text
InstagramPublisher
FacebookPublisher
TikTokPublisher
```

---

# 56. Platform Specific Settings

Gunakan JSONB:

```text
publications.settings
```

Instagram example:

```json
{
  "shareToFeed": true
}
```

TikTok example:

```json
{
  "privacyLevel": "PUBLIC_TO_EVERYONE",
  "disableComment": false,
  "disableDuet": false,
  "disableStitch": false
}
```

---

# 57. Approval

Output dan caption harus dapat direview secara terpisah.

Approval entity:

```text
approvals
```

Schema:

```text
id
content_id
output_id
caption_id
approved_by
approved_at
created_at
```

---

# 58. Publishing Safety Rule

Default:

```text
NO AUTOMATIC PUBLISH
WITHOUT APPROVAL
```

Future auto publish boleh ada sebagai optional setting.

---

# 59. API Endpoints

## Content

```text
POST /api/content

GET /api/content

GET /api/content/:id

PATCH /api/content/:id
```

---

# 60. Source

```text
POST /api/content/:id/source/import
```

---

# 61. Output

```text
POST /api/content/:id/outputs

GET /api/content/:id/outputs

GET /api/outputs/:id

PATCH /api/outputs/:id
```

---

# 62. Carousel

```text
POST /api/outputs/:id/slides

PATCH /api/slides/:id

DELETE /api/slides/:id

POST /api/slides/:id/duplicate

POST /api/outputs/:id/slides/reorder

POST /api/outputs/:id/render
```

---

# 63. Video

```text
POST /api/outputs/:id/render
```

Renderer ditentukan dari output type.

---

# 64. Caption

```text
POST /api/content/:id/captions/generate

GET /api/content/:id/captions

PATCH /api/captions/:id
```

---

# 65. Metadata

```text
POST /api/content/:id/metadata/resolve

GET /api/content/:id/metadata
```

---

# 66. Publish

```text
POST /api/content/:id/publications

POST /api/publications/:id/publish

POST /api/publications/:id/retry
```

---

# 67. Suggested SvelteKit Structure

```text
apps/web/src/

  routes/

    +layout.svelte

    dashboard/

    content/

      +page.svelte

      new/

      [id]/

        +page.svelte

        outputs/

        caption/

        publishing/

    templates/

    publishing/

    settings/


  lib/

    components/

      content/

      carousel/

      video/

      caption/

      publishing/

      assets/

    server/

      db/

      services/

      repositories/

      auth/

    schemas/

    stores/
```

---

# 68. Worker Structure

```text
apps/worker/src/

  index.ts

  queue/

  jobs/

    ingest-source.ts

    download-media.ts

    normalize-media.ts

    render-video.ts

    render-carousel.ts

    generate-caption.ts

    resolve-metadata.ts

    publish-instagram.ts

    publish-facebook.ts

    publish-tiktok.ts
```

---

# 69. Video Renderer Structure

```text
apps/video-renderer/

  src/

    compositions/

    templates/

      news-basic/

      gaming-news/

      anime-news/

    components/

    render.ts
```

---

# 70. Carousel Renderer Structure

```text
apps/image-renderer/

  src/

    templates/

      mokultur-editorial/

        Cover.svelte

        TextImage.svelte

        Quote.svelte

        Closing.svelte

    render.ts

    server.ts
```

---

# 71. Shared Template Definition

Template registry:

```ts
export const templates = {
  "mokultur-editorial-v1": {
    type: "carousel",

    slideTypes: {
      cover: CoverSlide,
      textImage: TextImageSlide,
      quote: QuoteSlide,
      closing: ClosingSlide,
    },
  },
};
```

---

# 72. Database Tables

Initial database:

```text
users

contents

content_outputs

media_assets

templates

carousel_slides

renders

caption_profiles

captions

content_metadata

social_accounts

publications

approvals

jobs

audit_logs
```

---

# 73. Social Accounts

```text
social_accounts
```

Schema:

```text
id
platform
display_name
external_account_id
credential_data
credential_expires_at
metadata
is_active
created_at
updated_at
```

Credential harus encrypted.

---

# 74. Security

Never expose:

```text
API key
Access token
Refresh token
Client secret
```

ke frontend.

Secrets hanya digunakan server side.

---

# 75. Audit Logging

Event examples:

```text
content.created

source.imported

output.created

carousel.slide.created

carousel.slide.updated

render.started

render.completed

caption.generated

caption.edited

content.approved

publication.created

publication.completed

publication.failed
```

---

# 76. MVP Scope

## Content

```text
Create Content

Import X URL

Manual Upload
```

## Carousel

```text
1 Carousel Template

Cover Slide

Text + Image Slide

Quote Slide

Closing Slide

Add Slide

Delete Slide

Duplicate Slide

Reorder Slide

Edit Content

Render PNG
```

## Video

```text
1 Video Template

FFmpeg Normalization

Remotion Render

Video Preview
```

## Caption

```text
MOKULTUR CAPTION profile

Trigger detection

Context input

Metadata resolver

Structured generation

Validation

Manual editing

Version history
```

## Publishing

```text
Instagram

Facebook

TikTok
```

Dengan platform compatibility sesuai output type.

---

# 77. Development Phase 1

## Foundation

Implement:

```text
Monorepo

SvelteKit

PostgreSQL

Drizzle

Authentication

Content

Storage Provider

Job Worker
```

Result:

```text
User dapat membuat content.
```

---

# 78. Development Phase 2

## Source & Assets

Implement:

```text
X Adapter

Upload Adapter

Media Download

R2

Asset Library
```

Result:

```text
X URL
↓
Content
↓
Media Assets
```

---

# 79. Development Phase 3

## Carousel

Implement:

```text
Carousel Output

Slides

Template Driven Editor

HTML Renderer

Playwright Screenshot

R2 Output
```

Result:

```text
Content
↓
Carousel Editor
↓
Rendered Slides
```

Target fase ini adalah menggantikan workflow Canva carousel.

---

# 80. Development Phase 4

## Video

Implement:

```text
Video Output

FFmpeg

Remotion

Video Template

Preview
```

Target fase ini adalah menggantikan workflow Canva video/reel.

---

# 81. Development Phase 5

## MOKULTUR Caption

Implement:

```text
Caption Profile

Trigger Detection

Metadata Resolver

MOKULTUR Structured Prompt

Validation

Caption Editor

Caption Versioning
```

---

# 82. Development Phase 6

## Publishing

Implement:

```text
Social Accounts

Instagram Publisher

Facebook Publisher

TikTok Publisher

Approval

Publish

Retry

Scheduling
```

---

# 83. Development Phase 7

## Polish

Implement:

```text
Dashboard

Publishing Calendar

Render History

Audit Logs

Job Monitoring

Error UI
```

---

# 84. MVP User Flow

Final MVP workflow:

```text
Create Content
↓
Paste X URL
↓
Import
↓
Source & Media tersimpan
↓
Choose Output
│
├── Carousel
│
│   ↓
│   Select Template
│   ↓
│   Edit Slides
│   ↓
│   Render
│
└── Video
    ↓
    Select Template
    ↓
    Configure
    ↓
    Render

↓

Add Context

↓

MOKULTUR CAPTION

↓

Metadata Resolve

↓

Generate Caption

↓

Edit / Review

↓

Preview Output

↓

Approve

↓

Select Platforms

↓

Publish / Schedule
```

---

# 85. Target Canva Replacement

Aplikasi tidak perlu mereplikasi seluruh fitur Canva.

Target adalah mereplikasi **workflow Canva yang benar benar digunakan**.

Principle:

```text
Do not build Canva.

Build the templates you currently use in Canva.
```

Jika sekarang terdapat misalnya:

```text
5 carousel templates
3 reel templates
```

maka implement hanya delapan template tersebut sebagai coded templates.

Hal ini jauh lebih cepat dan lebih maintainable dibanding membuat generic graphic editor.

---

# 86. Future Carousel AI Assistance

Future flow:

```text
Context
+
Article
+
Source
↓
AI Slide Planner
↓
Suggested Carousel
```

Example:

```json
[
  {
    "type": "cover",
    "title": "Perfect Blue..."
  },
  {
    "type": "text_image",
    "heading": "The Pressure of Perfection",
    "body": "..."
  },
  {
    "type": "quote",
    "quote": "..."
  }
]
```

User kemudian mengedit hasilnya.

Jangan auto publish.

---

# 87. Future Content Transformation

Satu context bisa dibuat menjadi:

```text
Content

├── Carousel
├── Reel
├── Story
├── Caption
└── Thread
```

Ini menjadi arah jangka panjang aplikasi.

---

# 88. Recommended Core Model

```text
                        SOURCE
                           │
                           ▼
                    CONTENT
                           │
             ┌─────────────┴─────────────┐
             │                           │
             ▼                           ▼
          ASSETS                      METADATA
             │                           │
             └─────────────┬─────────────┘
                           ▼
                        OUTPUTS
                           │
                ┌──────────┴──────────┐
                │                     │
                ▼                     ▼
            CAROUSEL                VIDEO
                │                     │
                ▼                     ▼
         IMAGE RENDERER          VIDEO RENDERER
                │                     │
                └──────────┬──────────┘
                           │
                           ▼
                        CAPTION
                           │
                           ▼
                         REVIEW
                           │
                           ▼
                        APPROVAL
                           │
                           ▼
                       PUBLISHING
                 ┌─────────┼─────────┐
                 ▼         ▼         ▼
                IG        FB       TikTok
```

---

# 89. Product Philosophy

System harus dibangun berdasarkan tiga prinsip:

## Modular

Source, renderer, caption engine, dan publisher tidak saling bergantung secara langsung.

## Template Driven

Jangan mencoba membuat generic Canva clone pada MVP.

Gunakan coded templates yang bisa dikonfigurasi.

## Automation With Review

Automate repetitive work tetapi selalu sediakan tahap review sebelum publish.

---

# 90. Definition of Done

MVP dianggap selesai ketika workflow berikut dapat dilakukan tanpa Canva:

```text
Paste X URL
↓
Import Media
↓
Create Carousel atau Video
↓
Edit menggunakan predefined template
↓
Render
↓
Generate MOKULTUR CAPTION
↓
Edit Caption
↓
Preview
↓
Approve
↓
Publish ke platform yang dipilih
```

Dan untuk carousel:

```text
Create Carousel
↓
Add/Edit/Reorder Slides
↓
Preview
↓
Render seluruh slide
↓
Publish
```

tanpa harus export, upload, edit, dan download ulang dari Canva.
