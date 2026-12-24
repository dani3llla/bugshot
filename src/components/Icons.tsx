import React from 'react';

interface IconProps {
  size?: number;
}

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.85,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
});

export const IconLogo: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M4 8V6a2 2 0 0 1 2-2h2" />
    <path d="M16 4h2a2 2 0 0 1 2 2v2" />
    <path d="M20 16v2a2 2 0 0 1-2 2h-2" />
    <path d="M8 20H6a2 2 0 0 1-2-2v-2" />
    <circle cx="12" cy="12" r="3" fill="#fb7185" stroke="#fb7185" />
  </svg>
);

export const IconRegion: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <path d="M5 3v4M3 5h4" />
    <rect x="7" y="7" width="12" height="12" rx="2" strokeDasharray="3 2" />
  </svg>
);

export const IconFullscreen: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <rect x="3" y="4" width="18" height="13" rx="2" />
    <path d="M8 21h8M12 17v4" />
  </svg>
);

export const IconWindow: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 9h18" />
    <circle cx="6.5" cy="6.5" r="0.6" fill="currentColor" />
    <circle cx="9.5" cy="6.5" r="0.6" fill="currentColor" />
  </svg>
);

export const IconImport: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <path d="M12 3v12m0 0-4-4m4 4 4-4" />
    <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
  </svg>
);

export const IconFolder: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6Z" />
  </svg>
);

export const IconSearch: React.FC<IconProps> = ({ size = 14 }) => (
  <svg {...base(size)}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

export const IconBack: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <path d="m15 18-6-6 6-6" />
  </svg>
);

export const IconSelect: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="m5 3 14 8-6.5 1.8L10 19 5 3Z" />
  </svg>
);

export const IconArrow: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M5 19 19 5" />
    <path d="M10 5h9v9" />
  </svg>
);

export const IconRect: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <rect x="4" y="5" width="16" height="14" rx="2" />
  </svg>
);

export const IconEllipse: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <ellipse cx="12" cy="12" rx="8.5" ry="6.5" />
  </svg>
);

export const IconHighlight: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="m9 11-6 6v3h9l3-3" />
    <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
  </svg>
);

export const IconStep: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="9" />
    <path d="M10.5 9.5 12 8v8" />
    <path d="M10 16h4" />
  </svg>
);

export const IconText: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M5 6V4h14v2" />
    <path d="M12 4v16" />
    <path d="M9 20h6" />
  </svg>
);

export const IconBlur: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <rect x="4" y="4" width="4" height="4" fill="currentColor" stroke="none" opacity="0.9" />
    <rect x="10" y="4" width="4" height="4" fill="currentColor" stroke="none" opacity="0.4" />
    <rect x="16" y="4" width="4" height="4" fill="currentColor" stroke="none" opacity="0.8" />
    <rect x="4" y="10" width="4" height="4" fill="currentColor" stroke="none" opacity="0.4" />
    <rect x="10" y="10" width="4" height="4" fill="currentColor" stroke="none" opacity="0.95" />
    <rect x="16" y="10" width="4" height="4" fill="currentColor" stroke="none" opacity="0.4" />
    <rect x="4" y="16" width="4" height="4" fill="currentColor" stroke="none" opacity="0.8" />
    <rect x="10" y="16" width="4" height="4" fill="currentColor" stroke="none" opacity="0.4" />
    <rect x="16" y="16" width="4" height="4" fill="currentColor" stroke="none" opacity="0.9" />
  </svg>
);

export const IconLoupe: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m20 20-4.5-4.5" />
    <path d="M10.5 7.5v6M7.5 10.5h6" />
  </svg>
);

export const IconSpotlight: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <rect x="3" y="3" width="18" height="18" rx="3" opacity="0.45" />
    <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" fillOpacity="0.22" />
  </svg>
);

export const IconStamp: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M12 3 4 6.5v5.5c0 4.6 3.4 8.2 8 9.5 4.6-1.3 8-4.9 8-9.5V6.5L12 3Z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

export const IconPen: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
);

export const IconCrop: React.FC<IconProps> = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M6 2v14a2 2 0 0 0 2 2h14" />
    <path d="M18 22V8a2 2 0 0 0-2-2H2" />
  </svg>
);

export const IconUndo: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </svg>
);

export const IconRedo: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <path d="m15 14 5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
  </svg>
);

export const IconCopy: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
);

export const IconDownload: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <path d="m7 10 5 5 5-5M12 15V3" />
  </svg>
);

export const IconTrash: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <path d="M3 6h18M8 6V4h8v2" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
  </svg>
);

export const IconEdit: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4Z" />
  </svg>
);

export const IconRefresh: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <path d="M21 12a9 9 0 1 1-2.64-6.36L21 8" />
    <path d="M21 3v5h-5" />
  </svg>
);

export const IconMinimize: React.FC<IconProps> = ({ size = 14 }) => (
  <svg {...base(size)}>
    <path d="M5 12h14" />
  </svg>
);

export const IconMaximize: React.FC<IconProps> = ({ size = 13 }) => (
  <svg {...base(size)}>
    <rect x="4" y="4" width="16" height="16" rx="2" />
  </svg>
);

export const IconClose: React.FC<IconProps> = ({ size = 14 }) => (
  <svg {...base(size)}>
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
);

export const IconExpand: React.FC<IconProps> = ({ size = 14 }) => (
  <svg {...base(size)}>
    <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
  </svg>
);

export const IconCollapse: React.FC<IconProps> = ({ size = 14 }) => (
  <svg {...base(size)}>
    <path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" />
  </svg>
);

export const IconSettings: React.FC<IconProps> = ({ size = 15 }) => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1Z" />
  </svg>
);
