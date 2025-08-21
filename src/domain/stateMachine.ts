import { EntryStatus, OrderStatus } from "./models";

export function canTransitEntry(from: EntryStatus, to: EntryStatus): boolean {
  switch (from) {
    case EntryStatus.CREATED: return to===EntryStatus.IN_YARD || to===EntryStatus.VOIDED;
    case EntryStatus.IN_YARD: return [EntryStatus.EXIT_PENDING_PAY, EntryStatus.EXITED, EntryStatus.VOIDED].includes(to);
    case EntryStatus.EXIT_PENDING_PAY: return [EntryStatus.EXITED, EntryStatus.VOIDED].includes(to);
    case EntryStatus.EXITED:
    case EntryStatus.VOIDED: return false;
  }
}

export function canTransitOrder(from: OrderStatus, to: OrderStatus): boolean {
  switch (from) {
    case OrderStatus.CREATED: return to===OrderStatus.PENDING_PAY || to===OrderStatus.VOIDED;
    case OrderStatus.PENDING_PAY: return [OrderStatus.PAID, OrderStatus.VOIDED].includes(to);
    case OrderStatus.PAID: return [OrderStatus.REFUNDED].includes(to);
    case OrderStatus.VOIDED:
    case OrderStatus.REFUNDED: return false;
  }
}
