import test from "node:test";
import assert from "node:assert/strict";
import {
  ARENA_LIST,
  FRONT_LIST,
  UPPER_LIST,
  WEAPON_SPECS,
  computePowerBudget,
  SUDDEN_DEATH_SEC,
  getArenaShape,
  getFlipPanels,
  getSuddenDeathRingRadius,
  sampleArenaSDF,
  createMatchState,
  stepSimulation,
  computeAiInput,
  encodeSnapshot,
  applyQuantizedSnapshot,
  cloneSimForPrediction,
  sanitizeLoadout,
  sanitizeBotInput,
} from "../../server/dist/shared/src/index.js";

const EMPTY_INPUT = {
  moveX: 0,
  moveZ: 0,
  aimAngle: 0,
  attack: false,
  dash: false,
  emp: false,
  patch: false,
  sideAction: false,
  useItem: false,
  overdrive: false,
};

test("SDF boundary invariants hold for all 7 stadiums x 3 sizes", () => {
  for (const arena of ARENA_LIST) {
    for (const size of ["compact", "standard", "colossal"]) {
      const shape = getArenaShape(arena.id, size);
      const center = sampleArenaSDF(0, 0, shape);
      assert.ok(center.dist < -5, `${arena.id}/${size} center should be well inside`);
      const far = sampleArenaSDF(200, 0, shape);
      assert.ok(far.dist > 100, `${arena.id}/${size} far point should be well outside`);
      const len = Math.hypot(far.nx, far.nz);
      assert.ok(Math.abs(len - 1) < 1e-3, `${arena.id}/${size} SDF normal must be unit length`);
    }
  }
});

test("Simulation is bit-exact deterministic with identical seed", () => {
  const loadout = { body: "lohar", front: "phatak_wedge", upper: "aari_saw", garage: "agni" };
  const a = createMatchState(loadout, "A", "mumbai_dockyard", "standard", 123456);
  const b = createMatchState(loadout, "A", "mumbai_dockyard", "standard", 123456);
  for (let i = 0; i < 90; i++) {
    stepSimulation(a, 1 / 30, EMPTY_INPUT, []);
    stepSimulation(b, 1 / 30, EMPTY_INPUT, []);
  }
  assert.deepEqual(
    a.bots.map((x) => [x.x, x.z, x.hp, x.angle]),
    b.bots.map((x) => [x.x, x.z, x.hp, x.angle])
  );
});

test("Concurrent matches isolate ID counters", () => {
  const loadout = { body: "indra", front: "twin_blasters", upper: "railgun_lance", garage: "sona" };
  const m1 = createMatchState(loadout, "P1", "thar_scraplands", "colossal", 11);
  const m2 = createMatchState(loadout, "P2", "ladakh_glacier", "compact", 22);
  stepSimulation(m1, 1 / 30, { ...EMPTY_INPUT, attack: true }, []);
  assert.equal(m2.nextProjId, 1, "m2 ID counter must stay completely isolated from m1");
});

test("Charkha Flail deals 360-degree sweep hit against flanking bot", () => {
  const loadout = { body: "lohar", front: "phatak_wedge", upper: "charkha_flail", garage: "agni" };
  const state = createMatchState(loadout, "YOU", "jaipur_stepwell", "standard", 99);
  const me = state.bots[0];
  const foe = state.bots[1];
  me.deployTimer = 0; foe.deployTimer = 0;
  me.x = 0; me.z = 0; me.angle = 0;
  foe.x = -3.4; foe.z = 0; // directly BEHIND me!
  const beforeHp = foe.hp;
  stepSimulation(state, 1 / 30, { ...EMPTY_INPUT, attack: true }, []);
  assert.ok(foe.hp < beforeHp, "charkha_flail must hit enemies behind the bot (360 sweep)");
});

