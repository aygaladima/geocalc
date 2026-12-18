import type { PlotData } from "../calculators/types";

const W = 640, H = 380, PAD = 36;

export function Plot({ data, title }: { data: PlotData; title?: string }) {
  const xs: number[] = [], ys: number[] = [];
  data.polys?.forEach((p) => p.pts.forEach(([e, n]) => { xs.push(e); ys.push(n); }));
  data.points?.forEach((p) => { xs.push(p.e); ys.push(p.n); });
  data.circles?.forEach((c) => { xs.push(c.e - c.r, c.e + c.r); ys.push(c.n - c.r, c.n + c.r); });
  if (!xs.length) return null;
  const minE = Math.min(...xs), maxE = Math.max(...xs), minN = Math.min(...ys), maxN = Math.max(...ys);
  const spanE = Math.max(maxE - minE, 1e-9), spanN = Math.max(maxN - minN, 1e-9);
  const s = Math.min((W - 2 * PAD) / spanE, (H - 2 * PAD) / spanN);
  const ox = (W - spanE * s) / 2, oy = (H - spanN * s) / 2;
  const X = (e: number) => ox + (e - minE) * s;
  const Y = (n: number) => H - (oy + (n - minN) * s);
  const extent = Math.max(spanE, spanN);
  const maxA = Math.max(0, ...(data.ellipses ?? []).map((e) => e.a));
  const mag = maxA > 0 ? Math.max(1, Math.min(1e6, (0.07 * extent) / maxA)) : 1;
  return (
    <svg className="plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title ?? "Diagram"}>
      <text x={8} y={16}>N ↑</text>
      {data.circles?.map((c, i) => (
        <circle key={"c" + i} cx={X(c.e)} cy={Y(c.n)} r={c.r * s} fill="none" stroke="var(--muted)" strokeDasharray="4 3" />
      ))}
      {data.polys?.map((p, i) => {
        const d = p.pts.map(([e, n], k) => `${k ? "L" : "M"}${X(e).toFixed(1)},${Y(n).toFixed(1)}`).join(" ") + (p.closed ? " Z" : "");
        return <path key={"p" + i} d={d} fill={p.closed ? "color-mix(in srgb, var(--accent) 12%, transparent)" : "none"} stroke="var(--accent)" strokeWidth={p.dashed ? 1.2 : 2} strokeDasharray={p.dashed ? "5 4" : undefined} strokeLinejoin="round" />;
      })}
      {data.ellipses?.map((e, i) => (
        <ellipse key={"e" + i} cx={0} cy={0} rx={e.a * s * mag} ry={e.b * s * mag} transform={`translate(${X(e.e)},${Y(e.n)}) rotate(${e.az - 90})`} fill="color-mix(in srgb, var(--error) 18%, transparent)" stroke="var(--error)" />
      ))}
      {data.points?.map((p, i) => (
        <g key={"t" + i}>
          {p.fixed ? <path d={`M${X(p.e) - 6},${Y(p.n) + 5} L${X(p.e) + 6},${Y(p.n) + 5} L${X(p.e)},${Y(p.n) - 6} Z`} fill="var(--ink)" /> : <circle cx={X(p.e)} cy={Y(p.n)} r={3.5} fill="var(--ink)" />}
          {p.label && (
            // A label near the right edge is anchored to the left of its point,
            // so it is written on the drawing instead of past it.
            <text
              x={X(p.e) > W - 120 ? X(p.e) - 8 : X(p.e) + 8}
              y={Y(p.n) - 7}
              textAnchor={X(p.e) > W - 120 ? "end" : "start"}
            >
              {p.label}
            </text>
          )}
        </g>
      ))}
      {maxA > 0 && <text x={8} y={H - 8}>ellipses magnified ×{mag < 10 ? mag.toFixed(1) : Math.round(mag)}</text>}
    </svg>
  );
}
