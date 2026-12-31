"""Assemble la carte : robot.js + card.js + style.css -> custom_components/aspirateur/frontend/aspirateur-card.js"""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent
src = root / "src"
version = json.load(open(root.parent / "custom_components/aspirateur/manifest.json"))["version"]
css = (src / "style.css").read_text().replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${")
out = f"/* Aspirateurs {version} : carte generee par card/build.py, ne pas modifier a la main */\nconst CARD_CSS = `{css}`;\n\n"
out += (src / "robot.js").read_text() + (src / "card.js").read_text().replace("__VERSION__", version)
dest = root.parent / "custom_components/aspirateur/frontend/aspirateur-card.js"
dest.write_text(out)
print(dest, len(out))
