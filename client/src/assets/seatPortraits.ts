/**
 * High-craft SVG data-URI portraits for the 9 AI Studio seats.
 * Guarantees crisp rendering and zero broken asset imports across all environments.
 */
function buildAgentPortraitSvg(config: {
  bgFrom: string;
  bgTo: string;
  jacket: string;
  shirt: string;
  skin: string;
  hair: string;
  accent: string;
  badge: string;
  glasses?: boolean;
  headset?: boolean;
}): string {
  const glassesSvg = config.glasses
    ? `<g stroke="${config.accent}" stroke-width="2.2" fill="none">
         <rect x="33" y="42" width="13" height="9" rx="3" fill="#ffffff" fill-opacity="0.16"/>
         <rect x="54" y="42" width="13" height="9" rx="3" fill="#ffffff" fill-opacity="0.16"/>
         <line x1="46" y1="46" x2="54" y2="46"/>
       </g>`
    : "";

  const headsetSvg = config.headset
    ? `<g stroke="${config.accent}" stroke-width="3" fill="none">
         <path d="M27 48 C27 26, 73 26, 73 48" />
         <rect x="23" y="43" width="6" height="12" rx="3" fill="${config.accent}" />
         <rect x="71" y="43" width="6" height="12" rx="3" fill="${config.accent}" />
         <path d="M73 53 Q66 63 56 62" stroke-width="2" />
       </g>`
    : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="160" height="160">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${config.bgFrom}" />
        <stop offset="100%" stop-color="${config.bgTo}" />
      </linearGradient>
    </defs>
    <rect width="100" height="100" rx="22" fill="url(#bg)" />
    <circle cx="82" cy="18" r="24" fill="${config.accent}" fill-opacity="0.14" />
    <!-- Shoulders / Jacket -->
    <path d="M16 98 C16 74, 84 74, 84 98 Z" fill="${config.jacket}" />
    <path d="M38 77 L50 94 L62 77 Z" fill="${config.shirt}" />
    <!-- Neck -->
    <rect x="43" y="62" width="14" height="16" rx="6" fill="${config.skin}" />
    <!-- Head -->
    <ellipse cx="50" cy="47" rx="20" ry="22" fill="${config.skin}" />
    <!-- Hair -->
    <path d="M30 44 C30 24, 70 24, 70 44 C66 33, 36 33, 30 44 Z" fill="${config.hair}" />
    <!-- Eyes & Smile -->
    <circle cx="40" cy="46" r="2.2" fill="#1e293b" />
    <circle cx="60" cy="46" r="2.2" fill="#1e293b" />
    <path d="M43 56 Q50 61 57 56" stroke="#1e293b" stroke-width="2.2" fill="none" stroke-linecap="round" />
    ${glassesSvg}
    ${headsetSvg}
    <!-- Role badge pill -->
    <rect x="8" y="8" width="26" height="15" rx="6" fill="${config.accent}" />
    <text x="21" y="18.5" text-anchor="middle" fill="#ffffff" font-family="system-ui, sans-serif" font-size="8.5" font-weight="700">${config.badge}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const solPortrait = buildAgentPortraitSvg({
  bgFrom: "#1E3A5F",
  bgTo: "#0F172A",
  jacket: "#1E293B",
  shirt: "#38BDF8",
  skin: "#F3D2B5",
  hair: "#1E293B",
  accent: "#2563EB",
  badge: "BK1",
  glasses: true,
});

export const sol2Portrait = buildAgentPortraitSvg({
  bgFrom: "#1E3A8A",
  bgTo: "#172554",
  jacket: "#1E293B",
  shirt: "#60A5FA",
  skin: "#F1CBA8",
  hair: "#334155",
  accent: "#3B82F6",
  badge: "BK2",
  glasses: true,
});

export const hydroPortrait = buildAgentPortraitSvg({
  bgFrom: "#064E3B",
  bgTo: "#022C22",
  jacket: "#065F46",
  shirt: "#34D399",
  skin: "#F5D5B8",
  hair: "#1F2937",
  accent: "#0D9488",
  badge: "KD",
  glasses: true,
});

export const andaPortrait = buildAgentPortraitSvg({
  bgFrom: "#78350F",
  bgTo: "#451A03",
  jacket: "#292524",
  shirt: "#F59E0B",
  skin: "#E8BE9A",
  hair: "#1C1917",
  accent: "#D97706",
  badge: "SX1",
  headset: true,
});

export const prod2Portrait = buildAgentPortraitSvg({
  bgFrom: "#7C2D12",
  bgTo: "#431407",
  jacket: "#27272A",
  shirt: "#FB923C",
  skin: "#EBC3A1",
  hair: "#18181B",
  accent: "#EA580C",
  badge: "SX2",
  headset: true,
});

export const prod3Portrait = buildAgentPortraitSvg({
  bgFrom: "#713F12",
  bgTo: "#422006",
  jacket: "#1E293B",
  shirt: "#FBBF24",
  skin: "#F0C8A6",
  hair: "#27272A",
  accent: "#CA8A04",
  badge: "SX3",
  headset: true,
});

export const musePortrait = buildAgentPortraitSvg({
  bgFrom: "#4C1D95",
  bgTo: "#2E1065",
  jacket: "#312E81",
  shirt: "#C084FC",
  skin: "#F6D8BE",
  hair: "#1E1B4B",
  accent: "#7C3AED",
  badge: "QA",
  glasses: true,
});

export const neonPortrait = buildAgentPortraitSvg({
  bgFrom: "#7F1D1D",
  bgTo: "#450A0A",
  jacket: "#18181B",
  shirt: "#F87171",
  skin: "#ECC6A5",
  hair: "#09090B",
  accent: "#DC2626",
  badge: "JEV",
  glasses: true,
});

export const lunaPortrait = buildAgentPortraitSvg({
  bgFrom: "#14532D",
  bgTo: "#052E16",
  jacket: "#1E293B",
  shirt: "#4ADE80",
  skin: "#F5D6BA",
  hair: "#1E293B",
  accent: "#16A34A",
  badge: "BT",
  headset: true,
});
