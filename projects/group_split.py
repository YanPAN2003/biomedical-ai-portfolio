"""Synthetic demonstration of identity leakage in repeated measurements."""
from .figures import chart, text
import math
import random


def make_records():
    rng = random.Random(83)
    rows = []
    for subject in range(100):
        signature = tuple(rng.uniform(-1., 1.) for _ in range(8))
        label = rng.randrange(2)
        for repeat in range(4):
            features = tuple(value + rng.uniform(-.004, .004) for value in signature)
            rows.append((subject, repeat, features, label))
    return rows


def split(rows, grouped):
    rng = random.Random(19)
    if grouped:
        held_out = set(rng.sample(sorted({row[0] for row in rows}), 25))
        return ([row for row in rows if row[0] not in held_out],
                [row for row in rows if row[0] in held_out])
    shuffled = list(rows)
    rng.shuffle(shuffled)
    return shuffled[100:], shuffled[:100]

def evaluate(training, test):
    seen = {row[0] for row in training}
    overlap = {row[0] for row in test} & seen
    correct = 0
    for _, _, features, label in test:
        neighbor = min(training, key=lambda row: math.dist(row[2], features))
        correct += neighbor[3] == label
    return {
        "train_rows": len(training), "test_rows": len(test),
        "overlapping_groups": len(overlap), "correct": correct,
        "accuracy": correct / len(test),
    }


def run():
    rows = make_records()
    return {name: evaluate(*split(rows, grouped))
            for name, grouped in (("row_split", False), ("group_split", True))}


def figure(result):
    tracks = []
    for i, (key, label) in enumerate((("row_split", "RANDOM ROW SPLIT"), ("group_split", "HELD-OUT SUBJECT SPLIT"))):
        data = result[key]
        y = 105 + i * 112
        width = data["accuracy"] * 682
        tracks += [text(32,y,label),f'<rect x="32" y="{y+15}" width="682" height="15" fill="#d8ded1"/>',
                   f'<rect x="32" y="{y+15}" width="{width}" height="15" fill="#176659"/>',
                   text(32,y+56,f'{data["accuracy"]:.0%} accuracy / {data["overlapping_groups"]} shared groups')]
    return chart("Same measurements, different validation split",319,tracks)
