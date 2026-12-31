import type { Metadata, Viewport } from "next";
import { PageFrame } from "@/components/page-frame";
import { metadataBase } from "@/lib/site-url";
import { Providers } from "./providers";
import { archivo } from "@/components/fonts/archivo";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: metadataBase(),
  title: { default: "Stackgap", template: "%s · Stackgap" },
  description:
    "Which technologies live tech job ads around the world ask for, and what learning one more changes.",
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
