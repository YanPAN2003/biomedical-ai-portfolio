"""Deterministic synthetic raster geometry demo. Python 3.10+, standard library."""
from argparse import ArgumentParser
from dataclasses import dataclass
from html import escape
from pathlib import Path
import json
import math

Pixel = tuple[int, int]


@dataclass(frozen=True)
class Grid:
    columns: int
    rows: int
    spacing_mm: float
    origin_mm: tuple[float, float]

    def __post_init__(self):
        if self.columns < 1 or self.rows < 1:
            raise ValueError("Grid dimensions must be positive.")
        if not math.isfinite(self.spacing_mm) or self.spacing_mm <= 0:
            raise ValueError("Spacing must be positive and finite.")
        if not all(math.isfinite(value) for value in self.origin_mm):
            raise ValueError("Both origin coordinates must be finite.")


def project(mask: set[Pixel], source: Grid, target: Grid) -> set[Pixel]:
    """Project a translation onto a shared, axis-aligned raster.

    Reject geometries requiring resampling and retain off-frame coordinates.
    A clipped overlay therefore cannot inflate the intersection-over-union.
    """
    if not math.isclose(source.spacing_mm, target.spacing_mm, rel_tol=0, abs_tol=1e-9):
        raise ValueError("Spacing mismatch requires resampling.")
    offset = tuple((x - y) / target.spacing_mm for x, y in zip(source.origin_mm, target.origin_mm))
    if any(abs(value - round(value)) > 1e-9 for value in offset):
        raise ValueError("Fractional translation requires resampling.")
    dx, dy = map(round, offset)
    for x, y in mask:
        if not (0 <= x < source.columns and 0 <= y < source.rows):
            raise ValueError("Mask contains a coordinate outside its source raster.")
    return {(x + dx, y + dy) for x, y in mask}


