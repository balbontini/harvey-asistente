import type { Metadata, Viewport } from "next";
import { Inter, Rajdhani } from "next/font/google";
import RegisterSW from "@/components/RegisterSW";
import "./globals.css";
import "./interfaz.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const rajdhani = Rajdhani({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-rajdhani",
});

export const metadata: Metadata = {
  title: "Harvey",
  description: "Asistente personal de Tomás",
  applicationName: "Harvey",
  appleWebApp: { capable: true, title: "Harvey", statusBarStyle: "black-translucent" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#03060d",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CL" className={`${inter.variable} ${rajdhani.variable}`}>
      <body>
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
