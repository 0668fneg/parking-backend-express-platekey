import fs from "node:fs";
import path from "node:path";
import { TariffSchema, Tariff } from "./schemas";

const CACHE = new Map<string, Tariff>();

export function loadTariff(kind: "CAR" | "MOTORCYCLE", name = "default"): Tariff {
  const key = `${kind}:${name}`;
  if (CACHE.has(key)) return CACHE.get(key)!;

  // 无论用 tsx 跑源码还是编译到 dist，__dirname 都能定位到当前目录
  const rulesDir = path.resolve(__dirname, "rules");
  const file = path.join(rulesDir, kind === "MOTORCYCLE" ? `moto.${name}.json` : `car.${name}.json`);

  if (!fs.existsSync(file)) {
    throw new Error(`Tariff file not found: ${file}`);
  }

  const raw = JSON.parse(fs.readFileSync(file, "utf-8"));
  const parsed = TariffSchema.parse(raw); // schema 不合法会在这里抛异常
  CACHE.set(key, parsed);
  return parsed;
}
