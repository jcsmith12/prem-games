import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const barlow = Barlow_Condensed({
  variable: "--font-barlow",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Prem Games",
  description: "The office Premier League games: Survivor and Points are Bad.",
  // Opened from the home screen, iPhones show it full screen with a dark status bar.
  appleWebApp: { capable: true, title: "Prem Games", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { themeColor: "#0B0F14", viewportFit: "cover" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${barlow.variable} antialiased`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
