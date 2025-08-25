import { EntryRecord, PricePreview } from "../models";
import { loadTariff } from "./loaders";
import { evaluateTariff } from "./evaluator";

export function previewAmount(entry: EntryRecord, now: Date = new Date()): PricePreview {
  // 兜底：识别不出类型就按 CAR 规则算
  const kind: "CAR" | "MOTORCYCLE" = entry.plate.kind === "MOTORCYCLE" ? "MOTORCYCLE" : "CAR";
  const tariff = loadTariff(kind, "default");
  const exitISO = entry.exitTime ?? now.toISOString();
  const { amount, mins, hits } = evaluateTariff(tariff, entry.entryTime, exitISO);
  return { amount, currency: tariff.currency, durationSec: mins * 60, ruleHits: hits, rounding: tariff.rounding };
}
