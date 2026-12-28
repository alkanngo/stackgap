import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Stackgap",
  description: "Which technologies live job ads ask for, and what learning one more changes.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
