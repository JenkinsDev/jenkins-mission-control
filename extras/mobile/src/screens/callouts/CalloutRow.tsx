import { Pressable, StyleSheet, Text } from 'react-native';

import type { Callout } from '../../core/callouts.ts';
import { terminalKey } from '../../core/index.ts';
import { fontFamilies, rd } from '../../ui';
import { useLinks } from '../agent/useLinks.ts';
import { InlineRichText, LinkNotice } from './RichText.tsx';
import {
  calloutAge,
  calloutState,
  calloutStateColor,
  calloutStateWeight,
} from './model.ts';
import { useCalloutAgent } from './useAgents.ts';
import { useNow } from './useNow.ts';

export interface CalloutRowProps {
  machineId: string;
  callout: Callout;
  onPress: () => void;
}

export function CalloutRow({ machineId, callout, onPress }: CalloutRowProps) {
  const agent = useCalloutAgent(machineId, callout.agent);
  const now = useNow();
  const { onLink, message } = useLinks(terminalKey(machineId, callout.agent));
  const state = calloutState(callout);

  return (
    <Pressable
      style={styles.cr}
      onPress={onPress}
      accessibilityRole="button"
    >
      <InlineRichText
        text={callout.title}
        style={styles.t}
        onLink={onLink}
      />
      <Text
        style={[
          styles.cst,
          {
            color: calloutStateColor(state.kind),
            fontFamily: fontFamilies[calloutStateWeight(state.kind)],
          },
        ]}
        numberOfLines={2}
        ellipsizeMode="tail"
      >
        {state.label}
      </Text>
      <Text style={styles.meta}>
        {agent.title} {'\u00b7'} {calloutAge(callout.created_at, now)}
      </Text>
      <LinkNotice message={message} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cr: {
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderRadius: 10,
    marginBottom: 6,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  t: {
    fontFamily: fontFamilies.medium,
    fontSize: 14.5,
    lineHeight: 19,
    color: rd.text,
  },
  cst: {
    marginTop: 3,
    fontSize: 12.5,
    lineHeight: 17,
  },
  meta: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
});