test("Quantized snapshot round-trips accurately and cuts JSON payload >55%", () => {
  const loadout = { body: "indra", front: "chumbak_maw", upper: "vajra_mortar", side: "taser_coils", back: "cryo_vent", garage: "sona", skinPrint: "hazard", skinFinish: "anodized" };
  const server = createMatchState(loadout, "ALPHA", "mumbai_dockyard", "standard", 777);
  const client = cloneSimForPrediction(server);
  server.phase = "battle";
  client.phase = "battle";
  for (let i = 0; i < 30; i++) {
    stepSimulation(server, 1 / 30, { ...EMPTY_INPUT, moveX: 0.7, attack: i % 8 === 0 }, []);
  }
  const fullBytes = JSON.stringify(server).length;
  const snap = encodeSnapshot(server);
  const snapBytes = JSON.stringify(snap).length;
  const savingsPct = Math.round((1 - snapBytes / fullBytes) * 100);
  assert.ok(snapBytes < fullBytes * 0.45, `expected >55% savings, got ${savingsPct}% (${snapBytes} vs ${fullBytes} B)`);

  applyQuantizedSnapshot(client, snap);
  assert.equal(client.phase, server.phase);
  assert.equal(client.bots[0].loadout.body, "indra", "static loadout must remain intact after delta apply");
  assert.equal(client.pillars.length, server.pillars.length, "static pillars must remain intact");
  assert.ok(Math.abs(client.bots[0].x - server.bots[0].x) <= 0.011, "position quantized within 0.01 m");
  assert.ok(Math.abs(client.bots[0].z - server.bots[0].z) <= 0.011, "position quantized within 0.01 m");
  assert.equal(client.bots[0].hp, Math.round(server.bots[0].hp * 100) / 100);
});

test("sanitizeLoadout rejects invalid IDs and recomputes forged BYOW stats", () => {
  const safe = sanitizeLoadout({
    body: "hacked_god_body",
    front: "invalid_front",
    upper: "byow_custom",
    side: "fake_side",
    back: "fake_back",
    garage: "neon_cheat",
    skinPrint: "bad_print",
    skinFinish: "bad_finish",
    customWeapon: {
      name: "OVER9000!!!",
      color: "javascript:alert(1)",
      damageMult: 999,
      knockbackMult: 999,
      hpBonus: 5000,
      points: [{ x: 0, y: 0 }, { x: 99, y: 0 }, { x: 0.5, y: 0.4 }],
    },
  });
  assert.equal(safe.body, "lohar");
  assert.equal(safe.front, "phatak_wedge");
  assert.equal(safe.side, "none");
  assert.equal(safe.back, "none");
  assert.equal(safe.garage, "agni");
  assert.equal(safe.skinPrint, "none");
  assert.equal(safe.skinFinish, "metallic");
  assert.ok(safe.customWeapon && safe.customWeapon.damageMult <= 1.5, "BYOW damageMult must be recomputed & capped");
  assert.ok(safe.customWeapon && safe.customWeapon.hpBonus <= 22, "BYOW hpBonus must be recomputed & capped");
  assert.equal(safe.customWeapon?.color, "#ffb830");
});

test("sanitizeBotInput clamps out-of-range axes and non-finite numbers", () => {
  const clean = sanitizeBotInput({
    moveX: 50,
    moveZ: -99,
    aimAngle: Number.NaN,
    heavyCharge: 9,
    attack: 1,
    dash: 0,
  });
  assert.equal(clean.moveX, 1);
  assert.equal(clean.moveZ, -1);
  assert.equal(clean.aimAngle, 0);
  assert.equal(clean.heavyCharge, 1);
  assert.equal(clean.attack, true);
  assert.equal(clean.dash, false);
});

