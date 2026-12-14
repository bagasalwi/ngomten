/** "Chrome · Windows", "Safari · iPhone": a short, readable name for a browser's User-Agent (sign-in history). */
export function describeUserAgent(userAgent: string | null | undefined): string {
  const ua = String(userAgent || "");
  if (!ua) return "Perangkat tidak dikenal";
  const browser =
    // The Android app's own requests ("Ngomten-Android/0.6.0 (Android 14; Pixel 7)").
    /Ngomten-Android\//.test(ua) ? "Aplikasi Ngomten"
    : /Edg(?:e|A|iOS)?\//.test(ua) ? "Edge"
    : /OPR\/|Opera/.test(ua) ? "Opera"
    : /SamsungBrowser\//.test(ua) ? "Samsung Internet"
    : /Firefox\/|FxiOS\//.test(ua) ? "Firefox"
    : /Chrome\/|CriOS\//.test(ua) ? "Chrome"
    : /Safari\//.test(ua) ? "Safari"
    : /curl\/|Wget\//.test(ua) ? "Skrip"
    : "Browser lain";
  const system =
    /iPhone/.test(ua) ? "iPhone"
    : /iPad/.test(ua) ? "iPad"
    : /Android/.test(ua) ? "Android"
    : /Windows/.test(ua) ? "Windows"
    : /Mac OS X|Macintosh/.test(ua) ? "macOS"
    : /CrOS/.test(ua) ? "ChromeOS"
    : /Linux/.test(ua) ? "Linux"
    : "";
  return system ? `${browser} · ${system}` : browser;
}
