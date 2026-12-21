import { useState, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Sheet } from '../../ui/Sheet';
import { fontFamilies } from '../../ui/theme';
import { rd } from '../../ui/tokens';
import { MachineIcon } from '../environments/MachineIcon';
import type { MachineKind, MachineOption } from './selection.ts';

export type { MachineKind } from './selection.ts';

const ALL_LAYERS =
  'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z';
const ALL_LAYERS_MID = 'm22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65';
const ALL_LAYERS_LOW = 'm22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65';

function AllIcon({ size, color }: { size: number; color: string }) {
  const stroke = {
    fill: 'none',
    stroke: color,
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={ALL_LAYERS} {...stroke} />
      <Path d={ALL_LAYERS_MID} {...stroke} />
      <Path d={ALL_LAYERS_LOW} {...stroke} />
    </Svg>
  );
}

function ChevronDown() {
  return (
    <Svg width={14} height={14} viewBox="0 0 24 24">
      <Path
        d="m6 9 6 6 6-6"
        fill="none"
        stroke={rd.faint}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function CheckMark() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        d="M20 6 9 17l-5-5"
        fill="none"
        stroke={rd.text}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** The 26 dp round machine marker in a card's corner. */
export function MachineBadge({
  kind,
  style,
}: {
  kind: MachineKind;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.badge, style]}>
      <MachineIcon kind={kind} size={13} color={rd.muted} />
    </View>
  );
}

function MachineSheetRow({
  icon,
  name,
  subtitle,
  selected,
  onPress,
}: {
  icon: ReactNode;
  name: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed ? styles.rowPressed : null]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${name}, ${subtitle}` : name}
      accessibilityState={{ selected }}
    >
      <View style={styles.rowIcon}>{icon}</View>
      <View style={styles.rowTx}>
        <Text style={styles.rowName} numberOfLines={1}>
          {name}
        </Text>
        {subtitle ? <Text style={styles.rowSub}>{subtitle}</Text> : null}
      </View>
      {selected ? <CheckMark /> : null}
    </Pressable>
  );
}

export interface MachineButtonProps {
  machines: readonly MachineOption[];
  choice: string | null;
  onChoose: (id: string | null) => void;
}

/** The title row's machine switch and the bottom sheet it opens. */
export function MachineButton({ machines, choice, onChoose }: MachineButtonProps) {
  const [open, setOpen] = useState(false);
  const selected =
    choice === null ? null : machines.find((machine) => machine.id === choice) ?? null;

  const pick = (id: string | null) => {
    onChoose(id);
    setOpen(false);
  };

  return (
    <>
      <Pressable
        style={({ pressed }) => [
          styles.button,
          selected ? styles.buttonAway : null,
          pressed ? styles.buttonPressed : null,
        ]}
        onPress={() => setOpen(true)}
        hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
        accessibilityRole="button"
        accessibilityLabel={
          selected ? `${selected.name}, change machine` : 'All machines'
        }
      >
        {selected ? (
          <>
            <MachineIcon kind={selected.kind} size={16} color={rd.text} />
            <Text style={styles.buttonName} numberOfLines={1}>
              {selected.name}
            </Text>
          </>
        ) : (
          <AllIcon size={18} color={rd.muted} />
        )}
        <ChevronDown />
      </Pressable>

      {open ? (
        <Sheet title="Machines" onClose={() => setOpen(false)}>
          <MachineSheetRow
            icon={<AllIcon size={20} color={rd.muted} />}
            name="All machines"
            selected={selected === null}
            onPress={() => pick(null)}
          />
          {machines.map((machine) => (
            <MachineSheetRow
              key={machine.id}
              icon={<MachineIcon kind={machine.kind} size={20} color={rd.muted} />}
              name={machine.name}
              subtitle={machine.online ? 'Online' : 'Offline'}
              selected={selected?.id === machine.id}
              onPress={() => pick(machine.id)}
            />
          ))}
        </Sheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  button: {
    height: 36,
    maxWidth: 176,
    paddingLeft: 10,
    paddingRight: 8,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  buttonAway: {
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  buttonPressed: {
    opacity: 0.7,
  },
  buttonName: {
    flexShrink: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 17,
    color: rd.text,
  },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  rowPressed: {
    opacity: 0.7,
  },
  rowIcon: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTx: {
    flex: 1,
    minWidth: 0,
  },
  rowName: {
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 20,
    color: rd.text,
  },
  rowSub: {
    marginTop: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
});
