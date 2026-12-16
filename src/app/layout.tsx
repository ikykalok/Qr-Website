import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Visual QR Codes · Turn your QR code into art.",
  description:
    "Scannable QR codes that look like art. Explore a gallery of visual QR codes by Aleksandra, then make your own for free with Visual QR Studio.",
  icons: {
    icon: [
      {
        url: "/sites/visualcodes/favicon-light.png",
        media: "(prefers-color-scheme: light)",
      },
      {
        url: "/sites/visualcodes/favicon-dark.png",
        media: "(prefers-color-scheme: dark)",
      },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
