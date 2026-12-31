"use client";

import { Failure } from "@/components/docs/failure";
import { archivo } from "@/components/fonts/archivo";
import "./globals.css";

// Replaces the root layout when that itself fails, so it brings its own font, styles and frame.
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
