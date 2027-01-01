import type { ArenaId } from "./types.js";

/**
 * Deterministic per-arena pillar, scrap crate, and boost-strip layout generators.
 * Extracted from sim.ts to keep the simulation core focused on physics, AI & combat rules.
 */
export function createArenaPillars(arenaId: ArenaId = "mumbai_dockyard") {
  if (arenaId === "jaipur_stepwell") {
    return [0, 1, 2, 3, 4, 5].map((i) => {
      const a = (i / 6) * Math.PI * 2;
      return { id: `pillar_${i}`, x: Math.cos(a) * 8.4, z: Math.sin(a) * 8.4, radius: 1.05 };
    });
  }
  if (arenaId === "ladakh_glacier") {
    return [0, 1, 2].map((i) => {
      const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
      return { id: `pillar_${i}`, x: Math.cos(a) * 10.6, z: Math.sin(a) * 10.6, radius: 1.35 };
    });
  }
  if (arenaId === "hyderabad_neon") {
    return [0, 1, 2, 3].map((i) => {
      const a = (i / 4) * Math.PI * 2;
      return { id: `pillar_${i}`, x: Math.cos(a) * 6.2, z: Math.sin(a) * 6.2, radius: 0.92 };
    });
  }
  if (arenaId === "sundarbans_mud") {
    return [0, 1, 2, 3, 4].map((i) => {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const dist = i % 2 === 0 ? 7.6 : 12.2;
      return { id: `pillar_${i}`, x: Math.cos(a) * dist, z: Math.sin(a) * dist, radius: 1.15 };
    });
  }
  if (arenaId === "thar_scraplands") {
    return [
      { id: "pillar_0", x: -11.4, z: 0, radius: 1.4 },
      { id: "pillar_1", x: 11.4, z: 0, radius: 1.4 },
    ];
  }
  if (arenaId === "varanasi_ghat") {
    return [0, 1, 2, 3].map((i) => {
      const a = (i * Math.PI) / 2;
      return { id: `pillar_${i}`, x: Math.cos(a) * 13.0, z: Math.sin(a) * 13.0, radius: 1.1 };
    });
  }
  const dist = 9.2;
  return [0, 1, 2, 3].map((i) => {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    return { id: `pillar_${i}`, x: Math.cos(a) * dist, z: Math.sin(a) * dist, radius: 1.05 };
  });
}

export function createScrapCrates(isTraining = false, arenaId: ArenaId = "mumbai_dockyard") {
  if (isTraining) {
    return [
      { id: "crate_0", x: -8.5, z: -6.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "charge" as const },
      { id: "crate_1", x: -8.5, z: 6.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "hp" as const },
      { id: "crate_2", x: -12.0, z: 0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
      { id: "crate_3", x: 11.5, z: 6.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
    ];
  }
  if (arenaId === "mumbai_dockyard") {
    return [
      { id: "crate_0", x: -14.0, z: -7.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "charge" as const },
      { id: "crate_1", x: 14.0, z: 7.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "hp" as const },
      { id: "crate_2", x: -14.0, z: 7.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
      { id: "crate_3", x: 14.0, z: -7.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
    ];
  }
  if (arenaId === "ladakh_glacier") {
    return [
      { id: "crate_0", x: -16.5, z: 0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
      { id: "crate_1", x: 16.5, z: 0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
      { id: "crate_2", x: 0, z: -9.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "charge" as const },
      { id: "crate_3", x: 0, z: 9.5, radius: 0.85, alive: true, respawnTimer: 0, reward: "hp" as const },
    ];
  }
  if (arenaId === "thar_scraplands") {
    return [
      { id: "crate_0", x: -9.5, z: -9.0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
      { id: "crate_1", x: 9.5, z: -9.0, radius: 0.85, alive: true, respawnTimer: 0, reward: "charge" as const },
      { id: "crate_2", x: -9.5, z: 9.0, radius: 0.85, alive: true, respawnTimer: 0, reward: "hp" as const },
      { id: "crate_3", x: 9.5, z: 9.0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
    ];
  }
  return [
    { id: "crate_0", x: 0, z: -6.4, radius: 0.85, alive: true, respawnTimer: 0, reward: "charge" as const },
    { id: "crate_1", x: 0, z: 6.4, radius: 0.85, alive: true, respawnTimer: 0, reward: "hp" as const },
    { id: "crate_2", x: -7.2, z: 0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
    { id: "crate_3", x: 7.2, z: 0, radius: 0.85, alive: true, respawnTimer: 0, reward: "mystery" as const },
  ];
}

export function createBoostStrips(arenaId: ArenaId = "mumbai_dockyard") {
  if (arenaId === "mumbai_dockyard") {
    return [
      { id: "boost_0", x: 0, z: -8.5, angle: 0, radius: 2.1 },
      { id: "boost_1", x: 0, z: 8.5, angle: Math.PI, radius: 2.1 },
      { id: "boost_2", x: -12.5, z: 0, angle: 0, radius: 2.1 },
      { id: "boost_3", x: 12.5, z: 0, angle: Math.PI, radius: 2.1 },
    ];
  }
  if (arenaId === "ladakh_glacier") {
    return [
      { id: "boost_0", x: -6.5, z: -10.2, angle: 0, radius: 2.1 },
      { id: "boost_1", x: 6.5, z: 10.2, angle: Math.PI, radius: 2.1 },
      { id: "boost_2", x: 15.5, z: 0, angle: Math.PI / 2, radius: 2.1 },
      { id: "boost_3", x: -15.5, z: 0, angle: -Math.PI / 2, radius: 2.1 },
    ];
  }
  if (arenaId === "hyderabad_neon") {
    return [0, 1, 2, 3].map((i) => {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      return { id: `boost_${i}`, x: Math.cos(a) * 11.4, z: Math.sin(a) * 11.4, angle: a + Math.PI, radius: 2.1 };
    });
  }
  if (arenaId === "varanasi_ghat") {
    return [0, 1, 2, 3].map((i) => {
      const a = (i * Math.PI) / 2;
      return { id: `boost_${i}`, x: Math.cos(a) * 14.5, z: Math.sin(a) * 14.5, angle: a + Math.PI, radius: 2.1 };
    });
  }
  const r = 12.6;
  return [0, 1, 2, 3].map((i) => {
    const a = (i * Math.PI) / 2;
    return { id: `boost_${i}`, x: Math.cos(a) * r, z: Math.sin(a) * r, angle: a + Math.PI / 2, radius: 2.1 };
  });
}