test("Sudden Death EMP ring shrinks monotonically and damages only outside bots", () => {
  assert.equal(getSuddenDeathRingRadius(SUDDEN_DEATH_SEC + 1, "standard"), null);
  const r25 = getSuddenDeathRingRadius(25, "colossal");
  const r5 = getSuddenDeathRingRadius(5, "colossal");
  assert.ok(r25 !== null && r5 !== null && r5 < r25, "EMP ring must shrink over final 30s");

  const loadout = { body: "lohar", front: "phatak_wedge", upper: "aari_saw", garage: "agni" };
  const state = createMatchState(loadout, "P1", "mumbai_dockyard", "standard", 42, "pro");
  state.timeRemaining = 5;
  const inside = state.bots[0];
  const outside = state.bots[1];
  inside.deployTimer = 0; outside.deployTimer = 0;
  inside.x = 0; inside.z = 0;
  outside.x = 22; outside.z = 0; // well outside shrunk ring (~9.5m)
  const inHp = inside.hp;
  const outHp = outside.hp;
  stepSimulation(state, 1 / 30, EMPTY_INPUT, []);
  assert.equal(inside.hp, inHp, "bot inside EMP ring must take zero ring damage");
  assert.ok(outside.hp < outHp, "bot outside EMP ring must take EMP tick damage");
});

test("Hysteresis FSM AI switches to EVADE_HAZARD under crane drop and respects ROOKIE/APEX speed", () => {
  const loadout = { body: "lohar", front: "phatak_wedge", upper: "aari_saw", garage: "agni" };
  const state = createMatchState(loadout, "P1", "jaipur_stepwell", "standard", 101, "apex");
  const ai = state.bots[1];
  ai.x = 0; ai.z = 0;
  state.crane.active = true;
  state.crane.x = 0.5; state.crane.z = 0;
  state.crane.timer = 0.9;
  const evade = computeAiInput(ai, state, { arenaRadius: 23, pitRadius: 23, bowlGravity: 1, friction: 3.1, matchDuration: 150, burstHpThreshold: 0.18, burstHitDamage: 20, clutchHpThreshold: 0.25, padSpawnInterval: 7.5, craneCooldown: 10, fixedDt: 1 / 60 });
  assert.equal(ai.aiState, "EVADE_HAZARD", "crane danger must override FSM immediately");
  assert.ok(evade.moveX < 0, "AI must steer away from crane drop center");

  // Clear hazard and check difficulty scaling
  state.crane.active = false;
  state.aiDifficulty = "rookie";
  const rookieIn = computeAiInput(ai, state, { arenaRadius: 23, pitRadius: 23, bowlGravity: 1, friction: 3.1, matchDuration: 150, burstHpThreshold: 0.18, burstHitDamage: 20, clutchHpThreshold: 0.25, padSpawnInterval: 7.5, craneCooldown: 10, fixedDt: 1 / 60 });
  state.aiDifficulty = "apex";
  ai.aiStateTimer = 0;
  const apexIn = computeAiInput(ai, state, { arenaRadius: 23, pitRadius: 23, bowlGravity: 1, friction: 3.1, matchDuration: 150, burstHpThreshold: 0.18, burstHitDamage: 20, clutchHpThreshold: 0.25, padSpawnInterval: 7.5, craneCooldown: 10, fixedDt: 1 / 60 });
  const rookieMag = Math.hypot(rookieIn.moveX, rookieIn.moveZ);
  const apexMag = Math.hypot(apexIn.moveX, apexIn.moveZ);
  assert.ok(apexMag > rookieMag, `APEX steering (${apexMag.toFixed(2)}) should exceed ROOKIE (${rookieMag.toFixed(2)})`);
});

test("bouncer_bumper reflects front projectiles back toward shooter", () => {
  const defenderLoadout = { body: "lohar", front: "bouncer_bumper", upper: "aari_saw", garage: "agni" };
  const state = createMatchState(defenderLoadout, "DEF", "mumbai_dockyard", "standard", 55);
  const def = state.bots[0];
  def.x = 0; def.z = 0; def.angle = 0; def.deployTimer = 0;
  const hpBefore = def.hp;
  state.projectiles.push({
    id: "p_test", ownerId: "ai_0",
    x: 0.4, y: 0.65, z: 0, vx: -18, vz: 0, life: 1.5, damage: 20, knockback: 10, color: "#ff5a36",
  });
  stepSimulation(state, 1 / 30, EMPTY_INPUT, []);
  const reflected = state.projectiles.find((p) => p.id === "p_test");
  assert.ok(reflected, "bouncer_bumper must keep reflected projectile alive");
  assert.equal(reflected.ownerId, def.id, "reflected projectile owner must flip to defender");
  assert.ok(reflected.vx > 18, "reflected projectile must reverse & accelerate");
  assert.equal(def.hp, hpBefore, "defender must take zero damage from reflected hit");
});

