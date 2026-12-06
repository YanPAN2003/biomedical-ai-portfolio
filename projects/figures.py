"""Small shared SVG primitives for deterministic technical figures."""
from html import escape

INK = "#19231f"
ACCENT = "#176659"
PAPER = "#f7f4eb"
RULE = "#bbc8ba"


def text(x, y, value, size=15, *, color=INK, anchor="start"):
    return (f'<text x="{x}" y="{y}" fill="{color}" font-family="monospace" '
            f'font-size="{size}" text-anchor="{anchor}">{escape(str(value))}</text>')


def line(x1, y1, x2, y2, color=RULE, width=1):
    return f'<path d="M{x1:.2f} {y1:.2f}L{x2:.2f} {y2:.2f}" fill="none" stroke="{color}" stroke-width="{width}"/>'


def dot(x, y, color=ACCENT, r=4):
    return f'<circle cx="{x:.2f}" cy="{y:.2f}" r="{r}" fill="{color}"/>'


def polyline(points, color=ACCENT, width=2):
    data = " ".join(f"{x:.2f},{y:.2f}" for x, y in points)
    return f'<polyline points="{data}" fill="none" stroke="{color}" stroke-width="{width}"/>'


def chart(title, height, parts):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="760" height="{height}" '
            f'viewBox="0 0 760 {height}" role="img" aria-label="{escape(title)}">'
            f'<rect width="760" height="{height}" fill="{PAPER}"/>'
            + text(32, 42, title, 24) + "".join(parts) + "</svg>\n")
