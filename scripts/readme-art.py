#!/usr/bin/env python3
"""Draws the README art (SVG, animated, no external fonts: headlines are outlines). Usage: python3 scripts/readme-art.py
Needs fonttools and brotli, and the app's own font packages from pnpm install."""
import glob, math
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen

INK, PAPER, SIGNAL, BRASS, FLAG, HAIR, MUTED, OK = "#0B1B33", "#F3F1EC", "#19D3FF", "#C29A45", "#E5484D", "#E6E2D8", "#5B6B82", "#1F7A5A"

def font(pattern, weight):
    f = TTFont(glob.glob("node_modules/.pnpm/" + pattern, recursive=True)[0])
    if "fvar" in f:
        f = instantiateVariableFont(f, {"wght": weight})
    return f

FRAUNCES = font("**/fraunces-latin-wght-normal.woff2", 620)
SANS = font("**/instrument-sans-latin-wght-normal.woff2", 500)
MONO = font("**/ibm-plex-mono-latin-400-normal.woff2", 400)

def text(s, x, y, size, fill, face=SANS, track=0.0, anchor="start"):
    cmap, glyphs, upm = face.getBestCmap(), face.getGlyphSet(), face["head"].unitsPerEm
    scale, parts, pen_x = size / upm, [], 0.0
    for ch in s:
        name = cmap.get(ord(ch), ".notdef")
        pen = SVGPathPen(glyphs)
        glyphs[name].draw(pen)
        if pen.getCommands():
            parts.append(f'<path transform="translate({pen_x:.1f} 0)" d="{pen.getCommands()}"/>')
        pen_x += glyphs[name].width + track * upm
    width = pen_x * scale
    x -= width / 2 if anchor == "middle" else width if anchor == "end" else 0
    return f'<g fill="{fill}" transform="translate({x:.1f} {y}) scale({scale:.5f} {-scale:.5f})">{"".join(parts)}</g>'

def wave(y, amp, length, colour, seconds, opacity=1.0):
    d = f"M{-length} {y}" + "".join(f" q{length/4} {-amp} {length/2} 0 t{length/2} 0" for _ in range(int(1600 / length) + 3)) + " V420 H-400 Z"
    return (f'<path d="{d}" fill="{colour}" opacity="{opacity}"><animateTransform attributeName="transform" type="translate" '
            f'from="0 0" to="{length} 0" dur="{seconds}s" repeatCount="indefinite"/></path>')

def crane(x, h, flip=1):
    return (f'<g transform="translate({x} 318) scale({flip} 1)" stroke="{INK}" stroke-width="3" fill="none" stroke-linecap="round">'
            f'<path d="M0 0 L14 {-h} L28 0 M7 {-h/2} H21 M14 {-h} V{-h-22} M14 {-h-22} L96 {-h} M14 {-h-22} L-24 {-h} H96"/>'
            f'<g><path d="M78 {-h} v40" stroke-width="1.5"/><rect x="66" y="{-h+40}" width="24" height="13" fill="{BRASS}" stroke="none"/>'
            f'<animateTransform attributeName="transform" type="translate" values="0 0;0 22;0 0" dur="7s" repeatCount="indefinite"/></g></g>')