test("smoke_canisters breaks AI lock and shock_anchors halves braced knockback", () => {
  const smokeLoadout = { body: "hawa", front: "phatak_wedge", upper: "aari_saw", side: "smoke_canisters", back: "shock_anchors", garage: "bijli" };
  const state = createMatchState(smokeLoadout, "ME", "sundarbans_mud", "standard", 77);
  const me = state.bots[0];
  const ai = state.bots[1];
  me.deployTimer = 0; ai.deployTimer = 0;
  me.x = 0; me.z = 0; me.vx = 0; me.vz = 0;
  ai.x = 6; ai.z = 0;
  stepSimulation(state, 1 / 30, { ...EMPTY_INPUT, sideAction: true }, []);
  assert.ok((me.smokeTimer ?? 0) > 2.5, "smoke_canisters must activate smokeTimer");

  // AI should ignore smoked bot when it is the only opponent
  state.bots = [me, ai];
  const aiIn = computeAiInput(ai, state, { arenaRadius: 23, pitRadius: 23, bowlGravity: 1, friction: 3.1, matchDuration: 150, burstHpThreshold: 0.18, burstHitDamage: 20, clutchHpThreshold: 0.25, padSpawnInterval: 7.5, craneCooldown: 10, fixedDt: 1 / 60 });
  assert.equal(aiIn.attack, false, "AI must not attack smoked target");

  // Verify shock_anchors halves knockback when braced vs unbraced
  const unbraced = createMatchState({ body: "hawa", front: "phatak_wedge", upper: "aari_saw", back: "none", garage: "agni" }, "U", "jaipur_stepwell", "standard", 88);
  const braced = createMatchState({ body: "hawa", front: "phatak_wedge", upper: "aari_saw", back: "shock_anchors", garage: "agni" }, "B", "jaipur_stepwell", "standard", 88);
  for (const st of [unbraced, braced]) {
    st.bots[0].x = 0; st.bots[0].z = 0; st.bots[0].vx = 0; st.bots[0].vz = 0; st.bots[0].angle = Math.PI; st.bots[0].deployTimer = 0;
    st.projectiles.push({ id: "k1", ownerId: "ai_0", x: 0.3, y: 0.65, z: 0, vx: -18, vz: 0, life: 1.5, damage: 12, knockback: 18, color: "#fff" });
    stepSimulation(st, 1 / 30, EMPTY_INPUT, []);
  }
  assert.ok(Math.abs(braced.bots[0].vx) < Math.abs(unbraced.bots[0].vx) * 0.65, "shock_anchors must sharply reduce knockback while braced");
});

test("WEAPON_SPECS registry covers every Front and Upper weapon with zero drift", () => {
  for (const part of [...FRONT_LIST, ...UPPER_LIST]) {
    assert.ok(WEAPON_SPECS[part.id], `missing WEAPON_SPECS entry for ${part.id}`);
  }
  assert.equal(WEAPON_SPECS.bouncer_bumper.range, "COUNTER");
  assert.equal(WEAPON_SPECS.kawach_shield.range, "COUNTER");
  assert.equal(WEAPON_SPECS.charkha_flail.isFlail, true);
});

test("Reactor MW power budget rewards AGILE and penalizes OVERLOAD", () => {
  const light = computePowerBudget({ body: "gajraj", front: "phatak_wedge", upper: "aari_saw", side: "none", back: "none", garage: "agni" });
  const heavy = computePowerBudget({ body: "toofan", front: "boulder_plow", upper: "vajra_mortar", side: "taser_coils", back: "shock_anchors", garage: "agni" });
  assert.equal(light.tier, "AGILE");
  assert.ok(light.speedMult > 1.0);
  assert.equal(heavy.tier, "OVERLOAD");
  assert.ok(heavy.speedMult < 1.0);
});

