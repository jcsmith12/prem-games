import type { MetadataRoute } from "next";

/** Lets phones add Prem Games to the home screen and open it full screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Prem Games",
    short_name: "Prem Games",
    description: "The office Premier League games: Survivor and Points are Bad.",
    start_url: "/survivor",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0B0F14",
    theme_color: "#0B0F14",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
