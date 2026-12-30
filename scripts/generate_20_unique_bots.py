#!/usr/bin/env python3
"""Generate 20 genuinely DISTINCT, watertight Sculta CAD `.glb` models for JUGAAD WARS.

Each bot has its own unique hull silhouette, dimensions, armor signature,
front weapon, upper weapon, wheel arrangement, and color identity.
"""

from __future__ import annotations

import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_SCULTA = ROOT / "scripts" / "bots20"
OUT_GLB = ROOT / "packages" / "client" / "public" / "assets" / "models" / "bots"
PREVIEW_DIR = ROOT / "docs" / "concepts" / "bots20"

OUT_SCULTA.mkdir(parents=True, exist_ok=True)
OUT_GLB.mkdir(parents=True, exist_ok=True)
PREVIEW_DIR.mkdir(parents=True, exist_ok=True)


def wheel_block(x: float, y: float, z: float, r: float, w: float, accent: str, tag: str) -> str:
    return f"""
tire_{tag} = cyl({r}, {w}, segs=18, axis="y") | move({x}, {y}, {z}) | mat("tire", color=(0.10,0.10,0.11), metallic=0.05, roughness=0.90)
rim_{tag} = cyl({r*0.58:.3f}, {w+0.02:.3f}, segs=14, axis="y") | move({x}, {y}, {z}) | mat("rim", color={accent}, metallic=0.72, roughness=0.30)
"""


def make_4wheels(fx: float, rx: float, y: float, r: float, w: float, accent: str) -> str:
    return (
        wheel_block(fx, y, r, r, w, accent, "fl")
        + wheel_block(fx, -y, r, r, w, accent, "fr")
        + wheel_block(rx, y, r, r, w, accent, "rl")
        + wheel_block(rx, -y, r, r, w, accent, "rr")
    )


def make_eyes(x: float, y: float, z: float, glow: str) -> str:
    return f"""
visor = box(0.16, {y*2.8:.2f}, 0.14, at=({x-0.05:.2f}, 0, {z:.2f})) | mat("visor", color=(0.04,0.04,0.05), metallic=0.2, roughness=0.6)
eye_l = box(0.10, 0.16, 0.07, at=({x:.2f}, {y:.2f}, {z:.2f}), rot=(-16, 12, -8)) | mat("eye", color={glow}, emissive={glow}, roughness=0.15)
eye_r = eye_l | mirror("y")
"""


