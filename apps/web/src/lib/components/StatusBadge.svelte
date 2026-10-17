<script lang="ts" module>
  export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";
  /** Tabler status colours used by the pages before shadcn → tone. */
  export const TONE_FROM_COLOR: Record<string, StatusTone> = { secondary: "neutral", blue: "info", azure: "info", green: "success", yellow: "warning", orange: "warning", red: "danger" };
</script>

<script lang="ts">
  import { Badge } from "$lib/components/ui/badge/index.js";
  import { cn } from "$lib/utils.js";

  /** A status pill: outline badge with a coloured dot (the colour is never the only signal; the label says it). */
  let { tone = "neutral", label, class: className = "" }: { tone?: StatusTone; label: string; class?: string } = $props();

  const DOT: Record<StatusTone, string> = {
    neutral: "bg-muted-foreground/60",
    info: "bg-blue-500",
    success: "bg-emerald-500",
    warning: "bg-amber-500",
    danger: "bg-red-500",
  };
</script>

<Badge variant="outline" class={cn("shrink-0 gap-1.5 font-normal", className)}>
  <span class={cn("size-1.5 rounded-full", DOT[tone])} aria-hidden="true"></span>{label}
</Badge>
