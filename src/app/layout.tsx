import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "QR Codes · Turn your QR code into art.",
  description:
    "Scannable QR codes that look like art. Explore a 3D gallery of QR codes, then make or customize your own for free in QR Studio.",
  openGraph: {
    title: "QR Codes · Turn your QR code into art.",
    description:
      "Scannable QR codes that look like art. Explore a 3D gallery of QR codes, then make or customize your own for free in QR Studio.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "QR Codes · Turn your QR code into art.",
    description:
      "Scannable QR codes that look like art. Explore a 3D gallery of QR codes, then make or customize your own for free in QR Studio.",
  },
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