# Each spec defines a COMPLETELY DIFFERENT silhouette, chassis, weapon, and palette!
BOTS: dict[str, str] = {
    "baagh": f"""
hull = extrude2d([(-0.82,0.20),(0.78,0.20),(0.86,0.36),(0.46,0.72),(-0.62,0.74),(-0.88,0.52)], -0.56, 0.56, plane="xz") | mat("p", color=(0.92,0.44,0.12), metallic=0.45, roughness=0.38)
stripes = union([box(0.06, 1.18, 0.24, at=(x,0,0.48), rot=(0,22,0)) for x in [-0.46,-0.22,0.02,0.26]]) | mat("s", color=(0.09,0.09,0.10), metallic=0.2, roughness=0.55)
plow = extrude2d([(0.76,0.10),(1.28,0.05),(0.86,0.42),(0.74,0.36)], -0.78, 0.78, plane="xz") | mat("d", color=(0.20,0.22,0.25), metallic=0.78, roughness=0.34)
saw = gear(18, m=0.038, h=0.06, bore=0.12) | rot(90,0,0) | move(0.08,0,0.92) | mat("c", color=(0.76,0.80,0.84), metallic=0.92, roughness=0.20)
brk = box(0.54, 0.26, 0.34, at=(-0.06,0,0.80)) | mat("d", color=(0.18,0.20,0.24), metallic=0.78, roughness=0.36)
{make_eyes(0.76, 0.18, 0.50, "(1.0,0.62,0.12)")}
{make_4wheels(0.46, -0.46, 0.72, 0.32, 0.24, "(0.92,0.44,0.12)")}
""",
    "gajraj": f"""
hull = extrude2d([(-0.88,0.22),(0.88,0.22),(0.96,0.58),(0.70,0.94),(-0.70,0.94),(-0.96,0.60)], -0.76, 0.76, plane="xz") | mat("p", color=(0.76,0.56,0.26), metallic=0.62, roughness=0.34)
spine = box(1.3, 0.44, 0.12, at=(0,0,0.96)) | mat("d", color=(0.18,0.20,0.24), metallic=0.78, roughness=0.36)
tusk_l = tube([(0.88,0.56,0.40),(1.34,0.66,0.34),(1.68,0.62,0.52),(1.88,0.54,0.78)], r=0.11) | mat("c", color=(0.86,0.89,0.92), metallic=0.94, roughness=0.16)
tusk_r = tusk_l | mirror("y")
shaft = box(0.18, 0.18, 0.92, at=(-0.04,0,1.22)) | mat("d", color=(0.16,0.18,0.22), metallic=0.82, roughness=0.34)
head = box(0.48, 0.98, 0.42, at=(-0.04,0,1.66)) | mat("p", color=(0.76,0.56,0.26), metallic=0.66, roughness=0.30)
{make_eyes(0.92, 0.20, 0.62, "(1.0,0.82,0.22)")}
{make_4wheels(0.50, -0.50, 0.88, 0.36, 0.28, "(0.86,0.62,0.22)")}
""",
    "mayura": f"""
dome = revolve([(0,0.20),(1.12,0.20),(1.18,0.38),(1.02,0.64),(0.68,0.82),(0,0.88)], segs=26) | mat("p", color=(0.12,0.76,0.64), metallic=0.58, roughness=0.30)
ring = torus(1.14, 0.085, segs=26, rings=10) | move(0,0,0.38) | mat("b", color=(0.88,0.68,0.26), metallic=0.84, roughness=0.24)
vents = union([box(0.42,0.12,0.10,at=(-0.86*cos((i-3)*0.26),0.86*sin((i-3)*0.26),0.58),rot=(0,-24,(i-3)*-15)) for i in range(7)]) | mat("b", color=(0.88,0.68,0.26), metallic=0.8, roughness=0.28)
bar = box(2.38, 0.28, 0.10, at=(0,0,0.96)) | mat("c", color=(0.82,0.86,0.90), metallic=0.92, roughness=0.20)
hub = cyl(0.26, 0.22, segs=18, axis="z") | move(0,0,0.92) | mat("d", color=(0.14,0.16,0.20), metallic=0.82, roughness=0.32)
{make_eyes(1.02, 0.17, 0.52, "(0.25,0.95,1.0)")}
{make_4wheels(0.42, -0.42, 0.58, 0.24, 0.22, "(0.88,0.68,0.26)")}
""",
    "lohar": f"""
hull = box(1.58, 1.18, 0.56, at=(0,0,0.50)) | mat("p", color=(0.44,0.48,0.54), metallic=0.68, roughness=0.38)
cage_l = box(1.50, 0.12, 0.20, at=(0,0.64,0.44)) | mat("h", color=(0.96,0.68,0.12), metallic=0.45, roughness=0.38)
cage_r = cage_l | mirror("y")
stack_l = cyl(0.085, 0.62, segs=12, axis="z") | rot(0,-20,0) | move(-0.66,0.42,0.92) | mat("c", color=(0.82,0.86,0.90), metallic=0.92, roughness=0.20)
stack_r = stack_l | mirror("y")
shield = box(0.26, 1.56, 0.66, at=(0.92,0,0.48)) | mat("h", color=(0.96,0.68,0.12), metallic=0.58, roughness=0.32)
anvil = box(0.56, 0.78, 0.34, at=(-0.05,0,0.92)) | mat("d", color=(0.18,0.20,0.24), metallic=0.80, roughness=0.34)
{make_eyes(0.84, 0.19, 0.58, "(1.0,0.74,0.20)")}
{make_4wheels(0.48, -0.48, 0.76, 0.34, 0.26, "(0.96,0.68,0.12)")}
""",
    "bijli_x": f"""
hull = extrude2d([(-0.88,0.24),(0.96,0.20),(0.52,0.66),(-0.74,0.66)], -0.46, 0.46, plane="xz") | mat("p", color=(0.06,0.74,0.98), metallic=0.60, roughness=0.28)
wing_l = box(0.76, 0.44, 0.08, at=(-0.38,0.62,0.58), rot=(18,0,-22)) | mat("c", color=(0.76,0.95,1.0), metallic=0.82, roughness=0.22)
wing_r = wing_l | mirror("y")
coil_l = torus(0.18, 0.045, segs=18, rings=8) | rot(0,90,0) | move(-0.22,0,0.82) | mat("e", color=(0.2,0.95,1.0), emissive=(0.1,0.85,1.0), roughness=0.15)
drum = cyl(0.28, 0.96, segs=18, axis="y") | move(1.00,0,0.34) | mat("d", color=(0.16,0.20,0.28), metallic=0.82, roughness=0.30)
{make_eyes(0.72, 0.16, 0.52, "(0.4,1.0,1.0)")}
{make_4wheels(0.48, -0.52, 0.62, 0.30, 0.22, "(0.06,0.74,0.98)")}
""",
    "shaitan": f"""
# Tombstone-inspired iconic low flat offset bar spinner!
hull = box(1.24, 0.96, 0.36, at=(-0.22,0,0.36)) | mat("p", color=(0.18,0.20,0.24), metallic=0.72, roughness=0.34)
boom = box(0.88, 0.30, 0.22, at=(0.56,0,0.36)) | mat("d", color=(0.12,0.13,0.15), metallic=0.82, roughness=0.32)
bar = box(0.28, 2.76, 0.12, at=(0.94,0,0.36)) | mat("c", color=(0.82,0.84,0.88), metallic=0.94, roughness=0.18)
tip_l = box(0.42, 0.34, 0.16, at=(0.94,1.22,0.36)) | mat("r", color=(0.92,0.18,0.14), metallic=0.58, roughness=0.28)
tip_r = tip_l | mirror("y")
{make_eyes(0.38, 0.18, 0.44, "(1.0,0.18,0.14)")}
{make_4wheels(-0.08, -0.62, 0.64, 0.32, 0.22, "(0.92,0.18,0.14)")}
""",
    "rudra": f"""
# Minotaur-inspired compact thick box drum brawler!
hull = box(1.26, 1.38, 0.54, at=(-0.10,0,0.44)) | mat("p", color=(0.20,0.22,0.26), metallic=0.78, roughness=0.34)
horn_l = box(0.62, 0.22, 0.28, at=(0.68,0.60,0.38), rot=(0,18,0)) | mat("r", color=(0.96,0.34,0.12), metallic=0.58, roughness=0.32)
horn_r = horn_l | mirror("y")
drum = cyl(0.34, 0.98, segs=18, axis="y") | move(0.76,0,0.40) | mat("c", color=(0.84,0.86,0.90), metallic=0.92, roughness=0.20)
cleats = union([box(0.16,0.94,0.10,at=(0.76+0.34*cos(i*pi/2),0,0.40+0.34*sin(i*pi/2)),rot=(0,-i*90,0)) for i in range(4)]) | mat("r", color=(0.96,0.34,0.12), metallic=0.65, roughness=0.28)
{make_eyes(0.56, 0.22, 0.58, "(1.0,0.35,0.10)")}
{make_4wheels(0.28, -0.52, 0.84, 0.32, 0.28, "(0.96,0.34,0.12)")}
""",
    "toofan": f"""
# Hydra-inspired ultra-low wide wedge flipper!
hull = extrude2d([(-0.96,0.12),(1.16,0.06),(0.24,0.52),(-0.92,0.48)], -0.78, 0.78, plane="xz") | mat("p", color=(0.06,0.54,0.92), metallic=0.58, roughness=0.28)
flipper = extrude2d([(-0.10,0.22),(1.12,0.09),(0.28,0.56),(-0.10,0.50)], -0.44, 0.44, plane="xz") | mat("w", color=(0.94,0.96,0.98), metallic=0.45, roughness=0.26)
stripe = box(0.92, 0.14, 0.08, at=(0.45,0,0.46), rot=(0,22,0)) | mat("e", color=(0.1,0.95,1.0), emissive=(0.05,0.75,1.0), roughness=0.15)
{make_eyes(0.32, 0.22, 0.48, "(0.3,0.95,1.0)")}
{make_4wheels(0.16, -0.66, 0.88, 0.24, 0.20, "(0.94,0.96,0.98)")}
""",
    "kaal": f"""
# SawBlaze-inspired dustpan fork + sweeping overhead hammer-saw arm!
hull = box(1.22, 1.06, 0.42, at=(-0.20,0,0.40)) | mat("p", color=(0.14,0.68,0.26), metallic=0.52, roughness=0.36)
fork_l = box(0.98, 0.16, 0.10, at=(0.76,0.56,0.14)) | mat("d", color=(0.16,0.18,0.22), metallic=0.80, roughness=0.34)
fork_r = fork_l | mirror("y")
fork_m = box(0.92, 0.16, 0.10, at=(0.74,0,0.14)) | mat("g", color=(0.2,0.88,0.34), metallic=0.58, roughness=0.30)
arm = box(0.18, 0.18, 1.08, at=(-0.10,0,0.92), rot=(0,26,0)) | mat("d", color=(0.16,0.18,0.22), metallic=0.80, roughness=0.32)
saw = gear(16, m=0.04, h=0.06, bore=0.12) | rot(90,0,0) | move(0.28,0,1.36) | mat("c", color=(0.82,0.86,0.90), metallic=0.92, roughness=0.18)
{make_eyes(0.44, 0.18, 0.46, "(0.3,1.0,0.4)")}
{make_4wheels(0.22, -0.58, 0.68, 0.30, 0.24, "(0.14,0.68,0.26)")}
""",
    "rakshasa": f"""
# Quantum-inspired sleek piercing dragon-jaw hydraulic crusher!
hull = extrude2d([(-0.98,0.16),(0.86,0.16),(0.72,0.54),(-0.78,0.58)], -0.64, 0.64, plane="xz") | mat("p", color=(0.08,0.42,0.82), metallic=0.68, roughness=0.26)
jaw = extrude2d([(-0.42,0.62),(0.92,0.72),(1.18,0.36),(0.82,0.50),(-0.28,0.46)], -0.26, 0.26, plane="xz") | mat("c", color=(0.86,0.90,0.94), metallic=0.90, roughness=0.18)
fang = cone(0.14, 0.01, 0.48, segs=10) | rot(180,0,0) | move(0.98,0,0.46) | mat("r", color=(0.98,0.78,0.18), metallic=0.72, roughness=0.24)
{make_eyes(0.76, 0.20, 0.44, "(0.3,0.9,1.0)")}
{make_4wheels(0.42, -0.60, 0.78, 0.28, 0.24, "(0.98,0.78,0.18)")}
""",
    "indra": f"""
# Shatter-inspired sparkling high-arm hammer bot!
hull = box(1.38, 1.32, 0.48, at=(0,0,0.42)) | mat("p", color=(0.24,0.36,0.92), metallic=0.70, roughness=0.26)
shield = box(0.22, 1.48, 0.56, at=(0.82,0,0.42)) | mat("c", color=(0.82,0.88,0.96), metallic=0.90, roughness=0.20)
arm = box(0.14, 0.14, 1.24, at=(-0.18,0,1.08), rot=(0,28,0)) | mat("c", color=(0.85,0.90,0.95), metallic=0.90, roughness=0.20)
hammer = box(0.44, 0.68, 0.36, at=(0.26,0,1.64)) | mat("e", color=(0.2,0.88,1.0), emissive=(0.1,0.55,0.9), roughness=0.2)
{make_eyes(0.72, 0.22, 0.54, "(0.4,0.95,1.0)")}
{make_4wheels(0.44, -0.44, 0.80, 0.30, 0.26, "(0.2,0.88,1.0)")}
""",
    "yodha": f"""
# Wide fortress twin-wedge shield tank!
hull = box(1.62, 1.54, 0.62, at=(-0.06,0,0.50)) | mat("p", color=(0.14,0.62,0.44), metallic=0.60, roughness=0.36)
wall = box(0.28, 1.92, 0.78, at=(0.94,0,0.48)) | mat("d", color=(0.20,0.24,0.28), metallic=0.80, roughness=0.34)
crest = box(1.02, 0.28, 0.24, at=(-0.10,0,0.92)) | mat("g", color=(0.92,0.74,0.20), metallic=0.78, roughness=0.28)
{make_eyes(0.78, 0.24, 0.64, "(0.3,1.0,0.6)")}
{make_4wheels(0.50, -0.52, 0.90, 0.34, 0.28, "(0.92,0.74,0.20)")}
""",
    "garuda_x": f"""
# Winged aero interceptor with twin rear thruster pods!
hull = extrude2d([(-0.92,0.24),(1.08,0.20),(0.58,0.64),(-0.78,0.64)], -0.42, 0.42, plane="xz") | mat("p", color=(0.92,0.26,0.18), metallic=0.58, roughness=0.28)
wing_l = extrude2d([(-0.22,0.52),(-0.88,0.52),(-0.68,0.78)], 0.36, 1.06, plane="xy") | mat("g", color=(0.98,0.76,0.18), metallic=0.72, roughness=0.26)
wing_r = wing_l | mirror("y")
jet_l = cyl(0.14, 0.66, segs=12, axis="x") | move(-0.74,0.34,0.62) | mat("d", color=(0.18,0.20,0.24), metallic=0.82, roughness=0.32)
jet_r = jet_l | mirror("y")
{make_eyes(0.84, 0.16, 0.50, "(1.0,0.85,0.25)")}
{make_4wheels(0.46, -0.52, 0.58, 0.28, 0.22, "(0.98,0.76,0.18)")}
""",
    "kabadi": f"""
# Asymmetric scrap-welded Jugaad special!
hull = box(1.44, 1.24, 0.50, at=(0,0,0.44)) | mat("p", color=(0.72,0.38,0.18), metallic=0.48, roughness=0.52)
patch = box(0.66, 0.52, 0.14, at=(0.24,-0.28,0.74), rot=(0,0,12)) | mat("h", color=(0.92,0.72,0.16), metallic=0.52, roughness=0.42)
claw_l = box(0.92, 0.16, 0.20, at=(0.98,0.44,0.36), rot=(0,0,-14)) | mat("d", color=(0.20,0.22,0.25), metallic=0.78, roughness=0.40)
claw_r = box(0.76, 0.16, 0.20, at=(0.90,-0.46,0.36), rot=(0,0,18)) | mat("c", color=(0.74,0.78,0.82), metallic=0.88, roughness=0.28)
pipe = cyl(0.08, 0.72, segs=10, axis="z") | move(-0.62,0.46,0.88) | mat("c", color=(0.70,0.74,0.78), metallic=0.85, roughness=0.28)
{make_eyes(0.74, 0.19, 0.54, "(1.0,0.6,0.15)")}
{make_4wheels(0.42, -0.44, 0.76, 0.34, 0.26, "(0.92,0.72,0.16)")}
""",
    "agni_v": f"""
# BloodSport-inspired round armored thermal overhead bar spinner!
base = cyl(0.86, 0.42, segs=16, axis="z") | move(0,0,0.36) | mat("p", color=(0.88,0.18,0.16), metallic=0.58, roughness=0.30)
cap = cone(0.84, 0.42, 0.28, segs=16) | move(0,0,0.57) | mat("d", color=(0.16,0.16,0.18), metallic=0.78, roughness=0.34)
bar = box(2.58, 0.32, 0.12, at=(0,0,0.88)) | mat("c", color=(0.84,0.86,0.90), metallic=0.92, roughness=0.18)
{make_eyes(0.84, 0.16, 0.44, "(1.0,0.35,0.10)")}
{make_4wheels(0.42, -0.42, 0.66, 0.26, 0.22, "(0.88,0.18,0.16)")}
""",
    "vajra": f"""
# End Game-inspired low silver-and-black vertical disc killer!
hull = extrude2d([(-0.88,0.18),(0.92,0.16),(0.52,0.58),(-0.84,0.58)], -0.58, 0.58, plane="xz") | mat("p", color=(0.18,0.20,0.24), metallic=0.74, roughness=0.30)
disc = gear(12, m=0.056, h=0.12, bore=0.14) | rot(90,0,0) | move(0.68,0,0.48) | mat("c", color=(0.86,0.89,0.92), metallic=0.94, roughness=0.16)
fork_l = box(0.76, 0.18, 0.10, at=(0.94,0.46,0.16)) | mat("d", color=(0.24,0.26,0.30), metallic=0.82, roughness=0.30)
fork_r = fork_l | mirror("y")
{make_eyes(0.62, 0.19, 0.50, "(0.9,0.95,1.0)")}
{make_4wheels(0.32, -0.56, 0.72, 0.30, 0.24, "(0.86,0.89,0.92)")}
""",
    "chakra": f"""
# Full-body spinning saw ring (Gigabyte / Megabyte inspired)!
ring_body = cyl(1.04, 0.38, segs=18, axis="z") | move(0,0,0.38) | mat("p", color=(0.12,0.68,0.92), metallic=0.62, roughness=0.28)
teeth = union([box(0.28,0.16,0.16,at=(1.08*cos(i*pi/5),1.08*sin(i*pi/5),0.34),rot=(0,0,i*36)) for i in range(10)]) | mat("c", color=(0.86,0.90,0.94), metallic=0.92, roughness=0.20)
pole = cone(0.36, 0.08, 0.44, segs=14) | move(0,0,0.78) | mat("d", color=(0.16,0.18,0.22), metallic=0.82, roughness=0.32)
{make_eyes(1.02, 0.16, 0.42, "(0.2,0.95,1.0)")}
{make_4wheels(0.38, -0.38, 0.52, 0.22, 0.20, "(0.12,0.68,0.92)")}
""",
    "bheem": f"""
# Massive wide twin-track heavy titan sledge tank!
hull = box(1.76, 1.56, 0.72, at=(0,0,0.54)) | mat("p", color=(0.46,0.48,0.52), metallic=0.72, roughness=0.38)
armor_f = box(0.26, 1.66, 0.58, at=(0.94,0,0.46)) | mat("d", color=(0.16,0.18,0.22), metallic=0.84, roughness=0.34)
head = box(0.62, 1.18, 0.46, at=(0.08,0,1.22)) | mat("h", color=(0.94,0.64,0.16), metallic=0.68, roughness=0.28)
{make_eyes(0.92, 0.26, 0.72, "(1.0,0.74,0.18)")}
{make_4wheels(0.56, -0.56, 0.90, 0.36, 0.30, "(0.94,0.64,0.16)")}
""",
    "marut": f"""
# Bronco-inspired long rectangular pneumatic flipper with wheel guards!
hull = box(1.88, 0.92, 0.44, at=(-0.10,0,0.40)) | mat("p", color=(0.18,0.76,0.58), metallic=0.56, roughness=0.32)
flip = box(1.06, 0.88, 0.14, at=(0.88,0,0.34), rot=(0,18,0)) | mat("c", color=(0.88,0.90,0.94), metallic=0.86, roughness=0.22)
guard_l = box(1.62, 0.16, 0.46, at=(-0.08,0.82,0.42)) | mat("d", color=(0.18,0.20,0.24), metallic=0.78, roughness=0.34)
guard_r = guard_l | mirror("y")
{make_eyes(0.86, 0.18, 0.52, "(0.3,1.0,0.8)")}
{make_4wheels(0.56, -0.68, 0.64, 0.28, 0.22, "(0.18,0.76,0.58)")}
""",
    "tez": f"""
# Ultra-sleek arrow-nose high-speed interceptor!
hull = extrude2d([(-0.88,0.20),(1.34,0.12),(0.48,0.54),(-0.86,0.54)], -0.44, 0.44, plane="xz") | mat("p", color=(0.14,0.84,0.62), metallic=0.58, roughness=0.24)
fin = extrude2d([(-0.42,0.52),(-0.88,0.52),(-0.76,0.94)], -0.06, 0.06, plane="xz") | mat("w", color=(0.94,0.96,0.98), metallic=0.45, roughness=0.25)
pod_l = cyl(0.11, 0.72, segs=12, axis="x") | move(-0.24,0.48,0.58) | mat("d", color=(0.18,0.20,0.24), metallic=0.82, roughness=0.30)
pod_r = pod_l | mirror("y")
{make_eyes(0.86, 0.16, 0.42, "(0.6,1.0,0.88)")}
{make_4wheels(0.32, -0.58, 0.60, 0.26, 0.22, "(0.94,0.96,0.98)")}
""",
}


