import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Lock } from 'lucide-react';
import { SEATS } from '../data/studioData';
import type {
  AgentPresence,
  AgentQuestion,
  Job,
  RoleKey,
} from '../types/studio';
import { getDeskCurrentJob, getDeskWaitingJob } from '../utils/studioLogic';
import {
  clampWalkablePoint,
  createInitialAgentStates,
  DEPARTMENT_ORDER,
  DEPARTMENTS,
  OVERVIEW_CAMERA,
  PIPELINE_FLOW_POINTS,
  resolveAgentGoal,
  ROAM_WAYPOINTS,
  stepAgentMotion,
  WORKSTATION_LAYOUTS,
  type AgentMotionState,
  type DepartmentKey,
  type OfficeMovementMode,
} from './officeLayout';
import {
  buildCharacterRig,
  buildOfficeShell,
  buildWorkstation,
  createContactShadowTexture,
  createDepartmentPlaqueTexture,
  createDoorJambPlateTexture,
  createDoorOverheadSignTexture,
  createFloorWoodTexture,
  createWallSignTexture,
  type AgentRig,
  type DeskRig,
} from './officeModels';

interface OfficeScene3DProps {
  jobs: Job[];
  presences: AgentPresence[];
  questions: AgentQuestion[];
  isDark: boolean;
  selectedRole: RoleKey | null;
  selectedDepartment?: DepartmentKey | null;
  movementMode: OfficeMovementMode;
  onSelectRole: (roleKey: RoleKey | null) => void;
  onSelectDepartment?: (deptKey: DepartmentKey | null) => void;
  onHintChange?: (hint: string) => void;
}

const _projVec = new THREE.Vector3();
const _rayMouse = new THREE.Vector2();
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _panDelta = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function sampleFlowTrack(t: number, out: { x: number; z: number }): void {
  const segCount = PIPELINE_FLOW_POINTS.length - 1;
  if (segCount <= 0) {
    out.x = 0;
    out.z = 0.55;
    return;
  }
  const wrapped = ((t % 1) + 1) % 1;
  const scaled = wrapped * segCount;
  const idx = Math.min(segCount - 1, Math.floor(scaled));
  const localT = scaled - idx;
  const p0 = PIPELINE_FLOW_POINTS[idx]!;
  const p1 = PIPELINE_FLOW_POINTS[idx + 1]!;
  out.x = p0.x + (p1.x - p0.x) * localT;
  out.z = p0.z + (p1.z - p0.z) * localT;
}

const _flowSample = { x: 0, z: 0.55 };

