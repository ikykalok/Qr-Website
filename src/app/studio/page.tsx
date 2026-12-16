import type { Metadata } from "next";
import { StudioTool } from "@/components/sites/visualcodes/StudioTool";

export const metadata: Metadata = {
  title: "Visual QR Studio · Free visual QR code generator",
  description:
    "Turn any image into a scannable visual QR code for free, directly in your browser.",
};

export default function StudioPage() {
  return <StudioTool />;
}
