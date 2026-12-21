import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { terminalKey } from '../../core/index.ts';
import { ProgramIcon, fontFamilies, rd } from '../../ui';
import { minTouch } from '../../ui/theme.ts';
import { useLinks } from '../agent/useLinks.ts';
import { InlineRichText, LinkNotice } from '../callouts/RichText.tsx';
import { agentAge, programKey } from '../callouts/model.ts';
import type { AgentView } from '../callouts/useAgents.ts';
import { StatusDot } from '../environments/StatusDot.tsx';
import { MachineBadge, type MachineKind } from '../machines/MachineFilter.tsx';
import {
  visibleHelpers,
  type CalloutsLink,
  type HomeHelper,
  type HomeSectionKey,
} from './model.ts';

/**
 * A lead's helpers, drawn under its card with a line above. Three show; the rest
 * fold behind "+N more". Each helper opens its own terminal, never the lead's.
 */
export function HelperList({
  helpers,
  expanded,
  onToggle,
  onOpen,
}: {
  helpers: readonly HomeHelper[];
  expanded: boolean;
  onToggle: () => void;
  onOpen: (helper: HomeHelper) => void;
}) {
  if (helpers.length === 0) return null;
  const { shown, moreLabel } = visibleHelpers(helpers, expanded);
  return (
    <View style={styles.helpers}>
      {shown.map((helper) => (
        <Pressable
          key={helper.key}
          style={({ pressed }) => [styles.helper, pressed ? styles.pressed : null]}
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
          style={({ pressed }) => [styles.more, pressed ? styles.pressed : null]}
          onPress={onToggle}
          accessibilityRole="button"
        >
          <Text style={styles.moreText}>{moreLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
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
    <View style={styles.emptyCard}>
      <Text style={styles.empty}>{text}</Text>
    </View>
  );
}

function LaneMark({ lane }: { lane: HomeSectionKey }) {
  return (
    <View style={styles.smark}>
      <View style={[styles.smarkInner, styles[`mark_${lane}`]]} />
    </View>
  );
}

export interface AgentCardProps {
  agent: AgentView;
  lane: HomeSectionKey;
  machineKind: MachineKind | undefined;
  tool: string;
  openDecisions: number;
  now: number;
  onPress: () => void;
  helpers: readonly HomeHelper[];
  expanded: boolean;
  onToggleHelpers: () => void;
  onOpenHelper: (helper: HomeHelper) => void;
}

/** An agent card matching the desktop Inbox card, drawn on the phone's solid card. */
export function AgentCard({
  agent,
  lane,
  machineKind,
  tool,
  openDecisions,
  now,
  onPress,
  helpers,
  expanded,
  onToggleHelpers,
  onOpenHelper,
}: AgentCardProps) {
  const { onLink, message } = useLinks(terminalKey(agent.machineId, agent.address));
  const program = agent.present ? programKey(agent.program) : '';
  // An unnamed tab is only a number. The card's title already says what the agent is doing.
  const tabName = /^\d+$/.test(agent.tabName) ? '' : agent.tabName;
  const where =
    agent.spaceName && tabName
      ? `${agent.spaceName} \u203a ${tabName}`
      : agent.spaceName || tabName;
  const meta = [...[where, tool].filter(Boolean), agentAge(agent.since, now)].join(' \u00b7 ');
  const question = agent.message ?? '';
  const stalled = lane === 'needs' && agent.status === 'stalled';
  const decisionText =
    openDecisions === 1
      ? '1 decision is waiting for you'
      : `${openDecisions} decisions are waiting for you`;

  return (
    <View style={[styles.agentCard, agent.offline ? styles.offlineCard : null]}>
      {machineKind ? <MachineBadge kind={machineKind} style={styles.agentBadge} /> : null}
      <Pressable
        style={[styles.agentMain, helpers.length > 0 ? styles.agentMainWithHelpers : null]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${agent.title}${agent.offline ? ', Offline' : ''}`}
      >
        <View style={styles.agentHd}>
          <LaneMark lane={lane} />
          <View style={[styles.tx, machineKind ? styles.txWithBadge : null]}>
            <Text
              style={[styles.agentName, lane === 'idle' ? styles.agentNameIdle : null]}
              numberOfLines={2}
            >
              {agent.title}
            </Text>
            <View style={styles.am}>
              {program ? (
                <View style={styles.logo}>
                  <ProgramIcon program={program} size={13} />
                </View>
              ) : null}
              <Text style={styles.agentMeta} numberOfLines={2}>
                {meta}
              </Text>
            </View>
            {agent.offline ? <Text style={styles.agentMeta}>Offline</Text> : null}
          </View>
        </View>
        {openDecisions > 0 ? (
          <View style={styles.doing}>
            <Text style={styles.doingText}>{decisionText}</Text>
          </View>
        ) : stalled ? (
          <View style={styles.doing}>
            <Text style={[styles.doingText, styles.errored]}>Errored</Text>
          </View>
        ) : question ? (
          <View style={styles.doing}>
            <InlineRichText text={question} style={styles.doingText} onLink={onLink} />
          </View>
        ) : null}
        <LinkNotice message={message} />
        <View style={styles.acts}>
          <View style={styles.act}>
            <Text style={styles.actText}>Open</Text>
          </View>
        </View>
      </Pressable>
      {helpers.length > 0 ? (
        <View style={styles.subs}>
          <HelperList
            helpers={helpers}
            expanded={expanded}
            onToggle={onToggleHelpers}
            onOpen={onOpenHelper}
          />
        </View>
      ) : null}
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
  emptyCard: {
    borderRadius: 16,
    backgroundColor: rd.card,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  empty: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 18,
    color: rd.dim,
  },
  agentCard: {
    position: 'relative',
    borderRadius: 16,
    backgroundColor: rd.card,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    overflow: 'hidden',
  },
  offlineCard: {
    opacity: 0.55,
  },
  agentBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 1,
  },
  agentMain: {
    paddingTop: 13,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  agentMainWithHelpers: {
    paddingBottom: 0,
  },
  agentHd: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  smark: {
    width: 16,
    height: 21,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  smarkInner: {
    backgroundColor: 'transparent',
  },
  mark_needs: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: rd.needs,
  },
  mark_finished: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: rd.read,
  },
  mark_working: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    borderWidth: 2,
    borderColor: rd.running,
  },
  mark_idle: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    borderWidth: 1.5,
    borderColor: rd.idle,
  },
  tx: {
    flex: 1,
    minWidth: 0,
  },
  txWithBadge: {
    paddingRight: 30,
  },
  agentName: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    lineHeight: 21,
    color: rd.text,
  },
  agentNameIdle: {
    color: rd.muted,
  },
  am: {
    marginTop: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  logo: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agentMeta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
    flexShrink: 1,
  },
  doing: {
    marginTop: 7,
    marginLeft: 24,
  },
  doingText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: rd.text,
  },
  errored: {
    color: rd.stalled,
  },
  acts: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 11,
    marginLeft: 24,
  },
  act: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 13.5,
    lineHeight: 18,
    color: rd.text,
  },
  subs: {
    marginHorizontal: 14,
    paddingBottom: 12,
  },
  helpers: {
    marginTop: 12,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  helper: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    minHeight: 40,
    paddingVertical: 6,
  },
  helperDot: {
    marginTop: 5,
  },
  helperName: {
    fontFamily: fontFamilies.medium,
    fontSize: 13,
    lineHeight: 17,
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
});
