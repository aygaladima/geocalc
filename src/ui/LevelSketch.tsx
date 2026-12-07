import { useState } from "react";
import type { LevelSketchData } from "../calculators/types";

const W = 720;
const PAD_X = 46;
const TOP = 74; // room above the line of sight for the staff readings
const PLOT_H = 230;
const COLOR = { BS: "#1D9E75", IS: "#8a8a82", FS: "#D85A30" } as const;
const WORD = { BS: "Backsight (BS)", IS: "Intermediate (IS)", FS: "Foresight (FS)" } as const;

interface Box { x1: number; x2: number; y1: number; y2: number }
const hit = (a: Box, b: Box) => a.x1 < b.x2 + 3 && b.x1 < a.x2 + 3 && a.y1 < b.y2 + 2 && b.y1 < a.y2 + 2;
const tw = (s: string, per: number) => s.length * per + 6;
const r1 = (n: number) => Math.round(n * 10) / 10;

export function LevelSketch({ data }: { data: LevelSketchData }) {
  const [view, setView] = useState(0); // 0 = all set-ups, otherwise one set-up
  const { setups, points, staffs } = data;
  if (setups.length === 0 || points.length < 2) return <p className="sub">There is nothing to draw yet.</p>;

  const shown = view !== 0 && setups.some((s) => s.n === view) ? setups.filter((s) => s.n === view) : setups;
  const i0 = Math.min(...shown.map((s) => s.from));
  const i1 = Math.max(...shown.map((s) => s.to));
  const pts = points.slice(i0, i1 + 1).map((p, k) => ({ ...p, idx: i0 + k }));
  const shownNos = new Set(shown.map((s) => s.n));
  const sts = staffs.filter((s) => shownNos.has(s.setup));

  // ---- scales
  const chMin = pts[0].ch;
  const chMax = pts[pts.length - 1].ch;
  const sx = (W - 2 * PAD_X) / Math.max(chMax - chMin, 1e-6);
  const X = (ch: number) => PAD_X + (ch - chMin) * sx;
  const rlTop = Math.max(...shown.map((s) => s.hpc), ...pts.map((p) => p.rl));
  const rlMin = Math.min(...pts.map((p) => p.rl));
  const span = Math.max(rlTop - rlMin, 0.3);
  const rlBot = rlMin - 0.15 * span;
  const sy = PLOT_H / (rlTop - rlBot);
  const Y = (rl: number) => TOP + (rlTop - rl) * sy;
  const yBase = TOP + PLOT_H;
  const exag = sy / sx;

  const groundAt = (ch: number): number => {
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k], b = pts[k + 1];
      if (ch >= a.ch && ch <= b.ch) return b.ch === a.ch ? a.rl : a.rl + ((ch - a.ch) / (b.ch - a.ch)) * (b.rl - a.rl);
    }
    return pts[ch < chMin ? 0 : pts.length - 1].rl;
  };

  // ---- staffs: a change point carries two staffs (FS of one set-up, BS of the next); draw them side by side
  const perPoint = new Map<number, Set<string>>();
  sts.forEach((s) => perPoint.set(s.point, (perPoint.get(s.point) ?? new Set()).add(s.kind)));
  const staffDraw = sts.map((s) => {
    const p = points[s.point];
    const both = (perPoint.get(s.point)?.has("FS") && perPoint.get(s.point)?.has("BS")) ?? false;
    const off = both ? (s.kind === "FS" ? -5 : s.kind === "BS" ? 5 : 0) : 0;
    const x = X(p.ch) + off;
    const set = setups.find((q) => q.n === s.setup)!;
    return { ...s, x, yGround: Y(p.rl), yTop: Y(p.rl + s.reading), name: p.name, rl: p.rl, hpc: set.hpc };
  });

  // ---- instruments: halfway between backsight and foresight, kept inside the span of their staffs
  const inst = shown.map((s) => {
    const xs = staffDraw.filter((d) => d.setup === s.n).map((d) => d.x);
    const xi = Math.min(Math.max(X(s.instCh), Math.min(...xs)), Math.max(...xs));
    const yi = Y(s.hpc);
    const yg = Y(groundAt(s.instCh));
    const splay = Math.min(10 + 0.08 * (yg - yi), 28);
    return { n: s.n, xs, xi, yi, yg, splay };
  });

  // ---- reading labels above the staffs; they step aside from other staffs, instruments and each other
  const placed: Box[] = inst.map((i) => ({ x1: i.xi - 11, x2: i.xi + 11, y1: i.yi - 7, y2: i.yi + 7 }));
  const staffBoxes: Box[] = staffDraw.map((s) => ({ x1: s.x - 3, x2: s.x + 3, y1: s.yTop, y2: s.yGround }));
  const labels = staffDraw.map((s, k) => ({ s, k })).sort((a, b) => a.s.x - b.s.x).map(({ s, k }) => {
    const text = `${s.kind} ${s.reading.toFixed(3)}`;
    const w = tw(text, 6.6);
    const order = s.kind === "FS" ? (["end", "middle", "start"] as const) : s.kind === "BS" ? (["start", "middle", "end"] as const) : (["middle", "end", "start"] as const);
    for (let lvl = 0; lvl < 3; lvl++) {
      for (const anchor of order) {
        const y = s.yTop - 7 - lvl * 15;
        const x1 = anchor === "middle" ? s.x - w / 2 : anchor === "end" ? s.x + 4 - w : s.x - 4;
        const box = { x1, x2: x1 + w, y1: y - 12, y2: y + 3 };
        if (box.x1 < 2 || box.x2 > W - 2) continue;
        if (placed.some((b) => hit(b, box)) || staffBoxes.some((b, j) => j !== k && hit(b, box))) continue;
        placed.push(box);
        return { s, text, y, anchor, x: anchor === "middle" ? s.x : anchor === "end" ? s.x + 4 : s.x - 4 };
      }
    }
    return null;
  });

  // ---- names under the ground: always the first and last, then as many others as fit
  const nameBox = (p: { name: string; rl: number; ch: number }): Box => {
    const w = Math.max(tw(p.name, 7.6), tw(p.rl.toFixed(3), 6.8), data.evenSpacing ? 0 : tw(`${Math.round(p.ch)} m`, 6.8));
    return { x1: X(p.ch) - w / 2, x2: X(p.ch) + w / 2, y1: yBase + 10, y2: yBase + 62 };
  };
  const shownName = new Set<number>([0, pts.length - 1]);
  const taken: Box[] = [nameBox(pts[0]), nameBox(pts[pts.length - 1])];
  for (let k = 1; k < pts.length - 1; k++) {
    const b = nameBox(pts[k]);
    if (!taken.some((t) => hit(t, b))) {
      taken.push(b);
      shownName.add(k);
    }
  }

  // ---- captions and legend
  const caps = shown.map((s) => `Set-up ${s.n}: HPC ${s.hpc.toFixed(3)} m`);
  const capLines: string[] = [];
  for (let i = 0; i < caps.length; i += 3) capLines.push(caps.slice(i, i + 3).join("   ·   "));
  const notes: string[] = [];
  if (data.evenSpacing) notes.push("No distances were entered, so the points are drawn evenly spaced.");
  else if (exag > 1.5) notes.push(`Heights are exaggerated about ${Math.round(exag)} times.`);
  notes.push("Instrument positions are approximate; they do not affect any level.");
  const yCap = yBase + 86;
  const yNote = yCap + capLines.length * 17 + 4;
  const yLegend = yNote + notes.length * 17 + 8;
  const H = yLegend + 26;

  const groundPoly = [...pts.map((p) => `${X(p.ch)},${Y(p.rl)}`), `${X(pts[pts.length - 1].ch)},${yBase}`, `${X(pts[0].ch)},${yBase}`].join(" ");
  const groundLine = pts.map((p) => `${X(p.ch)},${Y(p.rl)}`).join(" ");

  return (
    <div className="sketch">
      {setups.length > 1 && (
        <div className="sketch-steps no-print" role="group" aria-label="Choose which set-up to show">
          {setups.length <= 8 ? (
            <>
              <button type="button" className="btn ghost small" aria-pressed={view === 0} onClick={() => setView(0)}>All set-ups</button>
              {setups.map((s) => (
                <button key={s.n} type="button" className="btn ghost small" aria-pressed={view === s.n} onClick={() => setView(s.n)}>Set-up {s.n}</button>
              ))}
            </>
          ) : (
            <select aria-label="Set-up to show" value={view} onChange={(e: { target: { value: string } }) => setView(Number(e.target.value))}>
              <option value={0}>All set-ups</option>
              {setups.map((s) => <option key={s.n} value={s.n}>Set-up {s.n}</option>)}
            </select>
          )}
        </div>
      )}
      <div className="sketch-scroll" tabIndex={0} role="region" aria-label="Levelling sketch (scrolls sideways on small screens)">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Side view of the levelling line with ${setups.length} instrument set-up${setups.length > 1 ? "s" : ""}`} className="sketch-svg">
        <polygon points={groundPoly} className="sk-ground" />
        <polyline points={groundLine} className="sk-line" fill="none" />

        {inst.map((i) => (
          <g key={i.n}>
            <line x1={Math.min(...i.xs)} y1={i.yi} x2={Math.max(...i.xs)} y2={i.yi} className="sk-sight" />
            <line x1={i.xi - 5} y1={i.yi + 7} x2={i.xi - i.splay} y2={i.yg} className="sk-leg" />
            <line x1={i.xi + 5} y1={i.yi + 7} x2={i.xi + i.splay} y2={i.yg} className="sk-leg" />
            <rect x={i.xi - 11} y={i.yi - 7} width={22} height={14} rx={3} className="sk-inst" />
            <text x={i.xi} y={i.yi + 0.5} textAnchor="middle" dominantBaseline="central" className="sk-name">{i.n}</text>
          </g>
        ))}

        {staffDraw.map((s, k) => (
          <rect key={k} x={s.x - 3} y={s.yTop} width={6} height={Math.max(s.yGround - s.yTop, 1)} fill={COLOR[s.kind]} className="sk-staff">
            <title>{`${WORD[s.kind]} on ${s.name}: staff reads ${s.reading.toFixed(3)} m, ground level ${s.rl.toFixed(3)} m, instrument line of sight ${s.hpc.toFixed(3)} m`}</title>
          </rect>
        ))}
        {labels.map((l, k) => l && (
          <text key={k} x={l.x} y={l.y} textAnchor={l.anchor} className="sk-lbl">{l.text}</text>
        ))}

        {pts.map((p, k) => (
          <g key={p.idx}>
            <circle cx={X(p.ch)} cy={Y(p.rl)} r={3} className="sk-dot" />
            <line x1={X(p.ch)} y1={Y(p.rl) + 6} x2={X(p.ch)} y2={yBase + (shownName.has(k) ? 8 : 4)} className="sk-leader" />
            {shownName.has(k) && (
              <>
                <text x={X(p.ch)} y={yBase + 24} textAnchor="middle" className="sk-name">{p.name}</text>
                <text x={X(p.ch)} y={yBase + 40} textAnchor="middle" className="sk-rl">{p.rl.toFixed(3)}</text>
                {!data.evenSpacing && <text x={X(p.ch)} y={yBase + 56} textAnchor="middle" className="sk-rl sk-muted">{`${r1(p.ch)} m`}</text>}
              </>
            )}
          </g>
        ))}

        {capLines.map((t, i) => <text key={i} x={PAD_X - 6} y={yCap + i * 17} className="sk-cap">{t}</text>)}
        {notes.map((t, i) => <text key={i} x={PAD_X - 6} y={yNote + i * 17} className="sk-cap sk-muted">{t}</text>)}

        {(["BS", "IS", "FS"] as const).map((k, i) => (
          <g key={k} transform={`translate(${PAD_X - 6 + i * 150}, ${yLegend})`}>
            <rect width={13} height={13} fill={COLOR[k]} className="sk-swatch" />
            <text x={19} y={11} className="sk-cap">{WORD[k]}</text>
          </g>
        ))}
        <g transform={`translate(${PAD_X - 6 + 450}, ${yLegend})`}>
          <line x1={0} y1={6.5} x2={28} y2={6.5} className="sk-sight" />
          <text x={35} y={11} className="sk-cap">Line of sight (HPC)</text>
        </g>
      </svg>
      </div>
    </div>
  );
}