test("Elemental SHATTER combo consumes Cryo and deals bonus damage", () => {
  const hammerLoadout = { body: "lohar", front: "phatak_wedge", upper: "hathoda_hammer", garage: "agni" };
  const normal = createMatchState(hammerLoadout, "ATK", "jaipur_stepwell", "standard", 31);
  const cryo = createMatchState(hammerLoadout, "ATK", "jaipur_stepwell", "standard", 31);
  for (const st of [normal, cryo]) {
    st.bots[0].x = 0; st.bots[0].z = 0; st.bots[0].angle = 0; st.bots[0].deployTimer = 0;
    st.bots[1].x = 2.6; st.bots[1].z = 0; st.bots[1].deployTimer = 0;
  }
  cryo.bots[1].cryoSlowTimer = 2.0;
  const evNorm = [];
  const evCryo = [];
  stepSimulation(normal, 1 / 30, { ...EMPTY_INPUT, attack: true }, evNorm);
  stepSimulation(cryo, 1 / 30, { ...EMPTY_INPUT, attack: true }, evCryo);
  const dmgNorm = normal.bots[1].maxHp - normal.bots[1].hp;
  const dmgCryo = cryo.bots[1].maxHp - cryo.bots[1].hp;
  assert.ok(dmgCryo > dmgNorm, `SHATTER dmg (${dmgCryo}) must exceed normal hammer dmg (${dmgNorm})`);
  assert.equal(cryo.bots[1].cryoSlowTimer, 0, "SHATTER must consume cryoSlowTimer");
  assert.ok(evCryo.some((e) => e.type === "floatingText" && e.text.includes("SHATTER")), "SHATTER callout must emit");
});

test("Swept dash integration prevents tunneling through arena pillars", () => {
  const st = createMatchState({ body: "hawa", front: "phatak_wedge", upper: "aari_saw", garage: "agni" }, "ME", "mumbai_dockyard", "standard", 12);
  const p = st.pillars[0];
  const me = st.bots[0];
  me.deployTimer = 0;
  me.x = p.x - p.radius - me.radius - 0.1;
  me.z = p.z;
  me.vx = 28; // extreme fast velocity trying to tunnel straight through pillar
  me.vz = 0;
  stepSimulation(st, 1 / 30, EMPTY_INPUT, []);
  const distAfter = Math.hypot(me.x - p.x, me.z - p.z);
  assert.ok(distAfter >= p.radius + me.radius - 0.05, `bot must not tunnel inside pillar (dist=${distAfter.toFixed(2)})`);
});

test("Sprint C: hawa_cannon gust + sumo mode Ring-Out KO", () => {
  const st = createMatchState(
    { body: "lohar", front: "hawa_cannon", upper: "aari_saw", garage: "bijli" },
    "SUMO_P1",
    "sundarbans_mud",
    "standard",
    201,
    "pro",
    "sumo"
  );
  const me = st.bots[0];
  const foe = st.bots[1];
  me.deployTimer = 0; foe.deployTimer = 0;
  me.x = 18; me.z = 0; me.angle = 0;
  foe.x = 22.8; foe.z = 0; foe.vx = 0; foe.vz = 0;
  const ev = [];
  stepSimulation(st, 1 / 30, { ...EMPTY_INPUT, attack: true }, ev);
  assert.ok(foe.vx > 8, `hawa_cannon must apply strong outward gust push (vx=${foe.vx.toFixed(2)})`);
  foe.x = 28; // pushed past Sumo edge
  stepSimulation(st, 1 / 30, EMPTY_INPUT, ev);
  assert.equal(foe.alive, false, "crossing Sumo boundary must eliminate bot");
  assert.equal(foe.koReason, "ring_out", "Sumo elimination reason must be ring_out");
});

