/**
 * Archivo (SIL Open Font License, see OFL.txt): weight and width axes. Declared once: the root
 * layout and the global error page share it, else Next preloads a second style sheet of the same
 * font on every page and the browser warns that it is never used.
 */
import localFont from "next/font/local";

export const archivo = localFont({
  src: "./archivo-latin-wdth-normal.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  display: "swap",
});
