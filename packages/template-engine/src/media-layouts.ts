/**
 * The photo area of a page holding one photo, two (side by side or stacked) or a second photo in
 * a circle. Shared by Cinema, Notes and News Poster (Classic and Spotlight draw their own in
 * editorial-designs.ts). Markup and CSS appear only when a page uses a layout other than one photo.
 */
import { imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";
import { circlePositionOf, escapeEditorialText as esc, mediaLayoutOf, type EditorialInput, type MediaLayout } from "./editorial-designs";

const crop = (value: unknown) => Number.isFinite(Number(value)) ? Math.min(100, Math.max(0, Number(value))) : 50;

/** The layout a page asks for, or "single". */
export const pageMediaLayout = (input: Pick<EditorialInput, "mediaLayout">): MediaLayout => mediaLayoutOf(input.mediaLayout);

/** The photos inside the design's photo box (which stays the box, without slot attributes). */
export function mediaLayoutMarkup(input: EditorialInput, slots: SlideSlots, fit = "cover"): string {
  const layout = pageMediaLayout(input);
  const photo = (url: string | undefined, key: "image" | "secondaryImage", label: string, x?: number, y?: number, extra = "") => url
    ? `<div class="ml-photo ${extra}"${slideSlotAttrs(slots, key, label, false)}><img src="${esc(url)}" alt="${esc(label)}" style="object-fit:${fit};object-position:${crop(x)}% ${crop(y)}%"></div>`
    : `<div class="ml-photo ml-photo--empty ${extra}"${slideSlotAttrs(slots, key, label, true)}>${slots.on ? imageSlotPlaceholder(true, "inset:0") : ""}</div>`;
  if (layout === "split-x" || layout === "split-y") {
    return `<div class="ml ml--${layout}">${photo(input.imageUrl, "image", "Foto 1", input.cropX, input.cropY)}${photo(input.secondaryImageUrl, "secondaryImage", "Foto 2", input.secondaryCropX, input.secondaryCropY)}</div>`;
  }
  // Circle: the main photo fills the box, the second sits in a round inset at the chosen corner.
  return `<div class="ml">${photo(input.imageUrl, "image", "Foto utama", input.cropX, input.cropY)}${input.secondaryImageUrl || slots.on ? photo(input.secondaryImageUrl, "secondaryImage", "Foto bulat", input.secondaryCropX, input.secondaryCropY, `ml-circle ml-circle--${circlePositionOf(input.circlePosition)}`) : ""}</div>`;
}

/** CSS for mediaLayoutMarkup; `line` divides two photos, `ring` borders the circle. */
export function mediaLayoutCss(line: string, ring: string): string {
  return `.ml{position:absolute;inset:0;display:grid}.ml--split-x{grid-template-columns:1fr 1fr}.ml--split-y{grid-template-rows:1fr 1fr}.ml-photo{position:relative;min-width:0;min-height:0;overflow:hidden;background:rgba(0,0,0,.08)}.ml-photo img{width:100%;height:100%;display:block}.ml--split-x .ml-photo+.ml-photo{border-left:.3cqw solid ${line}}.ml--split-y .ml-photo+.ml-photo{border-top:.3cqw solid ${line}}.ml-circle{position:absolute;width:32%;aspect-ratio:1;border-radius:50%;border:.46cqw solid ${ring}}.ml-circle--bottom-right{right:5%;bottom:7%}.ml-circle--top-right{right:5%;top:7%}.ml-circle--bottom-left{left:5%;bottom:7%}`;
}
