import type { PlateId } from "./plate";

export enum EntryStatus { CREATED="CREATED", IN_YARD="IN_YARD", EXIT_PENDING_PAY="EXIT_PENDING_PAY", EXITED="EXITED", VOIDED="VOIDED" }
export enum OrderStatus { CREATED="CREATED", PENDING_PAY="PENDING_PAY", PAID="PAID", VOIDED="VOIDED", REFUNDED="REFUNDED" }

export type EntryRecord = {
  id: string;
  plate: PlateId;
  gateIn: string;
  entryTime: string;
  status: EntryStatus;
};

export type ParkingOrder = {
  id: string;
  plate: PlateId;
  entryId: string;
  amount: number;
  status: OrderStatus;
  channel?: "H5" | "AUTOPAY" | "CARD";
  paidAt?: string;
};

export type VehiclePass = {
  plateKey: string;
  type: "MONTHLY" | "AUTOPAY" | "CORPORATE";
  validFrom: string;
  validTo: string;
};
