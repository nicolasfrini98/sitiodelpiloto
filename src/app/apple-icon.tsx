import { ImageResponse } from "next/og";

// Ícono para la pantalla de inicio del iPhone/iPad (PNG de 180 px): el mismo planeador de icon.svg.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0c1a2c",
        }}
      >
        <svg viewBox="0 0 64 64" width="150" height="150" style={{ transform: "rotate(35deg)" }}>
          <path
            fill="#4cc3ff"
            d="M32 10c1.6 0 2.4 2 2.6 6l.3 9.2 27 2.6c1 .1 1.6.6 1.6 1.2s-.6 1-1.6 1.1l-26.9 2-.5 14 6.7 1.2c.7.1 1 .5 1 1s-.4.9-1 .9H22.8c-.6 0-1-.4-1-.9s.3-.9 1-1l6.7-1.2-.5-14-26.9-2C1 30 .5 29.6.5 29s.6-1.1 1.6-1.2l27-2.6.3-9.2c.2-4 1-6 2.6-6Z"
          />
        </svg>
      </div>
    ),
    size,
  );
}
