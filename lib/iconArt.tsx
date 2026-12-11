// Dibujo del ícono de Harvey (para ImageResponse). `pad` deja margen para íconos "maskable".
export function IconArt({ size, pad = 0 }: { size: number; pad?: number }) {
  const inner = size - pad * 2;
  return (
    <div
      style={{
        width: size,
        height: size,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "radial-gradient(circle at center, #0B2235 0%, #04070D 75%)",
      }}
    >
      <div
        style={{
          width: inner * 0.82,
          height: inner * 0.82,
          borderRadius: "50%",
          border: `${Math.max(2, inner * 0.035)}px solid #3FD0FF`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            width: inner * 0.6,
            height: inner * 0.6,
            borderRadius: "50%",
            border: `${Math.max(2, inner * 0.025)}px dashed #FFB547`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              fontSize: inner * 0.3,
              fontWeight: 700,
              color: "#EAFBFF",
              fontFamily: "sans-serif",
            }}
          >
            H
          </div>
        </div>
      </div>
    </div>
  );
}
