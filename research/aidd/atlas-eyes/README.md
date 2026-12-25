# ATLAS independent Eyes preview

The official ATLAS home and command code are archived by immutable Git commit `1eeacba4e9cc0effa29af941f00c07de21a2f670` and remain unchanged in this commit. No portfolio home link is switched. The new independent preview is `works/aidd/eyes-preview.html`. The original route continues to work. Navigation back to this preview is opt-in through the `atlas_preview=1` query parameter; existing pages without that parameter keep their original behavior.

Renderer: official 3Dmol.js 2.5.5 (BSD license included), exact gzip and original PDB hashes, true perspective, continuous cartoon, actual depth-tested atom/stick and calculated VDW surfaces, supported ambient occlusion and antialiasing. No claim of SSGI, true DoF, HDR, experimental efficacy or novel molecules. Real structure coordinates and all previous scientific data remain intact.

Desktop/mobile business routes were tested separately with explicit renderer fallback to avoid software GPU contention; actual WebGL independently tested 25/25 reference selections, SHA and C-alpha matching, real ligand coordinates, 1440/390 rotation and pocket surface, orientation and touch pinch. The exact browser receipt is `docs/works/aidd/atlas-eyes-browser-test.json`.

For a reproducible local Chromium/Edge run on the original Windows runtime use node with the repository root argument and the test scripts here. Set ATLAS_COMMIT to the desired Git revision, and optionally ATLAS_STAGE to a local static overlay. The server otherwise reads exact Git blob bytes. For the local 25-reference and orientation fixtures before the standalone rename, the test source is adapted to the final preview route.
