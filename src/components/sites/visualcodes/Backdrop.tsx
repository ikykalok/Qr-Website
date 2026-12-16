"use client";

export function Backdrop() {
  // Curved perspective grid lines matching the source site's subtle room/tunnel grid
  const cols = 18;
  const rows = 12;

  return (
    <div className="backdrop" aria-hidden="true">
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: [
            "radial-gradient(52% 48% at 14% 58%, rgba(246, 206, 224, 0.58) 0%, rgba(246, 206, 224, 0) 70%)",
            "radial-gradient(45% 45% at 88% 36%, rgba(190, 238, 240, 0.52) 0%, rgba(190, 238, 240, 0) 70%)",
            "radial-gradient(48% 46% at 22% 92%, rgba(196, 236, 238, 0.45) 0%, rgba(196, 236, 238, 0) 72%)",
            "radial-gradient(42% 42% at 78% 84%, rgba(226, 204, 242, 0.52) 0%, rgba(226, 204, 242, 0) 70%)",
            "var(--lilac)",
          ].join(", "),
        }}
      />
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="none"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          display: "block",
        }}
      >
        <g fill="none" stroke="rgba(17, 17, 17, 0.065)" strokeWidth="1">
          {Array.from({ length: cols + 1 }, (_, i) => {
            const t = i / cols;
            const xEdge = t * 1440;
            const curve = (0.5 - t) * 190;
            const cx = xEdge + curve;
            return (
              <path
                key={`v-${i}`}
                d={`M ${xEdge.toFixed(1)} 0 Q ${cx.toFixed(1)} 450 ${xEdge.toFixed(1)} 900`}
              />
            );
          })}
          {Array.from({ length: rows + 1 }, (_, i) => {
            const t = i / rows;
            const yEdge = t * 900;
            const curve = (0.5 - t) * 130;
            const cy = yEdge + curve;
            return (
              <path
                key={`h-${i}`}
                d={`M 0 ${yEdge.toFixed(1)} Q 720 ${cy.toFixed(1)} 1440 ${yEdge.toFixed(1)}`}
              />
            );
          })}
        </g>
      </svg>
    </div>
  );
}
