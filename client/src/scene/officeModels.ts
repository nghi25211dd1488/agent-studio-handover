import * as THREE from 'three';
import type { RoleKey } from '../types/studio';
import {
  BRIEFING_TABLE_CENTER,
  DEPARTMENT_ORDER,
  DEPARTMENTS,
  type DepartmentKey,
  type DepartmentRoomSpec,
  type WorkstationLayout,
} from './officeLayout';

export interface AgentRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  statusHalo: THREE.Mesh;
  statusHaloMat: THREE.MeshBasicMaterial;
  hitBox: THREE.Mesh;
}

export interface DeskRig {
  group: THREE.Group;
  beaconMat: THREE.MeshStandardMaterial;
  screenMat: THREE.MeshStandardMaterial;
  hitBox: THREE.Mesh;
}

export interface FlowPulseRig {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  phaseOffset: number;
}

export interface OfficeShellRig {
  group: THREE.Group;
  floorMat: THREE.MeshStandardMaterial;
  wallMat: THREE.MeshStandardMaterial;
  signMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  zoneFloorMats: Record<DepartmentKey, THREE.MeshStandardMaterial>;
  plaqueMats: Record<DepartmentKey, THREE.MeshStandardMaterial>;
  doorSignMats: Record<DepartmentKey, THREE.MeshStandardMaterial>;
  doorJambMats: Record<DepartmentKey, THREE.MeshStandardMaterial>;
  doorSignProxies: THREE.Object3D[];
  floorMesh: THREE.Mesh;
  flowPulses: FlowPulseRig[];
}

export function createFloorWoodTexture(
  isDark: boolean,
  maxAnisotropy: number
): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = 512;
  colorCanvas.height = 512;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bCtx = bumpCanvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#1a2232' : '#d2c2aa';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);

  const plankHeight = 64;
  const paletteLight = ['#d0bfa5', '#d7c8b1', '#c7b497', '#ddd0bc'];
  const paletteDark = ['#192130', '#1e2839', '#161d2b', '#222d40'];
  const palette = isDark ? paletteDark : paletteLight;

  for (let row = 0; row < 8; row += 1) {
    const y = row * plankHeight;
    const offset = (row % 2) * 160;
    for (let col = -1; col < 3; col += 1) {
      const x = col * 256 + offset;
      ctx.fillStyle =
        palette[(row * 3 + col + 4) % palette.length] ?? palette[0] ?? '#d0bfa5';
      ctx.fillRect(x, y, 254, plankHeight - 2);

      ctx.strokeStyle = isDark
        ? 'rgba(255,255,255,0.022)'
        : 'rgba(110,92,70,0.05)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 5; g += 1) {
        const gy = y + 8 + g * 11;
        ctx.beginPath();
        ctx.moveTo(x + 4, gy);
        ctx.lineTo(x + 250, gy + ((row + g) % 2 === 0 ? 1.5 : -1.5));
        ctx.stroke();
      }

      bCtx.fillStyle = '#525252';
      bCtx.fillRect(x, y + plankHeight - 2, 256, 2);
      bCtx.fillRect(x + 254, y, 2, plankHeight);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 4);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 4);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.55)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.22)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWallSignTexture(
  isDark: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 180;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#0f172a' : '#1e3a5f';
  ctx.fillRect(0, 0, 1024, 180);

  ctx.strokeStyle = isDark ? '#38bdf8' : '#0f2744';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 1012, 168);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 56px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AGENT STUDIO', 512, 72);

  ctx.fillStyle = isDark ? '#bae6fd' : '#cbd5e1';
  ctx.font = '600 24px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText('4 PHÒNG BAN CHUYÊN BIỆT · 9 GHẾ AI TỰ ĐỘNG HÓA', 512, 132);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createDepartmentPlaqueTexture(
  dept: DepartmentRoomSpec,
  isDark: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 148;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#0f172a' : '#ffffff';
  ctx.fillRect(0, 0, 768, 148);

  // Left color bar matching the department identity
  ctx.fillStyle = dept.accentCss;
  ctx.fillRect(0, 0, 22, 148);

  // Clean outer border
  ctx.strokeStyle = isDark ? '#334155' : '#cbd5e1';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 764, 144);

  ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
  ctx.font = '700 36px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(dept.plaqueTitle, 44, 58);

  ctx.fillStyle = dept.accentCss;
  ctx.font = '600 22px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(dept.plaqueSubtitle, 44, 108);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * High-contrast architectural overhead doorway sign placed outside each room's entrance.
 * Features a color-coded room badge (P.01–P.04), bold Vietnamese room title, and lane subtitle.
 */
export function createDoorOverheadSignTexture(
  dept: DepartmentRoomSpec,
  isDark: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 224;
  const ctx = canvas.getContext('2d')!;

  // High-contrast architectural navy lightbox face (prevents directional light washout)
  ctx.fillStyle = isDark ? '#090f1d' : '#0f172a';
  ctx.fillRect(0, 0, 1024, 224);

  // Colored Room Code Badge on the left (e.g. P.01)
  ctx.fillStyle = dept.accentCss;
  ctx.fillRect(0, 0, 226, 224);

  // Crisp top & bottom accent rails across the title half
  ctx.fillStyle = dept.accentCss;
  ctx.fillRect(226, 0, 798, 12);

  // Outer frame border
  ctx.strokeStyle = isDark ? '#475569' : '#334155';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 1018, 218);

  // Room Code Text (P.01 .. P.04)
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 68px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(dept.roomCode, 113, 114);

  // Main Exterior Door Title (pure crisp white on deep navy)
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 60px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(dept.doorTitle, 260, 88);

  // Subtitle (Seats / Lanes / Specs)
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 32px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(dept.doorSubtitle, 260, 158);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Compact architectural exterior door-jamb room plate mounted next to each doorway at eye height.
 */
