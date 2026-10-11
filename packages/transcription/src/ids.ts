/** One speech transcript row per source asset: re-running transcription updates the same row. */
export function speechTranscriptId(contentId: string, assetId: string | null | undefined): string {
  return assetId ? `trs_speech_${assetId}` : `trs_speech_${contentId}_none`;
}
