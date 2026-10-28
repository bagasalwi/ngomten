import { EMPTY_BRAND, brandLabel, safeCssColor, safeRenderImageSrc, type WorkspaceBrand } from "@mokusocial/template-engine";

/** The first carousel template ("Editorial V1"), drawn without the editorial composition. */
export interface SlideRenderContext {
  slideNumber: number;
  totalSlides: number;
  data: Record<string, any>;
  /** The workspace brand: watermark labels and the Instagram handle. Missing = an empty brand. */
  brand?: WorkspaceBrand;
  theme?: {
    primaryColor?: string;
    bgColor?: string;
    textColor?: string;
  };
  /** Where an image may come from besides /api/storage/ paths and inline images. */
  imageSources?: { renderOrigin?: string; publicBase?: string };
}

export function renderSlideHtml(slideType: string, ctx: SlideRenderContext): string {
  const { slideNumber, totalSlides, data } = ctx;
  const brand = ctx.brand || EMPTY_BRAND;
  // Colours and the image go into CSS and attributes: hex colours and known image sources only.
  const primaryColor = safeCssColor(ctx.theme?.primaryColor, "#E53E3E");
  const bgColor = safeCssColor(ctx.theme?.bgColor, "#0C0E12");
  const textColor = safeCssColor(ctx.theme?.textColor, "#F8FAFC");
  const image = safeRenderImageSrc(data.image, ctx.imageSources);

  let contentHtml = "";

  if (slideType === "cover") {
    const badge = data.badge || brandLabel(brand, "KULTUR");
    const title = data.title || "Judul Eksplorasi";
    const subtitle = data.subtitle || "Sebuah kajian naratif dan kultural";
    const bgImage = image ? `background-image: linear-gradient(180deg, rgba(12,14,18,0.3) 0%, rgba(12,14,18,0.85) 60%, rgba(12,14,18,0.98) 100%), url(&quot;${escapeHtml(image)}&quot;);` : "";

    contentHtml = `
      <div class="cover-container" style="${bgImage}">
        <div class="top-bar">
          <span class="badge">${escapeHtml(badge)}</span>
          <span class="brand">${escapeHtml(brand.watermark)}</span>
        </div>
        <div class="cover-body">
          <div class="accent-line"></div>
          <h1 class="cover-title">${escapeHtml(title)}</h1>
          <p class="cover-subtitle">${escapeHtml(subtitle)}</p>
        </div>
        <div class="cover-footer">
          <span>Geser untuk telaah &rarr;</span>
          <span>01 / ${String(totalSlides).padStart(2, "0")}</span>
        </div>
      </div>
    `;
  } else if (slideType === "textImage") {
    const heading = data.heading || "Dinamika Narasi";
    const body = data.body || "";
    const source = data.source || [brand.name, "Arsip"].filter(Boolean).join(" ");
    const imageHtml = image
      ? `<div class="image-box"><img src="${escapeHtml(image)}" alt="visual" /></div>`
      : "";

    contentHtml = `
      <div class="text-image-container">
        <div class="header">
          <span class="category-indicator">${escapeHtml(brandLabel(brand, "TAFSIR"))}</span>
          <span class="page-indicator">${String(slideNumber).padStart(2, "0")} / ${String(totalSlides).padStart(2, "0")}</span>
        </div>
        <div class="main-content">
          <h2 class="slide-heading">${escapeHtml(heading)}</h2>
          ${imageHtml}
          <div class="slide-body">
            <p>${escapeHtml(body).replace(/\n/g, "<br/>")}</p>
          </div>
        </div>
        <div class="footer">
          <span class="source-tag">${escapeHtml(source)}</span>
          <span class="social-handle">${escapeHtml(brand.instagram)}</span>
        </div>
      </div>
    `;
  } else if (slideType === "quote") {
    const quote = data.quote || "Kutipan penting...";
    const author = data.author || "Satoshi Kon";
    const note = data.note || "Perfect Blue (1997)";

    contentHtml = `
      <div class="quote-container">
        <div class="header">
          <span class="category-indicator">SOROTAN</span>
          <span class="page-indicator">${String(slideNumber).padStart(2, "0")} / ${String(totalSlides).padStart(2, "0")}</span>
        </div>
        <div class="quote-center">
          <div class="quote-mark">“</div>
          <blockquote class="quote-text">${escapeHtml(quote)}</blockquote>
          <div class="quote-meta">
            <span class="quote-author">${escapeHtml(author)}</span>
            <span class="quote-note">${escapeHtml(note)}</span>
          </div>
        </div>
        <div class="footer">
          <span>${escapeHtml(brandLabel(brand, "PERSPEKTIF"))}</span>
          <span class="social-handle">${escapeHtml(brand.instagram)}</span>
        </div>
      </div>
    `;
  } else if (slideType === "closing") {
    const cta = data.cta || (brand.instagram ? `Follow ${brand.instagram} untuk eksplorasi kultur pop Jepang lainnya` : "Simpan dan bagikan jika pembahasan ini bermanfaat.");
    const handle = data.handle || brand.instagram;
    const logo = data.logo || brand.watermark;

    contentHtml = `
      <div class="closing-container">
        <div class="header">
          <span class="category-indicator">EPILOG</span>
          <span class="page-indicator">${String(slideNumber).padStart(2, "0")} / ${String(totalSlides).padStart(2, "0")}</span>
        </div>
        <div class="closing-center">
          <div class="brand-logo-large">${escapeHtml(logo)}</div>
          <p class="cta-text">${escapeHtml(cta)}</p>
          <div class="social-pill">${escapeHtml(handle)}</div>
        </div>
        <div class="footer">
          <span>Simpan & Bagikan</span>
          <span>${brand.watermark ? `© ${escapeHtml(brand.watermark)}` : ""}</span>
        </div>
      </div>
    `;
  }

  return `
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1080px;
      height: 1350px;
      background-color: ${bgColor};
      color: ${textColor};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      overflow: hidden;
      display: flex;
    }
    
    .cover-container, .text-image-container, .quote-container, .closing-container {
      width: 1080px;
      height: 1350px;
      padding: 72px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      position: relative;
      background-size: cover;
      background-position: center;
    }

    .top-bar, .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #94A3B8;
      border-bottom: 2px solid rgba(255,255,255,0.08);
      padding-bottom: 24px;
    }

    .badge {
      background: ${primaryColor};
      color: #FFFFFF;
      padding: 6px 16px;
      border-radius: 4px;
      font-size: 16px;
      letter-spacing: 0.15em;
    }

    .brand {
      color: #F8FAFC;
      letter-spacing: 0.2em;
    }

    .accent-line {
      width: 80px;
      height: 4px;
      background-color: ${primaryColor};
      margin-bottom: 32px;
    }

    .cover-body {
      margin-top: auto;
      margin-bottom: 48px;
    }

    .cover-title {
      font-size: 64px;
      font-weight: 900;
      line-height: 1.15;
      letter-spacing: -0.02em;
      margin-bottom: 24px;
      color: #FFFFFF;
      text-shadow: 0 4px 16px rgba(0,0,0,0.6);
    }

    .cover-subtitle {
      font-size: 28px;
      line-height: 1.5;
      color: #CBD5E1;
      max-width: 900px;
    }

    .cover-footer, .footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 18px;
      font-weight: 600;
      letter-spacing: 0.1em;
      color: #64748B;
      border-top: 2px solid rgba(255,255,255,0.08);
      padding-top: 24px;
    }

    /* Text + Image layout */
    .main-content {
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 32px;
    }

    .slide-heading {
      font-size: 46px;
      font-weight: 800;
      line-height: 1.25;
      color: #FFFFFF;
    }

    .image-box {
      width: 100%;
      height: 480px;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid rgba(255,255,255,0.1);
      box-shadow: 0 12px 32px rgba(0,0,0,0.5);
    }

    .image-box img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    .slide-body {
      font-size: 26px;
      line-height: 1.65;
      color: #E2E8F0;
    }

    /* Quote Layout */
    .quote-center {
      margin: auto;
      text-align: center;
      max-width: 880px;
    }

    .quote-mark {
      font-size: 140px;
      line-height: 0.8;
      color: ${primaryColor};
      font-family: Georgia, serif;
    }

    .quote-text {
      font-size: 38px;
      font-style: italic;
      line-height: 1.5;
      color: #F8FAFC;
      margin-bottom: 40px;
    }

    .quote-author {
      display: block;
      font-size: 28px;
      font-weight: 800;
      letter-spacing: 0.05em;
      color: #FFFFFF;
    }

    .quote-note {
      display: block;
      font-size: 20px;
      color: #94A3B8;
      margin-top: 8px;
    }

    /* Closing Layout */
    .closing-center {
      margin: auto;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 32px;
    }

    .brand-logo-large {
      font-size: 72px;
      font-weight: 900;
      letter-spacing: 0.25em;
      color: #FFFFFF;
      border-bottom: 4px solid ${primaryColor};
      padding-bottom: 16px;
    }

    .cta-text {
      font-size: 32px;
      line-height: 1.6;
      color: #CBD5E1;
      max-width: 750px;
    }

    .social-pill {
      background: rgba(255,255,255,0.06);
      border: 1px solid rgba(255,255,255,0.15);
      padding: 16px 36px;
      border-radius: 9999px;
      font-size: 24px;
      font-weight: 700;
      letter-spacing: 0.08em;
      color: #FFFFFF;
    }
  </style>
</head>
<body>
  ${contentHtml}
</body>
</html>
  `;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
