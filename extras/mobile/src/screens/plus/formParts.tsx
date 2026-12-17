import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, TextStyle, ViewStyle } from 'react-native';

import type { EnvironmentRecord } from '../../core/environments.ts';
import { fontFamilies } from '../../ui/theme';
import { rd } from '../../ui/tokens';
import { isSelectable } from '../new/rules.ts';
import { useMachineSummary } from '../new/useMachineSummary.ts';

// The pieces the + sheet's forms share, measured from the mock's .nsheet rules
// (features/phone-redesign/design/phone-ui-r29.html, the + sheet).

export function FormHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <>
      <Pressable
        style={formStyles.back}
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <Text style={formStyles.backText}>Back</Text>
      </Pressable>
      <Text style={formStyles.title} accessibilityRole="header">
        {title}
      </Text>
    </>
  );
}

export function FormLabel({ children }: { children: string }) {
  return <Text style={formStyles.label}>{children}</Text>;
}

export function Seg({ children }: { children: ReactNode }) {
  return <View style={formStyles.seg}>{children}</View>;
}

export function SegButton({
  label,
  on,
  disabled = false,
  lead,
  trail,
  onPress,
  accessibilityLabel,
}: {
  label: string;
  on: boolean;
  disabled?: boolean;
  lead?: ReactNode;
  /** Faint text after the label, such as the machine that tells two same-named boards apart. */
  trail?: string | null;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      style={[formStyles.segButton, on ? formStyles.segOn : null, disabled ? formStyles.disabled : null]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (trail ? `${label}, ${trail}` : label)}
      accessibilityState={{ selected: on, disabled }}
    >
      {lead}
      <Text style={formStyles.segText} numberOfLines={1} ellipsizeMode="tail">
        {label}
        {trail ? <Text style={formStyles.segTrail}>{` · ${trail}`}</Text> : null}
      </Text>
    </Pressable>
  );
}

// A machine in a form's Machine choice. A machine that can't be picked is disabled unless
// it is the one already picked.
export const MachineChip = memo(function MachineChip({
  environment,
  on,
  onSelect,
}: {
  environment: EnvironmentRecord;
  on: boolean;
  onSelect: (id: string) => void;
}) {
  const summary = useMachineSummary(environment.id);
  const selectable = isSelectable(summary.status);
  return (
    <SegButton
      label={environment.name}
      on={on}
      disabled={!selectable && !on}
      onPress={() => onSelect(environment.id)}
      accessibilityLabel={`${environment.name}, ${summary.detail}`}
    />
  );
});

export function GoButton({
  label,
  disabled = false,
  onPress,
  style,
}: {
  label: string;
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      style={[formStyles.go, disabled ? formStyles.disabled : null, style]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      <Text style={formStyles.goText}>{label}</Text>
    </Pressable>
  );
}

export function FormText({
  children,
  tone = 'dim',
  style,
}: {
  children: string;
  tone?: 'dim' | 'error';
  style?: StyleProp<TextStyle>;
}) {
  return (
    <Text style={[formStyles.hint, tone === 'error' ? formStyles.error : null, style]}>
      {children}
    </Text>
  );
}

export const formStyles = StyleSheet.create({
  back: {
    alignSelf: 'flex-start',
    paddingBottom: 6,
  },
  backText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13.5,
    lineHeight: 18,
    color: rd.dim,
  },
  // h3 margin-bottom 10 collapses into the first label's margin-top 14, so the label's 14 wins.
  title: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 20,
    lineHeight: 26,
    color: rd.text,
  },
  label: {
    marginTop: 14,
    marginBottom: 7,
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  seg: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  segButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    maxWidth: '100%',
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  segOn: {
    borderColor: 'rgba(255,255,255,0.55)',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  segText: {
    flexShrink: 1,
    fontFamily: fontFamilies.medium,
    fontSize: 13.5,
    lineHeight: 18,
    color: rd.text,
  },
  segTrail: {
    color: rd.faint,
  },
  // .seg .sq, the space's colour.
  square: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },
  // .findf: the dashed Find a folder chip.
  find: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 9,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.22)',
  },
  findText: {
    fontFamily: fontFamilies.medium,
    fontSize: 13.5,
    lineHeight: 18,
    color: rd.muted,
  },
  // The 16 dp .logo box holding a 13 dp program logo.
  logo: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    height: 43,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    lineHeight: 19,
    color: rd.text,
  },
  // The mock's .sh textarea rule wins over .nsheet textarea: 14px text, 70 tall, 8 above.
  textarea: {
    minHeight: 70,
    marginTop: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 18,
    color: rd.text,
  },
  go: {
    width: '100%',
    height: 50,
    marginTop: 18,
    borderRadius: 12,
    backgroundColor: '#e9e7f3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // In the mock the textarea is inline, and its line box adds 5 under it: Start sits 23 below.
  goAfterTextarea: {
    marginTop: 23,
  },
  goText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15.5,
    lineHeight: 21,
    color: '#11121c',
  },
  disabled: {
    opacity: 0.5,
  },
  hint: {
    marginTop: 8,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  error: {
    color: rd.needs,
  },
});
