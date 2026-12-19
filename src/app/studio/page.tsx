import type { Metadata } from "next";
import { Suspense } from "react";
import { StudioTool } from "@/components/sites/visualcodes/StudioTool";

export const metadata: Metadata = {
  title: "QR Studio · Free QR code generator",
  description:
    "Turn any image into a scannable QR code for free, directly in your browser.",
  openGraph: {
    title: "QR Studio · Free QR code generator",
    description:
      "Turn any image into a scannable QR code for free, directly in your browser.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "QR Studio · Free QR code generator",
    description:
      "Turn any image into a scannable QR code for free, directly in your browser.",
  },
};

export default function StudioPage() {
  return (
    <Suspense fallback={null}>
      <StudioTool />
    </Suspense>
  );
}