def main() -> int:
    ok = 0
    for bot_id, src in BOTS.items():
        sculta_path = OUT_SCULTA / f"{bot_id}.sculta"
        glb_path = OUT_GLB / f"{bot_id}.glb"
        sculta_path.write_text(src.strip() + "\n", encoding="utf-8")
        cmd = [
            "npx", "-y", "sculta-3d", "eval", "--strict", "--scene",
            "--out", str(glb_path),
        ]
        # Render visual previews for 2 showcase bots
        if bot_id in ("shaitan", "rakshasa"):
            cmd.extend(["--render", str(PREVIEW_DIR / f"{bot_id}_quad.png"), "--view", "quad"])
        res = subprocess.run(cmd, stdin=sculta_path.open("r", encoding="utf-8"), capture_output=True, text=True)
        if res.returncode == 0:
            kb = glb_path.stat().st_size / 1024
            print(f"OK   {bot_id:<10} -> {glb_path.name} ({kb:.0f} KB)")
            ok += 1
        else:
            print(f"FAIL {bot_id}: {res.stderr.strip() or res.stdout.strip()}")
    print(f"=== Generated {ok}/{len(BOTS)} unique Sculta bot GLBs ===")
    return 0 if ok == len(BOTS) else 1


if __name__ == "__main__":
    raise SystemExit(main())
