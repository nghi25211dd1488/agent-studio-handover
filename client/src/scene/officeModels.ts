import * as THREE from 'three';
import type { RoleKey } from '../types/studio';
import type { WorkstationLayout } from './officeLayout';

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

  ctx.fillStyle = isDark ? '#1e2533' : '#cab79d';
  ctx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);

  const plankHeight = 64;
  const paletteLight = ['#c8b396', '#d1bea3', '#bfa98c', '#d7c6ae'];
  const paletteDark = ['#1c2432', '#212b3b', '#19202d', '#253041'];
  const palette = isDark ? paletteDark : paletteLight;

  for (let row = 0; row < 8; row += 1) {
    const y = row * plankHeight;
    const offset = (row % 2) * 160;
    for (let col = -1; col < 3; col += 1) {
      const x = col * 256 + offset;
      ctx.fillStyle =
        palette[(row * 3 + col + 4) % palette.length] ?? palette[0] ?? '#c8b396';
      ctx.fillRect(x, y, 254, plankHeight - 2);

      // Subtle wood grain strokes
      ctx.strokeStyle = isDark
        ? 'rgba(255,255,255,0.025)'
        : 'rgba(110,92,70,0.06)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 5; g += 1) {
        const gy = y + 8 + g * 11;
        ctx.beginPath();
        ctx.moveTo(x + 4, gy);
        ctx.lineTo(x + 250, gy + ((row + g) % 2 === 0 ? 1.5 : -1.5));
        ctx.stroke();
      }

      // Plank seams in bump map
      bCtx.fillStyle = '#505050';
      bCtx.fillRect(x, y + plankHeight - 2, 256, 2);
      bCtx.fillRect(x + 254, y, 2, plankHeight);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5, 4);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(5, 4);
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
  canvas.height = 220;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#0f172a' : '#1e3a5f';
  ctx.fillRect(0, 0, 1024, 220);

  ctx.strokeStyle = isDark ? '#38bdf8' : '#0f2744';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 1008, 204);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 68px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AGENT STUDIO', 512, 92);

  ctx.fillStyle = isDark ? '#bae6fd' : '#cbd5e1';
  ctx.font = '500 28px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText('VĂN PHÒNG SẢN XUẤT NỘI DUNG AI · 9 GHẾ CHUYÊN TRÁCH', 512, 160);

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

  // Top app bar
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 256, 22);

  if (roleKey === 'bien-kich' || roleKey === 'bien-kich-2') {
    // Manuscript lines (both scriptwriter seats run Sol 6.1 Xhigh)
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(14, 34, 88, 8);
    ctx.fillStyle = '#cbd5e1';
    for (let i = 0; i < 6; i += 1) {
      ctx.fillRect(14, 52 + i * 13, 195 - (i % 3) * 28, 5);
    }
  } else if (roleKey === 'kiem-duyet') {
    // Review pass: manuscript lines with check marks and one flagged line
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(14, 34, 65, 8);
    for (let i = 0; i < 4; i += 1) {
      const y = 54 + i * 20;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(14, y, 168 - (i % 3) * 24, 5);
      if (i === 2) {
        // Flagged chapter: amber marker instead of a green check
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
    // Audio waveform & video timeline (all three production lanes)
    ctx.fillStyle = '#10b981';
    for (let i = 0; i < 28; i += 1) {
      const h = 10 + Math.abs(Math.sin(i * 0.7)) * 42;
      ctx.fillRect(14 + i * 8, 72 - h / 2, 5, h);
    }
    ctx.fillStyle = '#34d399';
    ctx.fillRect(14, 116, 172, 8);
  } else if (roleKey === 'kiem-chung') {
    // QA checklist bars
    for (let i = 0; i < 4; i += 1) {
      ctx.fillStyle = '#10b981';
      ctx.fillRect(16, 36 + i * 24, 12, 12);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(36, 39 + i * 24, 155, 6);
    }
  } else if (roleKey === 'bien-tap') {
    // Biên tập: release package — headline options + tag chips
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(14, 34, 118, 9);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(14, 50, 92, 6);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(14, 66, 208, 5);
    ctx.fillRect(14, 78, 176, 5);
    // Tag chips row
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
    // Người Phán Xử: balance scale of the judge seat (Jev)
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

  // No locked standby seat remains: the fifth seat is now the active
  // Người Phán Xử desk, so every workstation renders in its live colors.
  const isStandby = false;

  // Soft contact shadow under desk
  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(1.35, 24),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.015;
  group.add(shadowPlane);

  // Materials with distinct roughness/metalness contrast
  const woodMat = new THREE.MeshStandardMaterial({
    color: isStandby ? 0xb4becb : 0xd6b894,
    roughness: 0.62,
    metalness: 0.04,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: isStandby ? 0x475569 : 0x1e293b,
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

  // 2. Matte steel legs (4 legs + crossbar)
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

  // 3. Monitor stand + beveled monitor screen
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
    emissive: new THREE.Color(isStandby ? 0x332200 : 0x0d2137),
    emissiveIntensity: isStandby ? 0.35 : 0.65,
    roughness: 0.2,
    metalness: 0.1,
  });
  const screenPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.4),
    screenMat
  );
  screenPlane.position.set(0, 1.08, -0.21);
  group.add(screenPlane);

  // 4. Keyboard & desk mat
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

  // 5. Status beacon lamp on corner of desk (changes color with real Job status!)
  const beaconBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.075, 0.05, 16),
    metalMat
  );
  beaconBase.position.set(0.72, 0.82, -0.26);
  group.add(beaconBase);

  const beaconMat = new THREE.MeshStandardMaterial({
    color: isStandby ? 0x94a3b8 : 0x10b981,
    emissive: new THREE.Color(isStandby ? 0x475569 : 0x059669),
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

  // 6. Role-specific signature desk props
  if (
    layout.roleKey === 'san-xuat' ||
    layout.roleKey === 'san-xuat-2' ||
    layout.roleKey === 'san-xuat-3'
  ) {
    // Studio monitor speakers + boom condenser microphone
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
    // Stacked script pages + ceramic mug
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
    // Upright reference books
    const bookColors = [0x1e3a5f, 0x3b82f6, 0x475569];
    bookColors.forEach((col, i) => {
      const book = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.24, 0.18),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.72 })
      );
      book.position.set(-0.72 + i * 0.06, 0.915, -0.2);
      group.add(book);
    });
  } else if (layout.roleKey === 'kiem-chung') {
    // Secondary vertical QA monitor
    const sideMonitor = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.44, 0.03),
      frameMat
    );
    sideMonitor.position.set(-0.62, 1.06, -0.18);
    sideMonitor.rotation.y = 0.28;
    group.add(sideMonitor);
  } else if (layout.roleKey === 'phan-xu') {
    // Judge's gavel resting on its sounding block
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
    // Editor's desk: series notebook (spiral-bound sổ tay series) +
    // sticky notes for title options and tags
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

  // 7. Ergonomic 5-part swivel office chair placed at chair offset in local desk coords
  const chairGroup = new THREE.Group();
  chairGroup.position.set(0, 0, 0.88);
  const chairSeatMat = new THREE.MeshStandardMaterial({
    color: isStandby ? 0x64748b : 0x1e293b,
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

  // Invisible raycast proxy box for crisp click selection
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
  // No locked standby seat remains: the fifth seat is now the active
  // Người Phán Xử desk, so every workstation renders in its live colors.
  const isStandby = false;

  // Ground contact shadow disc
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
  shadow.position.y = 0.018;
  root.add(shadow);

  // Subtle ground selection/status ring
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
  statusHalo.position.y = 0.022;
  root.add(statusHalo);

  // Materials
  const skinMat = new THREE.MeshStandardMaterial({
    color: layout.skinHex,
    roughness: 0.58,
    metalness: 0.02,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: layout.shirtHex,
    roughness: 0.74,
    metalness: 0.05,
    transparent: isStandby,
    opacity: isStandby ? 0.88 : 1,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: isStandby ? 0x475569 : 0x1e293b,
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

  // Articulated Hips Group (shifts down when seated)
  const hips = new THREE.Group();
  hips.position.y = 0.74;
  root.add(hips);

  // Legs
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

  // Torso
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

  // Crisp inner collar accent
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.13, 0.07, 14),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7 })
  );
  collar.position.y = 0.54;
  torso.add(collar);

  // Optional headphones around Anda's neck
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

  // Arms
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

  // Head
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

  // Stylized hair crown tilted slightly back so forehead, eyes & glasses stay crisp
  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.228, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hairCap.position.set(0, 0.17, -0.025);
  hairCap.rotation.x = -0.22;
  head.add(hairCap);

  // Clean sculpted top volume
  const hairTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 14, 12),
    hairMat
  );
  hairTop.scale.set(1.3, 0.65, 1.15);
  hairTop.position.set(0, 0.31, -0.01);
  head.add(hairTop);

  if (layout.isFemale) {
    // Sleek bob side hair volume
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

  // Eyes
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.2,
  });
  for (const ex of [-0.072, 0.072]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), eyeMat);
    eye.position.set(ex, 0.15, 0.195);
    head.add(eye);
  }

  // Optional glasses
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

  // Raycast proxy box for clicking the character directly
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

