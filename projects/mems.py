"""Small-signal model for a differential capacitive MEMS accelerometer."""
import math
from .figures import chart, dot, line, polyline, text

G = 9.80665
EPSILON_0 = 8.8541878128e-12


def model(mass_kg, area_m2, gap_m, stiffness_n_m):
    if min(mass_kg, area_m2, gap_m, stiffness_n_m) <= 0:
        raise ValueError("All geometry and mechanical parameters must be positive.")
    displacement = mass_kg * G / stiffness_n_m
    frequency = math.sqrt(stiffness_n_m / mass_kg) / (2 * math.pi)
    return {
        "capacitance_pf": EPSILON_0 * area_m2 / gap_m * 1e12,
        "displacement_um_per_g": displacement * 1e6,
        "differential_ff_per_g": 2 * EPSILON_0 * area_m2 / gap_m**2 * displacement * 1e15,
        "frequency_hz": frequency,
        "engineering_bandwidth_hz": frequency / 5,
        "gap_fraction_at_1g": displacement / gap_m,
    }


def run():
    mass, area, gap = 1.5e-8, 2.5e-7, 3e-6
    sweep = []
    for stiffness in (1, 2, 4, 6, 8, 12, 16):
        data = model(mass, area, gap, stiffness)
        sweep.append({"spring_n_m": stiffness, **{key: round(value, 6) for key, value in data.items()}})
    geometries = []
    for gap_um in (2, 3, 4, 5):
        data = model(mass, area, gap_um * 1e-6, 4)
        geometries.append({"gap_um": gap_um, **{key: round(value, 6) for key, value in data.items()}})
    return {"mass_kg": mass, "area_m2": area, "baseline_gap_um": gap * 1e6,
            "small_motion_ratio_limit": .1, "stiffness_sweep": sweep, "gap_sweep_at_4_n_m": geometries}


def figure(result):
    values = result["stiffness_sweep"]
    xs = [entry["spring_n_m"] for entry in values]
    frequency = [entry["engineering_bandwidth_hz"] for entry in values]
    sensitivity = [entry["differential_ff_per_g"] for entry in values]
    x = lambda val: 118 + (val - 1) * 596 / 15
    parts = []
    for i, (title, y_values) in enumerate((("Sensitivity / fF per g", sensitivity),
                                           ("Bandwidth guide (f0/5) / Hz", frequency))):
        top, bottom = 99 + 151*i, 184 + 151*i
        maximum = max(y_values) * 1.10
        y = lambda value: bottom - value * (bottom-top) / maximum
        parts += [text(118, top-12, title), line(x(1), top, x(1), bottom),
                  line(x(1), bottom, x(16), bottom), text(107, top+5, f"{maximum:.0f}", 13, anchor="end"),
                  text(107, bottom+3, "0", 13, anchor="end")]
        coords = [(x(k), y(v)) for k, v in zip(xs, y_values)]
        parts += [polyline(coords), *(dot(px, py) for px, py in coords)]
    parts += [text(x(k), 359, k, 13, anchor="middle") for k in xs]
    parts.append(text(416, 395, "Spring stiffness / N m^-1", 15, anchor="middle"))
    return chart("MEMS: sensitivity versus bandwidth", 425, parts)
