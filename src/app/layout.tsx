import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { PageFrame } from "@/components/page-frame";
import { Providers } from "./providers";
import "./globals.css";

// Archivo (SIL Open Font License, see src/components/fonts/OFL.txt): weight and width axes.
const archivo = localFont({
  src: "../components/fonts/archivo-latin-wdth-normal.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "Stackgap", template: "%s · Stackgap" },
  description: "Which technologies live job ads ask for, and what learning one more changes.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f5f5" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1112" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>
        <Providers>
          <PageFrame>{children}</PageFrame>
        </Providers>
      </body>
    </html>
  );
}
