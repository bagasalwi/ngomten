# Clips and audio in the Reels editor (tahap 3d, 6 and 7)

**Goal:** cut, split and join video and shape its sound in every reel design, with the preview and
the render agreeing.

**Spec:** `docs/editor-kanvas-timeline.md`, tahap 3d, 6 and 7. Bagas said "Langsung" on 22 Dec 2026:
do them in that order; the choices below are the builder's.

## Decisions

1. **Seconds are always the source video's.** Lyric lines, subtitles, Waktu kartu, inserts, a quote's
   voice and the cover's frame are stored in the main video's own seconds, whatever is cut, dropped or
   moved. One pure mapping turns them into the reel's seconds, for the render and for what the preview
   draws over the reel's length. Nothing is rewritten when a cut changes, so a cut can be undone.
   (The spec said "waktu hasil susunan"; storing that would rewrite every subtitle on each cut and
   detach text from the picture it belongs to.)
2. **Pieces of one video** (6a): `config.mediaPieces`, an ordered list of `{ start, end }`, played one
   after another. Absent: the plain cut (`mediaTrimStart` / `mediaTrimEnd`), which stays written as the
   pieces' outer bounds so readers that do not know pieces still show something close.
3. **Several videos** (6b): joined by the worker into one new video of the content, which becomes the
   main media. Every design, subtitles, cover, the timeline and pieces then work on it as on any video.
   The first video sets the frame; the others are fitted inside it.
4. **ffmpeg:** pieces are extra inputs of the same file (`-ss`, `-t`), concatenated in front of the
   design's graph. No intermediate file, no second encode, and no design knows about it. Like
   subtitles, audio is one step over the finished command.
5. **No preview proxy and no thumbnails on the Video row** in this round: the wave and the playhead
   place a cut well enough. WebCodecs only if the jump between pieces proves too rough.
6. **Audio** (7): `config.audio` with the source's volume, mute and fades, and one uploaded music
   track (volume, start in the song, fades, ducking under speech by sidechain compression).

## Constraints

- Without the new keys the ffmpeg command is byte for byte the one it is today (tested).
- 180 seconds at most, as now; a piece is 0.5 s at least; pieces never overlap.
- Render nodes must accept the commands (`apps/render-node` checks options and filters).
- `apps/android` is not touched.

## Order

- **3d** cut in every design: `video-trim.ts` (`reelKeptRange`, `cutConfig`), the builders, the six
  previews, `VideoTimeline`. Tests: `video_trim`, `video_cut_render`, `video_cut_browser`.
- **6a core** `media-pieces.ts`: normalise pieces, split, drop, move, trim an edge; map moments, windows
  and timed lines into the reel. Reels Card and Classic White go through the same mapping.
- **6a render** `withPieces(args, …)`; real ffmpeg tests with coloured seconds.
- **6a editor** pieces on the Video row, Belah (S) and Delete, a Susunan list in Potong video, playback
  that follows the pieces, the clock counting the reel.
- **6b** join job, its route, Gabung video in Gambar / Video.
- **7** audio core, render step, preview sound, Audio task and row.

Each step: a failing test first, `bun run check` at 0/0, `DESIGN.md` in the same commit, a deploy per
tahap.

## Review focus

- A subtitle that spans a dropped part: shown on both sides, not lost, not shown twice at once.
- A split without a drop must change nothing in the render.
- A video without sound, joined or cut.
- Portrait and landscape videos joined.
- Music longer and shorter than the reel; a reel whose source is muted.