export function buildOfficeShell(
  isDark: boolean,
  shadowTex: THREE.CanvasTexture,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): {
  group: THREE.Group;
  floorMat: THREE.MeshStandardMaterial;
  wallMat: THREE.MeshStandardMaterial;
  signMat: THREE.MeshStandardMaterial;
  floorMesh: THREE.Mesh;
} {
  const group = new THREE.Group();

  // Floor with procedural wood plank texture
  const { map: floorMap, bumpMap: floorBump } = createFloorWoodTexture(
    isDark,
    maxAnisotropy
  );
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorMap,
    bumpMap: floorBump,
    bumpScale: 0.015,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.04,
  });

  const floorMesh = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.2, 10.0), floorMat);
  floorMesh.position.set(0, -0.1, 0);
  floorMesh.receiveShadow = !isSoftwareGl;
  floorMesh.name = 'office-floor';
  group.add(floorMesh);

  // Subtle architectural walls (Back wall + Left window wall — cutaway front/right!)
  const wallMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0x161f30 : 0xdde4ee,
    roughness: 0.86,
    metalness: 0.02,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: isDark ? 0x334155 : 0x94a3b8,
    roughness: 0.55,
    metalness: 0.15,
  });

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(14.4, 3.6, 0.22), wallMat);
  backWall.position.set(0, 1.8, -5.0);
  backWall.receiveShadow = !isSoftwareGl;
  group.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.6, 10.0), wallMat);
  leftWall.position.set(-7.1, 1.8, 0);
  leftWall.receiveShadow = !isSoftwareGl;
  group.add(leftWall);

  // Baseboards
  const backBaseboard = new THREE.Mesh(
    new THREE.BoxGeometry(14.4, 0.14, 0.06),
    trimMat
  );
  backBaseboard.position.set(0, 0.07, -4.87);
  group.add(backBaseboard);

  // Architectural daylight window bay on left wall
  const windowGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 2.1),
    new THREE.MeshBasicMaterial({
      color: isDark ? 0x1e3a5f : 0xe0f2fe,
    })
  );
  windowGlow.rotation.y = Math.PI / 2;
  windowGlow.position.set(-6.97, 1.9, -0.4);
  group.add(windowGlow);

  // Window mullions
  const mullionMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.35,
    metalness: 0.7,
  });
  for (const mz of [-2.55, -0.4, 1.75]) {
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 2.16, 0.07),
      mullionMat
    );
    bar.position.set(-6.94, 1.9, mz);
    group.add(bar);
  }
  for (const my of [0.85, 2.95]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.07, 4.44),
      mullionMat
    );
    rail.position.set(-6.94, my, -0.4);
    group.add(rail);
  }

  // Acoustic wood slat accent panel behind Anda's production corner
  const slatMat = new THREE.MeshStandardMaterial({
    color: 0xb08968,
    roughness: 0.68,
    metalness: 0.04,
  });
  for (let i = 0; i < 12; i += 1) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.9, 0.06), slatMat);
    slat.position.set(3.2 + i * 0.24, 1.6, -4.86);
    group.add(slat);
  }

  // Agent Studio architectural wall sign (Center Back Wall)
  const signTex = createWallSignTexture(isDark, maxAnisotropy);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    color: 0xffffff,
    roughness: 0.4,
    metalness: 0.05,
  });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.82, 0.06), signMat);
  signBoard.position.set(0, 2.55, -4.85);
  group.add(signBoard);

  // Central Collaboration Hub (Rug + Low Oak Briefing Table)
  const rug = new THREE.Mesh(
    new THREE.BoxGeometry(3.8, 0.025, 2.6),
    new THREE.MeshStandardMaterial({
      color: isDark ? 0x1e293b : 0xdbe4ee,
      roughness: 0.94,
      metalness: 0.0,
    })
  );
  rug.position.set(0, 0.02, 1.45);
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
  hubShadow.position.set(0, 0.036, 1.45);
  group.add(hubShadow);

  const tableTop = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 0.95, 0.06, 28),
    new THREE.MeshStandardMaterial({
      color: 0xd6b894,
      roughness: 0.58,
      metalness: 0.04,
    })
  );
  tableTop.position.set(0, 0.72, 1.45);
  tableTop.castShadow = !isSoftwareGl;
  tableTop.receiveShadow = !isSoftwareGl;
  group.add(tableTop);

  const tablePedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.32, 0.68, 18),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.32,
      metalness: 0.72,
    })
  );
  tablePedestal.position.set(0, 0.36, 1.45);
  group.add(tablePedestal);

  // Studio Potted Plants (Composite 5-part planters in corners)
  const buildPlant = (px: number, pz: number) => {
    const pGroup = new THREE.Group();
    pGroup.position.set(px, 0, pz);

    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.18, 0.42, 14),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55 })
    );
    pot.position.y = 0.21;
    pot.castShadow = !isSoftwareGl;
    pGroup.add(pot);

    const soil = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.21, 0.04, 12),
      new THREE.MeshStandardMaterial({ color: 0x3f2e21, roughness: 0.95 })
    );
    soil.position.y = 0.41;
    pGroup.add(soil);

    const leafMat = new THREE.MeshStandardMaterial({
      color: 0x2e6f40,
      roughness: 0.62,
      metalness: 0.02,
    });
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2;
      const leaf = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 10, 8),
        leafMat
      );
      leaf.scale.set(0.75, 1.35, 0.45);
      leaf.position.set(
        Math.cos(angle) * 0.16,
        0.68 + (i % 2) * 0.14,
        Math.sin(angle) * 0.16
      );
      leaf.rotation.y = -angle;
      leaf.rotation.z = 0.3;
      pGroup.add(leaf);
    }

    return pGroup;
  };

  group.add(buildPlant(-6.2, -4.1));
  group.add(buildPlant(6.25, -4.1));
  group.add(buildPlant(-6.2, 3.2));

  // Studio Bookshelf anchored flush against left wall
  const shelfGroup = new THREE.Group();
  shelfGroup.position.set(-6.75, 0, -3.55);
  const shelfWood = new THREE.MeshStandardMaterial({
    color: 0xc9a984,
    roughness: 0.65,
  });
  const shelfBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 1.9, 1.35),
    shelfWood
  );
  shelfBody.position.y = 0.95;
  shelfBody.castShadow = !isSoftwareGl;
  shelfGroup.add(shelfBody);
  group.add(shelfGroup);

  return { group, floorMat, wallMat, signMat, floorMesh };
}
