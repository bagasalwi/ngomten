import { IMAGE_BASE_SLIDE_TYPES, MOKULTUR_WHITE_IMAGES } from "./classic-white";
import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { PLUS_JAKARTA_SANS_FONT_FACE } from "./fonts/plus-jakarta-sans";
import { IMAGE_SLOT_MESSAGE, imageSlotAddRow, imageSlotHead, imageSlotPlaceholder, slideSlotAddButton, slideSlotAttrs, type SlideSlotKey, type SlideSlots } from "./image-slots";
import { EMPTY_BRAND, brandLogos, type WorkspaceBrand } from "./brand";
import { designOverrideCss, elementOffset, mediaSizeOf } from "./design-overrides";
import { editorialFontCss } from "./editorial-style";

/**
 * The clean templates (see clean-templates.ts): Kutipan + Gambar and Judul Foto, 4:5, Plus Jakarta
 * Sans, the workspace's logo top left. Every page of a carousel takes its template's layout; the
 * title is the slide's headline (slideEditorialCopy), the second text its summary.
 *
 * Kutipan + Gambar: white page, the quote between curly marks (normal weight, **phrases** extra
 * bold), then one picture or two side by side in a thin ink frame, an optional caption and credit.
 * Judul Foto: the photo over the top 2/3 fading into black, the credit at its lower right, a lead
 * line and a very large headline (a **word** in the brand highlight colour).
 *
 * Everything can be changed from the editor (design-overrides.ts): the optional category tag, every
 * text's font, size, weight, colour and alignment, the page colour, the logo (which, size, side,
 * hidden), the picture's size, frame, corners and fade, and where each element sits.
 *
 * Picture pages (clean-templates.ts CLEAN_PHOTO_PAGES) keep the page's colours, logo and frames:
 * "Gambar saja" fills the area under the logo with one or two pictures, "Teks + gambar" puts a text
 * above one to four. In the editor preview a line between the first two rows (or columns) can be
 * dragged; the document posts the new split (PHOTO_SPLIT_MESSAGE) and the editor saves it.
 */
export * from "./clean-templates";
import { CLEAN_PHOTO_LIMIT, CLEAN_TEMPLATES, EVENT_STATS_MAX, PHOTO_SPLIT, PHOTO_SPLIT_MESSAGE, cleanLayoutFor, cleanPhotoGrid, isCleanEventPage, isCleanPhotoPage, parseRundownLine, photoArrangeOf, photoSplitOf, type CleanLayout } from "./clean-templates";

const asset = (key: string, label: string, required = false) => ({ key, label, type: "asset" as const, ...(required ? { required: true } : {}) });
/** The picture pages' slide types (added from "Tambah halaman"). */
const CLEAN_PHOTO_SLIDE_TYPES = {
  photos: { type: "photos", name: "Gambar saja", description: "One or two pictures, stacked or side by side; no text.", defaultContent: { image: "", secondaryImage: "", source: "" }, fields: [asset("image", "Gambar 1", true), asset("secondaryImage", "Gambar 2"), { key: "source", label: "Source Attribution", type: "text" as const }] },
  product: { type: "product", name: "Produk", description: "A product photo with its name, a short description and an optional price line.", defaultContent: { badge: "", heading: "", body: "", productInfo: "", image: "", source: "" }, fields: [asset("image", "Foto produk", true), { key: "heading", label: "Nama produk", type: "text" as const }, { key: "body", label: "Deskripsi singkat", type: "textarea" as const }, { key: "productInfo", label: "Harga / info", type: "text" as const }, { key: "source", label: "Source Attribution", type: "text" as const }] },
  eventCover: { type: "eventCover", name: "Sampul event", description: "An event photo with a live chip, the event name, its date and venue.", defaultContent: { badge: "Liputan", heading: "", eventDate: "", eventPlace: "", image: "", source: "" }, fields: [asset("image", "Foto event", true), { key: "heading", label: "Nama event", type: "text" as const }, { key: "eventDate", label: "Tanggal", type: "text" as const }, { key: "eventPlace", label: "Lokasi", type: "text" as const }, { key: "source", label: "Source Attribution", type: "text" as const }] },
  eventRecap: { type: "eventRecap", name: "Rekap foto", description: "An event's photos afterwards: a label and title over a mosaic of up to four.", defaultContent: { badge: "Rekap", heading: "", image: "", secondaryImage: "", tertiaryImage: "", quaternaryImage: "", source: "" }, fields: [{ key: "heading", label: "Judul", type: "text" as const }, asset("image", "Foto 1", true), asset("secondaryImage", "Foto 2"), asset("tertiaryImage", "Foto 3"), asset("quaternaryImage", "Foto 4"), { key: "source", label: "Source Attribution", type: "text" as const }] },
  eventMoment: { type: "eventMoment", name: "Momen", description: "A moment: photo with a time chip and a short story.", defaultContent: { momentLabel: "", heading: "", image: "", source: "" }, fields: [asset("image", "Foto momen", true), { key: "momentLabel", label: "Label momen", type: "text" as const }, { key: "heading", label: "Cerita", type: "text" as const }, { key: "source", label: "Source Attribution", type: "text" as const }] },
  eventStats: { type: "eventStats", name: "Angka event", description: "Up to four big numbers with their labels.", defaultContent: { badge: "", heading: "", stats: [], body: "", source: "" }, fields: [{ key: "heading", label: "Judul", type: "text" as const }, { key: "body", label: "Catatan", type: "textarea" as const }, { key: "source", label: "Source Attribution", type: "text" as const }] },
  eventSpotlight: { type: "eventSpotlight", name: "Sorotan", description: "A cosplayer or guest: portrait photo beside name, description and account.", defaultContent: { badge: "Cosplayer", heading: "", body: "", handle: "", image: "", source: "" }, fields: [asset("image", "Foto", true), { key: "heading", label: "Nama", type: "text" as const }, { key: "body", label: "Keterangan", type: "textarea" as const }, { key: "handle", label: "Akun", type: "text" as const }, { key: "source", label: "Source Attribution", type: "text" as const }] },
  eventRundown: { type: "eventRundown", name: "Rundown", description: "Times and activities, one per line.", defaultContent: { badge: "", heading: "", body: "", source: "" }, fields: [{ key: "heading", label: "Judul", type: "text" as const }, { key: "body", label: "Acara", type: "textarea" as const }, { key: "source", label: "Source Attribution", type: "text" as const }] },
  textPhotos: { type: "textPhotos", name: "Teks + gambar", description: "A text above one to four pictures.", defaultContent: { badge: "", heading: "", image: "", secondaryImage: "", tertiaryImage: "", quaternaryImage: "", source: "" }, fields: [{ key: "heading", label: "Heading", type: "text" as const }, asset("image", "Gambar 1", true), asset("secondaryImage", "Gambar 2"), asset("tertiaryImage", "Gambar 3"), asset("quaternaryImage", "Gambar 4"), { key: "source", label: "Source Attribution", type: "text" as const }] },
};