export function createDoorJambPlateTexture(
  dept: DepartmentRoomSpec,
  isDark: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#090f1d' : '#0f172a';
  ctx.fillRect(0, 0, 512, 320);

  // Top color header bar
  ctx.fillStyle = dept.accentCss;
  ctx.fillRect(0, 0, 512, 96);

  ctx.strokeStyle = isDark ? '#475569' : '#334155';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 312);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 54px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(dept.roomCode, 256, 50);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 42px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(dept.shortName.toUpperCase(), 256, 178);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 26px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(`${dept.members.length} GHẾ CHUYÊN TRÁCH`, 256, 250);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createMonitorScreenTexture(
  roleKey: RoleKey,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 144;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 144);

  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 256, 22);

  if (roleKey === 'bien-kich' || roleKey === 'bien-kich-2') {
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(14, 34, 88, 8);
    ctx.fillStyle = '#cbd5e1';
    for (let i = 0; i < 6; i += 1) {
      ctx.fillRect(14, 52 + i * 13, 195 - (i % 3) * 28, 5);
    }
  } else if (roleKey === 'kiem-duyet') {
    ctx.fillStyle = '#818cf8';
    ctx.fillRect(14, 34, 65, 8);
    for (let i = 0; i < 4; i += 1) {
      const y = 54 + i * 20;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(14, y, 168 - (i % 3) * 24, 5);
      if (i === 2) {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(196, y - 3, 16, 11);
      } else {
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(198, y + 1);
        ctx.lineTo(204, y + 7);
        ctx.lineTo(214, y - 4);
        ctx.stroke();
      }
    }
  } else if (
    roleKey === 'san-xuat' ||
    roleKey === 'san-xuat-2' ||
    roleKey === 'san-xuat-3'
  ) {
    ctx.fillStyle = '#10b981';
    for (let i = 0; i < 28; i += 1) {
      const h = 10 + Math.abs(Math.sin(i * 0.7)) * 42;
      ctx.fillRect(14 + i * 8, 72 - h / 2, 5, h);
    }
    ctx.fillStyle = '#34d399';
    ctx.fillRect(14, 116, 172, 8);
  } else if (roleKey === 'kiem-chung') {
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = '#10b981';
      ctx.fillRect(16, 36 + i * 24, 12, 12);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(36, 39 + i * 24, 155, 6);
    }
  } else if (roleKey === 'bien-tap') {
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(14, 34, 118, 9);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(14, 50, 92, 6);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(14, 66, 208, 5);
    ctx.fillRect(14, 78, 176, 5);
    const chipWidths = [52, 40, 64, 46];
    let chipX = 14;
    for (const w of chipWidths) {
      ctx.fillStyle = '#164e63';
      ctx.fillRect(chipX, 100, w, 14);
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(chipX + 5, 105, w - 14, 4);
      chipX += w + 8;
    }
    ctx.fillStyle = '#22d3ee';
    ctx.font = '600 11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('GÓI PHÁT HÀNH', 14, 134);
  } else {
    ctx.strokeStyle = '#f59e0b';
    ctx.fillStyle = '#fbbf24';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(128, 34);
    ctx.lineTo(128, 96);
    ctx.moveTo(64, 46);
    ctx.lineTo(192, 46);
    ctx.stroke();
    for (const px of [64, 192]) {
      ctx.beginPath();
      ctx.moveTo(px, 46);
      ctx.lineTo(px - 14, 74);
      ctx.moveTo(px, 46);
      ctx.lineTo(px + 14, 74);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, 78, 15, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }
    ctx.fillRect(104, 98, 48, 5);
    ctx.font = '600 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PHÁN XỬ · JEV', 128, 126);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function buildWorkstation(
  layout: WorkstationLayout,
  shadowTex: THREE.CanvasTexture,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): DeskRig {
  const group = new THREE.Group();
  group.position.set(layout.deskPos.x, 0, layout.deskPos.z);
  group.rotation.y = layout.deskRotationY;

  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(1.3, 24),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.024;
  group.add(shadowPlane);

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xd9be9a,
    roughness: 0.6,
    metalness: 0.04,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.34,
    metalness: 0.72,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: layout.accentHex,
    roughness: 0.45,
    metalness: 0.15,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.25,
    metalness: 0.85,
  });

  // 1. Desktop slab
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.07, 0.9), woodMat);
  deskTop.position.set(0, 0.76, 0);
  deskTop.castShadow = !isSoftwareGl;
  deskTop.receiveShadow = !isSoftwareGl;
  group.add(deskTop);

  // 2. Matte steel legs
  const legGeo = new THREE.BoxGeometry(0.06, 0.73, 0.06);
  const legOffsets: [number, number][] = [
    [-0.84, -0.37],
    [0.84, -0.37],
    [-0.84, 0.37],
    [0.84, 0.37],
  ];
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.Mesh(legGeo, frameMat);
    leg.position.set(lx, 0.365, lz);
    leg.castShadow = !isSoftwareGl;
    group.add(leg);
  }
  const crossbar = new THREE.Mesh(
    new THREE.BoxGeometry(1.66, 0.05, 0.04),
    frameMat
  );
  crossbar.position.set(0, 0.56, -0.34);
  group.add(crossbar);

  // 3. Monitor
  const standBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.02, 0.18),
    metalMat
  );
  standBase.position.set(0, 0.805, -0.22);
  group.add(standBase);

  const standNeck = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.24, 0.04),
    metalMat
  );
  standNeck.position.set(0, 0.92, -0.25);
  group.add(standNeck);

  const monitorBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.82, 0.46, 0.035),
    frameMat
  );
  monitorBody.position.set(0, 1.08, -0.23);
  monitorBody.castShadow = !isSoftwareGl;
  group.add(monitorBody);

  const screenTex = createMonitorScreenTexture(layout.roleKey, maxAnisotropy);
  const screenMat = new THREE.MeshStandardMaterial({
    map: screenTex,
    color: 0xffffff,
    emissive: new THREE.Color(0x0d2137),
    emissiveIntensity: 0.65,
    roughness: 0.2,
    metalness: 0.1,
  });
  const screenPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.4),
    screenMat
  );
  screenPlane.position.set(0, 1.08, -0.21);
  group.add(screenPlane);

  // 4. Desk mat & keyboard
  const deskMat = new THREE.Mesh(
    new THREE.BoxGeometry(0.72, 0.01, 0.32),
    accentMat
  );
  deskMat.position.set(0, 0.8, 0.15);
  group.add(deskMat);

  const keyboard = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.02, 0.14),
    frameMat
  );
  keyboard.position.set(-0.06, 0.815, 0.14);
  group.add(keyboard);

  // 5. Status beacon lamp
  const beaconBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.075, 0.05, 16),
    metalMat
  );
  beaconBase.position.set(0.72, 0.82, -0.26);
  group.add(beaconBase);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: new THREE.Color(0x059669),
    emissiveIntensity: 0.7,
    roughness: 0.25,
    metalness: 0.1,
  });
  const beaconBulb = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, 0.14, 16),
    beaconMat
  );
  beaconBulb.position.set(0.72, 0.91, -0.26);
  group.add(beaconBulb);

  // 6. Signature role props
  if (
    layout.roleKey === 'san-xuat' ||
    layout.roleKey === 'san-xuat-2' ||
    layout.roleKey === 'san-xuat-3'
  ) {
    for (const sx of [-0.66, 0.56]) {
      const speaker = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.28, 0.2),
        frameMat
      );
      speaker.position.set(sx, 0.935, -0.24);
      group.add(speaker);
      const cone = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.02, 16),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 })
      );
      cone.rotation.x = Math.PI / 2;
      cone.position.set(sx, 0.92, -0.135);
      group.add(cone);
    }
    const micArm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.42, 8),
      metalMat
    );
    micArm.position.set(-0.42, 1.0, 0.08);
    micArm.rotation.z = -0.35;
    group.add(micArm);
    const micCapsule = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.032, 0.07, 6, 12),
      frameMat
    );
    micCapsule.position.set(-0.32, 1.18, 0.12);
    group.add(micCapsule);
  } else if (
    layout.roleKey === 'bien-kich' ||
    layout.roleKey === 'bien-kich-2'
  ) {
    const paperMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.85,
    });
    const scriptStack = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.06, 0.3),
      paperMat
    );
    scriptStack.position.set(-0.62, 0.825, 0.08);
    scriptStack.rotation.y = 0.12;
    group.add(scriptStack);

    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.04, 0.1, 14),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 })
    );
    mug.position.set(0.58, 0.845, 0.16);
    group.add(mug);
  } else if (layout.roleKey === 'kiem-duyet') {
    const bookColors = [0x1e3a5f, 0x4f46e5, 0x475569];
    bookColors.forEach((col, i) => {
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.24, 0.18),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.72 })
      );
      book.position.set(-0.72 + i * 0.06, 0.915, -0.2);
      group.add(book);
    });
  } else if (layout.roleKey === 'kiem-chung') {
    const sideMonitor = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.44, 0.03),
      frameMat
    );
    sideMonitor.position.set(-0.62, 1.06, -0.18);
    sideMonitor.rotation.y = 0.28;
    group.add(sideMonitor);
  } else if (layout.roleKey === 'phan-xu') {
    const gavelMat = new THREE.MeshStandardMaterial({
      color: 0x78350f,
      roughness: 0.5,
      metalness: 0.08,
    });
    const gavelHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 0.13, 12),
      gavelMat
    );
    gavelHead.rotation.z = Math.PI / 2;
    gavelHead.rotation.y = 0.5;
    gavelHead.position.set(-0.55, 0.87, 0.12);
    group.add(gavelHead);
    const gavelHandle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.17, 10),
      gavelMat
    );
    gavelHandle.rotation.z = Math.PI / 2 - 0.5;
    gavelHandle.position.set(-0.47, 0.83, 0.17);
    group.add(gavelHandle);
    const soundBlock = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.075, 0.025, 16),
      gavelMat
    );
    soundBlock.position.set(-0.55, 0.81, 0.12);
    group.add(soundBlock);
  } else if (layout.roleKey === 'bien-tap') {
    const notebook = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.035, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x0e7490, roughness: 0.55 })
    );
    notebook.position.set(-0.6, 0.815, 0.1);
    notebook.rotation.y = -0.15;
    group.add(notebook);
    const notebookPages = new THREE.Mesh(
      new THREE.BoxGeometry(0.27, 0.012, 0.19),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 })
    );
    notebookPages.position.set(-0.6, 0.838, 0.1);
    notebookPages.rotation.y = -0.15;
    group.add(notebookPages);

    const stickyColors = [0xfde68a, 0xa5f3fc, 0xfbcfe8];
    stickyColors.forEach((col, i) => {
      const sticky = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, 0.006, 0.09),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.9 })
      );
      sticky.position.set(0.42 + i * 0.13, 0.803, 0.22 - i * 0.04);
      sticky.rotation.y = (i - 1) * 0.22;
      group.add(sticky);
    });
  }

  // 7. Swivel office chair at local +0.88 Z
  const chairGroup = new THREE.Group();
  chairGroup.position.set(0, 0, 0.88);
  const chairSeatMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.78,
    metalness: 0.05,
  });
  const wheelBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.3, 0.04, 16),
    metalMat
  );
  wheelBase.position.y = 0.05;
  chairGroup.add(wheelBase);

  const piston = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.42, 10),
    metalMat
  );
  piston.position.y = 0.26;
  chairGroup.add(piston);

  const seatCushion = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.07, 0.48),
    chairSeatMat
  );
  seatCushion.position.y = 0.48;
  chairGroup.add(seatCushion);

  const backrest = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.56, 0.06),
    chairSeatMat
  );
  backrest.position.set(0, 0.78, 0.22);
  chairGroup.add(backrest);

  group.add(chairGroup);

  const hitBox = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 1.8, 1.75),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitBox.position.set(0, 0.9, 0.25);
  hitBox.userData.roleKey = layout.roleKey;
  group.add(hitBox);

  return { group, beaconMat, screenMat, hitBox };
}

