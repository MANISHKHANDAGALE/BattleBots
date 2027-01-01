import test from "node:test";
import assert from "node:assert/strict";
import {
  ARENA_LIST,
  getArenaShape,
  sampleArenaSDF,
  createMatchState,
  stepSimulation,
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
