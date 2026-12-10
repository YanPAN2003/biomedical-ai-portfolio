"""Simulated cyclic sensor data separating lag, drift and impulses."""
from statistics import median
from .figures import chart, dot, line, polyline, text

CYCLES = 28
SPIKES = {(8, 3), (23, 6)}
DRIFT_START = 12
REST_THRESHOLD = .20
REQUIRED_CYCLES = 3
LOADS = (0., .25, .50, .75, 1., .75, .50, .25, 0.)


def synthesize():
    cycles = []
    for cycle in range(CYCLES):
        drift = .065 * max(0, cycle-DRIFT_START+1)
        values = [2*load + (.17 if 5 <= j <= 7 else 0.) + drift
                  + (1.45 if (cycle,j) in SPIKES else 0.)
                  for j,load in enumerate(LOADS)]
        cycles.append(values)
    return cycles


def diagnose(cycles):
    baseline = median((row[0]+row[-1])/2 for row in cycles[:5])
    rest = [(row[0]+row[-1])/2 - baseline for row in cycles]
    spikes = []
    for cycle,row in enumerate(cycles):
        for j in (1, 2, 3, 6, 7):
            curvature = row[j] - (row[j-1]+row[j+1])/2
            if curvature > .65:
                spikes.append([cycle,j])
    sustained = next((i for i in range(len(rest)-REQUIRED_CYCLES+1)
                      if all(value > REST_THRESHOLD for value in rest[i:i+REQUIRED_CYCLES])), None)
    lag = [row[6] - row[2] for row in cycles]
    return {"rest": [round(v,5) for v in rest], "impulses": spikes,
            "sustained_drift_cycle": sustained, "median_hysteresis": round(median(lag),4),
            "loaded_points_above_rest_threshold": sum(v-baseline > REST_THRESHOLD for row in cycles[:12] for v in row[1:-1])}


def run():
    cycles = synthesize()
    return {**diagnose(cycles), "true_drift_start_cycle": DRIFT_START, "true_impulses": sorted(SPIKES),
            "cycle_8_readouts": cycles[8]}


def demo_data(result):
    return {"rest": result["rest"], "readouts": synthesize(), "impulses": result["impulses"],
            "threshold": REST_THRESHOLD, "required": REQUIRED_CYCLES,
            "confirmation": result["sustained_drift_cycle"] + REQUIRED_CYCLES - 1}


def figure(result):
    x = lambda i: 50 + 660*i/(CYCLES-1)
    y = lambda v: 190 - 90*v
    parts = [text(50,77,"Rest-level shift across cycles / ohm"),
             line(50,190,710,190),line(50,y(.2),710,y(.2),"#587467"),
             text(707,y(.2)-5,"sustained threshold +0.20",12,anchor="end"),
             polyline([(x(i),y(v)) for i,v in enumerate(result["rest"])])]
    start = result["sustained_drift_cycle"]
    parts += [dot(x(start),y(result["rest"][start])),text(50,218,"Cycle 0",13),text(710,218,"Cycle 27",13,anchor="end")]
    x2 = lambda j: 50+660*j/8
    y2 = lambda value: 356-28*value
    parts += [text(50,251,"Cycle 8: pulse above neighboring loading points / ohm"),
              line(50,356,710,356),
              polyline([(x2(j),y2(v)) for j,v in enumerate(result["cycle_8_readouts"])]),
              dot(x2(3),y2(result["cycle_8_readouts"][3])),
              text(50,378,"Load 0",13), text(380,378,"Load maximum",13,anchor="middle"),
              text(710,378,"Unload 0",13,anchor="end")]
    return chart("Cyclic loading: drift versus impulse", 403, parts)


def threshold_detail(result):
    rows = result["rest"]
    x = lambda i: 78 + (i-11)*103
    y = lambda v: 278 - v*410
    parts = [text(32,78,"Rest residual / ohm",15),line(x(11),y(0),x(17),y(0)),
             line(x(11),y(.2),x(17),y(.2),"#587467"),text(695,y(.2)-9,"Threshold: 0.20 ohm",13,anchor="end"),
             text(x(12),337,"Drift injected",13,anchor="middle"),
             text(x(15)-10,337,"First above threshold",13,anchor="end"),
             text(x(17),337,"Third above",13,anchor="middle")]
    subset = [(i,rows[i]) for i in range(11,18)]
    parts.append(polyline([(x(i),y(v)) for i,v in subset]))
    for i,value in subset:
        parts.extend([dot(x(i),y(value)),text(x(i),y(value)-12,f"{value:.3f}",13,anchor="middle"),
                      text(x(i),307,i,13,anchor="middle")])
    parts.append(text(380,374,"Cycle index (zero based)",15,anchor="middle"))
    return chart("Sustained drift: onset versus confirmation",400,parts)