/** Registry entries (templateRegistry): 4:5 like the other feed posts. */
export const CLEAN_TEMPLATE_DEFINITIONS = CLEAN_TEMPLATES.map((template) => ({
  ...MOKULTUR_WHITE_IMAGES,
  id: template.id,
  slug: template.slug,
  name: template.name,
  dimensions: { width: 1080, height: 1350 },
  // No category on these pages: new pages start without the "KULTUR" seed.
  slideTypes: {
    ...Object.fromEntries(Object.entries(IMAGE_BASE_SLIDE_TYPES).map(([key, type]) => [key, { ...type, defaultContent: { ...(type.defaultContent || {}), ...("badge" in (type.defaultContent || {}) ? { badge: "" } : {}) } }])) as typeof IMAGE_BASE_SLIDE_TYPES,
    ...CLEAN_PHOTO_SLIDE_TYPES,
  },
}));

export interface CleanInput {
  layout?: CleanLayout;
  templateId?: string;
  /** The page's slide type: "photos" and "textPhotos" are the picture pages; any other draws the layout. */
  slideType?: string;
  headline?: string;
  summary?: string;
  /** The optional category, a tag above the text. */
  badge?: string;
  source?: string;
  imageUrl?: string;
  cropX?: number;
  cropY?: number;
  secondaryImageUrl?: string;
  secondaryCropX?: number;
  secondaryCropY?: number;
  /** Picture pages' third and fourth pictures. */
  tertiaryImageUrl?: string;
  tertiaryCropX?: number;
  tertiaryCropY?: number;
  quaternaryImageUrl?: string;
  quaternaryCropX?: number;
  quaternaryCropY?: number;
  /** Each picture's zoom (1–2.5, content cropZoom, secondaryCropZoom…), in slot order; 1 or empty = none. */
  zooms?: Array<number | undefined>;
  /** Picture pages: the first row's (or column's) share, percent, and the arrangement. */
  photoSplit?: number;
  photoArrange?: string;
  /** "Produk" pages: the price or availability line under the description. */
  productInfo?: string;
  /** Event pages: Sampul event's date and venue, Momen's chip, Sorotan's account, Angka event's numbers. */
  event?: { date?: string; place?: string; label?: string; handle?: string; stats?: Array<{ value?: string; label?: string }> };
  style?: Record<string, any>;
  imageSlots?: boolean;
  slideId?: string;
  logoUrl?: string;
  logoAltUrl?: string;
  brand?: WorkspaceBrand;
  fontOrigin?: string;
}

// Sizes are px on the 1080-wide canvas; the document scales with its width (cqw).
const u = (px: number) => `${+(px / 10.8).toFixed(4)}cqw`;
/** Text and picture sizes shrink together (--k) when a long text would overflow the page. */
const t = (px: number) => `calc(var(--k, 1) * ${+(px / 10.8).toFixed(4)}cqw)`;
const crop = (value?: number) => (Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50);
const hex = (value: unknown) => (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : null);
const num = (value: unknown, min: number, max: number, fallback: number) => (Number.isFinite(Number(value)) && value !== null && value !== "" ? Math.max(min, Math.min(max, Number(value))) : fallback);
/** A zoom factor worth drawing (above 1, at most 2.5), else 0. */
const zoomOf = (value: unknown) => { const n = Number(value); return Number.isFinite(n) && n > 1.001 ? Math.min(2.5, n) : 0; };

/** What the editor's controls change here (and the text parts, through designOverrideCss). */
const SELECTORS = {
  headline: ".quote,.judul", summary: ".caption,.lead", source: ".credit,.credit-line", category: ".tag",
  logo: ".logos", text: ".fitbox", media: ".pics,.pic--top,.fade",
} as const;
/** Picture pages: their text and picture grid (other pages keep the selectors above, byte for byte). */
const PHOTO_SELECTORS = { ...SELECTORS, headline: ".ptext", media: ".pgrid" } as const;
/** Product pages: the name, the description and the photo. */
const PRODUCT_SELECTORS = { ...SELECTORS, headline: ".pname", summary: ".pdesc", media: ".pgrid" } as const;
/** Event pages: the name or story, the second texts (date and venue, description, activities) and the photo. */
const EVENT_SELECTORS = { ...SELECTORS, headline: ".ename,.etext", summary: ".evalue,.pdesc,.eact", media: ".pgrid,.espot" } as const;

