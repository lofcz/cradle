// Renders a demo reel of the face engine (meet/avatar/face.js via meet/avatar/index.html) with HyperFrames, to look at outside a meeting.
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { HOME } from "./config";

const DIR = join(dirname(new URL(import.meta.url).pathname), "avatar");
export const HYPERFRAMES = "hyperframes@0.10.23";

// HyperFrames needs Node >= 22; under systemd PATH may only have nvm's, so prefer the newest nvm node.
function nodeBin(): string | undefined {
  const nvm = join(HOME, ".nvm/versions/node");
  try { for (const v of readdirSync(nvm).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))) if (existsSync(join(nvm, v, "bin/npx"))) return join(nvm, v, "bin"); } catch {}
}

export async function renderFaceDemo(name: string, log: (...a: any[]) => void): Promise<string | undefined> {
  const out = join(HOME, ".cache/gchat/meet/face-demo.mp4"); mkdirSync(dirname(out), { recursive: true });
  const bin = nodeBin(), t0 = Date.now();
  const r = Bun.spawn([bin ? join(bin, "npx") : "npx", "-y", HYPERFRAMES, "render", DIR, "--fps", "30", "--quality", "looks", "--quiet", "--variables", JSON.stringify({ name }), "-o", out],
    { cwd: DIR, stdout: "pipe", stderr: "pipe", env: { ...process.env, PATH: (bin ? bin + ":" : "") + (process.env.PATH ?? "") } });
  const [code, err] = await Promise.all([r.exited, new Response(r.stderr).text()]);
  if (code !== 0) { log("face-demo: render failed (" + code + "):", err.slice(-400)); return; }
  log("face-demo: rendered in " + (Date.now() - t0) + " ms"); return out;
}
