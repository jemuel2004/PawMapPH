import type { MetadataRoute } from "next";

/** Lets phones and desktops install PawMap PH like an app (home-screen icon, its own window). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PawMap PH",
    short_name: "PawMap",
    description: "Report animals in need, find lost pets, adopt from verified shelters, and find vets near you in the Philippines.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    lang: "en-PH",
    categories: ["lifestyle", "navigation", "social"],
    // The sand page color while the app starts, and the forest bar color for the phone's status bar.
    background_color: "#f2ece1",
    theme_color: "#12372c",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Long-press the installed icon to jump straight to these.
    shortcuts: [
      { name: "Report an animal in need", short_name: "Report", url: "/report", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Open the map", short_name: "Map", url: "/map", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Lost and found pets", short_name: "Lost pets", url: "/lost-found", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
