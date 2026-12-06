"""Export reproducible JSON and SVG assets from each public case."""
from argparse import ArgumentParser
from importlib import import_module
import json
from pathlib import Path


def generate(slug, destination):
    if not slug or not all(part.isidentifier() for part in slug.split("_")):
        raise ValueError("Expected a project module name.")
    module = import_module("projects." + slug)
    result = module.run()
    destination.mkdir(parents=True, exist_ok=True)
    (destination / "result.json").write_bytes((json.dumps(result, indent=2, ensure_ascii=False) + "\n").encode())
    (destination / "figure.svg").write_bytes(module.figure(result).encode())
    return result


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("project")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(generate(args.project, args.out), indent=2, ensure_ascii=False))
