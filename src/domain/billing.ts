import { EntryRecord } from "./models";
export function previewAmount(entry: EntryRecord, at: Date = new Date()): number {
  const start = new Date(entry.entryTime).getTime();
  const hours = Math.ceil((at.getTime() - start) / 3600000);
  return Math.max(0, hours) * 1000;
}