def ellipse(cx: float, cy: float, rx: float, ry: float, columns: int, rows: int) -> set[Pixel]:
    return {(x, y) for y in range(rows) for x in range(columns)
            if ((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1}


def score(reference: set[Pixel], candidate: set[Pixel]) -> dict:
    union = reference | candidate
    return {
        "reference_pixels": len(reference), "candidate_pixels": len(candidate),
        "intersection_pixels": len(reference & candidate), "union_pixels": len(union),
        "iou": len(reference & candidate) / len(union) if union else None,
    }


def trace(mask: set[Pixel]) -> str:
    """Emit filled raster runs so the graphic and metric use identical pixels."""
    runs = []
    rows = {}
    for x, y in mask:
        rows.setdefault(y, []).append(x)
    for y, xs in sorted(rows.items()):
        ordered = sorted(xs)
        start = end = ordered[0]
        for x in ordered[1:] + [ordered[-1] + 2]:
            if x == end + 1:
                end = x
            else:
                runs.append(f"M{start} {y}h{end - start + 1}v1H{start}z")
                start = end = x
    return ''.join(runs)


def render(reference: set[Pixel], candidate: set[Pixel], title: str, interactive_dx=None) -> str:
    grid_lines = ''.join(
        [f'<path d="M{x} 0V96"/>' for x in range(0,129,8)]
        + [f'<path d="M0 {y}H128"/>' for y in range(0,97,8)]
    )
    interactive = interactive_dx is not None
    candidate_marker = f' id="mask-moving" transform="translate({interactive_dx} 0)"' if interactive else ""
    candidate_open = '<g clip-path="url(#mask-grid-clip)">' if interactive else ""
    candidate_close = '</g>' if interactive else ""
    clip = '<clipPath id="mask-grid-clip"><rect width="128" height="96"/></clipPath>' if interactive else ""
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="760" height="596" viewBox="0 0 760 596" role="img" aria-label="{escape(title)}">
<defs>{clip}
 <radialGradient id="scan"><stop stop-color="#9b9c94"/><stop offset=".67" stop-color="#7c817b"/><stop offset="1" stop-color="#454d47"/></radialGradient>
 <radialGradient id="dark"><stop stop-color="#212b26"/><stop offset=".8" stop-color="#303932"/><stop offset="1" stop-color="#555d56"/></radialGradient>
 <pattern id="texture" width="7" height="5" patternUnits="userSpaceOnUse"><circle cx="2" cy="1" r=".16" fill="#eeeee4"/><circle cx="6" cy="4" r=".23" fill="#171e1a"/></pattern>
</defs>
<rect width="760" height="596" fill="#17231f"/>
<g font-family="monospace" font-size="13" fill="#d5e3d5">
 <text x="60" y="40">SYNTHETIC SLICE</text><text x="700" y="40" text-anchor="end">128 × 96 PX</text>
</g>
<g transform="translate(60 60) scale(5)">
 <rect width="128" height="96" fill="#1c2924"/>
 <path d="M7 51C8 27 24 13 50 12C59 12 64 14 72 13C93 11 113 23 119 44C127 68 105 83 80 83C72 84 65 80 58 82C30 88 9 72 7 51Z" fill="url(#scan)" stroke="#a5aa9e" stroke-width=".6"/>
 <path d="M15 53C15 34 22 23 35 22C50 21 53 34 52 45C51 54 48 73 34 74C23 76 16 67 15 53Z M74 24C91 17 108 29 111 47C116 64 102 74 89 74C74 76 72 66 72 56C73 49 64 35 74 24Z" fill="url(#dark)"/>
 <path d="M55 50q9-10 18 1M30 61l4-12 8-5M82 58l5-11 13-4 M89 47l-7-8" fill="none" stroke="#8e968c" stroke-width="1.2" opacity=".65"/>
 <path d="M58 70q5-8 11 0q1 7-5 7q-8 0-6-7Z" fill="#b6b8aa"/>
 <rect width="128" height="96" fill="url(#texture)" opacity=".55"/>
 <g stroke="#e8eade" stroke-width=".14" opacity=".34">{grid_lines}</g>
 <rect width="128" height="96" fill="none" stroke="#a6b3a8" stroke-width=".24"/>
 <path d="{trace(reference)}" fill="#f4f4dc" fill-opacity=".53" stroke="#eef1d8" stroke-width=".075"/>
 {candidate_open}<path{candidate_marker} d="{trace(candidate)}" fill="#69d4a5" fill-opacity=".59" stroke="#9cf0c4" stroke-width=".085"/>{candidate_close}
</g>
<g font-family="monospace" font-size="12" fill="#d5e3d5">
 <text x="60" y="562">X 0</text><text x="700" y="562" text-anchor="end">127 PX</text>
 <text x="36" y="70">0</text><text x="28" y="537">95</text>
 <path d="M332 565h100 M332 560v10 M432 560v10" fill="none" stroke="#d5e3d5"/>
 <text x="382" y="585" text-anchor="middle">16 MM</text>
</g>
</svg>
'''


def fixture():
    grid = Grid(128, 96, .8, (0., 0.))
    return grid, ellipse(78, 47, 13, 9, grid.columns, grid.rows)


def replay():
    grid, mask = fixture()
    steps = []
    for dx in range(41):
        shift = round(dx * grid.spacing_mm, 1)
        moved = project(mask, Grid(grid.columns, grid.rows, grid.spacing_mm, (shift, 0.)), grid)
        outside = sum(not (0 <= x < grid.columns and 0 <= y < grid.rows) for x, y in moved)
        steps.append({"shift_mm": shift, "outside": outside, **score(mask, moved)})
    return render(mask, mask, "Synthetic mask alignment", interactive_dx=12), steps


def generate(destination: Path) -> dict:
    destination.mkdir(parents=True, exist_ok=True)
    grid, mask = fixture()
    report = {"columns": grid.columns, "rows": grid.rows, "spacing_mm": grid.spacing_mm, "cases": {}}
    for name, pixels in (("aligned", 0), ("shifted", 12)):
        origin = (round(pixels * grid.spacing_mm, 1), 0.)
        projection = project(mask, Grid(grid.columns, grid.rows, grid.spacing_mm, origin), grid)
        report["cases"][name] = {"origin_shift_mm": list(origin), "offset_pixels": [pixels, 0], **score(mask, projection)}
        (destination / f"{name}.svg").write_bytes(render(mask, projection, f"{name} synthetic overlay").encode("utf-8"))
    (destination / "result.json").write_bytes((json.dumps(report, indent=2) + chr(10)).encode("utf-8"))
    return report


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=Path("example-output"))
    print(json.dumps(generate(parser.parse_args().out), indent=2))