def banner():
    boxes = "".join(f'<rect x="{826 + i*34}" y="{262 - (j*17)}" width="30" height="15" rx="2" fill="{c}"/>'
                    for i, j, c in [(0,0,BRASS),(1,0,SIGNAL),(2,0,INK),(3,0,BRASS),(4,0,FLAG),(0,1,SIGNAL),(1,1,INK),(3,1,SIGNAL),(2,1,BRASS)])
    ship = (f'<g><path d="M780 281 H1062 L1040 322 H806 Z" fill="{INK}"/><rect x="1004" y="226" width="40" height="55" fill="#fff" stroke="{INK}" stroke-width="3"/>'
            f'<path d="M1010 238 h28 M1010 250 h28" stroke="{SIGNAL}" stroke-width="4"/><rect x="1016" y="208" width="15" height="18" fill="{FLAG}"/>{boxes}'
            f'<path d="M796 297 H1048" stroke="{BRASS}" stroke-width="3"/>'
            '<animateTransform attributeName="transform" type="translate" values="0 0;0 4;0 0" dur="5s" repeatCount="indefinite"/></g>')
    clock = (f'<g transform="translate(704 92)"><circle r="46" fill="#fff" stroke="{BRASS}" stroke-width="3"/>'
             + "".join(f'<path d="M0 -40 V-35" stroke="{INK}" stroke-width="2" transform="rotate({a})"/>' for a in range(0, 360, 30))
             + f'<path d="M0 0 V-24" stroke="{INK}" stroke-width="4" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="48s" repeatCount="indefinite"/></path>'
             f'<path d="M0 0 V-34" stroke="{SIGNAL}" stroke-width="2.5" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="4s" repeatCount="indefinite"/></path><circle r="4" fill="{BRASS}"/></g>')
    lighthouse = (f'<g transform="translate(1122 318)"><path d="M-14 0 L-8 -112 H8 L14 0 Z" fill="#fff" stroke="{INK}" stroke-width="3"/>'
                  f'<path d="M-11 -44 H11 M-10 -78 H10" stroke="{FLAG}" stroke-width="9"/><rect x="-10" y="-130" width="20" height="18" fill="{BRASS}"/>'
                  f'<path d="M-13 -130 L0 -144 L13 -130 Z" fill="{INK}"/><path d="M-10 -121 L-250 -150 V-100 Z" fill="{SIGNAL}" opacity="0.14">'
                  '<animate attributeName="opacity" values="0.03;0.22;0.03" dur="4s" repeatCount="indefinite"/></path></g>')
    mark = (f'<g transform="translate(64 44) scale(1.15)"><rect width="40" height="40" rx="11" fill="{INK}"/>'
            f'<path d="M10 12 L15 29 L20 18 L25 29 L30 12" fill="none" stroke="{SIGNAL}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'
            f'<circle cx="20" cy="9" r="2.4" fill="{BRASS}"/></g>')
    chips = ""
    x = 64
    for label, colour in [("44 MINER SERVICES APPROVED", OK), ("16 MISSIONS", BRASS), ("TESTNET ONLY", SIGNAL)]:
        w = len(label) * 8.4 + 40
        chips += f'<rect x="{x}" y="254" width="{w}" height="32" rx="16" fill="#fff" stroke="{HAIR}"/><circle cx="{x+16}" cy="270" r="4" fill="{colour}"/>' + text(label, x + 28, 275, 13, INK, MONO)
        x += w + 12
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 380" role="img" aria-label="Wharfinger, Season II Part 2: 44 approved Miner services across 16 missions">'
            f'<defs><clipPath id="c"><rect width="1200" height="380" rx="24"/></clipPath></defs><g clip-path="url(#c)"><rect width="1200" height="380" fill="{PAPER}"/>'
            f'<circle cx="910" cy="150" r="190" fill="{BRASS}" opacity="0.10"/><circle cx="910" cy="150" r="112" fill="{BRASS}" opacity="0.12"/>'
            + mark + text("WHARFINGER", 122, 73, 19, INK, SANS, 0.18)
            + text("Season II Part 2", 62, 158, 58, INK, FRAUNCES)
            + text("A harbour of answers,", 64, 201, 29, MUTED, FRAUNCES) + text("each one with a receipt.", 64, 236, 29, MUTED, FRAUNCES)
            + clock + crane(560, 116) + crane(690, 92) + lighthouse + ship
            + wave(318, 9, 160, SIGNAL, 7, 0.55) + wave(330, 11, 220, "#12456b", 9) + wave(348, 10, 190, INK, 6)
            + chips + '</g></svg>')

open("apps/web/public/readme/season2-banner.svg", "w").write(banner())
print("ok")
