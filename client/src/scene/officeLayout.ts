import type { Job, RoleKey } from '../types/studio';
import { getDeskCurrentJob, getDeskWaitingJob } from '../utils/studioLogic';

export interface Vec2XZ {
  x: number;
  z: number;
}

export interface CameraPreset {
  pos: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

export type DepartmentKey = 'writing' | 'qa' | 'production' | 'executive';

export interface DoorSignAnchor {
  /** Overhead lintel sign center in world XZ & Y */
  overheadX: number;
  overheadY: number;
  overheadZ: number;
  overheadWidth: number;
  /** True when the corridor-facing side points toward +Z (North rooms); false for South Executive Suite (double-sided) */
  doubleSided: boolean;
  /** Exterior jamb plate beside the doorway on the corridor-facing partition */
  jambX: number;
  jambY: number;
  jambZ: number;
  jambRotationY: number;
}

export interface DepartmentRoomSpec {
  key: DepartmentKey;
  roomCode: string;
  name: string;
  shortName: string;
  subtitle: string;
  plaqueTitle: string;
  plaqueSubtitle: string;
  doorTitle: string;
  doorSubtitle: string;
  accentHex: number;
  accentCss: string;
  badgeClasses: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  doorwayCenter: Vec2XZ;
  doorSign: DoorSignAnchor;
  camera: CameraPreset;
  members: RoleKey[];
}

export interface WorkstationLayout {
  roleKey: RoleKey;
  department: DepartmentKey;
  deskPos: Vec2XZ;
  deskRotationY: number;
  chairPos: Vec2XZ;
  standPos: Vec2XZ;
  meetingPos: Vec2XZ;
  cameraPos: { x: number; y: number; z: number };
  cameraTarget: { x: number; y: number; z: number };
  accentHex: number;
  shirtHex: number;
  hairHex: number;
  skinHex: number;
  hasGlasses?: boolean;
  hasHeadphones?: boolean;
  isFemale?: boolean;
}

export type OfficeMovementMode = 'auto' | 'meeting' | 'desks';

export interface AgentMotionState {
  roleKey: RoleKey;
  x: number;
  z: number;
  rotationY: number;
  targetX: number;
  targetZ: number;
  isMoving: boolean;
  sitBlend: number; // 1 = seated at desk, 0 = standing/walking
  walkPhase: number;
  idleTimer: number;
  customTarget: Vec2XZ | null;
}

/** Architectural studio floorplate: 18.6 × 12.4 centered at (0, 0). */
export const ROOM_BOUNDS = {
  minX: -9.3,
  maxX: 9.3,
  minZ: -6.2,
  maxZ: 6.2,
};

/** Central briefing table center inside the South-West Collaboration Lounge. */
export const BRIEFING_TABLE_CENTER: Vec2XZ = { x: -2.4, z: 3.35 };

export const OVERVIEW_CAMERA: CameraPreset = {
  pos: { x: 0.4, y: 11.4, z: 13.8 },
  target: { x: 0.0, y: 0.8, z: -0.6 },
};

export const DEPARTMENT_ORDER: readonly DepartmentKey[] = [
  'writing',
  'qa',
  'production',
  'executive',
];

export const DEPARTMENTS: Record<DepartmentKey, DepartmentRoomSpec> = {
  writing: {
    key: 'writing',
    roomCode: 'P.01',
    name: 'Phòng Kịch bản & Biên tập',
    shortName: 'Kịch bản',
    subtitle: '2 làn viết kịch bản Sol song song + gói phát hành Luna',
    plaqueTitle: 'PHÒNG KỊCH BẢN & BIÊN TẬP',
    plaqueSubtitle: 'SOL 1 · SOL 2 · LUNA',
    doorTitle: 'PHÒNG KỊCH BẢN',
    doorSubtitle: '2 LÀN SOL · LUNA',
    accentHex: 0x0284c7,
    accentCss: '#0284c7',
    badgeClasses:
      'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300',
    bounds: { minX: -9.0, maxX: -2.5, minZ: -6.0, maxZ: -0.3 },
    doorwayCenter: { x: -4.1, z: -0.3 },
    doorSign: {
      overheadX: -4.1,
      overheadY: 2.66,
      overheadZ: -0.22,
      overheadWidth: 2.1,
      doubleSided: false,
      jambX: -5.36,
      jambY: 1.5,
      jambZ: -0.24,
      jambRotationY: 0,
    },
    camera: {
      pos: { x: -4.8, y: 6.2, z: 4.9 },
      target: { x: -5.8, y: 0.9, z: -3.2 },
    },
    members: ['bien-kich', 'bien-kich-2', 'bien-tap'],
  },
  qa: {
    key: 'qa',
    roomCode: 'P.02',
    name: 'Phòng Kiểm duyệt & QA',
    shortName: 'Kiểm duyệt & QA',
    subtitle: 'Soát sử liệu DeepSeek & cổng 4 luật cứng Muse QA',
    plaqueTitle: 'PHÒNG KIỂM DUYỆT & QA',
    plaqueSubtitle: 'DEEPSEEK · MUSE QA',
    doorTitle: 'PHÒNG KIỂM DUYỆT',
    doorSubtitle: 'DEEPSEEK · QA 4 LUẬT',
    accentHex: 0x4f46e5,
    accentCss: '#4f46e5',
    badgeClasses:
      'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-300',
    bounds: { minX: -2.5, maxX: 2.5, minZ: -6.0, maxZ: -0.3 },
    doorwayCenter: { x: 0.0, z: -0.3 },
    doorSign: {
      overheadX: 0.0,
      overheadY: 2.66,
      overheadZ: -0.22,
      overheadWidth: 2.15,
      doubleSided: false,
      jambX: -1.32,
      jambY: 1.5,
      jambZ: -0.24,
      jambRotationY: 0,
    },
    camera: {
      pos: { x: 0.2, y: 5.5, z: 4.1 },
      target: { x: 0.0, y: 1.0, z: -3.6 },
    },
    members: ['kiem-duyet', 'kiem-chung'],
  },
  production: {
    key: 'production',
    roomCode: 'P.03',
    name: 'Xưởng Sản xuất · 3 Làn',
    shortName: 'Sản xuất (3 làn)',
    subtitle: 'Phòng thu âm eleven_v4 & 3 làn dựng Docker XL song song',
    plaqueTitle: 'XƯỞNG SẢN XUẤT · 3 LÀN',
    plaqueSubtitle: 'DOCKER XL · ELEVEN_V4',
    doorTitle: 'XƯỞNG SẢN XUẤT',
    doorSubtitle: '3 LÀN DOCKER XL',
    accentHex: 0x059669,
    accentCss: '#059669',
    badgeClasses:
      'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300',
    bounds: { minX: 2.5, maxX: 9.0, minZ: -6.0, maxZ: -0.3 },
    doorwayCenter: { x: 4.15, z: -0.3 },
    doorSign: {
      overheadX: 4.15,
      overheadY: 2.66,
      overheadZ: -0.22,
      overheadWidth: 2.15,
      doubleSided: false,
      jambX: 5.45,
      jambY: 1.5,
      jambZ: -0.24,
      jambRotationY: 0,
    },
    camera: {
      pos: { x: 5.1, y: 6.2, z: 4.9 },
      target: { x: 5.8, y: 0.9, z: -3.2 },
    },
    members: ['san-xuat', 'san-xuat-2', 'san-xuat-3'],
  },
  executive: {
    key: 'executive',
    roomCode: 'P.04',
    name: 'Phòng Phán Xử & Điều hành',
    shortName: 'Phán Xử · Jev',
    subtitle: 'Người Phán Xử Jev rà soát & chốt quyết định ngoại lệ',
    plaqueTitle: 'PHÒNG PHÁN XỬ · JEV',
    plaqueSubtitle: 'ĐIỀU HÀNH & PHÊ DUYỆT',
    doorTitle: 'PHÒNG PHÁN XỬ',
    doorSubtitle: 'JEV · ĐIỀU HÀNH',
    accentHex: 0xb45309,
    accentCss: '#b45309',
    badgeClasses:
      'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300',
    bounds: { minX: 3.2, maxX: 9.0, minZ: 1.4, maxZ: 5.6 },
    doorwayCenter: { x: 4.45, z: 1.4 },
    doorSign: {
      overheadX: 4.45,
      overheadY: 2.12,
      overheadZ: 1.4,
      overheadWidth: 2.05,
      doubleSided: true,
      jambX: 3.14,
      jambY: 1.38,
      jambZ: 2.15,
      jambRotationY: -Math.PI / 2,
    },
    camera: {
      pos: { x: 2.2, y: 5.2, z: 8.6 },
      target: { x: 6.1, y: 0.9, z: 3.3 },
    },
    members: ['phan-xu'],
  },
};

export const WORKSTATION_LAYOUTS: Record<RoleKey, WorkstationLayout> = {
  // ── 1. PHÒNG KỊCH BẢN & BIÊN TẬP (x: [-9.0, -2.5], z: [-6.0, -0.3]) ──
  'bien-kich': {
    roleKey: 'bien-kich',
    department: 'writing',
    deskPos: { x: -7.25, z: -4.55 },
    deskRotationY: 0.0,
    chairPos: { x: -7.25, z: -3.67 },
    standPos: { x: -7.25, z: -3.05 },
    meetingPos: { x: -3.9, z: 2.8 },
    cameraPos: { x: -5.4, y: 3.4, z: -0.4 },
    cameraTarget: { x: -7.25, y: 1.1, z: -4.2 },
    accentHex: 0x1e3a5f,
    shirtHex: 0x334155,
    hairHex: 0x1c1917,
    skinHex: 0xf0c7a5,
    hasGlasses: true,
    isFemale: false,
  },
  'bien-kich-2': {
    roleKey: 'bien-kich-2',
    department: 'writing',
    deskPos: { x: -4.35, z: -4.55 },
    deskRotationY: 0.0,
    chairPos: { x: -4.35, z: -3.67 },
    standPos: { x: -4.35, z: -2.65 },
    meetingPos: { x: -3.55, z: 4.15 },
    cameraPos: { x: -3.1, y: 3.4, z: -0.4 },
    cameraTarget: { x: -4.35, y: 1.1, z: -4.2 },
    accentHex: 0x0284c7,
    shirtHex: 0x1e40af,
    hairHex: 0x292524,
    skinHex: 0xf4cfb0,
    hasGlasses: true,
    isFemale: true,
  },
  'bien-tap': {
    roleKey: 'bien-tap',
    department: 'writing',
    deskPos: { x: -7.25, z: -1.9 },
    deskRotationY: 0.0,
    chairPos: { x: -7.25, z: -1.02 },
    standPos: { x: -5.65, z: -1.55 },
    meetingPos: { x: -4.15, z: 3.5 },
    cameraPos: { x: -4.6, y: 3.3, z: 1.8 },
    cameraTarget: { x: -7.25, y: 1.1, z: -1.6 },
    accentHex: 0x0e7490,
    shirtHex: 0x78716c,
    hairHex: 0x292524,
    skinHex: 0xf0ceb5,
    hasHeadphones: true,
    isFemale: true,
  },

  // ── 2. PHÒNG KIỂM DUYỆT & QA (x: [-2.5, +2.5], z: [-6.0, -0.3]) ──
  'kiem-duyet': {
    roleKey: 'kiem-duyet',
    department: 'qa',
    deskPos: { x: -1.2, z: -4.45 },
    deskRotationY: 0.0,
    chairPos: { x: -1.2, z: -3.57 },
    standPos: { x: -1.2, z: -2.3 },
    meetingPos: { x: -2.8, z: 2.0 },
    cameraPos: { x: -0.4, y: 3.3, z: -0.2 },
    cameraTarget: { x: -1.2, y: 1.1, z: -4.15 },
    accentHex: 0x4f46e5,
    shirtHex: 0x1e3a8a,
    hairHex: 0x18181b,
    skinHex: 0xf4cfb0,
    hasGlasses: true,
    isFemale: true,
  },
  'kiem-chung': {
    roleKey: 'kiem-chung',
    department: 'qa',
    deskPos: { x: 1.2, z: -4.45 },
    deskRotationY: 0.0,
    chairPos: { x: 1.2, z: -3.57 },
    standPos: { x: 1.2, z: -2.3 },
    meetingPos: { x: -1.75, z: 2.05 },
    cameraPos: { x: 0.4, y: 3.3, z: -0.2 },
    cameraTarget: { x: 1.2, y: 1.1, z: -4.15 },
    accentHex: 0x0f766e,
    shirtHex: 0x334155,
    hairHex: 0x171717,
    skinHex: 0xf2cab0,
    isFemale: true,
  },

  // ── 3. XƯỞNG SẢN XUẤT 3 LÀN (x: [+2.5, +9.0], z: [-6.0, -0.3]) ──
  'san-xuat': {
    roleKey: 'san-xuat',
    department: 'production',
    deskPos: { x: 4.35, z: -4.55 },
    deskRotationY: 0.0,
    chairPos: { x: 4.35, z: -3.67 },
    standPos: { x: 4.35, z: -2.6 },
    meetingPos: { x: -0.85, z: 2.7 },
    cameraPos: { x: 3.2, y: 3.4, z: -0.4 },
    cameraTarget: { x: 4.35, y: 1.1, z: -4.2 },
    accentHex: 0x15803d,
    shirtHex: 0x475569,
    hairHex: 0x1c1917,
    skinHex: 0xe9bc97,
    hasHeadphones: true,
    isFemale: false,
  },
  'san-xuat-2': {
    roleKey: 'san-xuat-2',
    department: 'production',
    deskPos: { x: 7.25, z: -4.55 },
    deskRotationY: 0.0,
    chairPos: { x: 7.25, z: -3.67 },
    standPos: { x: 5.85, z: -3.2 },
    meetingPos: { x: -0.75, z: 3.65 },
    cameraPos: { x: 5.5, y: 3.4, z: -0.4 },
    cameraTarget: { x: 7.25, y: 1.1, z: -4.2 },
    accentHex: 0x16a34a,
    shirtHex: 0x166534,
    hairHex: 0x1c1917,
    skinHex: 0xf0c7a5,
    hasHeadphones: true,
    isFemale: true,
  },
  'san-xuat-3': {
    roleKey: 'san-xuat-3',
    department: 'production',
    deskPos: { x: 7.25, z: -1.9 },
    deskRotationY: 0.0,
    chairPos: { x: 7.25, z: -1.02 },
    standPos: { x: 5.45, z: -1.55 },
    meetingPos: { x: -1.6, z: 4.6 },
    cameraPos: { x: 4.8, y: 3.3, z: 1.8 },
    cameraTarget: { x: 7.25, y: 1.1, z: -1.6 },
    accentHex: 0x65a30d,
    shirtHex: 0x3f6212,
    hairHex: 0x18181b,
    skinHex: 0xe9bc97,
    hasHeadphones: true,
    isFemale: false,
  },

  // ── 4. PHÒNG PHÁN XỬ & ĐIỀU HÀNH (x: [+3.2, +9.0], z: [+1.4, +5.6]) ──
  'phan-xu': {
    roleKey: 'phan-xu',
    department: 'executive',
    deskPos: { x: 6.2, z: 3.1 },
    deskRotationY: -0.25,
    chairPos: { x: 5.98, z: 3.95 },
    standPos: { x: 4.65, z: 3.0 },
    meetingPos: { x: -2.6, z: 4.75 },
    cameraPos: { x: 3.2, y: 3.4, z: 6.6 },
    cameraTarget: { x: 6.1, y: 1.1, z: 3.2 },
    accentHex: 0xb45309,
    shirtHex: 0x44403c,
    hairHex: 0x1f2937,
    skinHex: 0xf0ceb5,
    isFemale: true,
  },
};

/**
 * Pipeline flow path along the central circulation corridor connecting:
 * Writing Room doorway -> QA Room doorway -> Production Studio doorway -> Executive Suite doorway
 */
export const PIPELINE_FLOW_POINTS: readonly Vec2XZ[] = [
  { x: -4.1, z: -0.45 },
  { x: -4.1, z: 0.55 },
  { x: 0.0, z: 0.55 },
  { x: 0.0, z: -0.45 },
  { x: 0.0, z: 0.55 },
  { x: 4.15, z: 0.55 },
  { x: 4.15, z: -0.45 },
  { x: 4.15, z: 0.55 },
  { x: 4.45, z: 0.55 },
  { x: 4.45, z: 1.55 },
];

/** Corridor & lounge waypoints clear of partition walls and desks. */
export const ROAM_WAYPOINTS: Vec2XZ[] = [
  { x: -4.1, z: 0.55 },
  { x: -1.8, z: 0.55 },
  { x: 0.0, z: 0.55 },
  { x: 2.1, z: 0.55 },
  { x: 4.15, z: 0.55 },
  { x: -0.4, z: 2.4 },
  { x: -5.0, z: 2.8 },
  { x: -2.4, z: 1.7 },
];

export function clampWalkablePoint(point: Vec2XZ): Vec2XZ {
  return {
    x: Math.max(-8.4, Math.min(8.4, point.x)),
    z: Math.max(-5.2, Math.min(5.2, point.z)),
  };
}

export function getDepartmentForRole(roleKey: RoleKey): DepartmentKey {
  return WORKSTATION_LAYOUTS[roleKey].department;
}

export function createInitialAgentStates(
  jobs: readonly Job[]
): Record<RoleKey, AgentMotionState> {
  const keys: RoleKey[] = [
    'bien-kich',
    'bien-kich-2',
    'kiem-duyet',
    'san-xuat',
    'san-xuat-2',
    'san-xuat-3',
    'kiem-chung',
    'phan-xu',
    'bien-tap',
  ];

  const states = {} as Record<RoleKey, AgentMotionState>;

  keys.forEach((roleKey, idx) => {
    const layout = WORKSTATION_LAYOUTS[roleKey];
    const running = getDeskCurrentJob(jobs, roleKey);
    const waiting = getDeskWaitingJob(jobs, roleKey);

    const startAtChair = Boolean(running) || !waiting;
    const startPos = startAtChair ? layout.chairPos : layout.standPos;

    states[roleKey] = {
      roleKey,
      x: startPos.x,
      z: startPos.z,
      rotationY: startAtChair
        ? layout.deskRotationY + Math.PI
        : Math.PI * 0.12,
      targetX: startPos.x,
      targetZ: startPos.z,
      isMoving: false,
      sitBlend: startAtChair ? 1 : 0,
      walkPhase: idx * 1.3,
      idleTimer: 3.0 + idx * 1.5,
      customTarget: null,
    };
  });

  return states;
}

export function resolveAgentGoal(
  roleKey: RoleKey,
  mode: OfficeMovementMode,
  jobs: readonly Job[],
  customTarget: Vec2XZ | null,
  waypointIndex: number
): { target: Vec2XZ; shouldSit: boolean; faceAngle: number } {
  const layout = WORKSTATION_LAYOUTS[roleKey];

  if (customTarget) {
    return {
      target: clampWalkablePoint(customTarget),
      shouldSit: false,
      faceAngle: 0,
    };
  }

  if (mode === 'meeting') {
    const angleToTable = Math.atan2(
      BRIEFING_TABLE_CENTER.x - layout.meetingPos.x,
      BRIEFING_TABLE_CENTER.z - layout.meetingPos.z
    );
    return {
      target: layout.meetingPos,
      shouldSit: false,
      faceAngle: angleToTable,
    };
  }

  if (mode === 'desks') {
    return {
      target: layout.chairPos,
      shouldSit: true,
      faceAngle: layout.deskRotationY + Math.PI,
    };
  }

  // 'auto' mode: agents with running jobs work seated at their desk;
  // waiting agents stand near their desk; idle agents mostly stay inside their department
  // or stroll briefly into the central corridor.
  const hasRunning = Boolean(getDeskCurrentJob(jobs, roleKey));
  if (hasRunning) {
    return {
      target: layout.chairPos,
      shouldSit: true,
      faceAngle: layout.deskRotationY + Math.PI,
    };
  }

  const hasWaiting = Boolean(getDeskWaitingJob(jobs, roleKey));
  if (hasWaiting) {
    return {
      target: layout.standPos,
      shouldSit: false,
      faceAngle: 0,
    };
  }

  if (waypointIndex < 0) {
    return {
      target: layout.chairPos,
      shouldSit: true,
      faceAngle: layout.deskRotationY + Math.PI,
    };
  }

  const wp = ROAM_WAYPOINTS[waypointIndex % ROAM_WAYPOINTS.length] ??
    ROAM_WAYPOINTS[0] ?? { x: 0, z: 0.55 };
  return {
    target: wp,
    shouldSit: false,
    faceAngle: Math.atan2(
      BRIEFING_TABLE_CENTER.x - wp.x,
      BRIEFING_TABLE_CENTER.z - wp.z
    ),
  };
}

function normalizeAngleDelta(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function stepAgentMotion(
  state: AgentMotionState,
  goal: { target: Vec2XZ; shouldSit: boolean; faceAngle: number },
  dt: number,
  speed = 1.85
): AgentMotionState {
  const safeDt = Math.min(Math.max(dt, 0), 0.2);
  const dx = goal.target.x - state.x;
  const dz = goal.target.z - state.z;
  const dist = Math.hypot(dx, dz);

  let nextX = state.x;
  let nextZ = state.z;
  let nextRotY = state.rotationY;
  let isMoving = false;
  let nextWalkPhase = state.walkPhase;
  let nextSitBlend = state.sitBlend;

  if (dist > 0.08) {
    isMoving = true;
    nextSitBlend = Math.max(0, state.sitBlend - safeDt * 4.5);

    const step = Math.min(dist, speed * safeDt);
    nextX = state.x + (dx / dist) * step;
    nextZ = state.z + (dz / dist) * step;

    const desiredHeading = Math.atan2(dx, dz);
    const angleDiff = normalizeAngleDelta(desiredHeading - state.rotationY);
    nextRotY = state.rotationY + angleDiff * Math.min(1, safeDt * 8.5);
    nextWalkPhase = state.walkPhase + safeDt * 7.2;
  } else {
    nextX = goal.target.x;
    nextZ = goal.target.z;
    isMoving = false;

    const desiredFace = goal.faceAngle;
    const angleDiff = normalizeAngleDelta(desiredFace - state.rotationY);
    nextRotY = state.rotationY + angleDiff * Math.min(1, safeDt * 6.5);

    const sitTarget = goal.shouldSit ? 1 : 0;
    nextSitBlend =
      state.sitBlend + (sitTarget - state.sitBlend) * Math.min(1, safeDt * 5.0);
  }

  return {
    ...state,
    x: nextX,
    z: nextZ,
    rotationY: nextRotY,
    targetX: goal.target.x,
    targetZ: goal.target.z,
    isMoving,
    sitBlend: nextSitBlend,
    walkPhase: nextWalkPhase,
  };
}
