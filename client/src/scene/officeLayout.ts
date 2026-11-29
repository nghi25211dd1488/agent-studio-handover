import type { Job, RoleKey } from '../types/studio';
import { getDeskCurrentJob, getDeskWaitingJob } from '../utils/studioLogic';

export interface Vec2XZ {
  x: number;
  z: number;
}

export interface WorkstationLayout {
  roleKey: RoleKey;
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

export const ROOM_BOUNDS = {
  minX: -6.4,
  maxX: 6.4,
  minZ: -4.2,
  maxZ: 4.0,
};

export const OVERVIEW_CAMERA = {
  pos: { x: 0.4, y: 8.8, z: 10.6 },
  target: { x: 0, y: 0.9, z: -0.4 },
};

export const WORKSTATION_LAYOUTS: Record<RoleKey, WorkstationLayout> = {
  'bien-kich': {
    roleKey: 'bien-kich',
    deskPos: { x: -4.75, z: -1.35 },
    deskRotationY: 0.34,
    chairPos: { x: -4.45, z: -0.52 },
    standPos: { x: -3.55, z: -0.1 },
    meetingPos: { x: -1.45, z: 1.05 },
    cameraPos: { x: -2.2, y: 3.0, z: 2.5 },
    cameraTarget: { x: -4.6, y: 1.1, z: -1.1 },
    accentHex: 0x1e3a5f,
    shirtHex: 0x334155,
    hairHex: 0x1c1917,
    skinHex: 0xf0c7a5,
    hasGlasses: true,
    isFemale: false,
  },
  'kiem-duyet': {
    roleKey: 'kiem-duyet',
    deskPos: { x: -1.9, z: -3.3 },
    deskRotationY: 0.0,
    chairPos: { x: -1.9, z: -2.4 },
    standPos: { x: -1.9, z: -1.35 },
    meetingPos: { x: -0.7, z: 0.35 },
    cameraPos: { x: -0.8, y: 3.0, z: 1.1 },
    cameraTarget: { x: -1.9, y: 1.1, z: -3.0 },
    accentHex: 0x1d4ed8,
    shirtHex: 0x1e3a8a,
    hairHex: 0x18181b,
    skinHex: 0xf4cfb0,
    hasGlasses: true,
    isFemale: true,
  },
  'kiem-chung': {
    roleKey: 'kiem-chung',
    deskPos: { x: 1.95, z: -3.3 },
    deskRotationY: 0.0,
    chairPos: { x: 1.95, z: -2.4 },
    standPos: { x: 1.95, z: -1.35 },
    meetingPos: { x: 0.75, z: 0.35 },
    cameraPos: { x: 0.9, y: 3.0, z: 1.1 },
    cameraTarget: { x: 1.95, y: 1.1, z: -3.0 },
    accentHex: 0x0f766e,
    shirtHex: 0x334155,
    hairHex: 0x171717,
    skinHex: 0xf2cab0,
    isFemale: true,
  },
  'san-xuat': {
    roleKey: 'san-xuat',
    deskPos: { x: 4.75, z: -1.35 },
    deskRotationY: -0.34,
    chairPos: { x: 4.45, z: -0.52 },
    standPos: { x: 3.35, z: -0.1 },
    meetingPos: { x: 1.5, z: 1.15 },
    cameraPos: { x: 2.35, y: 3.0, z: 2.5 },
    cameraTarget: { x: 4.6, y: 1.1, z: -1.1 },
    accentHex: 0x15803d,
    shirtHex: 0x475569,
    hairHex: 0x1c1917,
    skinHex: 0xe9bc97,
    hasHeadphones: true,
    isFemale: false,
  },
  'phan-xu': {
    roleKey: 'phan-xu',
    deskPos: { x: 4.55, z: 2.35 },
    deskRotationY: -0.45,
    chairPos: { x: 4.1, z: 3.15 },
    standPos: { x: 3.35, z: 2.5 },
    meetingPos: { x: 2.35, z: 1.55 },
    cameraPos: { x: 1.8, y: 2.9, z: 5.5 },
    cameraTarget: { x: 4.4, y: 1.1, z: 2.5 },
    accentHex: 0x92400e,
    shirtHex: 0x44403c,
    hairHex: 0x1f2937,
    skinHex: 0xf0ceb5,
    isFemale: true,
  },
  // Parallel expansion (9 desks): the back row gains three desks in the
  // gaps between the existing back pair — Biên kịch 2 center-back and
  // the two extra production lanes flanking it. Spacing stays ~2 units
  // between neighbouring desks, so nothing overlaps.
  'bien-kich-2': {
    roleKey: 'bien-kich-2',
    deskPos: { x: 0.02, z: -3.35 },
    deskRotationY: 0.0,
    chairPos: { x: 0.02, z: -2.45 },
    standPos: { x: 0.02, z: -1.4 },
    meetingPos: { x: -0.25, z: 2.05 },
    cameraPos: { x: 0.5, y: 3.0, z: 1.2 },
    cameraTarget: { x: 0.02, y: 1.1, z: -3.1 },
    accentHex: 0x155e75,
    shirtHex: 0x1e40af,
    hairHex: 0x292524,
    skinHex: 0xf4cfb0,
    hasGlasses: true,
    isFemale: true,
  },
  'san-xuat-2': {
    roleKey: 'san-xuat-2',
    deskPos: { x: 3.95, z: -3.35 },
    deskRotationY: 0.0,
    chairPos: { x: 3.95, z: -2.45 },
    standPos: { x: 3.6, z: -1.4 },
    meetingPos: { x: 2.95, z: 0.95 },
    cameraPos: { x: 2.6, y: 3.0, z: 1.1 },
    cameraTarget: { x: 3.95, y: 1.1, z: -3.1 },
    accentHex: 0x16a34a,
    shirtHex: 0x166534,
    hairHex: 0x1c1917,
    skinHex: 0xf0c7a5,
    hasHeadphones: true,
    isFemale: true,
  },
  'san-xuat-3': {
    roleKey: 'san-xuat-3',
    deskPos: { x: -3.95, z: -3.35 },
    deskRotationY: 0.0,
    chairPos: { x: -3.95, z: -2.45 },
    standPos: { x: -3.6, z: -1.4 },
    meetingPos: { x: -2.95, z: 0.95 },
    cameraPos: { x: -2.6, y: 3.0, z: 1.1 },
    cameraTarget: { x: -3.95, y: 1.1, z: -3.1 },
    accentHex: 0x65a30d,
    shirtHex: 0x3f6212,
    hairHex: 0x18181b,
    skinHex: 0xe9bc97,
    hasHeadphones: true,
    isFemale: false,
  },
  // Biên tập (GPT-6 Luna): sixth desk in the 3D scene, front-left corner
  // mirroring the Người Phán Xử desk on the right. The seat runs parallel
  // to Sản xuất after Kiểm duyệt approves a script.
  'bien-tap': {
    roleKey: 'bien-tap',
    deskPos: { x: -4.55, z: 2.35 },
    deskRotationY: 0.45,
    chairPos: { x: -4.1, z: 3.15 },
    standPos: { x: -3.35, z: 2.5 },
    meetingPos: { x: -2.35, z: 1.55 },
    cameraPos: { x: -1.8, y: 2.9, z: 5.5 },
    cameraTarget: { x: -4.4, y: 1.1, z: 2.5 },
    accentHex: 0x0e7490,
    shirtHex: 0x78716c,
    hairHex: 0x292524,
    skinHex: 0xf0ceb5,
    hasHeadphones: true,
    isFemale: true,
  },
};

export const ROAM_WAYPOINTS: Vec2XZ[] = [
  { x: -2.2, z: 1.5 },
  { x: -1.4, z: 2.85 },
  { x: 0.0, z: 2.95 },
  { x: 1.55, z: 2.65 },
  { x: 2.1, z: 0.2 },
  { x: -2.6, z: 0.1 },
  { x: 0.1, z: -0.6 },
];

export function clampWalkablePoint(point: Vec2XZ): Vec2XZ {
  return {
    x: Math.max(-5.6, Math.min(5.6, point.x)),
    z: Math.max(-3.6, Math.min(3.5, point.z)),
  };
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

    // Running agents sit actively at their desk; ready agents start
    // near their desk or at chair ready to roam. No seat starts locked
    // any more — the fifth seat is the active Người Phán Xử desk.
    const startAtChair = Boolean(running) || (!waiting && idx % 2 === 0);
    const startPos = startAtChair ? layout.chairPos : layout.standPos;

    states[roleKey] = {
      roleKey,
      x: startPos.x,
      z: startPos.z,
      rotationY: startAtChair
        ? layout.deskRotationY + Math.PI
        : Math.PI * 0.15,
      targetX: startPos.x,
      targetZ: startPos.z,
      isMoving: false,
      sitBlend: startAtChair ? 1 : 0,
      walkPhase: idx * 1.3,
      idleTimer: 2.5 + idx * 1.4,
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
    // Face center of collaboration table (0, 1.4)
    const angleToTable = Math.atan2(
      0 - layout.meetingPos.x,
      1.4 - layout.meetingPos.z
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
  // waiting_user agents stand near desk; idle agents alternate between desk and roaming waypoints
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

  // Alternate between chair and scenic office waypoint
  if (waypointIndex < 0) {
    return {
      target: layout.chairPos,
      shouldSit: true,
      faceAngle: layout.deskRotationY + Math.PI,
    };
  }

  const wp = ROAM_WAYPOINTS[waypointIndex % ROAM_WAYPOINTS.length] ??
    ROAM_WAYPOINTS[0] ?? { x: 0, z: 1.4 };
  return {
    target: wp,
    shouldSit: false,
    faceAngle: Math.atan2(0 - wp.x, 1.4 - wp.z),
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
  speed = 1.65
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
    // Stand up first before walking smoothly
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
