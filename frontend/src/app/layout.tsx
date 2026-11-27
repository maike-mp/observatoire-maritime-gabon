import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#060d1a",
};

export const metadata: Metadata = {
  title: "Observatoire Numérique du Gabon — Mission II : Radar Maritime AIS & Matières Premières",
  description:
    "Plateforme SIG & Modélisation Mathématique MIASHS : Suivi AIS des navires à Owendo et Port-Gentil (Cap Lopez), Estimation Hydrostatique par Tirant d'Eau (ΔDraft × TPC), Indice IFPP et Croisement Cours Mondiaux Manganèse / Pétrole / Bois Okoumé.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr" className="dark">
      <body className="min-h-screen bg-[#060d1a] text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-200 overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
