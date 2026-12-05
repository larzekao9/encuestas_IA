import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PROANI · Encuestas postventa",
  description: "Demo de encuestas postventa con IA",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body className="bg-stone-50 text-stone-900 antialiased">{children}</body>
    </html>
  );
}
