/** Ícone próprio simples: "M" verde sobre fundo escuro (usado para gerar PNGs). */
export function AppIconArt({ size }: { size: number }) {
  return (
    <div style={{ width: size, height: size, background: "#101114", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div
        style={{
          width: size * 0.7,
          height: size * 0.7,
          borderRadius: size * 0.16,
          background: "#35D49A",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#101114",
          fontSize: size * 0.46,
          fontWeight: 800,
          fontFamily: "sans-serif",
        }}
      >
        M
      </div>
    </div>
  );
}
