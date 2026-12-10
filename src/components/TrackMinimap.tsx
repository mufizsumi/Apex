import { useMemo } from 'react';
import { createTrackCurve } from '../game/trackGeometry.ts';
import { getTrackById } from '../shared/catalog.ts';
import type { RacerTelemetrySnapshot } from '../game/raceViewport.tsx';

interface TrackMinimapProps {
  trackId: 'city-circuit' | 'desert-highway' | 'mountain-pass';
  racers?: RacerTelemetrySnapshot[];
  size?: number;
  strokeColor?: string;
}

export function TrackMinimap({
  trackId,
  racers = [],
  size = 156,
  strokeColor = '#94A3B8',
}: TrackMinimapProps) {
  const { pathData, startPt, project } = useMemo(() => {
    const spec = getTrackById(trackId);
    const curve = createTrackCurve(spec);
    const pts = curve.getSpacedPoints(96);

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }

    const pad = 16;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const scale = (size - pad * 2) / Math.max(spanX, spanZ);
    const offsetX = (size - spanX * scale) * 0.5 - minX * scale;
    const offsetZ = (size - spanZ * scale) * 0.5 - minZ * scale;

    const proj = (x: number, z: number) => ({
      sx: x * scale + offsetX,
      sy: z * scale + offsetZ,
    });

    const d = pts
      .map((p, idx) => {
        const { sx, sy } = proj(p.x, p.z);
        return `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
      })
      .join(' ') + ' Z';

    const s0 = proj(pts[0].x, pts[0].z);
    return { pathData: d, startPt: s0, project: proj };
  }, [trackId, size]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="block select-none"
      aria-label="Track minimap"
    >
      <path
        d={pathData}
        fill="none"
        stroke="rgba(15, 23, 42, 0.85)"
        strokeWidth={7}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path
        d={pathData}
        fill="none"
        stroke={strokeColor}
        strokeWidth={3}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={startPt.sx} cy={startPt.sy} r={4} fill="#F8FAFC" stroke="#EF4444" strokeWidth={1.5} />
      {racers.map((r) => {
        const pt = project(r.x, r.z);
        return (
          <circle
            key={r.sessionId}
            cx={pt.sx}
            cy={pt.sy}
            r={r.isLocal ? 4.5 : 3.2}
            fill={r.isLocal ? '#EF4444' : '#38BDF8'}
            stroke="#090C11"
            strokeWidth={1.2}
          />
        );
      })}
    </svg>
  );
}
