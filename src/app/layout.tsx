import type { Metadata } from "next";
import { Barlow, Barlow_Condensed, JetBrains_Mono } from "next/font/google";
import { Bienvenida } from "@/components/Bienvenida";
import { Encabezado } from "@/components/Encabezado";
import { Pie } from "@/components/Pie";
import { URL_SITIO } from "@/lib/sitio";
import "./globals.css";

// Barlow está inspirada en la señalización de rutas y aeropuertos: legible y amable.
const barlow = Barlow({ variable: "--font-barlow", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const barlowCondensed = Barlow_Condensed({
  variable: "--font-barlow-condensed",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});
const mono = JetBrains_Mono({ variable: "--font-jetbrains-mono", subsets: ["latin"] });

const DESCRIPCION =
  "Novedades, METAR/TAF de aeródromos argentinos, meteorología en tiempo real y material de estudio ANAC para pilotos de planeador y avión.";

export const metadata: Metadata = {
  metadataBase: new URL(URL_SITIO),
  title: { default: "Sitio del Piloto", template: "%s · Sitio del Piloto" },
  description: DESCRIPCION,
  applicationName: "Sitio del Piloto",
  openGraph: {
    type: "website",
    locale: "es_AR",
    siteName: "Sitio del Piloto",
    title: "Sitio del Piloto",
    description: DESCRIPCION,
  },
  // Código de verificación de Google Search Console (método "etiqueta HTML"), como variable de entorno en Vercel.
  verification: process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : undefined,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es-AR"
      className={`${barlow.variable} ${barlowCondensed.variable} ${mono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <Encabezado />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
        <Pie />
        <Bienvenida />
      </body>
    </html>
  );
}