export function buildCharacterRig(
  layout: WorkstationLayout,
  shadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean
): AgentRig {
  const root = new THREE.Group();

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 20),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.026;
  root.add(shadow);

  const statusHaloMat = new THREE.MeshBasicMaterial({
    color: layout.accentHex,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const statusHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.36, 0.44, 28),
    statusHaloMat
  );
  statusHalo.rotation.x = -Math.PI / 2;
  statusHalo.position.y = 0.03;
  root.add(statusHalo);

  const skinMat = new THREE.MeshStandardMaterial({
    color: layout.skinHex,
    roughness: 0.58,
    metalness: 0.02,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: layout.shirtHex,
    roughness: 0.74,
    metalness: 0.05,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.82,
    metalness: 0.03,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.45,
    metalness: 0.1,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: layout.hairHex,
    roughness: 0.65,
    metalness: 0.06,
  });

  const hips = new THREE.Group();
  hips.position.y = 0.74;
  root.add(hips);

  const buildLeg = (offsetX: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(offsetX, 0, 0);

    const legMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.085, 0.46, 6, 12),
      pantsMat
    );
    legMesh.position.y = -0.34;
    legMesh.castShadow = !isSoftwareGl;
    legGroup.add(legMesh);

    const shoe = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.09, 0.24),
      shoeMat
    );
    shoe.position.set(0, -0.68, 0.04);
    legGroup.add(shoe);

    return legGroup;
  };

  const leftLeg = buildLeg(-0.11);
  const rightLeg = buildLeg(0.11);
  hips.add(leftLeg, rightLeg);

  const torso = new THREE.Group();
  torso.position.y = 0.04;
  hips.add(torso);

  const bodyMesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.19, 0.34, 8, 16),
    shirtMat
  );
  bodyMesh.position.y = 0.28;
  bodyMesh.scale.set(1.08, 1, 0.78);
  bodyMesh.castShadow = !isSoftwareGl;
  torso.add(bodyMesh);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.07, 14),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 })
  );
  collar.position.y = 0.54;
  torso.add(collar);

  if (layout.hasHeadphones) {
    const hpMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.3,
      metalness: 0.6,
    });
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.145, 0.022, 8, 20, Math.PI * 1.25),
      hpMat
    );
    band.rotation.x = Math.PI / 2;
    band.rotation.z = -Math.PI * 0.12;
    band.position.set(0, 0.51, 0.02);
    torso.add(band);

    for (const side of [-1, 1]) {
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(0.052, 0.052, 0.04, 12),
        hpMat
      );
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.14, 0.49, 0.09);
      torso.add(cup);
    }
  }

  const buildArm = (offsetX: number) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(offsetX, 0.48, 0);

    const sleeve = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.065, 0.32, 6, 10),
      shirtMat
    );
    sleeve.position.y = -0.2;
    sleeve.castShadow = !isSoftwareGl;
    armGroup.add(sleeve);

    const hand = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 10, 10),
      skinMat
    );
    hand.position.y = -0.4;
    armGroup.add(hand);

    return armGroup;
  };

  const leftArm = buildArm(-0.26);
  const rightArm = buildArm(0.26);
  torso.add(leftArm, rightArm);

  const head = new THREE.Group();
  head.position.set(0, 0.66, 0);
  torso.add(head);

  const headSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.21, 18, 16),
    skinMat
  );
  headSphere.position.y = 0.14;
  headSphere.castShadow = !isSoftwareGl;
  head.add(headSphere);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.228, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hairCap.position.set(0, 0.17, -0.025);
  hairCap.rotation.x = -0.22;
  head.add(hairCap);

  const hairTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 14, 12),
    hairMat
  );
  hairTop.scale.set(1.3, 0.65, 1.15);
  hairTop.position.set(0, 0.31, -0.01);
  head.add(hairTop);

  if (layout.isFemale) {
    const backHair = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.195,
        0.215,
        0.25,
        14,
        1,
        false,
        Math.PI * 0.3,
        Math.PI * 1.4
      ),
      hairMat
    );
    backHair.position.set(0, 0.08, -0.025);
    head.add(backHair);
  }

  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.2,
  });
  for (const ex of [-0.072, 0.072]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), eyeMat);
    eye.position.set(ex, 0.15, 0.195);
    head.add(eye);
  }

  if (layout.hasGlasses) {
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.3,
      metalness: 0.7,
    });
    for (const gx of [-0.075, 0.075]) {
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.052, 0.009, 6, 18),
        rimMat
      );
      rim.position.set(gx, 0.15, 0.215);
      head.add(rim);
    }
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.01, 0.01),
      rimMat
    );
    bridge.position.set(0, 0.155, 0.215);
    head.add(bridge);
  }

  const hitBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 1.75, 0.75),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitBox.position.y = 0.88;
  hitBox.userData.roleKey = layout.roleKey;
  root.add(hitBox);

  return {
    root,
    hips,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    statusHalo,
    statusHaloMat,
    hitBox,
  };
}

