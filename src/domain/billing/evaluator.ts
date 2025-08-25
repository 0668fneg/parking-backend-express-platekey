import { Tariff } from "./schemas";

export function minutesBetween(a?: string, b?: string) {
  if (!a || !b) return 0;
  return Math.max(0, Math.ceil((Date.parse(b) - Date.parse(a)) / 60000));
}

export function roundMinutes(mins: number, mode: Tariff["rounding"]) {
  if (mode === "UP_6MIN") return Math.ceil(mins / 6) * 6;
  if (mode === "NEAREST_30MIN") return Math.round(mins / 30) * 30;
  return Math.ceil(mins / 30) * 30;
}

function inOvernight(ts: Date, start = "22:00", end = "08:00") {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const t = ts.getHours() * 60 + ts.getMinutes();
  const s = sh * 60 + sm, e = eh * 60 + em;
  return s <= e ? (t >= s && t < e) : (t >= s || t < e);
}

export function evaluateTariff(tariff: Tariff, enterISO: string, exitISO: string) {
  const hits: { id: string; desc: string }[] = [];
  let mins = minutesBetween(enterISO, exitISO);

  if (tariff.free_minutes && mins <= tariff.free_minutes) {
    return { amount: 0, mins, hits: [...hits, { id: "FREE", desc: `前${tariff.free_minutes}分钟免费` }] };
  }

  mins = roundMinutes(mins, tariff.rounding);

  let amount = 0;
  for (const r of tariff.rates) {
    if (r.mode === "BLOCK") {
      const take = Math.max(0, Math.min(mins, r.to_min) - r.from_min);
      if (take > 0) { amount += r.price; hits.push({ id: "BLOCK", desc: `首${r.to_min}分钟 ${r.price} 元` }); }
    } else {
      if (mins > r.from_min) {
        const steps = Math.ceil((mins - r.from_min) / r.step_min);
        amount += steps * r.price;
        hits.push({ id: "STEP", desc: `每${r.step_min}分钟 ${r.price} 元 × ${steps}` });
      }
    }
  }

  // 夜间封顶
  if (tariff.overnight?.enabled) {
    const startDt = new Date(enterISO);
    const endDt = new Date(exitISO);
    if (inOvernight(startDt, tariff.overnight.start, tariff.overnight.end) ||
        inOvernight(endDt, tariff.overnight.start, tariff.overnight.end)) {
      amount = Math.min(amount, tariff.overnight.cap);
      hits.push({ id: "OVERNIGHT_CAP", desc: `夜间封顶 ${tariff.overnight.cap} 元` });
    }
  }

  // 日封顶
  if (tariff.daily_cap !== undefined) {
    amount = Math.min(amount, tariff.daily_cap);
    hits.push({ id: "DAILY_CAP", desc: `日封顶 ${tariff.daily_cap} 元` });
  }

  return { amount: Number(amount.toFixed(2)), mins, hits };
}