export function renderCleanHtml(input: CleanInput): string {
  const style = input.style || {};
  const layout: CleanLayout = style.cleanLayout === "judul-foto" || style.cleanLayout === "kutipan" ? style.cleanLayout : cleanLayoutFor(input.templateId) || "kutipan";
  const judul = layout === "judul-foto";
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const headline = (input.headline || "").trim();
  const summary = (input.summary || "").trim();
  const source = (input.source || "").trim();
  const badge = style.categoryVisible === false ? "" : (input.badge || "").trim();
  const brand = input.brand || EMPTY_BRAND;
  const highlight = /^#[0-9a-f]{6}$/i.test(String(brand.highlight || "")) ? brand.highlight : "#F1FF32";
  const logoShown = style.logoVisible !== false && style.logoVariant !== "none";
  const logos = logoShown ? brandLogos({ brand, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, style.logoVariant || "mokultur")
    .map((logo) => `<img src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("") : "";

  // Page, logo and picture choices (the design's own values when the page style has none).
  const background = hex(style.backgroundColor);
  const logoScale = num(style.logoScale, 0.4, 1.8, 1);
  const logoPosition = ["center", "right"].includes(style.logoPosition) ? style.logoPosition : "left";
  const size = mediaSizeOf(style) / 100;
  const photoHeight = Math.round(900 * size);
  const pictureHeight = Math.round(560 * size);
  const fade = num(style.gradientStrength, 0, 100, 60);
  const fadeHeight = Math.round(410 * fade / 60);
  const frame = num(style.mediaBorder, 0, 20, 4);
  const frameColor = hex(style.headline?.color) || "#141414";
  const radius = num(style.mediaRadius, 0, 100, 0);
  const fit = style.mediaFit === "contain" ? "contain" : "cover";
  const tagAlign = ["center", "right"].includes(style.category?.textAlign) ? style.category.textAlign : "left";
  const tag = badge ? `<p class="tag-row" style="text-align:${tagAlign}"><span class="tag category">${esc(badge)}</span></p>` : "";

  const zooms = input.zooms || [];
  const ZOOM_INDEX: Record<string, number> = { image: 0, secondaryImage: 1, tertiaryImage: 2, quaternaryImage: 3 };
  // A zoomed picture grows from its focus point, as in the editor's focus pad.
  const zoomCss = (key: SlideSlotKey, x: number | undefined, y: number | undefined) => { const z = zoomOf(zooms[ZOOM_INDEX[key]]); return z ? `;transform:scale(${z});transform-origin:${crop(x)}% ${crop(y)}%` : ""; };
  const picture = (key: SlideSlotKey, url: string | undefined, x: number | undefined, y: number | undefined, label: string, cls = "") => url
    ? `<div class="pic photo ${cls}"${slideSlotAttrs(slots, key, label, false)}><img src="${esc(url)}" alt="" style="object-position:${crop(x)}% ${crop(y)}%${zoomCss(key, x, y)}"></div>`
    : `<div class="pic photo pic--empty ${cls}"${slideSlotAttrs(slots, key, label, true, key === "secondaryImage" ? { optional: true } : {})}>${slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : `<span>${label}</span>`}</div>`;
  const photoPage = isCleanPhotoPage(input.slideType) ? input.slideType : null;
  const productPage = input.slideType === "product";
  const eventPage = isCleanEventPage(input.slideType) ? input.slideType : null;

  let body: string;
  let splitScript = "";
  if (photoPage) {
    // The filled pictures in slot order (an emptied middle one closes up); an empty page shows the first slot.
    const all = [
      { key: "image" as const, url: input.imageUrl, x: input.cropX, y: input.cropY },
      { key: "secondaryImage" as const, url: input.secondaryImageUrl, x: input.secondaryCropX, y: input.secondaryCropY },
      { key: "tertiaryImage" as const, url: input.tertiaryImageUrl, x: input.tertiaryCropX, y: input.tertiaryCropY },
      { key: "quaternaryImage" as const, url: input.quaternaryImageUrl, x: input.quaternaryCropX, y: input.quaternaryCropY },
    ].slice(0, CLEAN_PHOTO_LIMIT[photoPage]);
    const filled = all.filter((photo) => photo.url);
    const shown = filled.length ? filled : all.slice(0, 1);
    const label = (key: string) => `Gambar ${all.findIndex((photo) => photo.key === key) + 1}`;
    const grid = cleanPhotoGrid(shown.length, photoArrangeOf(input.photoArrange, shown.length, photoPage), photoSplitOf(input.photoSplit));
    // In the editor the next empty slot is a "+ Gambar n" button over the area's lower right.
    const next = filled.length && filled.length < all.length ? all.find((photo) => !photo.url) : undefined;
    const add = next ? imageSlotAddRow(slideSlotAddButton(slots, next.key, label(next.key)), "position:absolute;right:2%;bottom:2%;z-index:3") : "";
    // The split line (editor only, two pictures or more): drag it to share the area differently.
    const handle = slots.on && grid.axis ? `<div class="psplit psplit--${grid.axis}" role="separator" aria-orientation="${grid.axis === "y" ? "horizontal" : "vertical"}" aria-label="Seret untuk mengubah pembagian gambar" aria-valuenow="${photoSplitOf(input.photoSplit)}" aria-valuemin="${PHOTO_SPLIT.min}" aria-valuemax="${PHOTO_SPLIT.max}"><span>${photoSplitOf(input.photoSplit)}%</span></div>` : "";
    if (handle) splitScript = PHOTO_SPLIT_SCRIPT;
    const cells = shown.map((photo, index) => picture(photo.key, photo.url, photo.x, photo.y, label(photo.key), index > 0 ? "" : grid.wide ? "pic--wide" : grid.tall ? "pic--tall" : "")).join("");
    // The editor's split line reads its slide, axis and tracks from here.
    const splitData = handle ? ` data-slide="${esc(slots.slideId || "")}" data-split-axis="${grid.axis}" data-split-tracks="${grid.tracks}"` : "";
    const pictures = `<div class="pgrid" style="grid-template-columns:${grid.columns};grid-template-rows:${grid.rows}"${splitData}>${cells}${handle}${add}</div>`;
    // Teks + gambar and Rekap foto carry a label and a text above the pictures.
    const withText = photoPage !== "photos";
    const text = withText && headline ? `<p class="ptext headline">${formatEditorialText(headline)}</p>` : "";
    const inset = judul ? 108 : 86;
    const logoBottom = judul ? 172 : 128;
    const top = logos ? logoBottom + (!withText || (!text && !tag) ? 48 : 78) : inset;
    body = `<main class="clean ${judul ? "clean-judul" : "clean-kutipan"} clean-photos${photoPage === "eventRecap" ? " clean-eventRecap" : ""}" data-design="clean">
      ${logos ? `<div class="logos ${judul ? "logos--judul" : "logos--kutipan"}">${logos}</div>` : ""}
      <div class="fitbox" style="left:${u(inset)};right:${u(inset)};top:${u(top)};bottom:${u(96)};justify-content:flex-start"><div class="fit-inner pcol">
        ${withText ? tag : ""}
        ${text}
        ${pictures}
        ${source ? `<p class="credit-line source">${esc(source)}</p>` : ""}
      </div></div>
    </main>`;
  } else if (eventPage) {
    const ev = input.event || {};
    const inset = judul ? 108 : 86;
    const top = logos ? (judul ? 172 : 128) + 48 : inset;
    const name = headline ? `<h2 class="ename headline">${formatEditorialText(headline)}</h2>` : "";
    const credit = source ? `<p class="credit-line source">${esc(source)}</p>` : "";
    const photo = (cls: string, label: string, chip = "") => `<div class="pgrid ${cls}">${picture("image", input.imageUrl, input.cropX, input.cropY, label)}${chip}</div>`;
    let inner: string;
    if (eventPage === "eventCover") {
      // The category is the live chip on the photo ("● Liputan").
      const chip = badge ? `<span class="tag category echip"><i aria-hidden="true"></i>${esc(badge)}</span>` : "";
      const info = ([["Tanggal", ev.date], ["Lokasi", ev.place]] as const).filter(([, value]) => (value || "").trim())
        .map(([label, value]) => `<div><span class="elabel">${label}</span><span class="evalue summary">${esc((value || "").trim())}</span></div>`).join("");
      inner = `${photo("pgrid--event", "Foto event", chip)}${name}${info ? `<div class="einfo">${info}</div>` : ""}${credit}`;
    } else if (eventPage === "eventMoment") {
      const label = (ev.label || "").trim();
      inner = `${photo("pgrid--event", "Foto momen", label ? `<span class="tag category echip echip--low">${esc(label)}</span>` : "")}${headline ? `<p class="etext headline">${formatEditorialText(headline)}</p>` : ""}${credit}`;
    } else if (eventPage === "eventSpotlight") {
      const handle = (ev.handle || "").trim();
      inner = `<div class="espot">${photo("pgrid--spot", "Foto")}<div class="espot-text">${tag}${name}${summary ? `<p class="pdesc summary">${esc(summary)}</p>` : ""}${handle ? `<p class="pinfo-row"><span class="pinfo">${esc(handle)}</span></p>` : ""}</div></div>${credit}`;
    } else if (eventPage === "eventStats") {
      const stats = (ev.stats || []).map((stat) => ({ value: String(stat?.value || "").trim(), label: String(stat?.label || "").trim() })).filter((stat) => stat.value || stat.label).slice(0, EVENT_STATS_MAX);
      const cells = stats.map((stat) => `<div class="estat"><strong class="enum"><span>${esc(stat.value)}</span></strong>${stat.label ? `<span class="estat-label">${esc(stat.label)}</span>` : ""}</div>`).join("");
      inner = `${tag}${name}${cells ? `<div class="estats estats--${stats.length}">${cells}</div>` : ""}${summary ? `<p class="pdesc summary">${esc(summary)}</p>` : ""}${credit}`;
    } else {
      const rows = summary.split(/\n+/).map((line) => line.trim()).filter(Boolean).slice(0, 10).map(parseRundownLine);
      inner = `${tag}${name}${rows.length ? `<ol class="erun">${rows.map((row) => `<li><span class="etime">${row.time ? `<b>${esc(row.time)}</b>` : ""}</span><span class="eact summary">${esc(row.activity)}</span></li>`).join("")}</ol>` : ""}${credit}`;
    }
    body = `<main class="clean ${judul ? "clean-judul" : "clean-kutipan"} clean-event clean-${eventPage}" data-design="clean">
      ${logos ? `<div class="logos ${judul ? "logos--judul" : "logos--kutipan"}">${logos}</div>` : ""}
      <div class="fitbox" style="left:${u(inset)};right:${u(inset)};top:${u(top)};bottom:${u(96)};justify-content:flex-start"><div class="fit-inner pcol">${inner}</div></div>
    </main>`;
  } else if (productPage) {
    // The product photo fills what the texts leave; a long description makes it shorter.
    const info = (input.productInfo || "").trim();
    const inset = judul ? 108 : 86;
    const top = logos ? (judul ? 172 : 128) + 48 : inset;
    body = `<main class="clean ${judul ? "clean-judul" : "clean-kutipan"} clean-product" data-design="clean">
      ${logos ? `<div class="logos ${judul ? "logos--judul" : "logos--kutipan"}">${logos}</div>` : ""}
      <div class="fitbox" style="left:${u(inset)};right:${u(inset)};top:${u(top)};bottom:${u(96)};justify-content:flex-start"><div class="fit-inner pcol">
        <div class="pgrid pgrid--product">${picture("image", input.imageUrl, input.cropX, input.cropY, "Foto produk")}</div>
        <div class="pbody">
          ${tag}
          ${headline ? `<h2 class="pname headline">${formatEditorialText(headline)}</h2>` : ""}
          ${summary ? `<p class="pdesc summary">${esc(summary)}</p>` : ""}
          ${info ? `<p class="pinfo-row"><span class="pinfo">${esc(info)}</span></p>` : ""}
        </div>
        ${source ? `<p class="credit-line source">${esc(source)}</p>` : ""}
      </div></div>
    </main>`;
  } else if (judul) {
    // The credit and the text follow the photo's bottom edge (900 px high by default).
    body = `<main class="clean clean-judul" data-design="clean">
      ${picture("image", input.imageUrl, input.cropX, input.cropY, "Foto utama", "pic--top")}
      ${fadeHeight > 0 ? `<div class="fade"></div>` : ""}
      ${logos ? `<div class="logos logos--judul">${logos}</div>` : ""}
      ${source ? `<p class="credit">${esc(source)}</p>` : ""}
      <div class="fitbox" style="left:${u(108)};right:${u(108)};top:${u(photoHeight - 240)};bottom:${u(140)};justify-content:flex-end"><div class="fit-inner">
        ${tag}
        ${summary ? `<p class="lead summary">${esc(summary)}</p>` : ""}
        <h1 class="judul" style="${summary ? `margin-top:${u(26)}` : ""}">${formatEditorialText(headline)}</h1>
      </div></div>
    </main>`;
  } else {
    // A quote reads between curly marks; the closing one sits raised and smaller, as in print.
    // "Tanda kutip" off (quoteMarks: false): the text stands as typed.
    const quoted = style.quoteMarks === false || /^[“"«]/.test(headline) ? formatEditorialText(headline) : `<span class="mark">“</span>${formatEditorialText(headline)}<span class="mark mark--close">”</span>`;
    const two = Boolean(input.secondaryImageUrl);
    // The second picture is optional: in the editor an empty one is a "+ Gambar 2" button, not a frame.
    const addSecond = !two && input.imageUrl ? imageSlotAddRow(slideSlotAddButton(slots, "secondaryImage", "Gambar 2"), "position:absolute;right:2%;bottom:3%;z-index:2") : "";
    const pictures = input.imageUrl || two || slots.on
      ? `<div class="pics${two ? " pics--two" : ""}" style="position:relative">${picture("image", input.imageUrl, input.cropX, input.cropY, "Gambar 1")}${two ? picture("secondaryImage", input.secondaryImageUrl, input.secondaryCropX, input.secondaryCropY, "Gambar 2") : ""}${addSecond}</div>`
      : "";
    body = `<main class="clean clean-kutipan" data-design="clean">
      ${logos ? `<div class="logos logos--kutipan">${logos}</div>` : ""}
      <div class="fitbox" style="left:${u(86)};right:${u(86)};top:${u(206)};bottom:${u(96)};justify-content:flex-start"><div class="fit-inner">
        ${tag}
        ${headline ? `<p class="quote headline">${quoted}</p>` : ""}
        ${pictures}
        ${summary ? `<p class="caption">${esc(summary)}</p>` : ""}
        ${source ? `<p class="credit-line source">${esc(source)}</p>` : ""}
      </div></div>
    </main>`;
  }

  const overrides = designOverrideCss(style, photoPage ? PHOTO_SELECTORS : productPage ? PRODUCT_SELECTORS : eventPage ? EVENT_SELECTORS : SELECTORS);
  const logoInset = judul ? 108 : 86;
  // The page's own choices, only where they differ from the design (so an untouched page is unchanged).
  const custom = [
    background ? `.clean-kutipan,.clean-judul{background:${background}}` : "",
    background && judul ? `.fade{background:linear-gradient(180deg,${background}00 0%,${background}B8 55%,${background} 100%)}` : "",
    logoScale !== 1 ? `.logos{height:${u(64 * logoScale)}!important;gap:${u(24 * logoScale)}}.logos img{max-width:${u(360 * logoScale)}}` : "",
    logoPosition !== "left" ? `.logos{left:${u(logoInset)}!important;right:${u(logoInset)};justify-content:${logoPosition === "center" ? "center" : "flex-end"}}` : "",
    // Picture pages share their area by the split instead (Ukuran gambar does not apply).
    size !== 1 && !photoPage && !productPage && !eventPage ? (judul ? `.pic--top{height:${u(photoHeight)}}.credit{top:${u(photoHeight - 304)}}` : `.pic{height:${t(pictureHeight)}}`) : "",
    fadeHeight !== 410 && fadeHeight > 0 ? `.fade{top:${u(photoHeight + 10 - fadeHeight)};height:${u(fadeHeight)}}` : size !== 1 ? `.fade{top:${u(photoHeight - 400)}}` : "",
    frame !== 4 || hex(style.headline?.color) ? `.clean-kutipan .pic{border:${u(frame)} solid ${frameColor}}` : "",
    // Judul Foto's picture pages: frames only when a person sets one.
    photoPage && judul && style.mediaBorder !== undefined && frame > 0 ? `.clean-judul .pgrid .pic{border:${u(frame)} solid ${hex(style.headline?.color) || "#FFFFFF"}}` : "",
    radius ? `.pic{border-radius:${u(radius)}}` : "",
    fit === "contain" ? `.pic img{object-fit:contain}` : "",
    // Moving the category, the credit or the pictures out of the text box must not clip them.
    (["category", "source", "media"] as const).some((part) => { const at = elementOffset(style, part); return at.x || at.y; }) ? `.fitbox{overflow:visible}` : "",
  ].filter(Boolean).join("\n");

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${PLUS_JAKARTA_SANS_FONT_FACE}${overrides.editorialFonts ? editorialFontCss(input.fontOrigin) : ""}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:'Plus Jakarta Sans',Inter,Arial,sans-serif}
  main{position:relative;width:100%;aspect-ratio:1080/1350;overflow:hidden}
  h1,p{margin:0}
  .clean-kutipan{background:#FFFFFF;color:#141414}
  .clean-judul{background:#000000;color:#FFFFFF}
  .logos{position:absolute;display:flex;align-items:center;gap:${u(24)};z-index:3}
  .logos img{height:100%;width:auto;max-width:${u(360)};object-fit:contain}
  .logos--kutipan{left:${u(86)};top:${u(64)};height:${u(64)}}
  .logos--judul{left:${u(108)};top:${u(108)};height:${u(64)}}
  .fitbox{position:absolute;display:flex;flex-direction:column;overflow:hidden;z-index:2}
  .tag-row{margin:0 0 ${u(28)}}
  .tag{display:inline-block;padding:${u(8)} ${u(18)};background:${highlight};color:#141414;font-size:${u(24)};line-height:1.2;font-weight:800;letter-spacing:.1em;text-transform:uppercase;overflow-wrap:anywhere}
  .quote{font-size:${t(68)};line-height:1.2;font-weight:400;letter-spacing:-.025em;overflow-wrap:anywhere}
  .quote strong,.quote b{font-weight:800}.quote em{font-style:italic}
  .mark{font-weight:400}.mark--close{font-size:.62em;vertical-align:.55em;margin-left:.04em}
  .pics{display:grid;grid-template-columns:1fr;gap:${u(10)};margin-top:${t(56)}}
  .pics--two{grid-template-columns:1fr 1fr}
  .pic{position:relative;overflow:hidden;height:${t(560)};border:${u(4)} solid #141414;background:#E9E7E1;display:grid;place-items:center}
  .pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .pic--empty span{font-size:${u(26)};font-weight:700;color:#8A887F;letter-spacing:.08em;text-transform:uppercase}
  .caption{margin-top:${t(28)};font-size:${t(30)};line-height:1.35;font-weight:500;color:#5E5D55}
  .credit-line{margin-top:${t(12)};font-size:${u(22)};line-height:1.3;font-weight:500;color:#8A887F}
  .pic--top{position:absolute;left:0;right:0;top:0;height:${u(900)};border:0}
  .clean-judul .pic--empty{background:#2A2A2A}.clean-judul .pic--empty span{color:#777}
  .fade{position:absolute;left:0;right:0;top:${u(500)};height:${u(410)};background:linear-gradient(180deg,rgba(0,0,0,0) 0%,rgba(0,0,0,.72) 55%,#000 100%);z-index:1}
  .credit{position:absolute;right:${u(108)};top:${u(596)};max-width:${u(620)};font-size:${u(22)};line-height:1.3;font-weight:400;color:rgba(255,255,255,.55);text-align:right;z-index:2}
  .lead{font-size:${t(46)};line-height:1.25;font-weight:400;letter-spacing:-.02em;overflow-wrap:anywhere}
  .judul{font-size:${t(112)};line-height:1.04;font-weight:800;letter-spacing:-.035em;overflow-wrap:anywhere;text-wrap:balance}
  .judul strong,.judul b{font-weight:800;color:${highlight}}${photoPage || productPage || eventPage ? photoPageCss(highlight) : ""}${productPage || eventPage ? productPageCss(highlight) : ""}${eventPage ? eventPageCss(highlight) : ""}
  ${custom}
  ${overrides.css}
  </style>${imageSlotHead(slots.on)}</head><body>${body}${splitScript}
  <script>(async()=>{try{await document.fonts.ready;if(${style.headline?.autoFit !== false}){const boxes=[...document.querySelectorAll('.fitbox')];const over=()=>boxes.some(b=>{const i=b.firstElementChild;return i&&i.offsetHeight>b.clientHeight+1});let k=1;document.documentElement.style.removeProperty('--k');while(over()&&k>0.45){k=Math.round((k-0.03)*100)/100;document.documentElement.style.setProperty('--k',k);}}}finally{document.body.dataset.layoutReady='true';}})();</script></body></html>`;
}

/** Picture pages' CSS (only in their documents, so the other pages keep their exact bytes). */
function photoPageCss(highlight: string): string {
  return `
  .pcol{display:flex;flex-direction:column;min-height:100%}
  .ptext{font-size:${t(52)};line-height:1.25;font-weight:400;letter-spacing:-.02em;overflow-wrap:anywhere}
  .ptext strong,.ptext b{font-weight:800}.ptext em{font-style:italic}
  .clean-judul .ptext strong,.clean-judul .ptext b{color:${highlight}}
  .pgrid{position:relative;display:grid;gap:${u(12)};flex:1 1 0;min-height:${t(360)}}
  .ptext+.pgrid{margin-top:${t(40)}}
  .pgrid .pic{height:auto;min-height:0}
  .pgrid .pic--wide{grid-column:1 / -1}
  .pgrid .pic--tall{grid-row:span 2}
  .clean-eventRecap .ptext{font-size:${t(56)};line-height:1.08;font-weight:800;letter-spacing:-.03em;text-wrap:balance}
  .clean-eventRecap .ptext+.pgrid{margin-top:${t(32)}}
  .clean-judul .pgrid .pic{border:0}
  .clean-photos .credit-line{margin-top:${t(16)}}
  .clean-judul .credit-line{color:rgba(255,255,255,.55)}
  .psplit{position:absolute;z-index:4;display:grid;place-items:center;touch-action:none}
  .psplit--y{left:0;right:0;height:${u(56)};margin-top:${u(-28)};cursor:row-resize}
  .psplit--x{top:0;bottom:0;width:${u(56)};margin-left:${u(-28)};cursor:col-resize}
  .psplit::before{content:"";position:absolute;background:rgba(255,255,255,.95);box-shadow:0 0 0 ${u(2)} rgba(17,17,15,.55);border-radius:${u(4)};opacity:0;transition:opacity .15s}
  .psplit--y::before{left:0;right:0;top:50%;height:${u(6)};margin-top:${u(-3)}}
  .psplit--x::before{top:0;bottom:0;left:50%;width:${u(6)};margin-left:${u(-3)}}
  .psplit span{position:relative;padding:${u(6)} ${u(16)};border-radius:999px;background:#141414;color:#fff;font:700 ${u(22)}/1.2 'Plus Jakarta Sans',Inter,Arial,sans-serif;box-shadow:0 ${u(4)} ${u(14)} rgba(0,0,0,.3)}
  .pgrid:hover .psplit::before,.psplit.is-dragging::before,.psplit:focus-visible::before{opacity:1}`;
}

/** Event pages' CSS (only in their documents). */
function eventPageCss(highlight: string): string {
  return `
  .pgrid--event,.pgrid--spot{grid-template-rows:1fr}
  .pgrid--event{min-height:${t(420)}}
  .echip{position:absolute;left:${u(24)};top:${u(24)};z-index:2;display:inline-flex;align-items:center;gap:${u(10)};box-shadow:0 ${u(4)} ${u(16)} rgba(0,0,0,.18)}
  .echip i{display:block;width:${u(14)};height:${u(14)};border-radius:50%;background:#E5372C}
  .echip--low{top:auto;bottom:${u(24)}}
  .ename{margin:${t(36)} 0 0;font-size:${t(84)};line-height:1.04;font-weight:800;letter-spacing:-.035em;overflow-wrap:anywhere;text-wrap:balance}
  .tag-row+.ename{margin-top:0}
  .clean-eventStats .ename,.clean-eventRundown .ename{font-size:${t(64)};line-height:1.08;letter-spacing:-.035em}
  .clean-eventStats .ename:first-child,.clean-eventRundown .ename:first-child{margin-top:0}
  .clean-eventSpotlight .ename{margin-top:0;font-size:${t(60)};line-height:1.08;letter-spacing:-.03em}
  .clean-judul .ename strong,.clean-judul .etext strong{color:${highlight}}
  .einfo{display:grid;grid-template-columns:1fr 1fr;gap:${u(32)};margin-top:${t(28)};padding-top:${t(22)};border-top:${u(4)} solid currentColor}
  .einfo div{display:flex;flex-direction:column;gap:${t(6)};min-width:0}
  .elabel{font-size:${u(20)};line-height:1.2;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#8A887F}
  .evalue{font-size:${t(32)};line-height:1.25;font-weight:700;overflow-wrap:anywhere}
  .etext{margin-top:${t(36)};font-size:${t(46)};line-height:1.25;font-weight:400;letter-spacing:-.02em;overflow-wrap:anywhere}
  .etext strong,.etext b{font-weight:800}
  .espot{display:grid;grid-template-columns:56fr 44fr;gap:${u(40)};flex:1 1 0;min-height:${t(520)}}
  .espot .pgrid{min-height:0}
  .espot-text{display:flex;flex-direction:column;justify-content:flex-end;min-width:0}
  .estats{flex:1 1 0;display:grid;align-content:center;gap:${t(44)} ${u(44)};margin-top:${t(40)}}
  .estats--2,.estats--4{grid-template-columns:1fr 1fr}
  .estat{display:flex;flex-direction:column;gap:${t(10)};padding-top:${t(20)};border-top:${u(4)} solid currentColor;min-width:0}
  .enum{font-size:${t(132)};line-height:1;font-weight:800;letter-spacing:-.045em;overflow-wrap:break-word}
  .estats--2 .enum,.estats--4 .enum{font-size:${t(100)}}
  .estats--1 .enum{font-size:${t(200)}}
  .enum span{background:linear-gradient(transparent 60%,${highlight} 60%,${highlight} 94%,transparent 94%);-webkit-box-decoration-break:clone;box-decoration-break:clone;padding:0 .04em}
  .clean-judul .enum span{color:#FFFFFF;background:linear-gradient(transparent 60%,${highlight}66 60%,${highlight}66 94%,transparent 94%)}
  .estat-label{font-size:${t(32)};line-height:1.25;font-weight:600;color:#3A3933;overflow-wrap:anywhere}
  .clean-judul .estat-label{color:#DDDDDD}
  .estats+.pdesc{margin-top:${t(32)}}
  .erun{list-style:none;margin:${t(40)} 0 0;padding:0;display:flex;flex-direction:column}
  .erun li{display:grid;grid-template-columns:${t(210)} 1fr;gap:${u(24)};align-items:baseline;padding:${t(20)} 0;border-bottom:${u(2)} solid #E2E0D8}
  .erun li:first-child{border-top:${u(4)} solid currentColor}
  .clean-judul .erun li{border-bottom-color:#333333}
  .etime{font-size:${t(32)};line-height:1.3;font-weight:800;font-variant-numeric:tabular-nums;white-space:nowrap}
  .etime b{background:${highlight};color:#141414;padding:0 .2em;font-weight:800}
  .eact{font-size:${t(34)};line-height:1.3;font-weight:500;overflow-wrap:anywhere}`;
}

/** "Produk" pages' CSS (only in their documents). */
function productPageCss(highlight: string): string {
  return `
  .pgrid--product{grid-template-rows:1fr;min-height:${t(440)}}
  .clean-kutipan.clean-product .pic{background:#F2F1EC}
  .clean-judul.clean-product .pic{background:#1A1A1A}
  .pbody{margin-top:${t(40)}}
  .pbody .tag-row{margin-bottom:${u(20)}}
  .pname{margin:0;font-size:${t(56)};line-height:1.15;font-weight:800;letter-spacing:-.02em;overflow-wrap:anywhere;text-wrap:balance}
  .clean-judul .pname strong,.clean-judul .pname b{color:${highlight}}
  .pdesc{margin-top:${t(16)};font-size:${t(30)};line-height:1.4;font-weight:500;color:#5E5D55;white-space:pre-line;overflow-wrap:anywhere}
  .clean-judul .pdesc{color:#BFBFBF}
  .pinfo-row{margin-top:${t(24)}}
  .pinfo{display:inline-block;padding:${u(8)} ${u(18)};background:${highlight};color:#141414;font-size:${t(28)};line-height:1.2;font-weight:800;overflow-wrap:anywhere}`;
}

/**
 * Editor preview only: places the split line on the edge after the first picture and lets a person
 * drag it (or use the arrow keys); the new split goes to the editor (PHOTO_SPLIT_MESSAGE). The
 * preview updates by morphing the body and running its scripts again, so everything is read from
 * the document when used and each element is bound once (a property, which a morph keeps). Grabbing
 * the line drops the editor's picture selection, whose outline would cover it.
 */
const PHOTO_SPLIT_SCRIPT = `<script data-photo-split>(()=>{const T=${JSON.stringify(PHOTO_SPLIT_MESSAGE)},SLOT=${JSON.stringify(IMAGE_SLOT_MESSAGE)},MIN=${PHOTO_SPLIT.min},MAX=${PHOTO_SPLIT.max};const parts=()=>{const grid=document.querySelector(".pgrid[data-split-axis]"),h=grid&&grid.querySelector(".psplit");return grid&&h?{grid,h,y:grid.dataset.splitAxis==="y",tracks:Math.max(2,Number(grid.dataset.splitTracks)||2)}:null};const gapOf=(p)=>parseFloat(getComputedStyle(p.grid)[p.y?"rowGap":"columnGap"])||0;const place=()=>{const p=parts();if(!p)return;const first=p.grid.querySelector(".pic");if(!first)return;const gap=gapOf(p);if(p.y)p.h.style.top=(first.offsetTop+first.offsetHeight+gap/2)+"px";else p.h.style.left=(first.offsetLeft+first.offsetWidth+gap/2)+"px"};const fr=(s,tracks)=>{const rest=+((100-s)/(tracks-1)).toFixed(3);return[s+"fr"].concat(Array.from({length:tracks-1},()=>rest+"fr")).join(" ")};const set=(p,s)=>{const v=Math.round(Math.max(MIN,Math.min(MAX,s)));p.grid.style[p.y?"gridTemplateRows":"gridTemplateColumns"]=fr(v,p.tracks);p.h.setAttribute("aria-valuenow",String(v));const label=p.h.querySelector("span");if(label)label.textContent=v+"%";place();return v};const now=(p)=>Number(p.h.getAttribute("aria-valuenow"))||50;const send=(p,v)=>{try{if(parent!==window)parent.postMessage({type:T,slide:p.grid.dataset.slide||"",split:v},"*")}catch{}};const p0=parts();if(p0&&!p0.h.__psplit){const h=p0.h;h.__psplit=true;h.tabIndex=0;h.addEventListener("click",e=>e.stopPropagation());h.addEventListener("pointerdown",e=>{const p=parts();if(!p||p.h!==h||e.button>0)return;e.preventDefault();e.stopPropagation();try{if(parent!==window)parent.postMessage({type:SLOT,action:"select",slot:null,rect:null,width:innerWidth},"*")}catch{}h.setPointerCapture(e.pointerId);h.classList.add("is-dragging");const r=p.grid.getBoundingClientRect(),gap=gapOf(p),span=(p.y?r.height:r.width)-gap*(p.tracks-1),start=now(p);let v=start;const move=ev=>{const at=(p.y?ev.clientY-r.top:ev.clientX-r.left)-gap/2;if(span>0)v=set(p,at/span*100)};const end=()=>{h.removeEventListener("pointermove",move);h.removeEventListener("pointerup",end);h.removeEventListener("pointercancel",end);h.classList.remove("is-dragging");if(v!==start)send(p,v)};h.addEventListener("pointermove",move);h.addEventListener("pointerup",end);h.addEventListener("pointercancel",end)});h.addEventListener("keydown",e=>{const p=parts();if(!p||p.h!==h)return;const step=e.shiftKey?10:2;const d={ArrowUp:-step,ArrowLeft:-step,ArrowDown:step,ArrowRight:step}[e.key];if(!d)return;e.preventDefault();e.stopPropagation();send(p,set(p,now(p)+d))})}if(!window.__psplitResize){window.__psplitResize=true;addEventListener("resize",place)}place();if(document.fonts)document.fonts.ready.then(place);if(p0&&window.ResizeObserver)new ResizeObserver(place).observe(p0.grid)})();</script>`;
