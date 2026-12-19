"use client";

import { useState } from "react";

const FAQ_ITEMS = [
  {
    question: "Is it really free?",
    answer:
      "Yes. No account, no watermark, no subscription and no trial limit. Create as many QR codes as you like in Studio and download clean high-resolution PNG files.",
  },
  {
    question: "Does the QR code expire?",
    answer:
      "No. Your link or text is encoded directly into the QR code without passing through any server or redirect, so it keeps working permanently and never tracks scans.",
  },
  {
    question: "Can I use my own image or edit an existing design?",
    answer:
      "Both. Drag and drop any image into Studio, or open any QR code from the gallery and click Edit this to load and customize its artwork directly with your own link, framing, and filters.",
  },
  {
    question: "Can I change the link after printing?",
    answer:
      "No—because there is no middleman server, the destination is baked straight into the QR code pattern. Double-check your link and test scanning before printing.",
  },
  {
    question: "Will my QR code actually scan?",
    answer:
      "Studio runs a live readability check after every adjustment and warns you if dots become hard to decode. Still, always test the exported PNG on two different phone cameras before printing.",
  },
  {
    question: "Which images work best?",
    answer:
      "Images with a clear central subject, balanced contrast, and clean edges work best. Use the Subject area controls to keep key details light while raising Scan protection on the background.",
  },
  {
    question: "Are my images uploaded anywhere?",
    answer:
      "No. Every QR code is generated and rendered 100% client-side inside your browser. Your images and links never leave your device.",
  },
  {
    question: "Can I use exported QR codes commercially?",
    answer:
      "Yes. Any QR code you export from Studio is yours to use for personal or commercial projects—just make sure you have the rights to any custom image you supply.",
  },
];

export function FaqAccordion() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <section className="faq" aria-label="Frequently asked questions">
      <div className="faq-list">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div key={item.question} className={`faq-item ${isOpen ? "open" : ""}`}>
              <h2 className="faq-question">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIndex(isOpen ? null : idx)}
                >
                  <span>{item.question}</span>
                  <span className="faq-icon" aria-hidden="true" />
                </button>
              </h2>
              <div className="faq-panel">
                <div className="faq-panel-inner">
                  <p className="faq-answer">{item.answer}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
