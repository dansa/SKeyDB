"""Stage a versioned Sprite viewer asset tree from reviewed MomenTB-Tools exports."""

import argparse
import json
from pathlib import Path
import re
import shutil


PROJECT = Path(__file__).resolve().parent.parent
CATALOG = PROJECT / "src/data/public-v3/catalogs/awakeners.json"


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n",
                    encoding="utf-8")


def source_file(root, name):
    if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z0-9_.-]+", name) or name in {".", ".."}:
        raise ValueError(f"Invalid package member: {name!r}")
    path = (root / name).resolve(strict=True)
    if not path.is_file() or not path.is_relative_to(root.resolve()):
        raise ValueError(f"Package member escapes its directory: {path}")
    return path


def stage_rig(package, relative_dir, output):
    manifest = read_json(source_file(package, "manifest.json"))
    files = {
        "binary": manifest["SkeletonAssetName"],
        "atlas": manifest["AtlasAssetName"],
    }
    textures = manifest["ReferencedTextureNames"]
    if not textures:
        raise ValueError(f"No atlas pages recorded for {package}")
    target = output / relative_dir
    target.mkdir(parents=True, exist_ok=True)
    for name in set(files.values()).union(textures):
        shutil.copyfile(source_file(package, name), target / name)
    return {key: f"{relative_dir}/{name}" for key, name in files.items()}, manifest


def stage_effects(model, demo, recipes, output, animation_names):
    compositions = {}
    for entry in recipes:
        if entry["model"] != model:
            continue
        recipe_path = (demo / entry["file"]).resolve(strict=True)
        if not recipe_path.is_relative_to(demo):
            raise ValueError(f"Recipe escapes demo directory: {recipe_path}")
        recipe = read_json(recipe_path)
        name = recipe["animation"]
        if recipe["model"] != model or name not in animation_names or name in compositions:
            raise ValueError(f"Invalid effect recipe association: {recipe_path}")
        package_root = Path(entry["packageRoot"]).resolve(strict=True)
        for layer in recipe["layers"]:
            for source in (layer, layer.get("animationSource")):
                if not source:
                    continue
                package_name = source["name"]
                if not re.fullmatch(r"[A-Za-z0-9_-]+", package_name):
                    raise ValueError(f"Invalid extra rig package: {package_name}")
                package = (package_root / package_name).resolve(strict=True)
                if not package.is_relative_to(package_root):
                    raise ValueError(f"Extra rig package escapes its directory: {package}")
                relative_dir = f"effects/{model}/{package_name}"
                files, _ = stage_rig(package, relative_dir, output)
                for kind, path in files.items():
                    expected = f"/effects/{package_name}/{Path(path).name}"
                    if source[kind] != expected:
                        raise ValueError(f"Effect recipe uses a different {kind}: {recipe_path}")
                    source[kind] = path
        compositions[name] = recipe
    return compositions


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--demo", type=Path, required=True, help="Reviewed awakening web evaluation directory")
    parser.add_argument("--packages", type=Path, required=True, help="Recovered base rig package directory")
    parser.add_argument("--output", type=Path, default=PROJECT / "untracked/sprite-assets")
    parser.add_argument("--model", action="append", help="Only stage this base in-game ID (repeatable)")
    args = parser.parse_args()
    demo = args.demo.resolve(strict=True)
    packages = args.packages.resolve(strict=True)
    output = args.output.resolve()
    ignored = (PROJECT / "untracked").resolve()
    if not output.is_relative_to(ignored) or output == ignored:
        parser.error("--output must be a dedicated directory inside this repository's untracked folder")
    if output.exists():
        parser.error("--output must be new so the manifest cannot mix releases or leave stale assets")

    roster = read_json(demo / "roster-catalog.json")
    approved = {record["ingameId"]: record["name"] for record in read_json(CATALOG)["records"]
                if record.get("ingameId") and not record.get("unreleased")}
    models = {key: model for key, model in roster["models"].items()
              if key in approved and model.get("kind") == "base" and not model.get("excluded")}
    if args.model:
        unknown = set(args.model) - models.keys()
        if unknown:
            parser.error(f"Selected model is outside the reviewed base roster: {', '.join(sorted(unknown))}")
        models = {key: models[key] for key in dict.fromkeys(args.model)}
    index = {}
    for model_id, model in sorted(models.items()):
        if not re.fullmatch(r"[A-Z][0-9]{2}(?:EX)?", model_id):
            raise ValueError(f"Unexpected base model ID: {model_id}")
        package_name = f"BUnit_Awaker_{model_id}_AF"
        package = (packages / package_name).resolve(strict=True)
        if not package.is_relative_to(packages):
            raise ValueError(f"Base rig package escapes its directory: {package}")
        relative_dir = f"rigs/{model_id}"
        files, manifest = stage_rig(package, relative_dir, output)
        if manifest["PackageName"] != package_name:
            raise ValueError(f"Package identity does not match {model_id}")
        animations = {row["Name"] for row in manifest["Animations"]}
        idle = next((name for name in manifest["IdleCandidates"] if name in animations), None)
        sequences = model.get("sequences", {})
        for name, recipe in sequences.items():
            if (name != recipe["animation"] or name not in animations
                    or any(clip["animation"] not in animations for clip in recipe["clips"])):
                raise ValueError(f"Invalid sequence association for {model_id} {name}")
        index[model_id] = f"{relative_dir}/manifest.json"
        write_json(output / index[model_id], {
            **files,
            "initialAnimation": idle,
            "sequences": sequences,
            "effects": stage_effects(model_id, demo, roster.get("effectRecipes", []), output, animations),
        })
    write_json(output / "manifest.json", {"schemaVersion": 1, "models": index})
    print(f"Staged {len(index)} base rigs in {output}")
    missing = approved.keys() - models.keys()
    if not args.model and missing:
        print("Current database entries without reviewed rigs:")
        for model_id in sorted(missing):
            print(f"  {model_id} {approved[model_id]}")


if __name__ == "__main__":
    main()