/**
 * Helper to construct a sleek glass-and-aluminum architectural partition segment.
 */
function addGlassPartitionSegment(
  parent: THREE.Group,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  height: number,
  frameMat: THREE.Material,
  glassMat: THREE.Material,
  accentHex?: number
) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const length = Math.hypot(dx, dz);
  if (length < 0.08) return;

  const segGroup = new THREE.Group();
  segGroup.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2);
  segGroup.rotation.y = -Math.atan2(dz, dx);

  // Bottom aluminum kickplate
  const bottomRail = new THREE.Mesh(
    new THREE.BoxGeometry(length, 0.14, 0.075),
    frameMat
  );
  bottomRail.position.y = 0.07;
  segGroup.add(bottomRail);

  // Top aluminum header beam
  const topRail = new THREE.Mesh(
    new THREE.BoxGeometry(length, 0.08, 0.075),
    frameMat
  );
  topRail.position.y = height - 0.04;
  segGroup.add(topRail);

  // End vertical posts + optional intermediate mullion for wide spans
  const postCount = length > 3.2 ? 3 : 2;
  for (let i = 0; i < postCount; i += 1) {
    const px = -length / 2 + (i / (postCount - 1)) * length;
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.065, height, 0.075),
      frameMat
    );
    post.position.set(px, height / 2, 0);
    segGroup.add(post);
  }

  // Translucent architectural glass pane
  const glassHeight = Math.max(0.2, height - 0.22);
  const glassPane = new THREE.Mesh(
    new THREE.BoxGeometry(length - 0.06, glassHeight, 0.025),
    glassMat
  );
  glassPane.position.y = 0.14 + glassHeight / 2;
  segGroup.add(glassPane);

  // Subtle frosted horizontal privacy band at waist height in department accent
  if (accentHex !== undefined) {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(length - 0.08, 0.055, 0.032),
      new THREE.MeshStandardMaterial({
        color: accentHex,
        roughness: 0.35,
        metalness: 0.2,
      })
    );
    stripe.position.y = 1.02;
    segGroup.add(stripe);
  }

  parent.add(segGroup);
}

