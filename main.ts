// LUMEN DRIFT — Salvage Run: submission program (Node 22, standard library only).
//
// It stages the entry for the grader: copies this repository's game/ and
// screenshots/ into the output directory, then writes /output/dossier.json
// with buildDossier from the kit's vendored library. Deterministic — the
// same inputs always produce the same dossier bytes.
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// Stage the entry: the game as static files, and the screenshots beside it.
mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
}

// The dossier step follows below: buildDossier reads the staged output
// directory and writes the judge's summary of the game and screenshots.

import { writeFileSync } from "node:fs";
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from "./vendor/makefun-game.ts";

// The scorer's own caps: only text_max_bytes shapes the dossier bytes; the
// others refuse an entry the scorer would refuse (more than 4 screenshots or
// one over 256 KiB; more than 993 files in game/ or 48 MiB of game files in
// all, or a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, "dossier.json"), dossier);
  console.log("Wrote", join(out, "dossier.json"), `(${dossier.length} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error("main.ts: no dossier.json written: buildDossier refuses this entry:");
  console.error("  " + err.message);
  console.error(
    `  (caps: dossier ≤ ${DOSSIER_MAX_BYTES} bytes, ≤ ${DOSSIER_MAX_IMAGES} screenshots, ` +
      `index.html ≤ ${INDEX_HTML_MAX_BYTES} bytes, game paths ≤ ${GAME_PATH_MAX_BYTES} bytes)`,
  );
  process.exitCode = 1;
}
