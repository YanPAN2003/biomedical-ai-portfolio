"""Repeatedly sample a synthetic pulse wave with explicit event ground truth."""
import math
from .figures import chart, dot, line, polyline, text, ACCENT, INK

TRUTH = (.58, 1.38, 2.21, 3.08, 3.93, 4.78, 5.65)
WINDOW = .12
DURATION = 6.2
CASES = (("100 Hz / complete", 100, None), ("12 Hz / complete", 12, None),
         ("12 Hz / dropout", 12, (2.05, 2.36)))


def sample(rate, missing=None):
    output = []
    for i in range(int(DURATION * rate) + 1):
        t = i / rate
        pulse = sum(math.exp(-((t - beat) / .05) ** 2) for beat in TRUTH)
        value = pulse + .08 * math.sin(t * 31) + .04 * math.sin(t * 53)
        output.append((t, None if missing and missing[0] <= t <= missing[1] else value))
    return output


def detect(samples, threshold=.52, separation=.43):
    peaks = []
    for i in range(1, len(samples) - 1):
        t, value = samples[i]
        before, after = samples[i-1][1], samples[i+1][1]
        if None not in (before, value, after) and value >= threshold and value > before and value >= after:
            peaks.append((value, t))
    accepted = []
    for _, event in sorted(peaks, reverse=True):
        if all(abs(event - old) >= separation for old in accepted):
            accepted.append(event)
    return sorted(accepted)


def match(truth, events, window=WINDOW):
    truth_used, events_used, errors = set(), set(), []
    candidates = sorted((abs(t - e), i, j) for i, t in enumerate(truth)
                        for j, e in enumerate(events) if abs(t - e) <= window)
    for delta, i, j in candidates:
        if i not in truth_used and j not in events_used:
            truth_used.add(i)
            events_used.add(j)
            errors.append(delta)
    return {"matches": len(errors), "misses": len(truth) - len(errors),
            "false_detections": len(events) - len(errors),
            "mean_error_ms": round(1000 * sum(errors) / len(errors), 1) if errors else None}


def run():
    cases = []
    for label, rate, missing in CASES:
        events = detect(sample(rate, missing))
        cases.append({"label": label, "sample_hz": rate, "missing_seconds": missing,
                      "detected_seconds": [round(e, 6) for e in events], **match(TRUTH, events)})
    return {"truth_seconds": TRUTH, "matching_window_seconds": WINDOW, "cases": cases}


def figure(result):
    parts = [text(32, 68, "Truth lines / Peak dots / Scaled amplitude", 14)]
    x = lambda t: 44 + 665 * t / DURATION
    for i, (case, (_, rate, missing)) in enumerate(zip(result["cases"], CASES)):
        base = 168 + 112 * i
        parts += [text(44, base - 66, case["label"], 15), line(x(0), base, x(DURATION), base)]
        for t in TRUTH:
            parts.append(line(x(t), base-46, x(t), base+3, "#a2b2a5"))
        series = []
        for t, value in sample(rate, missing):
            if value is None:
                if series:
                    parts.append(polyline(series, INK, 1.4))
                    series = []
            else:
                series.append((x(t), base - 42 * value))
        if series:
            parts.append(polyline(series, INK, 1.4))
        for t in case["detected_seconds"]:
            parts.append(dot(x(t), base+11, ACCENT, 3))
        parts += [text(711, base-66, f'{case["misses"]} missed', 14, anchor="end")]
    parts.append(text(711, 424, "Time: 0–6.2 s", 14, anchor="end"))
    return chart("Sampling and pulse-event detection", 453, parts)


def demo_data(result):
    focus = TRUTH[2]
    cases = []
    for case, (_, rate, missing) in zip(result["cases"], CASES):
        nearby = [event for event in case["detected_seconds"] if abs(event - focus) <= WINDOW]
        cases.append({**case, "focus_detection": min(nearby, key=lambda t: abs(t-focus), default=None),
                      "samples": [(round(t, 6), round(y, 5) if y is not None else None)
                                  for t, y in sample(rate, missing)]})
    return {"duration": DURATION, "truth": TRUTH, "focus": focus, "cases": cases}
