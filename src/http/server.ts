// src/http/server.ts
import express from "express";
import bodyParser from "body-parser";
import { z } from "zod";

import { repo } from "../domain/repo";
import { EntryStatus, OrderStatus } from "../domain/models";
import { canTransitEntry } from "../domain/stateMachine";
import { previewAmount } from "../domain/billing/engine";
import { buildPlateId } from "../domain/plate";

// ---------------------- App & middleware ----------------------
const app = express();
app.use(bodyParser.json({ limit: "1mb" }));

// requestId & basic logging
app.use((req, _res, next) => {
  (req as any).requestId =
    req.headers["x-request-id"] ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  next();
});

app.get("/", (_req, res) =>
  res.type("text").send("Parking backend running. Try GET /health")
);
app.get("/health", (_req, res) => res.json({ ok: true }));

// helpers
const ok = <T>(res: express.Response, data?: T) => res.json({ ok: true, data });
const err = (
  res: express.Response,
  code: string,
  message = "",
  status = 400,
  extra?: unknown
) => res.status(status).json({ ok: false, code, message, extra });

// ---------------------- Schemas ----------------------
const Region = z.enum(["HK", "MO", "UNKNOWN"]);
const Kind = z.enum(["CAR", "MOTORCYCLE", "UNKNOWN"]);
const Trigger = z.enum(["LPR", "BUTTON_TICKET", "BUTTON_EV", "BUTTON_ACCESSIBLE"]);

const isoDatetime = z
  .string()
  .datetime({ offset: true })
  .or(z.string().length(0))
  .optional();

const EntryEventSchema = z.object({
  eventId: z.string(),
  gateId: z.string(),
  plateNo: z.string(),
  capturedAt: isoDatetime,
  trigger: Trigger.optional(),
  regionHint: Region.optional(),
  kindHint: Kind.optional(),
});

const ExitEventSchema = z.object({
  eventId: z.string(),
  gateId: z.string(),
  plateNo: z.string(),
  regionHint: Region.optional(),
  kindHint: Kind.optional(),
});

const PreviewSchema = z.object({
  plateNo: z.string(),
  regionHint: Region.optional(),
  kindHint: Kind.optional(),
});

const PaymentConfirmSchema = z.object({
  orderId: z.string(),
  status: z.enum(["SUCCESS", "FAIL"]),
});

// ---------------------- Routes ----------------------

/**
 * 入场事件：创建在场记录（若已存在活动会话则409）
 */
app.post("/entry/events", (req, res) => {
  const p = EntryEventSchema.safeParse(req.body);
  if (!p.success) return err(res, "BAD_REQUEST", "参数错误", 400, p.error.flatten());

  const plate = buildPlateId(p.data.plateNo, {
    regionHint: p.data.regionHint ?? "UNKNOWN",
    kindHint: p.data.kindHint ?? "UNKNOWN",
  });

  const active = repo.findActiveEntryByPlateKey(plate.key);
  if (active) return err(res, "ENTRY_ALREADY_ACTIVE", "该车已在场", 409, { plateKey: plate.key });

  const entry = repo.createEntry(plate, p.data.gateId);
  return res.status(201).json({ ok: true, data: entry });
});

/**
 * 查询某车是否在场（活动会话）
 */
app.get("/entries/:plate/active", (req, res) => {
  const plate = buildPlateId(req.params.plate, { regionHint: "UNKNOWN", kindHint: "UNKNOWN" });
  const e = repo.findActiveEntryByPlateKey(plate.key);
  if (!e) return err(res, "NO_ACTIVE_ENTRY", "无在场记录", 404);
  return ok(res, e);
});

/**
 * 离场事件：月租/白名单直接放行，否则生成待支付订单
 */
