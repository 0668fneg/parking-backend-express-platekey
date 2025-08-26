
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TariffSchema, Tariff } from "./schemas";

// --- 在 ESM 环境下构造 __dirname/__filename ---
const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

const CACHE = new Map<string, Tariff>();

/**
 * 读取计费规则（按车辆种类 + 配置名）
 * kind: "CAR" | "MOTORCYCLE"
 * name: 规则名（默认 "default"）
 */
export function loadTariff(kind: "CAR" | "MOTORCYCLE", name = "default"): Tariff {
  const key = `${kind}:${name}`;
  if (CACHE.has(key)) return CACHE.get(key)!;

  // 无论用 tsx 跑源码还是打包到 dist，都能稳定定位到与本文件同级的 rules 目录
  const rulesDir = path.resolve(__dirname, "rules");
  const file = path.join(rulesDir, kind === "MOTORCYCLE" ? `moto.${name}.json` : `car.${name}.json`);

  if (!fs.existsSync(file)) {
    throw new Error(`Tariff file not found: ${file}`);
  }

  const raw = JSON.parse(fs.readFileSync(file, "utf-8"));
  const parsed = TariffSchema.parse(raw);     // 若 JSON 不符合 schema，会在这里抛错
  CACHE.set(key, parsed);
  return parsed;
}
