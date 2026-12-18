import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { terminalKey } from '../../core/index.ts';
import { ProgramIcon, fontFamilies, rd, rdRadii } from '../../ui';
import { minTouch } from '../../ui/theme.ts';
import { useLinks } from '../agent/useLinks.ts';
import { InlineRichText, LinkNotice } from '../callouts/RichText.tsx';
import {
  agentAge,
  programKey,
  withAlpha,
} from '../callouts/model.ts';
import type { AgentView } from '../callouts/useAgents.ts';
import { StatusDot } from '../environments/StatusDot.tsx';
import { visibleHelpers, type CalloutsLink, type HomeHelper } from './model.ts';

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

/** Where a lead row's text starts, so its helpers line up under it. */
function rowIndent(agent: AgentView): number {
  return hasSpace(agent) ? 60 : 16;
}

/**
 * A lead's helpers, drawn under its row with a line down the left. Three show; the rest
 * fold behind "+N more". Each helper opens its own terminal, never the lead's.
 */
export function HelperList({
  helpers,
  expanded,
  indent,
  onToggle,
  onOpen,
}: {
  helpers: readonly HomeHelper[];
  expanded: boolean;
  indent: number;
  onToggle: () => void;
  onOpen: (helper: HomeHelper) => void;
}) {
  if (helpers.length === 0) return null;
  const { shown, moreLabel } = visibleHelpers(helpers, expanded);
  return (
    <View style={[styles.helpers, { marginLeft: indent }]}>
      {shown.map((helper) => (
        <Pressable
          key={helper.key}
          style={({ pressed }) => [
            styles.helper,
            pressed ? styles.pressed : null,
          ]}
          onPress={() => onOpen(helper)}
          accessibilityRole="button"
          accessibilityLabel={
            helper.message ? `${helper.name}. ${helper.message}` : helper.name
          }
        >
          <StatusDot status={helper.status} style={styles.helperDot} />
          <View style={styles.tx}>
            <Text style={styles.helperName} numberOfLines={2}>
              {helper.name}
            </Text>
            {helper.message ? (
              <Text style={styles.helperMsg} numberOfLines={2}>
                {helper.message}
              </Text>
            ) : null}
          </View>
        </Pressable>
      ))}
      {moreLabel ? (
        <Pressable
          style={({ pressed }) => [
            styles.more,
            pressed ? styles.pressed : null,
          ]}
          onPress={onToggle}
          accessibilityRole="button"
        >
          <Text style={styles.moreText}>{moreLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Renders a lead's helpers given where its text starts; null when it has none. */
export type RenderHelpers = (agent: AgentView, indent: number) => ReactNode;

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
  renderHelpers,
}: {
  agent: AgentView;
  now: number;
  onPress: () => void;
  renderHelpers: RenderHelpers;
}) {
  const { onLink, message } = useLinks(terminalKey(agent.machineId, agent.address));
  const program = agent.present ? programKey(agent.program) : '';
  const question = agent.message ?? '';

  return (
    <View style={styles.card}>
      <Pressable onPress={onPress} accessibilityRole="button">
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
      {renderHelpers(agent, 16)}
    </View>
  );
}

export function StalledRow({
  agent,
  first,
  now,
  onPress,
  renderHelpers,
}: {
  agent: AgentView;
  first: boolean;
  now: number;
  onPress: () => void;
  renderHelpers: RenderHelpers;
}) {
  return (
    <View style={first ? null : styles.rowDivider}>
      <Pressable
        style={styles.row}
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
      {renderHelpers(agent, rowIndent(agent))}
    </View>
  );
}

export function ReadAgentRow({
  agent,
  first,
  now,
  onPress,
  renderHelpers,
}: {
  agent: AgentView;
  first: boolean;
  now: number;
  onPress: () => void;
  renderHelpers: RenderHelpers;
}) {
  const finished = `finished ${agentAge(agent.since, now)}`;
  return (
    <View style={first ? null : styles.rowDivider}>
      <Pressable
        style={styles.row}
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
      {renderHelpers(agent, rowIndent(agent))}
    </View>
  );
}

export function RunningRow({
  agent,
  first,
  onPress,
  renderHelpers,
}: {
  agent: AgentView;
  first: boolean;
  onPress: () => void;
  renderHelpers: RenderHelpers;
}) {
  const program = programKey(agent.program);
  return (
    <View style={first ? null : styles.rowDivider}>
      <Pressable
        style={styles.row}
        onPress={onPress}
        accessibilityRole="button"
      >
        {hasSpace(agent) ? <SpaceMark agent={agent} /> : null}
        <View style={styles.tx}>
          <Text style={styles.nm}>{agent.title}</Text>
          {agent.message ? (
            <Text style={styles.msg}>{agent.message}</Text>
          ) : null}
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
      {renderHelpers(agent, rowIndent(agent))}
    </View>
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
  helpers: {
    marginTop: -6,
    marginRight: 14,
    marginBottom: 10,
    borderLeftWidth: 1.5,
    borderLeftColor: 'rgba(255,255,255,0.11)',
    paddingLeft: 12,
  },
  helper: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    minHeight: minTouch,
    paddingVertical: 6,
  },
  helperDot: {
    marginTop: 5,
  },
  helperName: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 18,
    color: rd.text,
  },
  helperMsg: {
    marginTop: 1,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  more: {
    minHeight: minTouch,
    justifyContent: 'center',
  },
  moreText: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  pressed: {
    opacity: 0.6,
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
