"""Scalar angular-spectrum propagation of a synthetic phase target."""
import cmath
import math
from .figures import chart, text

N = 24
WAVELENGTH = 532e-9
PITCH = 2e-6
Z = 180e-6


def transform(field, inverse=False):
    n = len(field)
    sign = 1 if inverse else -1
    kernel = [[cmath.exp(sign * 2j * math.pi * k * j / n) / (n if inverse else 1)
               for j in range(n)] for k in range(n)]

    def one(row):
        return [sum(value * factor for value, factor in zip(row, weights)) for weights in kernel]

    return [list(row) for row in zip(*(one(column) for column in zip(*(one(row) for row in field))))]


def phase_target():
    return [[.38 * math.sin(2*math.pi*x/N*3) + .20 * math.cos(2*math.pi*y/N*7)
             + (.32 if (x-12)**2 + (y-12)**2 < 27 else 0.)
             for x in range(N)] for y in range(N)]


def backprop(field, distance, cutoff=None):
    n = len(field)
    spectrum = transform(field)
    frequencies = [(i if i < (n+1)//2 else i-n)/(n*PITCH) for i in range(n)]
    for y, fy in enumerate(frequencies):
        for x, fx in enumerate(frequencies):
            radial = math.hypot(fx, fy)
            if radial >= 1/WAVELENGTH or (cutoff is not None and radial > cutoff):
                spectrum[y][x] = 0j
            else:
                rate = 2 * math.pi * math.sqrt(1/WAVELENGTH**2 - radial**2)
                spectrum[y][x] *= cmath.exp(1j * distance * rate)
    return transform(spectrum, inverse=True)


def phase_rmse(reference, actual):
    errors = [math.remainder(cmath.phase(value)-truth, 2*math.pi)
              for ref_row, out_row in zip(reference, actual) for truth, value in zip(ref_row, out_row)]
    return math.sqrt(sum(error**2 for error in errors)/len(errors))


def run():
    phase = phase_target()
    field = [[cmath.exp(1j * phi) for phi in row] for row in phase]
    propagated = backprop(field, Z)
    results = []
    for name, cutoff in (("Full complex field", None), ("Limited spectrum", 95000.)):
        reconstructed = backprop(propagated, -Z, cutoff)
        results.append({"label": name, "cutoff_cycles_m": cutoff,
                        "phase_rmse_rad": round(phase_rmse(phase, reconstructed), 7),
                        "phase_rad": [[round(cmath.phase(v),5) for v in row] for row in reconstructed]})
    return {"pitch_um": PITCH*1e6, "wavelength_nm": WAVELENGTH*1e9, "distance_um": Z*1e6,
            "target_phase_rad": phase, "cases": results}


def demo_data(result):
    phase = result["target_phase_rad"]
    propagated = backprop([[cmath.exp(1j * v) for v in row] for row in phase], Z)
    cases = {}
    for distance_um in (140, 160, 180, 200, 220):
        distance = distance_um * 1e-6
        correction = cmath.exp(-2j * math.pi * (Z-distance) / WAVELENGTH)
        field = [[value * correction for value in row]
                 for row in backprop(propagated, -distance)]
        cases[str(distance_um)] = {
            "rmse": round(phase_rmse(phase, field), 7),
            "phase": [[round(cmath.phase(value), 5) for value in row] for row in field],
        }
    limited = result["cases"][1]
    cases["limited"] = {"rmse": limited["phase_rmse_rad"], "phase": limited["phase_rad"]}
    return {"reference": [[round(value, 5) for value in row] for row in phase], "cases": cases}


def figure(result):
    parts = [text(32, 73, "Phase maps share the same scale: -1 to +1 rad", 15)]
    maps = [("Original phase", result["target_phase_rad"])]
    maps += [(f'{case["phase_rmse_rad"]:.3f} rad RMSE', case["phase_rad"]) for case in result["cases"]]
    for panel, (label, values) in enumerate(maps):
        left = 32 + panel*238
        for y, row in enumerate(values):
            for x, phase in enumerate(row):
                strength = max(0., min(1., (phase+1.)/2))
                rgb = tuple(round(light + strength*(dark-light)) for light,dark in zip((247,244,235),(23,102,89)))
                parts.append(f'<rect x="{left+x*8}" y="{94+y*8}" width="8" height="8" fill="#{rgb[0]:02x}{rgb[1]:02x}{rgb[2]:02x}"/>')
        parts += [text(left, 309, ("Reference", "Full spectrum", "Limited spectrum")[panel], 15),
                  text(left, 333, label, 14)]
    return chart("Angular-spectrum propagation and backpropagation", 366, parts)
