import express from "express";
import bodyParser from "body-parser";
import { z } from "zod";

import { repo } from "../domain/repo";
import { EntryStatus, OrderStatus } from "../domain/models";
import { canTransitEntry } from "../domain/stateMachine";
import { previewAmount } from "../domain/billing";
import { buildPlateId } from "../domain/plate";

const app = express();
app.use(bodyParser.json());

app.get("/", (_req, res) => res.type("text").send("Parking backend running. Try GET /health"));
app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/entry/events", (req, res) => {
  const schema = z.object({
    eventId: z.string(),
    gateId: z.string(),
    plateNo: z.string(),
    capturedAt: z.string().optional(),
    trigger: z.enum(["LPR","BUTTON_TICKET","BUTTON_EV","BUTTON_ACCESSIBLE"]).optional(),
    regionHint: z.enum(["HK","MO","UNKNOWN"]).optional(),
    kindHint:   z.enum(["CAR","MOTORCYCLE","UNKNOWN"]).optional()
  });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ code: "BAD_REQUEST", errors: body.error.flatten() });

  const plate = buildPlateId(body.data.plateNo, { regionHint: body.data.regionHint ?? "UNKNOWN", kindHint: body.data.kindHint ?? "UNKNOWN" });
  const active = repo.findActiveEntryByPlateKey(plate.key);
  if (active) return res.status(409).json({ code: "ENTRY_ALREADY_ACTIVE", plateKey: plate.key });

  const entry = repo.createEntry(plate, body.data.gateId);
  return res.status(201).json(entry);
});

app.get("/entries/:plate/active", (req, res) => {
  const plate = buildPlateId(req.params.plate, { regionHint: "UNKNOWN", kindHint: "UNKNOWN" });
  const e = repo.findActiveEntryByPlateKey(plate.key);
  if (!e) return res.status(404).json({ code: "NO_ACTIVE_ENTRY", message: "无在场记录" });
  return res.json(e);
});

app.post("/exit/events", (req, res) => {
  const schema = z.object({
    eventId: z.string(),
    gateId: z.string(),
    plateNo: z.string(),
    regionHint: z.enum(["HK","MO","UNKNOWN"]).optional(),
    kindHint:   z.enum(["CAR","MOTORCYCLE","UNKNOWN"]).optional()
  });
  const body = schema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ code: "BAD_REQUEST", errors: body.error.flatten() });

  const plate = buildPlateId(body.data.plateNo, { regionHint: body.data.regionHint ?? "UNKNOWN", kindHint: body.data.kindHint ?? "UNKNOWN" });
  const entry = repo.findActiveEntryByPlateKey(plate.key);
  if (!entry) return res.status(404).json({ code: "NO_ENTRY", message: "未找到在场记录" });

  const pass = repo.getPassByPlateKey(plate.key);
  const now = new Date();
  if (pass && pass.type === "MONTHLY" && now >= new Date(pass.validFrom) && now <= new Date(pass.validTo)) {
    if (canTransitEntry(entry.status, EntryStatus.EXITED)) {
      entry.status = EntryStatus.EXITED; repo.updateEntry(entry);
      return res.json({ barrier: "OPENED", reason: "MONTHLY" });
    }
  }

  const amount = previewAmount(entry, new Date());
  const order = repo.createOrder(entry, amount, "H5");
  order.status = OrderStatus.PENDING_PAY; repo.updateOrder(order);
  return res.json({ code: "DUE", orderId: order.id, amount });
});

app.post("/orders/preview", (req, res) => {
  const schema = z.object({
    plateNo: z.string(),
    regionHint: z.enum(["HK","MO","UNKNOWN"]).optional(),
    kindHint:   z.enum(["CAR","MOTORCYCLE","UNKNOWN"]).optional()
  });
  const p = schema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ code: "BAD_REQUEST", errors: p.error.flatten() });

  const plate = buildPlateId(p.data.plateNo, { regionHint: p.data.regionHint ?? "UNKNOWN", kindHint: p.data.kindHint ?? "UNKNOWN" });
  const entry = repo.findActiveEntryByPlateKey(plate.key);
  if (!entry) return res.status(404).json({ code: "NO_ENTRY", message: "未找到在场记录" });
  return res.json({ amount: previewAmount(entry, new Date()) });
});

app.post("/payments/confirm", (req, res) => {
  const schema = z.object({ orderId: z.string(), status: z.enum(["SUCCESS","FAIL"]) });
  const p = schema.safeParse(req.body);
  if (!p.success) return res.status(400).json({ code: "BAD_REQUEST", errors: p.error.flatten() });
  const order = repo.getOrder(p.data.orderId);
  if (!order) return res.status(404).json({ code: "NO_ORDER", message: "订单不存在" });

  if (p.data.status === "SUCCESS") {
    order.status = OrderStatus.PAID; repo.updateOrder(order);
    const entry = repo.findActiveEntryByPlateKey(order.plate.key);
    if (entry && canTransitEntry(entry.status, EntryStatus.EXITED)) { entry.status = EntryStatus.EXITED; repo.updateEntry(entry); }
    return res.json({ ok: true, barrier: "OPENED" });
  } else {
    order.status = OrderStatus.VOIDED; repo.updateOrder(order);
    return res.json({ ok: false });
  }
});

app.post("/gates/:id/barrier/open", (req, res) => res.json({ gateId: req.params.id, accepted: true }));

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Express listening on http://localhost:${port}`));
