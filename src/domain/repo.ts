import {
  EntryRecord, ParkingOrder, VehiclePass, EntryStatus, OrderStatus,
  type CrossBoundaryPermit
} from "./models";
import type { PlateId } from "./plate";
import { ulid } from "ulid";

const entries = new Map<string, EntryRecord>();
const orders = new Map<string, ParkingOrder>();
const passes = new Map<string, VehiclePass>();

const activeByPlateKey = new Map<string, string>(); // plateKey -> entryId
const permits = new Map<string, CrossBoundaryPermit[]>(); // plateKey -> permits[]

export const repo = {
  createEntry(plate: PlateId, gateIn: string): EntryRecord {
    if (activeByPlateKey.has(plate.key)) throw new Error("ENTRY_ALREADY_ACTIVE");
    const rec: EntryRecord = { id: ulid(), plate, gateIn, entryTime: new Date().toISOString(), status: EntryStatus.IN_YARD };
    entries.set(rec.id, rec);
    activeByPlateKey.set(plate.key, rec.id);
    return rec;
  },
  findActiveEntryByPlateKey(plateKey: string): EntryRecord | undefined {
    const id = activeByPlateKey.get(plateKey);
    return id ? entries.get(id) : undefined;
  },
  updateEntry(e: EntryRecord) {
    entries.set(e.id, e);
    if (e.status === EntryStatus.IN_YARD) activeByPlateKey.set(e.plate.key, e.id);
    else activeByPlateKey.delete(e.plate.key);
  },
  createOrder(entry: EntryRecord, amount: number, channel?: "H5" | "AUTOPAY" | "CARD"): ParkingOrder {
    const o: ParkingOrder = { id: ulid(), plate: entry.plate, entryId: entry.id, amount, status: OrderStatus.CREATED, channel };
    orders.set(o.id, o);
    return o;
  },
  updateOrder(o: ParkingOrder) { orders.set(o.id, o); },
  getOrder(id: string) { return orders.get(id); },
  setPass(p: VehiclePass) { passes.set(p.plateKey, p); },
  getPassByPlateKey(plateKey: string) { return passes.get(plateKey); },

  setPermit(p: CrossBoundaryPermit) {
    const arr = permits.get(p.plateKey) ?? []; arr.push(p);
    permits.set(p.plateKey, arr);
  },
  getPermits(plateKey: string): CrossBoundaryPermit[] { return permits.get(plateKey) ?? []; },


  __reset() { entries.clear(); orders.clear(); passes.clear(); activeByPlateKey.clear(); }
};
