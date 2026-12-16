import type { Metadata } from "next";
import Link from "next/link";
import { ARTWORKS } from "@/data/visualcodes/artworks";
import { Backdrop } from "@/components/sites/visualcodes/Backdrop";

export const metadata: Metadata = {
  title: "Credits · Visual QR Codes",
  description:
    "Full attribution list for all 48 artworks featured in Visual QR Codes.",
};

export default function CreditsPage() {
  return (
    <div className="page page-credits">
      <Backdrop />

      <header className="header">
        <Link href="/" className="mono" style={{ textTransform: "uppercase" }}>
          <span className="link-text">← VISUAL QR CODES</span>
        </Link>
        <p className="mono">©2026</p>
      </header>

      <section className="credits-intro">
        <p className="mono" style={{ color: "var(--muted)" }}>
          CREDITS
        </p>
        <h1 className="title">Thank you, artists</h1>
        <p className="subtitle">
          Every image inside these QR codes was made by another artist. Here they are, each with a
          link to their work, so you can go and see more of it.
        </p>
        <div className="credits-author-row">
          <a
            href="https://links.aleksandra.design/"
            target="_blank"
            rel="noopener noreferrer"
            className="credits-author mono"
          >
            <span className="link-text">A PROJECT BY ALEKSANDRA ↗</span>
          </a>
          <a
            href="https://ko-fi.com/aleksandradesign"
            target="_blank"
            rel="noopener noreferrer"
            className="credits-author mono"
          >
            <span className="link-text">BUY ME A COFFEE ↗</span>
          </a>
        </div>
      </section>

      <section className="credits-list" aria-label="Artist credits">
        <div className="credits-labels mono">
          <p className="desktop-only">ARTWORK</p>
          <p className="desktop-only">ARTIST</p>
          <p className="tablet-only">ARTWORK / ARTIST</p>
          <span className="spacer" aria-hidden="true" />
        </div>

        {ARTWORKS.map((item) => (
          <div key={item.index} className="credit-row">
            <div className="credit-text">
              <p className="artwork">{item.title}</p>
              <a
                className="artist-link"
                href={item.artistLink}
                target="_blank"
                rel="noopener noreferrer"
              >
                <p className="mono artist link-text">{item.artist}</p>
              </a>
            </div>
            <a
              className="visit"
              href={item.artworkLink}
              target="_blank"
              rel="noopener noreferrer"
            >
              <p className="mono link-text">{item.platform} ↗</p>
            </a>
          </div>
        ))}
      </section>
    </div>
  );
}