test("Sprint C: emp_baffle deletes incoming projectiles and kanta_net applies snare", () => {
  const st = createMatchState(
    { body: "kankal", front: "kanta_net", upper: "aari_saw", side: "emp_baffle", garage: "neel" },
    "BAF",
    "jaipur_stepwell",
    "standard",
    202
  );
  const me = st.bots[0];
  me.deployTimer = 0; me.x = 0; me.z = 0; me.angle = 0;
  stepSimulation(st, 1 / 30, { ...EMPTY_INPUT, sideAction: true }, []);
  assert.ok((me.baffleTimer ?? 0) > 0.9, "emp_baffle must activate baffleTimer");
  st.projectiles.push({
    id: "enemy_b1", ownerId: "ai_0", x: 2.2, y: 0.7, z: 0, vx: -18, vz: 0, life: 1.5, damage: 15, knockback: 8, color: "#ff5a36",
  });
  stepSimulation(st, 1 / 30, EMPTY_INPUT, []);
  assert.equal(st.projectiles.some((p) => p.id === "enemy_b1"), false, "emp_baffle must delete nearby enemy projectile");

  // Kanta Bola snare on rival
  const foe = st.bots[1];
  foe.deployTimer = 0; foe.x = 4; foe.z = 0; foe.baffleTimer = 0;
  st.projectiles.push({
    id: "bola_1", ownerId: me.id, x: 3.8, y: 0.72, z: 0, vx: 19, vz: 0, life: 1.0, damage: 9, knockback: 4, color: "#facc15",
  });
  stepSimulation(st, 1 / 30, EMPTY_INPUT, []);
  assert.ok((foe.netTimer ?? 0) > 1.8, "kanta_net bola must apply netTimer snare");
});

test("Sprint C: oil_slick ignites into burning fire puddle under flame_jets", () => {
  const st = createMatchState(
    { body: "garam", front: "phatak_wedge", upper: "aari_saw", side: "oil_slick", garage: "agni" },
    "OIL",
    "mumbai_dockyard",
    "standard",
    203
  );
  const me = st.bots[0];
  me.deployTimer = 0; me.x = 0; me.z = 0; me.angle = 0;
  stepSimulation(st, 1 / 30, { ...EMPTY_INPUT, sideAction: true }, []);
  assert.equal(st.hazards?.length, 1, "oil_slick must create floor hazard");
  assert.equal(st.hazards?.[0].kind, "oil");

  // Switch to flame_jets and ignite it
  me.loadout.side = "flame_jets";
  me.sideCd = 0;
  stepSimulation(st, 1 / 30, { ...EMPTY_INPUT, sideAction: true }, []);
  assert.equal(st.hazards?.[0].kind, "fire", "flame_jets must ignite oil puddle into fire");
});

test("Sprint C: King of the Pit (koth) ticks solo holder score and declares winner at 100", () => {
  const st = createMatchState(
    { body: "pankh", front: "phatak_wedge", upper: "bhanwar_vortex", garage: "sona" },
    "KING",
    "jaipur_stepwell",
    "standard",
    204,
    "rookie",
    "koth"
  );
  st.bots = [st.bots[0]]; // solo holder in center lotus zone
  const king = st.bots[0];
  king.x = 0; king.z = 0; king.deployTimer = 0;
  st.koth.scores[king.id] = 99.6;
  stepSimulation(st, 1 / 10, EMPTY_INPUT, []);
  assert.equal(st.phase, "gameover", "reaching 100 KOTH points must finish match");
  assert.equal(st.winnerId, king.id, "solo zone holder must win KOTH match");
});

test("Sprint D: Floor flip-panel fires deterministically on 12s cycle and launches grounded bot", () => {
  const st = createMatchState(
    { body: "lohar", front: "phatak_wedge", upper: "aari_saw", garage: "agni" },
    "FP",
    "mumbai_dockyard",
    "standard",
    205
  );
  const fp = getFlipPanels(st.arenaSize)[0];
  const me = st.bots[0];
  me.deployTimer = 0;
  me.x = fp.x; me.z = fp.z; me.y = 0; me.vy = 0;
  st.time = 11.98;
  const ev = [];
  stepSimulation(st, 0.05, EMPTY_INPUT, ev);
  assert.ok(me.vy > 8, `flip-panel must launch grounded bot upward (vy=${me.vy.toFixed(2)})`);
  assert.ok(ev.some((e) => e.type === "floatingText" && e.text === "FLIP PANEL!"), "flip-panel callout must emit");
});
