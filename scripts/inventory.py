"""Produce a deterministic CycloneDX inventory of locked dependencies (Python 3.11+)."""
import base64
import json
import tomllib
from pathlib import Path
from urllib.parse import quote

root = Path(__file__).resolve().parents[1]
npm = json.loads((root / "package-lock.json").read_text(encoding="utf8"))
cargo = tomllib.loads((root / "src-tauri/Cargo.lock").read_text(encoding="utf8"))
components = {}


def add(kind, name, version, bits, digest):
    ref = f"pkg:{kind}/{quote(name)}@{quote(version)}"
    if len(digest) * 8 != bits:
        raise ValueError(f"Invalid digest for {ref}")
    component = {
        "type": "library", "bom-ref": ref, "purl": ref,
        "name": name.split("/")[-1], "version": version,
        "hashes": [{"alg": f"SHA-{bits}", "content": digest.hex()}],
    }
    if "/" in name:
        component["group"] = name.split("/")[0]
    if components.setdefault(ref, component) != component:
        raise ValueError(f"Conflicting integrity values for {ref}")


for path, pkg in npm["packages"].items():
    if not path:
        continue
    algorithm, digest = pkg["integrity"].split("-", 1)
    if algorithm != "sha512" or not pkg["resolved"].startswith("https://registry.npmjs.org/"):
        raise ValueError(f"Review npm origin and integrity for {path}")
    add("npm", pkg.get("name", path.split("node_modules/")[-1]), pkg["version"],
        512, base64.b64decode(digest, validate=True))

for pkg in cargo["package"]:
    if pkg["name"] == "dendrihop" and "source" not in pkg:
        if pkg["version"] != npm["version"]:
            raise ValueError("Version mismatch")
        continue
    if pkg["source"] != "registry+https://github.com/rust-lang/crates.io-index":
        raise ValueError(f"Review Rust origin for {pkg['name']}")
    add("cargo", pkg["name"], pkg["version"], 256, bytes.fromhex(pkg["checksum"]))

document = {
    "bomFormat": "CycloneDX", "specVersion": "1.5", "version": 1,
    "metadata": {"component": {"type": "application", "name": "DendriHop",
                               "version": npm["version"]}},
    "components": [components[k] for k in sorted(components)],
}
dest = root / "release" / npm["version"] / "SBOM.json"
dest.parent.mkdir(parents=True, exist_ok=True)
dest.write_text(json.dumps(document, indent=2) + "\n", encoding="utf8", newline="\n")
print(f"{len(components)} locked components in {dest.name}")
