import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useCalloutActions } from '../../app/hooks.ts';
import type { Callout } from '../../core/callouts.ts';
import { terminalKey } from '../../core/index.ts';
import { ProgramIcon, fontFamilies, rd, rdRadii } from '../../ui';
import { useLinks } from '../agent/useLinks.ts';
import { DecisionBlock } from './DecisionBlock.tsx';
import { LinkNotice, InlineRichText } from './RichText.tsx';
import {
  calloutAge,
  leadOf,
  programKey,
  withAlpha,
} from './model.ts';
import { useCalloutAgent } from './useAgents.ts';
import { useNow } from './useNow.ts';

export interface DecisionCardProps {
  machineId: string;
  machineName: string;
  callout: Callout;
  online: boolean;
  onPress?: () => void;
}

export function DecisionCard({
  machineId,
  machineName,
  callout,
  online,
  onPress,
}: DecisionCardProps) {
  const actions = useCalloutActions();
  const agent = useCalloutAgent(machineId, callout.agent, machineName);
  const now = useNow();
  const { onLink, message } = useLinks(terminalKey(machineId, callout.agent));
  const lead = leadOf(callout.body);
  const showBand = agent.present && agent.spaceName.length > 0;
  const program = agent.present ? programKey(agent.program) : '';

  return (
    <Pressable
      style={styles.card}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      {showBand ? (
        <View
          style={[
            styles.band,
            { backgroundColor: withAlpha(agent.spaceColor, 0.3) },
          ]}
        >
          <Text style={styles.bandText}>{agent.spaceName}</Text>
        </View>
      ) : null}
      <View style={styles.in}>
        <View style={styles.who}>
          {program ? (
            <View style={styles.logo}>
              <ProgramIcon program={program} size={13} />
            </View>
          ) : null}
          <Text style={styles.whoText}>{agent.title}</Text>
        </View>
        <Text style={styles.ckind}>Decision</Text>
        <InlineRichText
          text={callout.title}
          style={styles.q}
          onLink={onLink}
        />
        {lead ? (
          <InlineRichText text={lead} style={styles.clead} onLink={onLink} />
        ) : null}
        <DecisionBlock
          key={callout.id}
          options={callout.options ?? []}
          multiple={callout.multiple}
          disabled={!online}
          onAnswer={(answer) => actions.answer(machineId, callout.id, answer)}
          onCloseDecision={() => actions.close(machineId, callout.id)}
        />
        <Text style={styles.meta}>
          {machineName} {'\u00b7'} {calloutAge(callout.created_at, now)}
        </Text>
        {!online ? (
          <Text style={[styles.meta, styles.offline]}>
            {machineName} is offline
          </Text>
        ) : null}
        <LinkNotice message={message} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: rdRadii.card,
    backgroundColor: rd.card,
    overflow: 'hidden',
  },
  band: {
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  bandText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13,
    lineHeight: 18,
    color: rd.text,
  },
  in: {
    paddingTop: 11,
    paddingHorizontal: 16,
    paddingBottom: 13,
  },
  who: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  logo: {
    width: 16,
    height: 16,
    marginTop: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  whoText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: rd.dim,
    flexShrink: 1,
  },
  ckind: {
    marginTop: 9,
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: rd.needs,
  },
  q: {
    marginTop: 2,
    fontFamily: fontFamilies.medium,
    fontSize: 15.5,
    lineHeight: 21,
    color: rd.text,
  },
  clead: {
    marginTop: 5,
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: rd.muted,
  },
  meta: {
    marginTop: 10,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  offline: {
    marginTop: 2,
  },
});
