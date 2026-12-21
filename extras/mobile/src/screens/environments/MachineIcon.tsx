import Svg, { Path, Rect } from 'react-native-svg';

import { rd } from '../../ui';

export interface MachineIconProps {
  kind: 'laptop' | 'desk';
  size?: number;
  color?: string;
}

// The mock's two machine icons: same paths and 2px round stroke. The desktop
// icon keeps the mock's 24 x 24 viewBox even when it is 22dp wide.
export function MachineIcon({ kind, size = 22, color = rd.text }: MachineIconProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === 'laptop' ? (
        <>
          <Rect x={5} y={5} width={14} height={10} rx={1.5} />
          <Path d="M3 19h18" />
        </>
      ) : (
        <>
          <Rect x={3} y={4} width={18} height={12} rx={2} />
          <Path d="M9 20h6M12 16v4" />
        </>
      )}
    </Svg>
  );
}
