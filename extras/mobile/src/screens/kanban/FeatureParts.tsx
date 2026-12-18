import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { Icon, fontFamilies, rd } from '../../ui/index';
import { lastActivityText, stateText } from './features.ts';
import type { Feature } from './types.ts';

// Pieces of the features UI shared by the Features sheet and the card's features, from
// version 3 of features-r2.html.

function DoneGlyph() {
  return (
    <Svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={rd.read} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={12} cy={12} r={9} />
      <Path d="m8.5 12.5 2.5 2.5 4.8-5.2" />
    </Svg>
  );
}

/** A feature's state: a teal dot and the open count, a blue check, or a clock in plain text. */
export function FeatureStateText({ feature, now }: { feature: Feature; now: number }) {
  const text = stateText(feature, now);
  if (feature.state === 'active') {
    return (
      <View style={styles.state}>
        <View style={styles.activeDot} />
        <Text style={styles.stateText}>{text}</Text>
      </View>
    );
  }
  if (feature.state === 'nothing_left') {
    return (
      <View style={styles.state}>
        <DoneGlyph />
        <Text style={[styles.stateText, styles.left]}>{text}</Text>
      </View>
    );
  }
  if (feature.state === 'stale') {
    return (
      <View style={styles.state}>
        <Icon name="clock" size={13} color={rd.dim} />
        <Text style={[styles.stateText, styles.stale]}>{text}</Text>
      </View>
    );
  }
  return <Text style={styles.stateText}>{text}</Text>;
}

export interface FeatureRowProps {
  feature: Feature;
  now: number;
  picked?: boolean;
  /** Shows the last activity line under the state. */
  showLast?: boolean;
  onPress: () => void;
  onMore?: () => void;
  /** A tick box on the right, for picking a card's features. */
  checked?: boolean;
  disabled?: boolean;
}

export function FeatureRow({
  feature,
  now,
  picked = false,
  showLast = false,
  onPress,
  onMore,
  checked,
  disabled = false,
}: FeatureRowProps) {
  const last = showLast ? lastActivityText(feature, now) : '';
  return (
    <Pressable
      style={[styles.row, disabled ? styles.disabled : null]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
      accessibilityState={checked === undefined ? { selected: picked } : { checked }}
      accessibilityLabel={feature.title}
    >
      <View style={styles.body}>
        <Text style={styles.title}>{feature.title}</Text>
        <View style={styles.line}>
          <FeatureStateText feature={feature} now={now} />
        </View>
        {last ? <Text style={[styles.line, styles.stateText]}>{last}</Text> : null}
      </View>
      {picked ? <Tick on /> : null}
      {checked !== undefined ? <Tick on={checked} /> : null}
      {onMore ? (
        <Pressable
          style={styles.more}
          onPress={onMore}
          accessibilityRole="button"
          accessibilityLabel={`About ${feature.title}`}
          hitSlop={4}
        >
          <Icon name="dots" size={18} color={rd.dim} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function Tick({ on }: { on: boolean }) {
  return (
    <View style={[styles.tick, on ? styles.tickOn : null]}>
      {on ? <Icon name="check" size={15} color="#11121c" /> : null}
    </View>
  );
}

export function SectionTitle({ title, count }: { title: string; count: number }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionText}>{title}</Text>
      <Text style={styles.sectionText}>{count}</Text>
    </View>
  );
}

export function SheetButton({
  label,
  icon,
  tone = 'plain',
  onPress,
  disabled = false,
}: {
  label: string;
  icon?: 'plus' | 'layers';
  tone?: 'plain' | 'go' | 'warn';
  onPress: () => void;
  disabled?: boolean;
}) {
  const color = tone === 'go' ? '#11121c' : tone === 'warn' ? rd.needs : rd.text;
  return (
    <Pressable
      style={[
        styles.button,
        tone === 'go' ? styles.buttonGo : tone === 'warn' ? styles.buttonWarn : null,
        disabled ? styles.disabled : null,
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {icon ? <Icon name={icon} size={16} color={color} /> : null}
      <Text style={[styles.buttonText, { color }, tone === 'go' ? styles.buttonTextGo : null]}>{label}</Text>
    </Pressable>
  );
}

export function BackLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable style={styles.back} onPress={onPress} accessibilityRole="button" accessibilityLabel={`Back to ${label}`}>
      <Icon name="back" size={16} color={rd.dim} />
      <Text style={styles.backText}>{label}</Text>
    </Pressable>
  );
}

export interface NewFeatureFormProps {
  busy: boolean;
  online: boolean;
  error: string | null;
  onCreate: (slug: string, title: string) => void;
}

/** Folder name and title. The server checks both and its message shows under the fields. */
export function NewFeatureForm({ busy, online, error, onCreate }: NewFeatureFormProps) {
  const [slug, setSlug] = useState('');
  const [title, setTitle] = useState('');
  const ready = slug.trim() && title.trim();
  return (
    <View>
      <Text style={styles.label}>Folder name</Text>
      <TextInput
        style={styles.input}
        value={slug}
        onChangeText={setSlug}
        placeholder="feature-flow"
        placeholderTextColor={rd.faint}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!busy}
      />
      <Text style={styles.label}>Title</Text>
      <TextInput
        style={styles.input}
        value={title}
        onChangeText={setTitle}
        placeholder="Feature flow"
        placeholderTextColor={rd.faint}
        editable={!busy}
      />
      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : (
        <Text style={styles.label}>The folder name is the folder under features/ in the repo.</Text>
      )}
      <SheetButton
        label="Create"
        tone="go"
        onPress={() => onCreate(slug.trim(), title.trim())}
        disabled={busy || !online || !ready}
      />
    </View>
  );
}

export const featureStyles = StyleSheet.create({
  heading: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 20,
    lineHeight: 26,
    color: rd.text,
    marginTop: 4,
    marginBottom: 6,
  },
  eyebrow: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  text: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: rd.muted,
    marginTop: 6,
    marginBottom: 4,
  },
  note: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 18,
    color: rd.faint,
    marginTop: 8,
  },
  error: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.needs,
    marginTop: 8,
  },
});

const styles = StyleSheet.create({
  state: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: rd.running,
  },
  stateText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  left: {
    fontFamily: fontFamilies.semiBold,
    color: rd.read,
  },
  stale: {
    fontFamily: fontFamilies.medium,
    color: rd.text,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  disabled: {
    opacity: 0.5,
  },
  body: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 20,
    color: rd.text,
  },
  line: {
    marginTop: 2,
  },
  more: {
    width: 36,
    height: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    // The dots icon stands up; the mock's is lying down.
    transform: [{ rotate: '90deg' }],
  },
  tick: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickOn: {
    backgroundColor: rd.done,
    borderColor: rd.done,
  },
  section: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 16,
    marginBottom: 2,
  },
  sectionText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    height: 46,
    marginTop: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  buttonGo: {
    backgroundColor: rd.done,
  },
  buttonWarn: {
    backgroundColor: 'rgba(240,132,154,0.16)',
  },
  buttonText: {
    fontFamily: fontFamilies.medium,
    fontSize: 14.5,
    lineHeight: 19,
  },
  buttonTextGo: {
    fontFamily: fontFamilies.semiBold,
  },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingVertical: 2,
    marginBottom: 2,
  },
  backText: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 19,
    color: rd.dim,
  },
  label: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
    marginTop: 12,
  },
  input: {
    height: 46,
    marginTop: 6,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.04)',
    fontFamily: fontFamilies.regular,
    fontSize: 15,
    color: rd.text,
  },
  error: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.needs,
    marginTop: 8,
  },
});