export function OfficeScene3D({
  jobs,
  presences,
  questions,
  isDark,
  selectedRole,
  selectedDepartment = null,
  movementMode,
  onSelectRole,
  onSelectDepartment,
  onHintChange,
}: OfficeScene3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelRefs = useRef<Record<RoleKey, HTMLButtonElement | null>>({
    'bien-kich': null,
    'bien-kich-2': null,
    'kiem-duyet': null,
    'san-xuat': null,
    'san-xuat-2': null,
    'san-xuat-3': null,
    'kiem-chung': null,
    'phan-xu': null,
    'bien-tap': null,
  });

  const [webglError, setWebglError] = useState(false);
  const [labelModeOverride, setLabelModeOverride] = useState<
    'compact' | 'expanded'
  >('compact');

  const isCompactLabels = labelModeOverride === 'compact';

  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;

  const presencesRef = useRef(presences);
  presencesRef.current = presences;

  const isDarkRef = useRef(isDark);
  isDarkRef.current = isDark;

  const selectedRoleRef = useRef<RoleKey | null>(selectedRole);
  selectedRoleRef.current = selectedRole;

  const selectedDepartmentRef = useRef<DepartmentKey | null>(
    selectedDepartment
  );
  selectedDepartmentRef.current = selectedDepartment;

  const movementModeRef = useRef<OfficeMovementMode>(movementMode);
  movementModeRef.current = movementMode;

  const onSelectRoleRef = useRef(onSelectRole);
  onSelectRoleRef.current = onSelectRole;

  const onSelectDepartmentRef = useRef(onSelectDepartment);
  onSelectDepartmentRef.current = onSelectDepartment;

  const onHintChangeRef = useRef(onHintChange);
  onHintChangeRef.current = onHintChange;

  const cameraGlideRef = useRef<
    ((roleKey: RoleKey | null, deptKey: DepartmentKey | null) => void) | null
  >(null);
  const themeSyncRef = useRef<((dark: boolean) => void) | null>(null);
  const clearCustomTargetsRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    cameraGlideRef.current?.(selectedRole, selectedDepartment);
  }, [selectedRole, selectedDepartment]);

  useEffect(() => {
    themeSyncRef.current?.(isDark);
  }, [isDark]);

  useEffect(() => {
    clearCustomTargetsRef.current?.();
  }, [movementMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const initialWidth = Math.max(container.clientWidth, 320);
    const initialHeight = Math.max(container.clientHeight, 360);
    renderer.setSize(initialWidth, initialHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const lightBg = 0xeff3f8;
    const darkBg = 0x0b1220;
    const bgHex = isDarkRef.current ? darkBg : lightBg;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.Fog(bgHex, 20, 44);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    const computeFov = (w: number, h: number) => {
      const aspect = w / Math.max(h, 1);
      return aspect < 1.15 ? 52 : 40;
    };
    const camera = new THREE.PerspectiveCamera(
      computeFov(initialWidth, initialHeight),
      initialWidth / initialHeight,
      0.2,
      72
    );
    camera.position.set(
      OVERVIEW_CAMERA.pos.x,
      OVERVIEW_CAMERA.pos.y,
      OVERVIEW_CAMERA.pos.z
    );

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(
      OVERVIEW_CAMERA.target.x,
      OVERVIEW_CAMERA.target.y,
      OVERVIEW_CAMERA.target.z
    );
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 3.2;
    controls.maxDistance = 24.5;
    controls.minPolarAngle = 0.32;
    controls.maxPolarAngle = Math.PI / 2.22;
    controls.update();

    const hemiLight = new THREE.HemisphereLight(
      isDarkRef.current ? 0x93c5fd : 0xe0f2fe,
      isDarkRef.current ? 0x1e293b : 0x8f7e6a,
      isDarkRef.current ? 0.68 : 0.64
    );
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(
      0xfff4e0,
      isDarkRef.current ? 1.15 : 1.08
    );
    keyLight.position.set(-9.5, 13.5, 9.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xc7d2fe, 0.44);
    rimLight.position.set(9.5, 6.5, -7.5);
    scene.add(rimLight);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const shadowTex = createContactShadowTexture();

    const shell = buildOfficeShell(
      isDarkRef.current,
      shadowTex,
      maxAnisotropy,
      isSoftwareGl
    );
    scene.add(shell.group);

    const destRingMat = new THREE.MeshBasicMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const destRing = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.32, 24),
      destRingMat
    );
    destRing.rotation.x = -Math.PI / 2;
    destRing.position.y = 0.036;
    scene.add(destRing);
    let destRingFade = 0;

    const roleKeys: RoleKey[] = [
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
    const deskRigs = {} as Record<RoleKey, DeskRig>;
    const agentRigs = {} as Record<RoleKey, AgentRig>;
    const clickableProxies: THREE.Object3D[] = [...shell.doorSignProxies];

    for (const key of roleKeys) {
      const layout = WORKSTATION_LAYOUTS[key];
      const desk = buildWorkstation(
        layout,
        shadowTex,
        maxAnisotropy,
        isSoftwareGl
      );
      scene.add(desk.group);
      deskRigs[key] = desk;
      clickableProxies.push(desk.hitBox);

      const rig = buildCharacterRig(layout, shadowTex, isSoftwareGl);
      scene.add(rig.root);
      agentRigs[key] = rig;
      clickableProxies.push(rig.hitBox);
    }

    let agentStates: Record<RoleKey, AgentMotionState> =
      createInitialAgentStates(jobsRef.current);
    const waypointIndexes: Record<RoleKey, number> = {
      'bien-kich': -1,
      'bien-kich-2': -1,
      'kiem-duyet': 2,
      'san-xuat': 4,
      'san-xuat-2': -1,
      'san-xuat-3': 3,
      'kiem-chung': 5,
      'phan-xu': -1,
      'bien-tap': 0,
    };

    for (const key of roleKeys) {
      const st = agentStates[key];
      agentRigs[key].root.position.set(st.x, 0, st.z);
      agentRigs[key].root.rotation.y = st.rotationY;
    }

    let cameraGliding = false;
    _camGoalPos.copy(camera.position);
    _camGoalTarget.copy(controls.target);

    cameraGlideRef.current = (
      roleKey: RoleKey | null,
      deptKey: DepartmentKey | null
    ) => {
      if (roleKey) {
        const layout = WORKSTATION_LAYOUTS[roleKey];
        _camGoalPos.set(
          layout.cameraPos.x,
          layout.cameraPos.y,
          layout.cameraPos.z
        );
        _camGoalTarget.set(
          layout.cameraTarget.x,
          layout.cameraTarget.y,
          layout.cameraTarget.z
        );
      } else if (deptKey) {
        const deptCam = DEPARTMENTS[deptKey].camera;
        _camGoalPos.set(deptCam.pos.x, deptCam.pos.y, deptCam.pos.z);
        _camGoalTarget.set(
          deptCam.target.x,
          deptCam.target.y,
          deptCam.target.z
        );
      } else {
        _camGoalPos.set(
          OVERVIEW_CAMERA.pos.x,
          OVERVIEW_CAMERA.pos.y,
          OVERVIEW_CAMERA.pos.z
        );
        _camGoalTarget.set(
          OVERVIEW_CAMERA.target.x,
          OVERVIEW_CAMERA.target.y,
          OVERVIEW_CAMERA.target.z
        );
      }
      cameraGliding = true;
    };

    clearCustomTargetsRef.current = () => {
      for (const key of roleKeys) {
        agentStates[key] = { ...agentStates[key], customTarget: null };
      }
    };

    const zoneTintsLight: Record<DepartmentKey, number> = {
      writing: 0xe6f1fa,
      qa: 0xebeefe,
      production: 0xe4f6ee,
      executive: 0xfbf1de,
    };
    const zoneTintsDark: Record<DepartmentKey, number> = {
      writing: 0x16273c,
      qa: 0x1f2242,
      production: 0x132e28,
      executive: 0x302418,
    };

    themeSyncRef.current = (dark: boolean) => {
      const nextBg = dark ? darkBg : lightBg;
      scene.background = new THREE.Color(nextBg);
      scene.fog = new THREE.Fog(nextBg, 20, 44);
      hemiLight.color.setHex(dark ? 0x93c5fd : 0xe0f2fe);
      hemiLight.groundColor.setHex(dark ? 0x1e293b : 0x8f7e6a);
      hemiLight.intensity = dark ? 0.68 : 0.64;
      keyLight.intensity = dark ? 1.15 : 1.08;
      shell.wallMat.color.setHex(dark ? 0x161f30 : 0xe2e8f0);
      shell.glassMat.color.setHex(dark ? 0x7dd3fc : 0xcbe7fb);
      shell.glassMat.opacity = dark ? 0.2 : 0.24;

      for (const deptKey of DEPARTMENT_ORDER) {
        shell.zoneFloorMats[deptKey].color.setHex(
          dark ? zoneTintsDark[deptKey] : zoneTintsLight[deptKey]
        );
        const oldPlaque = shell.plaqueMats[deptKey].map;
        shell.plaqueMats[deptKey].map = createDepartmentPlaqueTexture(
          DEPARTMENTS[deptKey],
          dark,
          maxAnisotropy
        );
        shell.plaqueMats[deptKey].needsUpdate = true;
        oldPlaque?.dispose();

        const oldDoorSign = shell.doorSignMats[deptKey].map;
        const nextDoorSign = createDoorOverheadSignTexture(
          DEPARTMENTS[deptKey],
          dark,
          maxAnisotropy
        );
        shell.doorSignMats[deptKey].map = nextDoorSign;
        shell.doorSignMats[deptKey].emissiveMap = nextDoorSign;
        shell.doorSignMats[deptKey].needsUpdate = true;
        oldDoorSign?.dispose();

        const oldJamb = shell.doorJambMats[deptKey].map;
        const nextJamb = createDoorJambPlateTexture(
          DEPARTMENTS[deptKey],
          dark,
          maxAnisotropy
        );
        shell.doorJambMats[deptKey].map = nextJamb;
        shell.doorJambMats[deptKey].emissiveMap = nextJamb;
        shell.doorJambMats[deptKey].needsUpdate = true;
        oldJamb?.dispose();
      }

      const oldFloorMap = shell.floorMat.map;
      const oldFloorBump = shell.floorMat.bumpMap;
      const { map, bumpMap } = createFloorWoodTexture(dark, maxAnisotropy);
      shell.floorMat.map = map;
      shell.floorMat.bumpMap = bumpMap;
      shell.floorMat.needsUpdate = true;
      oldFloorMap?.dispose();
      oldFloorBump?.dispose();

      const oldSign = shell.signMat.map;
      shell.signMat.map = createWallSignTexture(dark, maxAnisotropy);
      shell.signMat.needsUpdate = true;
      oldSign?.dispose();
    };

    const handleControlsStart = () => {
      cameraGliding = false;
    };
    controls.addEventListener('start', handleControlsStart);

    const raycaster = new THREE.Raycaster();
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(
        e.clientX - pointerDownPos.x,
        e.clientY - pointerDownPos.y
      );
      if (moved > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      _rayMouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _rayMouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_rayMouse, camera);

      const hits = raycaster.intersectObjects(clickableProxies, false);
      const firstHit = hits[0];
      if (firstHit) {
        const hitRole = firstHit.object.userData.roleKey as RoleKey | undefined;
        if (hitRole) {
          onSelectRoleRef.current(hitRole);
          return;
        }
        const hitDept = firstHit.object.userData.departmentKey as
          | DepartmentKey
          | undefined;
        if (hitDept) {
          onSelectDepartmentRef.current?.(hitDept);
          return;
        }
      }

      const floorHits = raycaster.intersectObject(shell.floorMesh, false);
      const firstFloorHit = floorHits[0];
      if (firstFloorHit) {
        const pt = firstFloorHit.point;
        const activeRole = selectedRoleRef.current ?? 'bien-kich';
        const activePresence = presencesRef.current.find(
          (p) => p.roleKey === activeRole
        );
        if (activePresence?.locked) {
          onHintChangeRef.current?.(
            `Ghế đang khóa${activePresence.lockReason ? ` (${activePresence.lockReason})` : ''}.`
          );
          return;
        }
        const dest = clampWalkablePoint({ x: pt.x, z: pt.z });
        agentStates[activeRole] = {
          ...agentStates[activeRole],
          customTarget: dest,
        };
        destRing.position.set(dest.x, 0.036, dest.z);
        destRingFade = 1;
        const seatName =
          SEATS.find((s) => s.roleKey === activeRole)?.name ?? activeRole;
        onHintChangeRef.current?.(
          `Đang điều hướng ${seatName} di chuyển tới vị trí sàn đã chọn.`
        );
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const keysDown = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (
        [
          'KeyW',
          'KeyA',
          'KeyS',
          'KeyD',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
        ].includes(e.code)
      ) {
        keysDown.add(e.code);
        cameraGliding = false;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysDown.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const onContextRestored = () => {
      setWebglError(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      onContextRestored
    );

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(container.clientWidth, 300);
      const h = Math.max(container.clientHeight, 320);
      camera.fov = computeFov(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    });
    resizeObserver.observe(container);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    let isContainerVisible = true;
    const visibilityObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                isContainerVisible = entry.isIntersecting;
              }
            },
            { threshold: 0.05 }
          )
        : null;
    visibilityObserver?.observe(container);

    const tick = () => {
      if (disposed) return;

      if (!isContainerVisible || document.hidden) {
        lastTime = performance.now();
        frameId = window.setTimeout(tick, 250) as unknown as number;
        return;
      }

      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.12);
      lastTime = now;
      const elapsed = now * 0.001;

      if (keysDown.size > 0) {
        const panSpeed = 5.5 * dt;
        camera.getWorldDirection(_camForward);
        _camForward.y = 0;
        _camForward.normalize();
        _camRight.crossVectors(_camForward, camera.up).normalize();
        _panDelta.set(0, 0, 0);

        if (keysDown.has('KeyW') || keysDown.has('ArrowUp'))
          _panDelta.addScaledVector(_camForward, panSpeed);
        if (keysDown.has('KeyS') || keysDown.has('ArrowDown'))
          _panDelta.addScaledVector(_camForward, -panSpeed);
        if (keysDown.has('KeyD') || keysDown.has('ArrowRight'))
          _panDelta.addScaledVector(_camRight, panSpeed);
        if (keysDown.has('KeyA') || keysDown.has('ArrowLeft'))
          _panDelta.addScaledVector(_camRight, -panSpeed);

        camera.position.add(_panDelta);
        controls.target.add(_panDelta);
        controls.target.x = THREE.MathUtils.clamp(controls.target.x, -8.2, 8.2);
        controls.target.z = THREE.MathUtils.clamp(controls.target.z, -5.2, 5.2);
      }

      if (cameraGliding) {
        const factor = 1 - Math.exp(-5.4 * dt);
        camera.position.lerp(_camGoalPos, factor);
        controls.target.lerp(_camGoalTarget, factor);
        if (
          camera.position.distanceTo(_camGoalPos) < 0.04 &&
          controls.target.distanceTo(_camGoalTarget) < 0.04
        ) {
          camera.position.copy(_camGoalPos);
          controls.target.copy(_camGoalTarget);
          cameraGliding = false;
        }
      }

      controls.update();

      if (destRingFade > 0) {
        destRingFade = Math.max(0, destRingFade - dt * 0.75);
        destRingMat.opacity = destRingFade * 0.7;
        const ringScale = 1 + (1 - destRingFade) * 0.65;
        destRing.scale.set(ringScale, ringScale, 1);
      }

      const currentJobs = jobsRef.current;
      const mode = movementModeRef.current;
      const selected = selectedRoleRef.current;
      const activeDept = selectedDepartmentRef.current;
      const rect = renderer.domElement.getBoundingClientRect();

      // Animate corridor workflow pulse orbs proportionally to active pipeline jobs
      const hasRunningWork = currentJobs.some(
        (j) => j.status === 'running' || j.status === 'waiting_user'
      );
      const pulseSpeed = hasRunningWork ? 0.085 : 0.025;
      for (const pulse of shell.flowPulses) {
        sampleFlowTrack(elapsed * pulseSpeed + pulse.phaseOffset, _flowSample);
        pulse.mesh.position.set(_flowSample.x, 0.085, _flowSample.z);
        pulse.mat.opacity = hasRunningWork ? 0.88 : 0.32;
      }

      const placedLabels: { x: number; y: number; w: number; h: number }[] = [];

      for (const key of roleKeys) {
        let st = agentStates[key];
        const rig = agentRigs[key];
        const desk = deskRigs[key];
        const layout = WORKSTATION_LAYOUTS[key];

        const presence = presencesRef.current.find((p) => p.roleKey === key);
        const presenceJob =
          presence?.seatStatus === 'working' && presence.activeJobId
            ? (currentJobs.find((j) => j.id === presence.activeJobId) ?? null)
            : null;
        const runningJob = presenceJob ?? getDeskCurrentJob(currentJobs, key);
        const waitingJob = getDeskWaitingJob(currentJobs, key);
        const isStandby = Boolean(presence?.locked);
        const isHighlighted =
          selected === key || (!selected && activeDept === layout.department);

        if (isStandby) {
          desk.beaconMat.color.setHex(waitingJob ? 0xd97706 : 0x94a3b8);
          desk.beaconMat.emissive.setHex(waitingJob ? 0x92400e : 0x475569);
          rig.statusHaloMat.color.setHex(
            isHighlighted ? 0x0284c7 : waitingJob ? 0xd97706 : 0x64748b
          );
        } else if (runningJob) {
          desk.beaconMat.color.setHex(0x10b981);
          desk.beaconMat.emissive.setHex(0x059669);
          rig.statusHaloMat.color.setHex(isHighlighted ? 0x0284c7 : 0x10b981);
        } else if (waitingJob) {
          desk.beaconMat.color.setHex(0xf59e0b);
          desk.beaconMat.emissive.setHex(0xb45309);
          rig.statusHaloMat.color.setHex(isHighlighted ? 0x0284c7 : 0xf59e0b);
        } else {
          desk.beaconMat.color.setHex(0x64748b);
          desk.beaconMat.emissive.setHex(0x334155);
          rig.statusHaloMat.color.setHex(isHighlighted ? 0x0284c7 : 0x94a3b8);
        }
        rig.statusHaloMat.opacity = isHighlighted ? 0.85 : 0.36;

        if (
          mode === 'auto' &&
          !isStandby &&
          !runningJob &&
          !waitingJob &&
          !st.customTarget &&
          !st.isMoving
        ) {
          st = { ...st, idleTimer: st.idleTimer - dt };
          if (st.idleTimer <= 0) {
            const currentWp = waypointIndexes[key];
            waypointIndexes[key] =
              currentWp < 0
                ? Math.floor((elapsed + key.length) % ROAM_WAYPOINTS.length)
                : -1;
            st = { ...st, idleTimer: 5.5 + (key.length % 3) * 1.5 };
          }
        }

        const goal = resolveAgentGoal(
          key,
          mode,
          currentJobs,
          st.customTarget,
          waypointIndexes[key]
        );
        st = stepAgentMotion(st, goal, dt);
        agentStates[key] = st;

        const walkBob = st.isMoving
          ? Math.abs(Math.sin(st.walkPhase)) * 0.045
          : 0;
        rig.root.position.set(st.x, 0, st.z);
        rig.root.rotation.y = st.rotationY;

        rig.hips.position.y =
          THREE.MathUtils.lerp(0.74, 0.54, st.sitBlend) + walkBob;

        if (st.isMoving) {
          const swing = Math.sin(st.walkPhase) * 0.52;
          rig.leftLeg.rotation.x = swing;
          rig.rightLeg.rotation.x = -swing;
          rig.leftArm.rotation.x = -swing * 0.72;
          rig.rightArm.rotation.x = swing * 0.72;
          rig.torso.rotation.x = 0.06;
          rig.head.rotation.y = Math.sin(st.walkPhase * 0.5) * 0.08;
        } else if (st.sitBlend > 0.5) {
          rig.leftLeg.rotation.x = -1.25 * st.sitBlend;
          rig.rightLeg.rotation.x = -1.25 * st.sitBlend;
          if (runningJob) {
            rig.leftArm.rotation.x = -0.92 + Math.sin(elapsed * 9.5) * 0.1;
            rig.rightArm.rotation.x = -0.92 + Math.cos(elapsed * 10.2) * 0.1;
            rig.torso.rotation.x = 0.1;
            rig.head.rotation.y = Math.sin(elapsed * 1.4) * 0.12;
          } else {
            rig.leftArm.rotation.x = -0.68;
            rig.rightArm.rotation.x = -0.68;
            rig.torso.rotation.x = 0.03;
            rig.head.rotation.y = Math.sin(elapsed * 0.8 + key.length) * 0.14;
          }
        } else {
          rig.leftLeg.rotation.x = 0;
          rig.rightLeg.rotation.x = 0;
          const gesture = isStandby
            ? 0
            : Math.sin(elapsed * 1.8 + key.length) * 0.08;
          rig.leftArm.rotation.x = gesture;
          rig.rightArm.rotation.x = -gesture;
          rig.torso.rotation.x = 0;
          rig.head.rotation.y = isStandby
            ? 0
            : Math.sin(elapsed * 0.9 + key.length) * 0.16;
        }

        const labelEl = labelRefs.current[key];
        if (labelEl && rect.width > 0 && rect.height > 0) {
          _projVec.set(
            st.x,
            THREE.MathUtils.lerp(1.9, 1.7, st.sitBlend),
            st.z
          );
          _projVec.project(camera);
          const inFrustum =
            _projVec.z < 1 &&
            _projVec.x >= -1.03 &&
            _projVec.x <= 1.03 &&
            _projVec.y >= -1.03 &&
            _projVec.y <= 1.03;
          const hiddenByDeptFocus =
            Boolean(activeDept) &&
            !selected &&
            layout.department !== activeDept;

          const labelW = labelEl.offsetWidth || 84;
          const labelH = labelEl.offsetHeight || 24;
          const labelHalfWidth = Math.min(
            Math.ceil(labelW / 2) + 6,
            rect.width / 2
          );
          const sx = Math.max(
            labelHalfWidth,
            Math.min(
              rect.width - labelHalfWidth,
              ((_projVec.x + 1) * 0.5) * rect.width
            )
          );
          let sy = Math.max(
            labelH + 4,
            Math.min(rect.height - 10, ((-_projVec.y + 1) * 0.5) * rect.height)
          );

          if (inFrustum && !hiddenByDeptFocus) {
            let guard = 0;
            let collides = true;
            while (collides && guard < 8) {
              collides = false;
              for (const placed of placedLabels) {
                const overlapX =
                  Math.abs(sx - placed.x) < (labelW + placed.w) / 2 + 3;
                const overlapY =
                  sy > placed.y - placed.h - 2 && sy - labelH < placed.y + 2;
                if (overlapX && overlapY) {
                  sy = placed.y - placed.h - 4;
                  collides = true;
                }
              }
              guard += 1;
            }
            sy = Math.max(labelH + 4, sy);
            placedLabels.push({ x: sx, y: sy, w: labelW, h: labelH });
            labelEl.style.opacity = '1';
            labelEl.style.pointerEvents = 'auto';
            labelEl.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) translate(-50%, -100%)`;
          } else {
            labelEl.style.opacity = '0';
            labelEl.style.pointerEvents = 'none';
          }
        }
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      visibilityObserver?.disconnect();
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlsStart);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        onContextRestored
      );
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      envTarget.dispose();
      shadowTex.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="flex h-[360px] flex-col items-center justify-center bg-slate-100 p-6 text-center dark:bg-slate-900">
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          Không thể khởi tạo khung hình 3D WebGL trên trình duyệt này
        </p>
        <p className="mt-1 max-w-md text-xs text-slate-600 dark:text-slate-400">
          Toàn bộ thông tin 4 phòng ban và 9 ghế chuyên trách vẫn hiển thị đầy đủ ở danh sách bên cạnh.
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="office-3d-stage"
      data-movement-mode={movementMode}
      data-selected-role={selectedRole ?? 'overview'}
      data-selected-department={selectedDepartment ?? 'all'}
      className="relative h-[340px] w-full overflow-hidden bg-slate-100 sm:h-[430px] lg:h-[520px] dark:bg-slate-950"
    >
      <div
        ref={mountRef}
        className="h-full w-full cursor-grab active:cursor-grabbing"
      />

      {/* Solid-surface HUD Toggle for Compact vs Expanded 3D Nameplates (no backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5">
        <button
          type="button"
          data-testid="btn-toggle-3d-labels"
          onClick={() =>
            setLabelModeOverride((prev) =>
              prev === 'compact' ? 'expanded' : 'compact'
            )
          }
          className="pointer-events-auto inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white/95 px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-2xs transition-colors hover:bg-white dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200"
        >
          <span>{isCompactLabels ? 'Nhãn: Gọn' : 'Nhãn: Chi tiết'}</span>
        </button>
      </div>

      {/* Projected Semantic DOM Nameplates */}
      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
        {SEATS.map((seat) => {
          const presence = presences.find((p) => p.roleKey === seat.roleKey);
          const hasOpenQuestion = questions.some(
            (q) => q.fromRoleKey === seat.roleKey && q.status === 'open'
          );
          const runningJob = getDeskCurrentJob(jobs, seat.roleKey);
          const waitingJob = getDeskWaitingJob(jobs, seat.roleKey);
          const isSelected = selectedRole === seat.roleKey;
          const isLocked = Boolean(presence?.locked ?? seat.standby);

          const bubbleText = isLocked
            ? (presence?.lockReason ?? presence?.bubbleText ?? '')
            : (presence?.bubbleText ?? '');

          const statusText = isLocked
            ? 'Đã khóa'
            : runningJob
              ? 'Đang chạy'
              : waitingJob
                ? 'Chờ duyệt'
                : 'Sẵn sàng';

          const dotColor = isLocked
            ? 'bg-slate-400'
            : runningJob
              ? 'bg-emerald-500'
              : waitingJob
                ? 'bg-amber-500'
                : 'bg-slate-400';

          const showBubble = Boolean(
            bubbleText && (!isCompactLabels || isSelected)
          );

          return (
            <button
              key={seat.roleKey}
              ref={(el) => {
                labelRefs.current[seat.roleKey] = el;
              }}
              type="button"
              onClick={() => onSelectRole(seat.roleKey)}
              aria-label={`Chọn bàn ${seat.name} (${statusText})`}
              data-testid={`scene-nameplate-${seat.roleKey}`}
              style={{ opacity: 0, left: 0, top: 0 }}
              className={`pointer-events-auto absolute flex min-h-0 flex-col items-start justify-center gap-0.5 rounded-md border px-2 py-1 text-left shadow-2xs transition-colors ${
                isSelected
                  ? 'z-30 max-w-[220px] border-[#1E3A5F] bg-[#1E3A5F] text-white shadow-md dark:border-sky-400 dark:bg-sky-600'
                  : isCompactLabels
                    ? 'z-10 max-w-[118px] border-slate-300/90 bg-white/95 text-slate-800 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100'
                    : 'z-10 max-w-[175px] border-slate-300/90 bg-white/95 text-slate-800 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100'
              }`}
            >
              <span className="flex items-center gap-1">
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    isSelected ? 'bg-white' : dotColor
                  }`}
                />
                <span className="text-[10px] font-semibold leading-none whitespace-nowrap">
                  {isCompactLabels && !isSelected
                    ? seat.shortTitle
                    : `${seat.shortTitle} · ${seat.agentName}`}
                </span>
                {hasOpenQuestion && (
                  <span
                    title="Ghế có câu hỏi mở đang chờ chốt"
                    className="ml-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-500 font-mono text-[9px] font-bold text-white"
                  >
                    ?
                  </span>
                )}
                {isLocked && (
                  <Lock
                    className="ml-0.5 h-2.5 w-2.5 shrink-0 opacity-75"
                    aria-hidden="true"
                  />
                )}
              </span>
              {showBubble && (
                <span
                  data-testid={`scene-bubble-${seat.roleKey}`}
                  className={`text-[10px] leading-snug italic ${
                    isSelected
                      ? 'line-clamp-2 text-white/90'
                      : 'line-clamp-1 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  “{bubbleText}”
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
