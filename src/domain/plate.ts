import fs from "node:fs";
import path from "node:path";

export type RegionCode = "HK" | "MO" | "UNKNOWN";
export type VehicleKind = "CAR" | "MOTORCYCLE" | "UNKNOWN";

export type PlateId = { raw:string; normalized:string; region:RegionCode; kind:VehicleKind; key:string };

type PlateCfg = { rules: Record<string, Record<string,string>>; normalize?: { remove?: string; uppercase?: boolean } };
const cfgPath = path.resolve(process.cwd(), "config/plates.json");
const cfg: PlateCfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, "utf-8")) : { rules: {}, normalize: { uppercase: true } };

export function normalizePlate(raw: string): string {
  const s = raw ?? "";
  const re = cfg.normalize?.remove ? new RegExp(cfg.normalize.remove, "g") : null;
  const cleaned = re ? s.replace(re, "") : s;
  return (cfg.normalize?.uppercase ?? true) ? cleaned.toUpperCase() : cleaned;
}

function detectByRules(normalized: string): { region: RegionCode; kind: VehicleKind } {
  for (const region of Object.keys(cfg.rules)) {
    for (const kind of Object.keys(cfg.rules[region])) {
      const re = new RegExp(cfg.rules[region][kind]);
      if (re.test(normalized)) return { region: region as RegionCode, kind: kind as VehicleKind };
    }
  }
  return { region: "UNKNOWN", kind: "UNKNOWN" };
}

export function buildPlateId(
  raw: string,
  opts?: { regionHint?: RegionCode; kindHint?: VehicleKind; gateKindHint?: VehicleKind }
): PlateId {
  const normalized = normalizePlate(raw);
  let { region, kind } = detectByRules(normalized);
  if (opts?.regionHint && opts.regionHint !== "UNKNOWN") region = opts.regionHint;
  if (opts?.kindHint && opts.kindHint !== "UNKNOWN") kind = opts.kindHint;
  else if (opts?.gateKindHint && opts.gateKindHint !== "UNKNOWN") kind = opts.gateKindHint;
  const key = `${region}:${kind}:${normalized}`;
  return { raw, normalized, region, kind, key };
}
