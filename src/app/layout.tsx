import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import { CatalogTheme } from "@/shared/theme";
import "./styles.css";

export const viewport: Viewport = { themeColor: "#14243f" };

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
  title: "Las Margaritas | Catálogo de tienda",
  description:
    "Consulta y administra el catálogo de productos de Las Margaritas.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es">
      <body>
        <AppRouterCacheProvider>
          <CatalogTheme>{children}</CatalogTheme>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
