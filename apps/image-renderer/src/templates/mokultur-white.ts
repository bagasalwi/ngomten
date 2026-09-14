import { getClassicWhiteLayout, getClassicWhiteVariant, type ClassicWhiteVariant } from "@mokusocial/template-engine";

export interface ClassicWhiteSlideInput {
  width: number;
  height: number;
  variantId?: ClassicWhiteVariant;
  imageUrl?: string;
  headline?: string;
  category?: string;
  summary?: string;
  source?: string;
  slideNumber: number;
  totalSlides: number;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]!));
}

export function renderClassicWhiteSlideHtml(input: ClassicWhiteSlideInput): string {
  const variant = getClassicWhiteVariant(input.variantId);
  const layout = getClassicWhiteLayout(input.width, input.height, variant.id);
  const image = input.imageUrl ? `<img src="${escapeHtml(input.imageUrl)}" alt="Visual berita" />` : `<div class="missing-image">Pilih gambar untuk slide ini</div>`;
  const summary = variant.showSubtitle && input.summary ? `<p class="summary">${escapeHtml(input.summary)}</p>` : "";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
*{box-sizing:border-box}html,body{margin:0;width:${input.width}px;height:${input.height}px;overflow:hidden}body{font-family:Inter,Arial,sans-serif;background:#fff;color:#050505}.wrap{position:relative;width:100%;height:100%}.box{position:absolute;overflow:hidden}.header{display:flex;align-items:center;justify-content:space-between;font-size:${Math.round(input.width * 0.024)}px;font-weight:800;letter-spacing:.08em}.logo{font-size:${Math.round(input.width * 0.03)}px;letter-spacing:.14em}.badge{display:inline-flex;align-items:center;height:100%;padding:0 ${Math.round(input.width * 0.018)}px;background:#F1FF32;border-radius:4px;font-size:${Math.round(input.width * 0.019)}px;letter-spacing:.03em}.media{border-radius:${Math.round(input.width * 0.025)}px;background:#f3f4f6;display:flex;align-items:center;justify-content:center}.media img{width:100%;height:100%;object-fit:cover}.missing-image{font-size:24px;color:#64748b}.headline{font-size:${Math.round(input.width * 0.052)}px;line-height:1.08;font-weight:800;letter-spacing:-.035em}.summary{margin:0;color:#475569;font-size:${Math.round(input.width * 0.022)}px;line-height:1.35}.source{font-size:${Math.round(input.width * 0.014)}px;color:#64748b;line-height:1.2}.footer{display:flex;align-items:center;justify-content:space-between;font-weight:800;font-size:${Math.round(input.width * 0.014)}px;letter-spacing:.08em}.rule{height:2px;background:#0b0b0b;opacity:.12;margin-bottom:8px}
</style></head><body><main class="wrap">
<div class="box header" style="left:${layout.header.x}px;top:${layout.header.y}px;width:${layout.header.width}px;height:${layout.header.height}px"><span class="logo">MOKULTUR</span><span>${input.slideNumber}/${input.totalSlides}</span></div>
<div class="box media" style="left:${layout.media.x}px;top:${layout.media.y}px;width:${layout.media.width}px;height:${layout.media.height}px">${image}</div>
<div class="box badge" style="left:${layout.badge.x}px;top:${layout.badge.y}px;width:${layout.badge.width}px;height:${layout.badge.height}px">${escapeHtml(input.category || "KULTUR")}</div>
<div class="box headline" style="left:${layout.headline.x}px;top:${layout.headline.y}px;width:${layout.headline.width}px;height:${layout.headline.height}px">${escapeHtml(input.headline || "Judul Berita")}</div>
<div class="box summary" style="left:${layout.summary.x}px;top:${layout.summary.y}px;width:${layout.summary.width}px;height:${layout.summary.height}px">${summary}</div>
<div class="box source" style="left:${layout.source.x}px;top:${layout.source.y}px;width:${layout.source.width}px;height:${layout.source.height}px"><div class="rule"></div>${escapeHtml(input.source || "")}</div>
<div class="box footer" style="left:${layout.footer.x}px;top:${layout.footer.y}px;width:${layout.footer.width}px;height:${layout.footer.height}px"><span>KNOW YOUR CULTURE</span><span>@MOKULTUR</span></div>
</main></body></html>`;
}
