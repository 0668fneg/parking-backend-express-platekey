// src/domain/repo.ts
import {
  EntryRecord, ParkingOrder, VehiclePass, EntryStatus, OrderStatus,
  LotOccupancy, StallType, type CrossBoundaryPermit
} from "./models";
import type { PlateId } from "./plate";
import { ulid } from "ulid";

// ------- 原有内存表 -------
const entries = new Map<string, EntryRecord>();
const orders  = new Map<string, ParkingOrder>();
const passes  = new Map<string, VehiclePass>();
const activeByPlateKey = new Map<string, string>(); // plateKey -> entryId
const permits = new Map<string, CrossBoundaryPermit[]>(); // plateKey -> permits[]
const lots = new Map<string, LotOccupancy>();

function ensureLot(lotId: string): LotOccupancy {
  if (!lots.has(lotId)) {
    lots.set(lotId, {
      lotId,
      byType: {
        REGULAR:    { capacity: 9999, used: 0 }, // 默认不限制
        EV:         { capacity: 0,    used: 0 },
        ACCESSIBLE: { capacity: 0,    used: 0 },
        MOTO:       { capacity: 0,    used: 0 }
      }
    });
  }
  return lots.get(lotId)!;
}

function getOccupancy(lotId: string): LotOccupancy {
  return ensureLot(lotId);
}

/** 批量设置容量（未提供的类型保持不变） */
function setCapacity(lotId: string, patch: Partial<Record<StallType, number>>): LotOccupancy {
  const lot = ensureLot(lotId);
  (Object.keys(patch) as StallType[]).forEach((t) => {
    const v = patch[t];
    if (v !== undefined && !Number.isNaN(Number(v))) {
      lot.byType[t].capacity = Math.max(0, Number(v));
      // 不强制把 used 压回 capacity，交给运维排查
    }
  });
  return lot;
}

/** 尝试占一个位：成功返回 true；满位返回 false */
function tryOccupy(lotId: string, type: StallType): boolean {
  const lot = ensureLot(lotId);
  const b = lot.byType[type];
  if (b.used < b.capacity) {
    b.used += 1;
    return true;
  }
  return false;
}

/** 释放一个位（保证不为负） */
function release(lotId: string, type: StallType): void {
  const lot = ensureLot(lotId);
  const b = lot.byType[type];
  b.used = Math.max(0, b.used - 1);
}

export const repo = {
  // ===== entries =====
  createEntry(plate: PlateId, gateIn: string): EntryRecord {
    if (activeByPlateKey.has(plate.key)) throw new Error("ENTRY_ALREADY_ACTIVE");
    const rec: EntryRecord = {
      id: ulid(),
      plate,
      gateIn,
      entryTime: new Date().toISOString(),
      status: EntryStatus.IN_YARD
    };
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

  // ===== orders =====
  createOrder(entry: EntryRecord, amount: number, channel?: "H5" | "AUTOPAY" | "CARD"): ParkingOrder {
    const o: ParkingOrder = {
      id: ulid(),
      plate: entry.plate,
      entryId: entry.id,
      amount,
      status: OrderStatus.CREATED,
      channel
    };
    orders.set(o.id, o);
    return o;
  },

  updateOrder(o: ParkingOrder) { orders.set(o.id, o); },
  getOrder(id: string) { return orders.get(id); },

  // ===== passes / permits =====
  setPass(p: VehiclePass) { passes.set(p.plateKey, p); },
  getPassByPlateKey(plateKey: string) { return passes.get(plateKey); },

  setPermit(p: CrossBoundaryPermit) {
    const arr = permits.get(p.plateKey) ?? [];
    arr.push(p);
    permits.set(p.plateKey, arr);
  },
  getPermits(plateKey: string): CrossBoundaryPermit[] {
    return permits.get(plateKey) ?? [];
  },

  // ===== occupancy APIs（新加，供 server.ts 调用） =====
  getOccupancy,
  setCapacity,
  tryOccupy,
  release,

  // ===== test/dev =====
  __reset() {
    entries.clear();
    orders.clear();
    passes.clear();
    activeByPlateKey.clear();
    permits.clear();
    lots.clear();
  }
};
