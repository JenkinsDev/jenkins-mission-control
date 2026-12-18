import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { colors } from './theme';

interface RectShape {
  x: number;
  y: number;
  width: number;
  height: number;
  rx?: number;
}

interface CircleShape {
  cx: number;
  cy: number;
  r: number;
}

interface IconShape {
  paths?: readonly string[];
  rects?: readonly RectShape[];
  circles?: readonly CircleShape[];
}

const ICON_SHAPES = {
  inbox: {
    paths: [
      'M22 12h-6l-2 3h-4l-2-3H2',
      'M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z',
    ],
  },
  board: {
    rects: [{ x: 3, y: 3, width: 18, height: 18, rx: 2 }],
    paths: ['M8 7v7M12 7v4M16 7v9'],
  },
  spaces: {
    rects: [
      { x: 3, y: 3, width: 7, height: 7, rx: 1.5 },
      { x: 14, y: 3, width: 7, height: 7, rx: 1.5 },
      { x: 3, y: 14, width: 7, height: 7, rx: 1.5 },
      { x: 14, y: 14, width: 7, height: 7, rx: 1.5 },
    ],
  },
  usage: {
    paths: ['m12 14 4-4', 'M3.3 19a10 10 0 1 1 17.4 0'],
  },
  fit: {
    paths: [
      'M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M3 16v3a2 2 0 0 0 2 2h3',
    ],
  },
  plus: { paths: ['M5 12h14M12 5v14'] },
  back: { paths: ['m15 18-6-6 6-6'] },
  ch: { paths: ['m9 18 6-6-6-6'] },
  up: { paths: ['m5 12 7-7 7 7M12 19V5'] },
  dots: {
    circles: [
      { cx: 12, cy: 5, r: 1 },
      { cx: 12, cy: 12, r: 1 },
      { cx: 12, cy: 19, r: 1 },
    ],
  },
  term: { paths: ['m4 17 6-6-6-6M12 19h8'] },
  search: {
    circles: [{ cx: 11, cy: 11, r: 7 }],
    paths: ['m21 21-4.3-4.3'],
  },
  stop: { rects: [{ x: 6, y: 6, width: 12, height: 12, rx: 2 }] },
  laptop: {
    rects: [{ x: 4, y: 5, width: 16, height: 11, rx: 2 }],
    paths: ['M2 20h20'],
  },
  edit: { paths: ['M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z'] },
  eye: {
    paths: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z'],
    circles: [{ cx: 12, cy: 12, r: 3 }],
  },
  L: { paths: ['m15 18-6-6 6-6'] },
  U: { paths: ['m18 15-6-6-6 6'] },
  D: { paths: ['m6 9 6 6 6-6'] },
  R: { paths: ['m9 18 6-6-6-6'] },
  check: { paths: ['M20 6 9 17l-5-5'] },
  layers: { paths: ['m12 3 9 5-9 5-9-5 9-5z', 'm3 13 9 5 9-5'] },
  desk: {
    rects: [{ x: 3, y: 4, width: 18, height: 12, rx: 2 }],
    paths: ['M8 20h8M12 16v4'],
  },
  folder: {
    paths: [
      'M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z',
    ],
  },
  scan: {
    paths: ['M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10'],
  },
  reload: {
    paths: [
      'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8',
      'M21 3v5h-5',
    ],
  },
  clock: {
    circles: [{ cx: 12, cy: 12, r: 9 }],
    paths: ['M12 7v5l3 2'],
  },
  settings: {
    paths: [
      'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z',
    ],
    circles: [{ cx: 12, cy: 12, r: 3 }],
  },
} satisfies Record<string, IconShape>;

export type IconName = keyof typeof ICON_SHAPES;

export interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

export function Icon({ name, size = 20, color = colors.text, style }: IconProps) {
  const shape: IconShape = ICON_SHAPES[name];
  const children: ReactNode[] = [];
  shape.rects?.forEach((rect, index) => {
    children.push(
      <Rect
        key={`rect-${index}`}
        x={rect.x}
        y={rect.y}
        width={rect.width}
        height={rect.height}
        rx={rect.rx}
      />,
    );
  });
  shape.circles?.forEach((circle, index) => {
    children.push(
      <Circle key={`circle-${index}`} cx={circle.cx} cy={circle.cy} r={circle.r} />,
    );
  });
  shape.paths?.forEach((path, index) => {
    children.push(<Path key={`path-${index}`} d={path} />);
  });
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      {children}
    </Svg>
  );
}
