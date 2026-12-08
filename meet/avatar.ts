// The bot's camera loop, rendered once per (name, subtitle, composition) with HyperFrames from meet/avatar/index.html.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { HOME } from "./config";

const DIR = join(dirname(new URL(import.meta.url).pathname), "avatar");
const OUT = join(HOME, ".cache/gchat/meet/avatar");
export const HYPERFRAMES = "hyperframes@0.10.23";

export function avatarPath(name: string, subtitle: string): string {
  const h = createHash("sha256").update(name + "\0" + subtitle + "\0" + readFileSync(join(DIR, "index.html"))).digest("hex").slice(0, 16);
  return join(OUT, h + ".mp4");
}

// HyperFrames needs Node >= 22; under systemd PATH may only have nvm's, so prefer the newest nvm node.
function nodeBin(): string | undefined {
  const nvm = join(HOME, ".nvm/versions/node");
  try { for (const v of readdirSync(nvm).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))) if (existsSync(join(nvm, v, "bin/npx"))) return join(nvm, v, "bin"); } catch {}
}

const inflight = new Map<string, Promise<string | undefined>>();
export function renderAvatar(name: string, subtitle: string, log: (...a: any[]) => void): Promise<string | undefined> {
  const out = avatarPath(name, subtitle);
  if (existsSync(out)) return Promise.resolve(out);
  if (inflight.has(out)) return inflight.get(out)!;
  const p = (async () => {
    mkdirSync(OUT, { recursive: true });
    const bin = nodeBin(), tmp = out + ".part.mp4", t0 = Date.now();
    log("avatar: rendering with HyperFrames ->", out);
    const r = Bun.spawn([bin ? join(bin, "npx") : "npx", "-y", HYPERFRAMES, "render", DIR, "--fps", "24", "--quality", "looks", "--quiet",
      "--variables", JSON.stringify({ name, subtitle }), "-o", tmp], { cwd: DIR, stdout: "pipe", stderr: "pipe",
      env: { ...process.env, PATH: (bin ? bin + ":" : "") + (process.env.PATH ?? "") } });
    const [code, err] = await Promise.all([r.exited, new Response(r.stderr).text()]);
    if (code !== 0 || !existsSync(tmp)) { log("avatar: render failed (" + code + "):", err.slice(-400)); return; }
    renameSync(tmp, out); log("avatar: rendered in " + (Date.now() - t0) + " ms"); return out;
  })().finally(() => inflight.delete(out));
  inflight.set(out, p); return p;
}
