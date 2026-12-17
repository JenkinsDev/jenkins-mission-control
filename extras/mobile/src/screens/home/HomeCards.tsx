import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { terminalKey } from '../../core/index.ts';
import { ProgramIcon, fontFamilies, rd, rdRadii } from '../../ui';
import { useLinks } from '../agent/useLinks.ts';
import { InlineRichText, LinkNotice } from '../callouts/RichText.tsx';
import {
  agentAge,
  programKey,
  withAlpha,
} from '../callouts/model.ts';
import type { AgentView } from '../callouts/useAgents.ts';
import type { CalloutsLink } from './model.ts';

function SpaceMark({ agent }: { agent: AgentView }) {
  const letter = Array.from(agent.spaceName.trim())[0]?.toUpperCase() ?? '?';
  return (
    <View style={[styles.mark, { backgroundColor: agent.spaceColor }]}>
      <Text style={styles.markText}>{letter}</Text>
    </View>
  );
}

function hasSpace(agent: AgentView): boolean {
  return agent.present && agent.spaceName.length > 0;
}

/** "2 decisions in Callouts": leads Needs you while decisions are open, and opens Callouts. */
export function CalloutsLinkRow({
  link,
  onPress,
}: {
  link: CalloutsLink;
  onPress: () => void;
}) {
  const icon = {
    fill: 'none',
    stroke: rd.needs,
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <Pressable
      style={styles.link}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${link.title}. ${link.subtitle}`}
    >
      <Svg width={20} height={20} viewBox="0 0 24 24">
        <Path d="m3 11 18-5v12L3 14v-3z" {...icon} />
        <Path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" {...icon} />
      </Svg>
      <View style={styles.linkTx}>
        <Text style={styles.linkTitle}>{link.title}</Text>
        <Text style={styles.linkSub}>{link.subtitle}</Text>
      </View>
      <Svg width={18} height={18} viewBox="0 0 24 24">
        <Path d="m9 18 6-6-6-6" {...icon} />
      </Svg>
    </Pressable>
  );
}

export function EmptyCard({ text }: { text: string }) {
  return (
    <View style={styles.card}>
      <Text style={styles.empty}>{text}</Text>
    </View>
  );
}

export function WaitingCard({
  agent,
  now,
  onPress,
}: {
  agent: AgentView;
  now: number;
  onPress: () => void;
}) {
  const { onLink, message } = useLinks(terminalKey(agent.machineId, agent.address));
  const program = agent.present ? programKey(agent.program) : '';
  const question = agent.message ?? '';

  return (
    <Pressable style={styles.card} onPress={onPress} accessibilityRole="button">
      {hasSpace(agent) ? (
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
        {question ? (
          <InlineRichText text={question} style={styles.q} onLink={onLink} />
        ) : null}
        <Text style={styles.meta}>
          {agent.machineName} {'\u00b7'} {agentAge(agent.since, now)}
        </Text>
        <LinkNotice message={message} />
      </View>
    </Pressable>
  );
}

export function StalledRow({
  agent,
  first,
  now,
  onPress,
}: {
  agent: AgentView;
  first: boolean;
  now: number;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.row, first ? null : styles.rowDivider]}
      onPress={onPress}
      accessibilityRole="button"
    >
      {hasSpace(agent) ? <SpaceMark agent={agent} /> : null}
      <View style={styles.tx}>
        <Text style={styles.nm}>{agent.title}</Text>
        <View style={styles.low}>
          <Text style={styles.why}>
            Errored {'\u00b7'} {agentAge(agent.since, now)}
          </Text>
          <Pressable
            style={styles.actButton}
            onPress={(event) => {
              event.stopPropagation?.();
              onPress();
            }}
            accessibilityRole="button"
          >
            <Text style={styles.actText}>Look</Text>
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

export function ReadAgentRow({
  agent,
  first,
  now,
  onPress,
}: {
  agent: AgentView;
  first: boolean;
  now: number;
  onPress: () => void;
}) {
  const finished = `finished ${agentAge(agent.since, now)}`;
  return (
    <Pressable
      style={[styles.row, first ? null : styles.rowDivider]}
      onPress={onPress}
      accessibilityRole="button"
    >
      {hasSpace(agent) ? <SpaceMark agent={agent} /> : null}
      <View style={styles.tx}>
        <Text style={styles.nm}>{agent.title}</Text>
        <Text style={[styles.meta, styles.metaRead]}>
          {agent.spaceName ? `${agent.spaceName} \u00b7 ` : ''}
          {finished}
        </Text>
      </View>
    </Pressable>
  );
}

export function RunningRow({
  agent,
  first,
  onPress,
}: {
  agent: AgentView;
  first: boolean;
  onPress: () => void;
}) {
  const program = programKey(agent.program);
  return (
    <Pressable
      style={[styles.row, first ? null : styles.rowDivider]}
      onPress={onPress}
      accessibilityRole="button"
    >
      {hasSpace(agent) ? <SpaceMark agent={agent} /> : null}
      <View style={styles.tx}>
        <Text style={styles.nm}>{agent.title}</Text>
        {agent.message ? <Text style={styles.msg}>{agent.message}</Text> : null}
        <View style={styles.runMeta}>
          {program ? (
            <View style={styles.logo}>
              <ProgramIcon program={program} size={13} />
            </View>
          ) : null}
          <Text style={styles.metaText}>
            {agent.spaceName
              ? `${agent.spaceName} \u00b7 ${agent.machineName}`
              : agent.machineName}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Round 32's .link: color-mix(in srgb, #f0849a 12%, rgba(17,18,30,.96)) computes to
  // rgba(45,32,45,0.965); the border is color-mix(#f0849a 30%, transparent).
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(45,32,45,0.965)',
    borderWidth: 1,
    borderColor: 'rgba(240,132,154,0.3)',
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  linkTx: {
    flex: 1,
    minWidth: 0,
  },
  linkTitle: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 18,
    color: rd.text,
  },
  linkSub: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  card: {
    borderRadius: rdRadii.card,
    backgroundColor: rd.card,
    overflow: 'hidden',
  },
  empty: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 18,
    color: rd.dim,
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
  q: {
    marginTop: 5,
    fontFamily: fontFamilies.medium,
    fontSize: 15.5,
    lineHeight: 21,
    color: rd.text,
  },
  meta: {
    marginTop: 3,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  metaRead: {
    marginTop: 2,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
    paddingTop: 13,
    paddingBottom: 13,
    paddingLeft: 16,
    paddingRight: 14,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  mark: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  markText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    lineHeight: 19,
    color: '#ffffff',
  },
  tx: {
    flex: 1,
    minWidth: 0,
  },
  nm: {
    fontFamily: fontFamilies.medium,
    fontSize: 14.5,
    lineHeight: 20,
    color: rd.text,
  },
  low: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  why: {
    flex: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.stalled,
  },
  actButton: {
    height: 30,
    paddingHorizontal: 13,
    borderRadius: 10,
    backgroundColor: rd.stalled,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  actText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13,
    lineHeight: 17,
    color: '#241806',
  },
  msg: {
    marginTop: 3,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: rd.dim,
  },
  runMeta: {
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
    flexShrink: 1,
  },
});
