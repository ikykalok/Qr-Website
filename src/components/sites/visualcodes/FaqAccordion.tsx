"use client";

import { useState } from "react";

const FAQ_ITEMS = [
  {
    question: "Is it really free?",
    answer:
      "Yes. No account, no watermark, no subscription and no trial that runs out. You download a clean PNG and it's yours.",
  },
  {
    question: "Does the QR code expire?",
    answer:
      "No. Your link is written straight into the code and never passes through a server or a redirect, so it keeps working forever, and nobody can track who scans it.",
  },
  {
    question: "Can I change the link after printing?",
    answer:
      "No, and that's the other side of the same coin: since there's no server in the middle, the destination is fixed. Check the link carefully and test the code before you print.",
  },
  {
    question: "How do I know it will scan?",
    answer:
      "The tool checks every change with the QR reader built into your browser and warns you when the code is hard to read. It can't see your printer or your phone's camera, though, so always test the printed code with two different phones.",
  },
  {
    question: "Which images work best?",
    answer:
      "A clear central subject, good contrast and a background that's neither flat nor too busy. If it says the code isn't readable, raise Scan protection or lower the image opacity.",
  },
  {
    question: "Are my images uploaded anywhere?",
    answer:
      "No. Your image is read and processed entirely in your browser and never leaves your device. There's no upload, no account and no cookies.",
  },
  {
    question: "Can I use it for my business?",
    answer:
      "Yes, the codes you make are yours to use, commercially too. Just make sure you have the rights to the image you put inside. The illustrations in the gallery belong to their artists (see Credits).",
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