/**
 * Helper to add a framed doorway transom beam across an open passage between partition segments.
 */
function addDoorwayHeader(
  parent: THREE.Group,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  height: number,
  frameMat: THREE.Material
) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const length = Math.hypot(dx, dz);
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(length + 0.06, 0.09, 0.085),
    frameMat
  );
  beam.position.set((x1 + x2) / 2, height - 0.045, (z1 + z2) / 2);
  beam.rotation.y = -Math.atan2(dz, dx);
  parent.add(beam);
}

export function buildOfficeShell(
  isDark: boolean,
  shadowTex: THREE.CanvasTexture,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): OfficeShellRig {
  const group = new THREE.Group();

  // 1. Main architectural wood-plank floorplate (18.6 × 12.4)
  const { map: floorMap, bumpMap: floorBump } = createFloorWoodTexture(
    isDark,
    maxAnisotropy
  );
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorMap,
    bumpMap: floorBump,
    bumpScale: 0.014,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.04,
  });

  const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(18.6, 0.22, 12.4),
    floorMat
  );
  floorMesh.position.set(0, -0.11, 0);
  floorMesh.receiveShadow = !isSoftwareGl;
  floorMesh.name = 'office-floor';
  group.add(floorMesh);

  // 2. Outer architectural walls (Back wall z = -6.2, Left wall x = -9.3)
  const wallMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0x161f30 : 0xe2e8f0,
    roughness: 0.86,
    metalness: 0.02,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0x334155 : 0x94a3b8,
    roughness: 0.5,
    metalness: 0.2,
  });
  const partitionFrameMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0x475569 : 0x334155,
    roughness: 0.32,
    metalness: 0.72,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0x7dd3fc : 0xcbe7fb,
    roughness: 0.14,
    metalness: 0.08,
    transparent: true,
    opacity: isDark ? 0.2 : 0.24,
    depthWrite: false,
  });

  const backWall = new THREE.Mesh(
    new THREE.BoxGeometry(18.6, 4.1, 0.24),
    wallMat
  );
  backWall.position.set(0, 2.05, -6.2);
  backWall.receiveShadow = !isSoftwareGl;
  group.add(backWall);

  const leftWall = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 4.1, 12.4),
    wallMat
  );
  leftWall.position.set(-9.3, 2.05, 0);
  leftWall.receiveShadow = !isSoftwareGl;
  group.add(leftWall);

  const backBaseboard = new THREE.Mesh(
    new THREE.BoxGeometry(18.6, 0.14, 0.06),
    trimMat
  );
  backBaseboard.position.set(0, 0.07, -6.06);
  group.add(backBaseboard);

  // Left wall daylight window bay
  const windowGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 2.2),
    new THREE.MeshBasicMaterial({
      color: isDark ? 0x1e3a5f : 0xe0f2fe,
    })
  );
  windowGlow.rotation.y = Math.PI / 2;
  windowGlow.position.set(-9.16, 2.0, -1.6);
  group.add(windowGlow);

  for (const mz of [-4.4, -1.6, 1.2]) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 2.26, 0.07),
      partitionFrameMat
    );
    bar.position.set(-9.13, 2.0, mz);
    group.add(bar);
  }
  for (const my of [0.9, 3.1]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.07, 5.66),
      partitionFrameMat
    );
    rail.position.set(-9.13, my, -1.6);
    group.add(rail);
  }

  // Acoustic wood slat treatment inside the Production Studio back wall
  const slatMat = new THREE.MeshStandardMaterial({
    color: 0xb08968,
    roughness: 0.68,
    metalness: 0.04,
  });
  for (let i = 0; i < 20; i += 1) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.75, 0.06), slatMat);
    slat.position.set(2.9 + i * 0.3, 1.45, -6.05);
    group.add(slat);
  }

  // 3. Department Floor Zone Inlays + Wall Plaques (zero Z-fighting via y = 0.012 + polygonOffset)
  const zoneFloorMats = {} as Record<DepartmentKey, THREE.MeshStandardMaterial>;
  const plaqueMats = {} as Record<DepartmentKey, THREE.MeshStandardMaterial>;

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

  for (const deptKey of DEPARTMENT_ORDER) {
    const dept = DEPARTMENTS[deptKey];
    const w = dept.bounds.maxX - dept.bounds.minX - 0.16;
    const d = dept.bounds.maxZ - dept.bounds.minZ - 0.16;
    const cx = (dept.bounds.minX + dept.bounds.maxX) / 2;
    const cz = (dept.bounds.minZ + dept.bounds.maxZ) / 2;

    const zoneMat = new THREE.MeshStandardMaterial({
      color: isDark ? zoneTintsDark[deptKey] : zoneTintsLight[deptKey],
      roughness: 0.9,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    zoneFloorMats[deptKey] = zoneMat;

    const zoneCarpet = new THREE.Mesh(new THREE.BoxGeometry(w, 0.014, d), zoneMat);
    zoneCarpet.position.set(cx, 0.008, cz);
    zoneCarpet.receiveShadow = !isSoftwareGl;
    group.add(zoneCarpet);

    // Department accent border trim along the corridor edge
    const edgeStrip = new THREE.Mesh(
      new THREE.BoxGeometry(w, 0.016, 0.09),
      new THREE.MeshStandardMaterial({
        color: dept.accentHex,
        roughness: 0.45,
        metalness: 0.12,
      })
    );
    edgeStrip.position.set(
      cx,
      0.012,
      deptKey === 'executive' ? dept.bounds.minZ + 0.12 : dept.bounds.maxZ - 0.12
    );
    group.add(edgeStrip);

    // Architectural room nameplate plaque
    const plaqueTex = createDepartmentPlaqueTexture(dept, isDark, maxAnisotropy);
    const plaqueMat = new THREE.MeshStandardMaterial({
      map: plaqueTex,
      color: 0xffffff,
      roughness: 0.38,
      metalness: 0.05,
    });
    plaqueMats[deptKey] = plaqueMat;

    if (deptKey !== 'executive') {
      const plaqueWidth = deptKey === 'qa' ? 3.1 : 3.45;
      const plaque = new THREE.Mesh(
        new THREE.BoxGeometry(plaqueWidth, 0.62, 0.05),
        plaqueMat
      );
      plaque.position.set(cx, 2.68, -6.02);
      group.add(plaque);
    } else {
      // Positioned cleanly to the right of the Executive doorway so it never crowds the P.04 doorway sign
      const execPlaque = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 0.44, 0.05),
        plaqueMat
      );
      execPlaque.position.set(7.55, 2.12, 1.4);
      group.add(execPlaque);
    }
  }

  // Main top architectural studio header sign (above QA room back wall)
  const signTex = createWallSignTexture(isDark, maxAnisotropy);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    color: 0xffffff,
    roughness: 0.4,
    metalness: 0.05,
  });
  const signBoard = new THREE.Mesh(
    new THREE.BoxGeometry(4.5, 0.72, 0.07),
    signMat
  );
  signBoard.position.set(0, 3.52, -6.03);
  group.add(signBoard);

  // 4. Glass & Aluminum Partition Walls Dividing the 4 Departments
  const northPartitionH = 2.45;
  const southSuitePartitionH = 1.9;

  // Vertical glass divider between Writing Room & QA Room (x = -2.5)
  addGlassPartitionSegment(
    group,
    -2.5,
    -6.05,
    -2.5,
    -0.3,
    northPartitionH,
    partitionFrameMat,
    glassMat,
    DEPARTMENTS.writing.accentHex
  );
  // Vertical glass divider between QA Room & Production Studio (x = +2.5)
  addGlassPartitionSegment(
    group,
    2.5,
    -6.05,
    2.5,
    -0.3,
    northPartitionH,
    partitionFrameMat,
    glassMat,
    DEPARTMENTS.production.accentHex
  );

  // South corridor glass wall of Writing Room (z = -0.3) with doorway [-4.9, -3.3]
  addGlassPartitionSegment(
    group,
    -9.15,
    -0.3,
    -4.9,
    -0.3,
    northPartitionH,
    partitionFrameMat,
    glassMat,
    DEPARTMENTS.writing.accentHex
  );
  addDoorwayHeader(group, -4.9, -0.3, -3.3, -0.3, northPartitionH, partitionFrameMat);
  addGlassPartitionSegment(
    group,
    -3.3,
    -0.3,
    -2.5,
    -0.3,
    northPartitionH,
    partitionFrameMat,
    glassMat,
    DEPARTMENTS.writing.accentHex
  );

  // South corridor glass wall of QA Room (z = -0.3) with doorway [-0.85, +0.85]
  addGlassPartitionSegment(
    group,
    -2.5,
    -0.3,
    -0.85,
    -0.3,
    northPartitionH,
    partitionFrameMat,
    glassMat,
    DEPARTMENTS.qa.accentHex
  );
  addDoorwayHeader(group, -0.85, -0.3, 0.85, -0.3, northPartitionH, partitionFrameMat);
  addGlassPartitionSegment(
    group,
    0.85,
    -0.3,
    2.5,
    -0.3,
    northPartitionH,
    partitionFrameMat,
    glassMat,
    DEPARTMENTS.qa.accentHex
  );

  // South corridor glass wall of Production Studio (z = -0.3) with doorway [+3.3, +5.0]
  addGlassPartitionSegment(
    group,
    2.5,
    -0.3,
    3.3,
    -0.3,
    northPartitionH,
    partitionFrameMat,
    glassMat,
    DEPARTMENTS.production.accentHex
  );
  addDoorwayHeader(group, 3.3, -0.3, 5.0, -0.3, northPartitionH, partitionFrameMat);
  addGlassPartitionSegment(
    group,
    5.0,
    -0.3,
    9.0,
    -0.3,
    northPartitionH,
    partitionFrameMat,
    glassMat,
    DEPARTMENTS.production.accentHex
  );

  // Executive Suite low glass partitions (West x = +3.2, North z = +1.4 with doorway [+3.6, +5.3])
  addGlassPartitionSegment(
    group,
    3.2,
    1.4,
    3.2,
    5.6,
    southSuitePartitionH,
    partitionFrameMat,
    glassMat,
    DEPARTMENTS.executive.accentHex
  );
  addGlassPartitionSegment(
    group,
    3.2,
    1.4,
    3.6,
    1.4,
    southSuitePartitionH,
    partitionFrameMat,
    glassMat,
    DEPARTMENTS.executive.accentHex
  );
  addDoorwayHeader(group, 3.6, 1.4, 5.3, 1.4, southSuitePartitionH, partitionFrameMat);
  addGlassPartitionSegment(
    group,
    5.3,
    1.4,
    9.0,
    1.4,
    southSuitePartitionH,
    partitionFrameMat,
    glassMat,
    DEPARTMENTS.executive.accentHex
  );

  // 4b. Exterior Architectural Doorway Room Nameplate Signs (Overhead Lintel + Side Jamb Plate)
  const doorSignMats = {} as Record<DepartmentKey, THREE.MeshStandardMaterial>;
  const doorJambMats = {} as Record<DepartmentKey, THREE.MeshStandardMaterial>;
  const doorSignProxies: THREE.Object3D[] = [];
  const signHousingMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0x1e293b : 0x334155,
    roughness: 0.28,
    metalness: 0.78,
  });

  for (const deptKey of DEPARTMENT_ORDER) {
    const dept = DEPARTMENTS[deptKey];
    const anchor = dept.doorSign;

    // 1) Overhead Exterior Doorway Lintel Sign (composite 5-part assembly mounted on transom beam)
    const overheadGroup = new THREE.Group();
    overheadGroup.position.set(
      anchor.overheadX,
      anchor.overheadY,
      anchor.overheadZ
    );

    const signW = anchor.overheadWidth;
    const signH = 0.48;
    const signD = 0.08;

    // Dual brushed-aluminum mounting stanchions anchored into the doorway header beam
    const stanchionGeo = new THREE.BoxGeometry(0.055, 0.24, 0.06);
    for (const sx of [-signW * 0.34, signW * 0.34]) {
      const stanchion = new THREE.Mesh(stanchionGeo, signHousingMat);
      stanchion.position.set(sx, -signH * 0.5 - 0.05, -0.02);
      overheadGroup.add(stanchion);
    }

    // Tilted metallic sign housing bezel (angled slightly upward toward elevated camera for razor-sharp readability)
    const bezelGroup = new THREE.Group();
    bezelGroup.rotation.x = anchor.doubleSided ? 0 : -0.18;

    const bezelBody = new THREE.Mesh(
      new THREE.BoxGeometry(signW + 0.08, signH + 0.06, signD),
      signHousingMat
    );
    bezelBody.castShadow = !isSoftwareGl;
    bezelGroup.add(bezelBody);

    // Subtle emissive accent light strip along the top edge of the doorway sign
    const accentTrim = new THREE.Mesh(
      new THREE.BoxGeometry(signW + 0.06, 0.032, signD + 0.015),
      new THREE.MeshStandardMaterial({
        color: dept.accentHex,
        emissive: new THREE.Color(dept.accentHex),
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.2,
      })
    );
    accentTrim.position.y = signH * 0.5 + 0.03;
    bezelGroup.add(accentTrim);

    // Crisp corridor-facing acrylic nameplate
    const doorSignTex = createDoorOverheadSignTexture(
      dept,
      isDark,
      maxAnisotropy
    );
    const doorSignMat = new THREE.MeshStandardMaterial({
      map: doorSignTex,
      emissiveMap: doorSignTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.24,
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.02,
    });
    doorSignMats[deptKey] = doorSignMat;

    const frontFace = new THREE.Mesh(
      new THREE.PlaneGeometry(signW, signH),
      doorSignMat
    );
    frontFace.position.z = signD * 0.5 + 0.005;
    bezelGroup.add(frontFace);

    if (anchor.doubleSided) {
      const backFace = new THREE.Mesh(
        new THREE.PlaneGeometry(signW, signH),
        doorSignMat
      );
      backFace.rotation.y = Math.PI;
      backFace.position.z = -(signD * 0.5 + 0.005);
      bezelGroup.add(backFace);
    }

    // Invisible click hitbox so clicking any room's exterior doorway sign zooms into that room
    const hitProxy = new THREE.Mesh(
      new THREE.BoxGeometry(signW + 0.2, signH + 0.22, 0.24),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitProxy.userData.departmentKey = deptKey;
    bezelGroup.add(hitProxy);
    doorSignProxies.push(hitProxy);

    overheadGroup.add(bezelGroup);
    group.add(overheadGroup);

    // 2) Exterior Side-Jamb Door Plate mounted directly on the glass partition beside the doorway
    const jambGroup = new THREE.Group();
    jambGroup.position.set(anchor.jambX, anchor.jambY, anchor.jambZ);
    jambGroup.rotation.y = anchor.jambRotationY;

    const jambFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.44, 0.045),
      signHousingMat
    );
    jambGroup.add(jambFrame);

    const jambTex = createDoorJambPlateTexture(dept, isDark, maxAnisotropy);
    const jambMat = new THREE.MeshStandardMaterial({
      map: jambTex,
      emissiveMap: jambTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.2,
      color: 0xffffff,
      roughness: 0.6,
      metalness: 0.02,
    });
    doorJambMats[deptKey] = jambMat;

    const jambFace = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.38), jambMat);
    jambFace.position.z = 0.026;
    jambGroup.add(jambFace);

    const jambHitProxy = new THREE.Mesh(
      new THREE.BoxGeometry(0.74, 0.5, 0.16),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    jambHitProxy.userData.departmentKey = deptKey;
    jambGroup.add(jambHitProxy);
    doorSignProxies.push(jambHitProxy);

    group.add(jambGroup);
  }

  // 5. Embedded Floor Pipeline Flow Tracks along the Central Corridor (y = 0.016)
  const trackMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0x38bdf8 : 0x0284c7,
    emissive: new THREE.Color(isDark ? 0x0369a1 : 0x0284c7),
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.3,
  });

  const addFloorTrack = (x1: number, z1: number, x2: number, z2: number) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(len, 0.01, 0.065),
      trackMat
    );
    strip.position.set((x1 + x2) / 2, 0.016, (z1 + z2) / 2);
    strip.rotation.y = -Math.atan2(dz, dx);
    group.add(strip);
  };

  // Main East-West workflow spine in corridor
  addFloorTrack(-4.1, 0.55, 4.45, 0.55);
  // Branch connectors into each of the 4 department doorways
  addFloorTrack(-4.1, -0.35, -4.1, 0.55);
  addFloorTrack(0.0, -0.35, 0.0, 0.55);
  addFloorTrack(4.15, -0.35, 4.15, 0.55);
  addFloorTrack(4.45, 0.55, 4.45, 1.45);

  // Animated workflow pulse orbs traveling along the corridor spine
  const flowPulses: FlowPulseRig[] = [];
  const pulseGeo = new THREE.SphereGeometry(0.085, 12, 10);
  const pulseColors = [0x38bdf8, 0x818cf8, 0x10b981, 0xf59e0b, 0x0ea5e9];
  for (let i = 0; i < pulseColors.length; i += 1) {
    const mat = new THREE.MeshBasicMaterial({
      color: pulseColors[i],
      transparent: true,
      opacity: 0.85,
    });
    const mesh = new THREE.Mesh(pulseGeo, mat);
    mesh.position.set(-4.1, 0.075, 0.55);
    group.add(mesh);
    flowPulses.push({ mesh, mat, phaseOffset: i / pulseColors.length });
  }

  // 6. Central Collaboration Lounge (South-West Hub)
  const bx = BRIEFING_TABLE_CENTER.x;
  const bz = BRIEFING_TABLE_CENTER.z;

  const rug = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 0.018, 2.8),
    new THREE.MeshStandardMaterial({
      color: isDark ? 0x1e293b : 0xdbe4ee,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  rug.position.set(bx, 0.012, bz);
  rug.receiveShadow = !isSoftwareGl;
  group.add(rug);

  const hubShadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 24),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  hubShadow.rotation.x = -Math.PI / 2;
  hubShadow.position.set(bx, 0.028, bz);
  group.add(hubShadow);

  const tableTop = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 1.0, 0.06, 28),
    new THREE.MeshStandardMaterial({
      color: 0xd6b894,
      roughness: 0.58,
      metalness: 0.04,
    })
  );
  tableTop.position.set(bx, 0.72, bz);
  tableTop.castShadow = !isSoftwareGl;
  tableTop.receiveShadow = !isSoftwareGl;
  group.add(tableTop);

  const tablePedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.34, 0.68, 18),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.32,
      metalness: 0.72,
    })
  );
  tablePedestal.position.set(bx, 0.36, bz);
  group.add(tablePedestal);

  // 7. Architectural Potted Plants & Bookshelf
  const buildPlant = (px: number, pz: number) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(px, 0, pz);

    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.23, 0.17, 0.4, 14),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 })
    );
    pot.position.y = 0.2;
    pot.castShadow = !isSoftwareGl;
    pGroup.add(pot);

    const soil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.04, 12),
      new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.95 })
    );
    soil.position.y = 0.39;
    pGroup.add(soil);

    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x2e6f40,
      roughness: 0.62,
      metalness: 0.02,
    });
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2;
      const leaf = new THREE.Mesh(
        new THREE.SphereGeometry(0.17, 10, 8),
        leafMat
      );
      leaf.scale.set(0.75, 1.35, 0.45);
      leaf.position.set(
        Math.cos(angle) * 0.15,
        0.65 + (i % 2) * 0.14,
        Math.sin(angle) * 0.15
      );
      leaf.rotation.y = -angle;
      leaf.rotation.z = 0.3;
      pGroup.add(leaf);
    }

    return pGroup;
  };

  group.add(buildPlant(-8.55, -5.45));
  group.add(buildPlant(8.55, -5.45));
  group.add(buildPlant(-8.55, 5.1));
  group.add(buildPlant(8.45, 5.0));

  // Bookshelf flush against left wall in Collaboration Lounge
  const shelfGroup = new THREE.Group();
  shelfGroup.position.set(-8.85, 0, 2.75);
  const shelfWood = new THREE.MeshStandardMaterial({
    color: 0xc9a984,
    roughness: 0.65,
  });
  const shelfBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 1.85, 1.65),
    shelfWood
  );
  shelfBody.position.y = 0.925;
  shelfBody.castShadow = !isSoftwareGl;
  shelfGroup.add(shelfBody);
  group.add(shelfGroup);

  return {
    group,
    floorMat,
    wallMat,
    signMat,
    glassMat,
    zoneFloorMats,
    plaqueMats,
    doorSignMats,
    doorJambMats,
    doorSignProxies,
    floorMesh,
    flowPulses,
  };
}
