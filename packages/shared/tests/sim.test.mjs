import test from "node:test";
import assert from "node:assert/strict";
import {
  ARENA_LIST,
  getArenaShape,
  sampleArenaSDF,
  createMatchState,
  stepSimulation,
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
