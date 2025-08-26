// src/domain/models.ts
import type { PlateId } from "./plate";

/**
 * —— 状态枚举（会话/订单） ——————————————
 */
export enum EntryStatus {
  CREATED = "CREATED",            // 刚生成入场记录（可选）
  IN_YARD = "IN_YARD",            // 在场中
  EXIT_PENDING_PAY = "EXIT_PENDING_PAY", // 出场待支付
  EXITED = "EXITED",              // 已离场
  VOIDED = "VOIDED",              // 作废/异常关闭
}

export enum OrderStatus {
  CREATED = "CREATED",
  PENDING_PAY = "PENDING_PAY",
  PAID = "PAID",
  VOIDED = "VOIDED",
  REFUNDED = "REFUNDED",
}

/**
 * —— 基础字典/别名 ——————————————
 */
export type RegionCode = "MO" | "HK" | "CN" | "UNKNOWN";         // 地区：澳/港/内地/未知
export type VehicleKind = "CAR" | "MOTORCYCLE" | "UNKNOWN";      // 车辆类型
export type Currency = "MOP";                                    // 货币：默认澳门币
export type PaymentChannel = "H5" | "AUTOPAY" | "CARD";          // 订单来源/支付端
export type DeviceType = "CAMERA" | "GATE";                      // 设备类型
export type GateActionStatus = "SUCCESS" | "TIMEOUT" | "FAILED"; // 抬杆结果
export type StallType = "REGULAR" | "EV" | "ACCESSIBLE" | "MOTO"; //车位类型
/**
 * —— 会话/订单核心模型 ——————————————
 * 按 plate.key（region:kind:normalized）进行唯一性/查询
 */
export type EntryRecord = {
  id: string;                 // 会话ID
  plate: PlateId;             // 车牌（包含 region/kind/normalized 与 key）
  gateIn: string;             // 入场闸口ID
  entryTime: string;          // 入场时间（ISO8601）
  exitTime?: string;          // 离场时间（ISO8601）
  status: EntryStatus;        // 当前状态
  stallType?: StallType;      //(入场时判断)
  tariffId?: string;          // 费率方案（可选）
  createdAt?: string;         // 元数据（可选）
  updatedAt?: string;         // 元数据（可选）
};

export type ParkingOrder = {
  id: string;                 // 订单ID
  plate: PlateId;             // 下单时的车牌（与 EntryRecord 关联）
  entryId: string;            // 对应会话ID
  amount: number;             // 金额（单位：MOP）
  currency?: Currency;        // 默认 MOP
  status: OrderStatus;        // 订单状态
  channel?: PaymentChannel;   // 订单来源/支付端（H5/自助/卡口设备等）
  paidAt?: string;            // 支付成功时间
  createdAt?: string;
  updatedAt?: string;
};

// 停车场占位结构（按车位类型区分容量与占用）
export type LotOccupancy = {
  lotId: string;
  byType: Record<StallType, { capacity: number; used: number }>;
};
/**
 * —— 通行许可/账户规则 ——————————————
 */
export type VehiclePass = {
  plateKey: string;           // region:kind:normalized
  type: "MONTHLY" | "AUTOPAY" | "CORPORATE";
  validFrom: string;          // ISO8601
  validTo: string;            // ISO8601
  meta?: Record<string, any>; // 备注/扩展
};

/** 单牌/跨境许可（用于政策放行：如港牌入澳） */
export type CrossBoundaryPermit = {
  id: string;
  plateKey: string;           // 许可绑定到“这块牌”
  direction: "TO_MO" | "TO_HK" | "TO_CN";
  validFrom: string;
  validTo: string;
  policyTag?: string;         // 例如 "HK_SINGLE_PLATE"
};

/**
 * —— 价格试算输出（计费引擎对外契约） ——————————————
 */
export type PricePreview = {
  amount: number;             // 预计金额
  currency: Currency;         // 默认 MOP
  durationSec: number;        // 计费时长（秒）
  ruleHits: { id: string; desc: string }[]; // 命中规则说明（用于票据/提示）
  rounding: string;           // 取整策略（例：UP_30MIN/NEAREST_6MIN）
};

/**
 * —— 设备/闸机相关（可观测与控制） ——————————————
 */
export type DeviceHeartbeat = {
  deviceId: string;
  type: DeviceType;           // CAMERA/GATE
  at: string;                 // 心跳时间
  status: "OK" | "WARN" | "ERROR";
  meta?: Record<string, any>; // 电压/温度/固件版本等
};

export type GateOpenRequest = {
  gateId: string;
  reason: "PAID" | "WHITELIST" | "MANUAL"; // 抬杆原因
  requestId?: string;        // 冪等/追踪ID（由后端生成也可）
};

export type GateOpenResult = {
  requestId: string;
  accepted: boolean;
};

export type GateFeedback = {
  gateId: string;
  requestId: string;
  status: GateActionStatus;  // SUCCESS/TIMEOUT/FAILED
  at: string;                // 回执时间
  meta?: Record<string, any>;
};

/**
 * —— 名单/权限类（最小集合） ——————————————
 */
export type WhitelistEntry = {
  id: string;
  plateNo: string;
  region: RegionCode;
  kind?: VehicleKind;
  validFrom?: string;
  validTo?: string;
  remarks?: string;
};