app.post("/exit/events", (req, res) => {
  const p = ExitEventSchema.safeParse(req.body);
  if (!p.success) return err(res, "BAD_REQUEST", "参数错误", 400, p.error.flatten());

  const plate = buildPlateId(p.data.plateNo, {
    regionHint: p.data.regionHint ?? "UNKNOWN",
    kindHint: p.data.kindHint ?? "UNKNOWN",
  });

  const entry = repo.findActiveEntryByPlateKey(plate.key);
  if (!entry) return err(res, "NO_ENTRY", "未找到在场记录", 404);

  // 月租/白名单（示例：repo.getPassByPlateKey）
  const pass = repo.getPassByPlateKey(plate.key);
  const now = new Date();
  if (
    pass &&
    pass.type === "MONTHLY" &&
    now >= new Date(pass.validFrom) &&
    now <= new Date(pass.validTo)
  ) {
    if (canTransitEntry(entry.status, EntryStatus.EXITED)) {
      entry.status = EntryStatus.EXITED;
      repo.updateEntry(entry);
      return ok(res, { barrier: "OPENED", reason: "MONTHLY" });
    }
  }

  // 计算费用并创建订单（端类型示例：H5/EXIT_GATE/KIOSK）
  const price = previewAmount(entry, new Date());
  const order = repo.createOrder(entry, price.amount, "H5");
  order.status = OrderStatus.PENDING_PAY;
  repo.updateOrder(order);
  return ok(res, { code: "DUE", orderId: order.id, amount: price.amount,price });
});

/**
 * 费用试算（不落单）
 */
app.post("/orders/preview", (req, res) => {
  const p = PreviewSchema.safeParse(req.body);
  if (!p.success) return err(res, "BAD_REQUEST", "参数错误", 400, p.error.flatten());

  const plate = buildPlateId(p.data.plateNo, {
    regionHint: p.data.regionHint ?? "UNKNOWN",
    kindHint: p.data.kindHint ?? "UNKNOWN",
  });

  const entry = repo.findActiveEntryByPlateKey(plate.key);
  if (!entry) return err(res, "NO_ENTRY", "未找到在场记录", 404);

 try {
    const price = previewAmount(entry, new Date());
    return ok(res, { ...price });
  } catch (e: any) {
    return err(res, "TARIFF_ERROR", e?.message ?? "计费规则错误", 500);
  }
});
/**
 * 支付确认（渠道回调/前端告知）
 * - 支持幂等：若带 Idempotency-Key，则同键重复提交返回相同结果
 */
const idemCache = new Map<string, any>();
app.post("/payments/confirm", (req, res) => {
  const idk = (req.headers["idempotency-key"] ?? "") as string;
  if (idk && idemCache.has(idk)) return ok(res, idemCache.get(idk));

  const p = PaymentConfirmSchema.safeParse(req.body);
  if (!p.success) return err(res, "BAD_REQUEST", "参数错误", 400, p.error.flatten());

  const order = repo.getOrder(p.data.orderId);
  if (!order) return err(res, "NO_ORDER", "订单不存在", 404);

  if (p.data.status === "SUCCESS") {
    order.status = OrderStatus.PAID;
    repo.updateOrder(order);

    // 自动放行
    const entry = repo.findActiveEntryByPlateKey(order.plate.key);
    if (entry && canTransitEntry(entry.status, EntryStatus.EXITED)) {
      entry.status = EntryStatus.EXITED;
      repo.updateEntry(entry);
    }

    const result = { ok: true, barrier: "OPENED" as const };
    if (idk) idemCache.set(idk, result);
    return res.json(result);
  } else {
    order.status = OrderStatus.VOIDED;
    repo.updateOrder(order);
    const result = { ok: false };
    if (idk) idemCache.set(idk, result);
    return res.json(result);
  }
});

/**
 * 主动抬杆（人工/白名单/已支付）
 */
app.post("/gates/:id/barrier/open", (req, res) => {
  return ok(res, { gateId: req.params.id, accepted: true });
});

// ---------------------- Error handler ----------------------
app.use((errObj: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  // 兜底异常
  console.error("[unhandled]", errObj);
  return err(res, "INTERNAL_ERROR", "服务器内部错误", 500);
});

// ---------------------- Boot ----------------------
const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Express listening on http://localhost:${port}`));

export default app;
