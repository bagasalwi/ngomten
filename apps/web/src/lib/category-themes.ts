/**
 * "Tema kategori": the ready looks of a category badge (text colour, background, corner). One list
 * for the photo editor's Kategori and the Reels Card's, so a theme is the same badge in both.
 */
export interface CategoryTheme {
  id: string;
  name: string;
  color: string;
  backgroundColor: string;
  /** False: the badge is text only. */
  backgroundEnabled: boolean;
  backgroundRadius: number;
}

export const CATEGORY_THEMES: CategoryTheme[] = [
  { id: "classic", name: "Classic", color: "#151515", backgroundColor: "#F1FF32", backgroundEnabled: true, backgroundRadius: 8 },
  { id: "red", name: "Merah", color: "#FFFFFF", backgroundColor: "#A51D2D", backgroundEnabled: true, backgroundRadius: 0 },
  { id: "dark", name: "Gelap", color: "#FFFFFF", backgroundColor: "#151515", backgroundEnabled: true, backgroundRadius: 100 },
  { id: "white", name: "Putih", color: "#151515", backgroundColor: "#FFFFFF", backgroundEnabled: true, backgroundRadius: 8 },
  { id: "paper", name: "Kertas", color: "#44372A", backgroundColor: "#F2EDE3", backgroundEnabled: true, backgroundRadius: 0 },
  { id: "plain", name: "Tanpa latar", color: "#151515", backgroundColor: "#FFFFFF", backgroundEnabled: false, backgroundRadius: 0 },
];
