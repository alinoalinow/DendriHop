"""Generate a Windows dependency register from Cargo metadata and npm's lockfile."""
import json
from pathlib import Path
import sys

root=Path(__file__).resolve().parents[1]
metadata=json.loads(Path(sys.argv[1]).read_text(encoding="utf-8-sig"))
active={node["id"] for node in metadata["resolve"]["nodes"]}
rows=[]
notices=[]
missing=[]
def record(kind,name,version,license,directory):
    ident=f"{kind} {name} {version}"
    rows.append(f"| {kind} | {name} | {version} | {license or 'Review required'} |")
    files=[]
    if directory.is_dir():
        for path in sorted(directory.iterdir()):
            if path.name.upper().startswith(("LICENSE","LICENCE","COPYING","NOTICE","UNLICENSE")) and path.is_file() and path.stat().st_size<250000:
                text=path.read_text(encoding="utf-8",errors="replace")
                if "\0" not in text: files.append(f"{path.name}\n{text.strip()}")
    if not files and kind=="Cargo":
        revision=json.loads((directory/".cargo_vcs_info.json").read_text(encoding="utf8"))["git"]["sha1"]
        upstream=root/"notices"/(revision+".txt")
        if upstream.is_file(): files.append(upstream.read_text(encoding="utf8").strip())
    if not files: missing.append(ident)
    notices.append(ident+"\n"+"\n\n".join(files))
for p in metadata["packages"]:
    if p["id"] in active and p["source"]:
        record("Cargo",p["name"],p["version"],p["license"],Path(p["manifest_path"]).parent)
packages=json.loads((root/"package-lock.json").read_text(encoding="utf8"))["packages"]
for key,p in packages.items():
    if key and not p.get("dev") and not p.get("devOptional"):
        record("npm",key.split("node_modules/")[-1],p["version"],p.get("license"),root/key)
intro="""# Third-party notices

This inventory covers the resolved Windows x64 Cargo graph including build dependencies and the npm runtime lock entries. It may include components excluded from the final executable. Each component retains its own terms. See THIRD-PARTY-LICENSES.txt for license and notice files collected from package roots and supplemental upstream texts in notices/ keyed to the exact crate revision. Review bundled native sources and transitive terms before public distribution.

"""
intro+=f"Packages inventoried: {len(rows)}. Packages without a collected top-level notice: {len(missing)}.\n\n"
intro+="".join("- "+m+"\n" for m in sorted(missing))+"\n"
(root/"THIRD-PARTY-NOTICES.md").write_text(intro+"| Source | Package | Version | Declared license |\n|---|---|---|---|\n"+"\n".join(sorted(rows))+"\n",encoding="utf8")
(root/"THIRD-PARTY-LICENSES.txt").write_text("\n\n".join(sorted(notices))+"\n",encoding="utf8")
