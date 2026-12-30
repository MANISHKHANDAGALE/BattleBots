export interface Vec2 {
  x: number; // normalized -1..1 (x = forward reach, y = width)
  y: number;
}

export interface CustomWeaponSpec {
  id: "byow_custom";
  name: string;
  points: Vec2[]; // simplified closed/open stroke polyline
  color: string;
  // Auto-computed balanced stats from geometry (ink budget capped!)
  reach: number; // 2.4..4.0
  damageMult: number; // 0.85..1.42
  knockbackMult: number; // 0.9..1.45
  cooldown: number; // 0.48..1.05
  massBonus: number; // 0.0..0.28
  hpBonus: number; // 0..22
  inkUsedPct: number; // 0..100
  archetypeLabel: string;
}

export function normalizeStrokePoints(raw: Vec2[], maxPoints = 48): Vec2[] {
  if (raw.length < 2) return [];
  // Resample / downsample evenly so geometry stays lightweight for 3D extrusion & network sync
  const out: Vec2[] = [];
  const step = Math.max(1, raw.length / maxPoints);
  for (let i = 0; i < raw.length; i += step) {
    const p = raw[Math.floor(i)];
    out.push({
      x: Math.max(-1, Math.min(1, +p.x.toFixed(3))),
      y: Math.max(-1, Math.min(1, +p.y.toFixed(3))),
    });
  }
  const last = raw[raw.length - 1];
  out.push({ x: Math.max(-1, Math.min(1, +last.x.toFixed(3))), y: Math.max(-1, Math.min(1, +last.y.toFixed(3))) });
  return out;
}

/**
 * Analyze a player-drawn 2D weapon silhouette and derive fair, trade-off-based combat stats.
 * - Longer forward reach -> more reach, slightly slower cooldown
 * - Higher perimeter / jaggedness -> sharper blade (higher damageMult)
 * - Larger bulk/area -> heavier knockback & bonus HP, heavier mass
 */
export function computeCustomWeaponStats(
  rawPoints: Vec2[],
  name = "JUGAAD BLADE",
  color = "#ffb830"
): CustomWeaponSpec {
  const points = normalizeStrokePoints(rawPoints, 48);
  if (points.length < 3) {
    return getPresetWeapon("trishul");
  }

  let perimeter = 0;
  let maxReach = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let sharpness = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
    const dist = Math.hypot(p.x, p.y);
    if (dist > maxReach) maxReach = dist;
    if (i > 0) {
      const prev = points[i - 1];
      perimeter += Math.hypot(p.x - prev.x, p.y - prev.y);
    }
    if (i > 1) {
      const a = points[i - 2];
      const b = points[i - 1];
      const c = p;
      const v1x = b.x - a.x;
      const v1y = b.y - a.y;
      const v2x = c.x - b.x;
      const v2y = c.y - b.y;
      const l1 = Math.hypot(v1x, v1y) || 1;
      const l2 = Math.hypot(v2x, v2y) || 1;
      const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
      sharpness += (1 - dot) * 0.5;
    }
  }

  const bboxW = Math.max(0.15, maxX - minX);
  const bboxH = Math.max(0.15, maxY - minY);
  const areaApprox = Math.min(2.2, bboxW * bboxH * 0.65);
  const sharpRatio = Math.min(1.5, sharpness / Math.max(1, points.length * 0.35));
  const inkUsedPct = Math.min(100, Math.round((perimeter / 7.2) * 100));

  const reach = +(2.55 + Math.min(1.35, maxReach * 1.15)).toFixed(2);
  const damageMult = +(0.92 + Math.min(0.45, sharpRatio * 0.34 + (perimeter > 3 ? 0.1 : 0))).toFixed(2);
  const knockbackMult = +(0.95 + Math.min(0.48, areaApprox * 0.28)).toFixed(2);
  const massBonus = +Math.min(0.28, areaApprox * 0.16).toFixed(2);
  const hpBonus = Math.round(Math.min(22, areaApprox * 12));
  const cooldown = +(0.48 + Math.min(0.55, areaApprox * 0.22 + maxReach * 0.18)).toFixed(2);

  let archetypeLabel = "CUSTOM BALANCED";
  if (reach >= 3.55) archetypeLabel = "LONG SPEAR";
  else if (sharpRatio >= 0.65) archetypeLabel = "RAZOR SHREDDER";
  else if (areaApprox >= 1.1) archetypeLabel = "HEAVY BREAKER";

  return {
    id: "byow_custom",
    name: name.trim().slice(0, 18).toUpperCase() || "JUGAAD BLADE",
    points,
    color,
    reach,
    damageMult,
    knockbackMult,
    cooldown,
    massBonus,
    hpBonus,
    inkUsedPct,
    archetypeLabel,
  };
}

export type PresetWeaponKey = "trishul" | "chakram" | "katar";

export function getPresetWeapon(key: PresetWeaponKey): CustomWeaponSpec {
  if (key === "chakram") {
    const pts: Vec2[] = [];
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = i % 2 === 0 ? 0.78 : 0.52;
      pts.push({ x: Math.cos(a) * r + 0.15, y: Math.sin(a) * r });
    }
    return computeCustomWeaponStats(pts, "CHAKRAM DISC", "#00d1ff");
  }
  if (key === "katar") {
    const pts: Vec2[] = [
      { x: -0.25, y: -0.45 },
      { x: 0.1, y: -0.25 },
      { x: 0.95, y: 0.0 },
      { x: 0.1, y: 0.25 },
      { x: -0.25, y: 0.45 },
      { x: -0.15, y: 0.0 },
      { x: -0.25, y: -0.45 },
    ];
    return computeCustomWeaponStats(pts, "KATAR FANG", "#ff5a36");
  }
  // trishul default
  const pts: Vec2[] = [
    { x: -0.35, y: 0.0 },
    { x: 0.2, y: 0.0 },
    { x: 0.35, y: -0.42 },
    { x: 0.78, y: -0.35 },
    { x: 0.5, y: -0.16 },
    { x: 0.96, y: 0.0 },
    { x: 0.5, y: 0.16 },
    { x: 0.78, y: 0.35 },
    { x: 0.35, y: 0.42 },
    { x: 0.2, y: 0.0 },
  ];
  return computeCustomWeaponStats(pts, "TRISHUL PRONG", "#ffb830");
}

