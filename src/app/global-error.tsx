"use client";

import localFont from "next/font/local";
import { Failure } from "@/components/docs/failure";
import "./globals.css";

// Replaces the root layout when that itself fails, so it brings its own font, styles and frame.
const archivo = localFont({
  src: "../components/fonts/archivo-latin-wdth-normal.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
  display: "swap",
});

export default function GlobalError(props: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>
        <title>Something went wrong · Stackgap</title>
        <div className="shell">
          <div className="frame">
            <Failure {...props} />
          </div>
        </div>
      </body>
    </html>
  );
}
