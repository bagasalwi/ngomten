/** Quick actions shared by the dashboard, the content list, and keyboard shortcuts. */
export interface QuickAction {
  id: string;
  label: string;
  hint: string;
  href: string;
  icon: string;
  /** Single key that opens the action from the dashboard or content list. */
  key: string;
}

export const QUICK_ACTIONS: QuickAction[] = [
  { id: "link", label: "Dari link", hint: "X, YouTube, TikTok, Facebook", href: "/content/new?mode=url", icon: "send", key: "l" },
  { id: "upload", label: "Unggah media", hint: "Video, gambar, dokumen", href: "/content/new?mode=upload", icon: "video", key: "u" },
  { id: "single", label: "Single image", hint: "Satu foto, judul, byline", href: "/content/new?mode=template&template=tmpl_mokultur_single_image", icon: "image", key: "i" },
  { id: "template", label: "Dari template", hint: "Pilih template, isi 5 kolom", href: "/content/new?mode=template", icon: "templates", key: "p" },
  { id: "carousel", label: "Carousel", hint: "Beberapa foto jadi slide", href: "/content/new?mode=upload&imageMode=carousel", icon: "carousel", key: "c" },
  { id: "text", label: "Dari teks", hint: "Tempel naskah atau catatan", href: "/content/new?mode=text", icon: "edit", key: "t" },
  { id: "queue", label: "Antrian", hint: "Render dan proses latar", href: "/jobs", icon: "jobs", key: "j" },
];

/** Global shortcuts, listed in the help dialog. `g` then a letter jumps between pages. */
export const GLOBAL_SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["N"], label: "Konten baru" },
  { keys: ["/"], label: "Cari konten" },
  { keys: ["G", "D"], label: "Ke Dashboard" },
  { keys: ["G", "K"], label: "Ke Konten" },
  { keys: ["G", "A"], label: "Ke Aset" },
  { keys: ["?"], label: "Tampilkan pintasan" },
];

export const GO_TARGETS: Record<string, string> = { d: "/dashboard", k: "/content", a: "/assets", j: "/jobs", t: "/templates" };

/** Shortcuts never fire while the person is typing or holding a modifier. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}
