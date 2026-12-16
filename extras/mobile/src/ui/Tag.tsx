import type { StyleProp, ViewStyle } from 'react-native';
import { StyleSheet, Text, View } from 'react-native';

import { colors, typography } from './theme';

export type TagTone = 'default' | 'urgent' | 'high';

export interface TagProps {
  label: string;
  tone?: TagTone;
  style?: StyleProp<ViewStyle>;
}

export function Tag({ label, tone = 'default', style }: TagProps) {
  return (
    <View style={[styles.tag, style]}>
      <Text style={[styles.text, styles[`${tone}Text`]]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    alignSelf: 'flex-start',
  },
  text: {
    ...typography.smallMedium,
  },
  defaultText: {
    color: colors.muted,
  },
  urgentText: {
    color: colors.urgent,
  },
  highText: {
    color: colors.high,
  },
});
