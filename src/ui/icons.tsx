import React from "react";
import Svg, { Path } from "react-native-svg";
// port53's own line icons, 24 by 24.
const paths = {
  home: "M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5",
  devices: "M3 5h11v9H3zM6 18h5M8.5 14v4M17 9h4v11h-4zM19 17.6v.1",
  speed: "M4.5 18a9 9 0 1 1 15 0M12 14l4-5M12 14.1v-.1",
  dns: "M12 3l7.5 3v5.5c0 4.5-3 8-7.5 9.5-4.500-1.500-7.500-5-7.500-9.500V6zM8.700 12l2.300 2.300 4.300-4.600",
  tools:
    "M14.500 6.500a4 4 0 0 1 5-3.800l-2.500 2.500.300 1.800 1.800.300 2.300-2.300a4 4 0 0 1-5.400 4.700L7.500 18.200a2 2 0 0 1-2.800-2.800l8.500-8.500zM4 4l4.500 4.500M15.500 15.500L20 20",
  router:
    "M3 14h18v6H3zM7 17v.1M11 17v.1M12 14v-3M8.500 8.500a5 5 0 0 1 7 0M6 6a8.500 8.500 0 0 1 12 0",
  phone: "M7 3h10v18H7zM11 18h2",
  tablet: "M4 4h16v16H4zM11 17h2",
  computer: "M5 5h14v10H5zM2 19h20M9 19v-1h6v1",
  tv: "M3 5h18v12H3zM8 21h8M12 17v4",
  speaker: "M7 3h10v18H7zM12 8v.1M12 18a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  printer: "M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z",
  camera: "M3 7h12v10H3zM15 11l6-3v8l-6-3",
  storage:
    "M4 4h16v7H4zM4 13h16v7H4zM8 7.500v.1M8 16.500v.1M12 7.500h5M12 16.500h5",
  console:
    "M7 8h10a5 5 0 0 1 4 8c-1 1.500-3 1-4-1H7c-1 2-3 2.500-4 1a5 5 0 0 1 4-8zM8 10v3M6.500 11.500h3M16 11v.1M17.500 12.500v.1",
  light:
    "M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0c-.700.700-1 1.500-1 2.500H9c0-1-.300-1.800-1-2.500z",
  plug: "M8 3v5M16 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  watch: "M7 7h10v10H7zM9 7l.500-4h5l.500 4M9 17l.500 4h5l.500-4M12 10v2.500h2",
  server:
    "M4 4h16v5H4zM4 10.500h16v5H4zM7 6.500v.1M7 13v.1M12 15.500V20M8 20h8",
  question:
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.300-1 .900-1 1.700M12 16.500v.1",
  globe:
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18",
  lock: "M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3M12 15v2",
  pulse: "M2 12h5l2.500-7 5 14 2.500-7h5",
  route:
    "M6 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 18h7a3.500 3.500 0 0 0 0-7H9a3.500 3.500 0 0 1 0-5h7",
  door: "M6 21V3h12v18M3 21h18M14 12v.1",
  book: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6",
  list: "M8 6h12M8 12h12M8 18h12M4 6v.1M4 12v.1M4 18v.1",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2M14 18v2h2M19 19v1h1",
  power: "M12 3v8M7 6.500a7.500 7.500 0 1 0 10 0",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.500 2",
  gear: "M4 7h8M18 7h2M4 17h2M12 17h8M15 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM9 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  right: "M9 5l7 7-7 7",
  close: "M6 6l12 12M18 6L6 18",
  check: "M5 12.500l4.500 4.500L19 7.500",
  alert: "M12 4l9.500 16h-19zM12 10v4.500M12 17.200v.1",
  copy: "M8 8h12v12H8zM16 8V4H4v12h4",
  wifi: "M12 19v.1M8.500 15a5 5 0 0 1 7 0M5.500 11.500a9.500 9.500 0 0 1 13 0M2.500 8a14 14 0 0 1 19 0",
  cell: "M5 19v-3M10 19v-6M15 19V9M20 19V5",
  share: "M12 15V3M8 7l4-4 4 4M5 12v8h14v-8",
  room: "M4 20V4h16v16zM4 12h7M14 12h6M12 4v5",
  calculator:
    "M5 3h14v18H5zM8.500 7h7M8.500 12v.1M12 12v.1M15.500 12v.1M8.500 16.500v.1M12 16.500v.1M15.500 16.500v.1",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5",
  star: "M12 3.500l2.600 5.400 5.900.800-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.800z",
} as const;
export type IconName = keyof typeof paths;
export function Icon({
  name,
  size = 24,
  color,
  width = 1.8,
}: {
  name: IconName;
  size?: number;
  color: string;
  width?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={paths[name]}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
