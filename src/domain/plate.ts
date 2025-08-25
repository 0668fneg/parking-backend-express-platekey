// src/domain/plate.ts
import fs from "node:fs";
import path from "node:path";

/** 与 models.ts 对齐 */
export type RegionCode = "HK" | "MO" | "CN" | "UNKNOWN";
export type VehicleKind = "CAR" | "MOTORCYCLE" | "UNKNOWN";

export type PlateId = {
  raw: string;
  normalized: string;
  region: RegionCode;
  kind: VehicleKind;
  key: string; // region:kind:normalized
};

/** 配置结构 */
type PlateCfg = {
  /** 每个 region 下，每个 kind 的匹配正则（字符串形式） */
  rules: Record<string, Record<string, string>>;
  /** 规范化规则 */
  normalize?: {
    /** 先删除的字符（正则字符串）。默认去空格/中点/连字符/点号等 */
    remove?: string;
    /** 是否转大写（默认 true） */
    uppercase?: boolean;
    /** 可选字符替换映射（减少 O/0、I/1 等混淆） */
    replaceMap?: Record<string, string>;
  };
};

/** ---- 配置加载（优先 config/，也兼容历史 confit/） ---- */
const tryPaths = [
  path.resolve(process.cwd(), "config/plates.json"),
  path.resolve(process.cwd(), "config/plates.json"), 
];

let cfg: PlateCfg = {
  rules: {},
  normalize: {
    // 缺省删除：空白/中点/连字符/点号/特殊点
    remove: String.raw`[\s\-\.\·\•\u00B7\u2022]`,
    uppercase: true,
    replaceMap: {}, // 如需 O->0 等，由外部配置启用
  },
};

for (const p of tryPaths) {
  if (fs.existsSync(p)) {
    try {
      cfg = { ...cfg, ...JSON.parse(fs.readFileSync(p, "utf-8")) };
      break;
    } catch (e) {
      console.warn(`[plate] 读取配置失败: ${p}`, e);
    }
  }
}

/** 预编译规则，避免每次 new RegExp */
const compiledRules: Array<{
  region: RegionCode;
  kind: VehicleKind;
  re: RegExp;
}> = [];
for (const region of Object.keys(cfg.rules)) {
  const kinds = cfg.rules[region];
  for (const kind of Object.keys(kinds)) {
    try {
      compiledRules.push({
        region: region as RegionCode,
        kind: kind as VehicleKind,
        re: new RegExp(kinds[kind]),
      });
    } catch (e) {
      console.warn(`[plate] 无效正则 (${region}/${kind}): ${kinds[kind]}`, e);
    }
  }
}

/** 规范化：去噪 + 大写 + 可选替换 */
export function normalizePlate(raw: string): string {
  const s = (raw ?? "").trim();
  const norm = cfg.normalize ?? {};
  const removeRe =
    norm.remove ? new RegExp(norm.remove, "g") : new RegExp(String.raw`[\s\-\.\·\•\u00B7\u2022]`, "g");
  let cleaned = s.replace(removeRe, "");
  if (norm.uppercase ?? true) cleaned = cleaned.toUpperCase();
  if (norm.replaceMap && Object.keys(norm.replaceMap).length > 0) {
    const map = norm.replaceMap;
    // 按字符替换（简单快速）
    cleaned = cleaned
      .split("")
      .map((ch) => (map[ch] !== undefined ? map[ch] : ch))
      .join("");
  }
  return cleaned;
}

/** 通过配置规则判断 region/kind */
function detectByRules(normalized: string): { region: RegionCode; kind: VehicleKind } {
  for (const { region, kind, re } of compiledRules) {
    if (re.test(normalized)) return { region, kind };
  }
  return { region: "UNKNOWN", kind: "UNKNOWN" };
}

/** 构建 PlateId；支持外部 hint 覆盖规则检测 */
export function buildPlateId(
  raw: string,
  opts?: { regionHint?: RegionCode; kindHint?: VehicleKind; gateKindHint?: VehicleKind }
): PlateId {
  const normalized = normalizePlate(raw);
  let { region, kind } = detectByRules(normalized);

  // hint 优先
  if (opts?.regionHint && opts.regionHint !== "UNKNOWN") region = opts.regionHint;
  if (opts?.kindHint && opts.kindHint !== "UNKNOWN") kind = opts.kindHint;
  else if (opts?.gateKindHint && opts.gateKindHint !== "UNKNOWN") kind = opts.gateKindHint;

  const key = `${region}:${kind}:${normalized}`;
  return { raw, normalized, region, kind, key };
}

/** 便捷方法：从 PlateId 取 key（有时便于复用） */
export const plateKeyOf = (p: Pick<PlateId, "region" | "kind" | "normalized">) =>
  `${p.region}:${p.kind}:${p.normalized}`;
