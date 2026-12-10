import type { Metadata } from "next";
import "./globals.css";
import { I18nProvider } from "@/lib/i18n/context";

export const metadata: Metadata = {
  title: "RealmWorkbench — AI Studio & Verifier for Gno.land",
  description:
    "Design, verify with gno test, preview gnoweb Render(), inspect Onyx realms, and deploy to Gno.land (onyx-1).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#070b14] text-slate-200 antialiased">
        <I18nProvider>{children}</I18nProvider>
      </body>
    </html>
  );
}
