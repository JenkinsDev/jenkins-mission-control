import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useCalloutActions } from '../../app/hooks.ts';
import type { Callout } from '../../core/callouts.ts';
import { terminalKey } from '../../core/index.ts';
import { ProgramIcon, fontFamilies, rd } from '../../ui';
import { useLinks } from '../agent/useLinks.ts';
import { MachineIcon } from '../environments/MachineIcon.tsx';
import { MachineBadge, type MachineKind } from '../machines/MachineFilter.tsx';
import type { AgentView } from './agents.ts';
import type { CalloutItem } from './lanes.ts';
import { InlineRichText, LinkNotice } from './RichText.tsx';
import {
  calloutAge,
  calloutState,
  calloutStateColor,
  calloutStateWeight,
  leadOf,
  programKey,
  withAlpha,
} from './model.ts';
import { useCalloutAgent } from './useAgents.ts';

// Cards on the Callouts page, from round 32's phone A (.ac, .clist and .cr).

/** "Mission Control · MC-43": the agent's space and the callout's card, when known. */
function whereOf(agent: AgentView, callout: Callout): string {
  const space = agent.present ? agent.spaceName : '';
  return [space, callout.card ?? ''].filter(Boolean).join(' \u00b7 ');
}

function Who({
  agent,
  extra,
  badge,
}: {
  agent: AgentView;
  extra?: string;
  badge?: boolean;
}) {
  const program = agent.present ? programKey(agent.program) : '';
  return (
    <View style={[styles.who, badge ? styles.whoWithBadge : null]}>
      {program ? (
        <View style={styles.logo}>
          <ProgramIcon program={program} size={13} />
        </View>
      ) : null}
      <Text style={styles.whoText} numberOfLines={1}>
        {agent.title}
      </Text>
      {extra ? (
        <Text style={[styles.whoText, styles.whoExtra]} numberOfLines={1}>
          {'\u00b7'} {extra}
        </Text>
      ) : null}
    </View>
  );
}

export function LaneEmpty({ text }: { text: string }) {
  return (
    <View style={styles.card}>
      <Text style={styles.empty}>{text}</Text>
    </View>
  );
}

/** An open decision, answerable with one of its options from the card. */
export function LaneDecisionCard({
  item,
  machineKind,
  now,
  onOpen,
}: {
  item: CalloutItem;
  machineKind?: MachineKind;
  now: number;
  onOpen: () => void;
}) {
  const { machineId, machineName, online, callout } = item;
  const actions = useCalloutActions();
  const agent = useCalloutAgent(machineId, callout.agent, machineName);
  const { onLink, message } = useLinks(terminalKey(machineId, callout.agent));
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const options = callout.options ?? [];
  const space = agent.present ? agent.spaceName : '';
  const band = space ? whereOf(agent, callout) : '';
  const locked = !online || busy;

  const send = async () => {
    if (!picked || locked) return;
    setBusy(true);
    try {
      await actions.answer(machineId, callout.id, picked);
    } catch {
      // The card stays as it was, so the answer can be sent again.
    }
    setBusy(false);
  };

  return (
    <Pressable style={styles.card} onPress={onOpen} accessibilityRole="button">
      {machineKind ? <MachineBadge kind={machineKind} style={styles.cardBadge} /> : null}
      {band ? (
        <View style={[styles.band, { backgroundColor: withAlpha(agent.spaceColor, 0.3) }]}>
          <Text style={styles.bandText}>{band}</Text>
        </View>
      ) : null}
      <View style={styles.in}>
        <Who agent={agent} badge={machineKind !== undefined} />
        <InlineRichText text={callout.title} style={styles.q} onLink={onLink} />
        {options.length > 0 ? (
          <View style={[styles.opts, !online ? styles.disabled : null]}>
            {options.map((option) => {
              const on = picked === option;
              return (
                <Pressable
                  key={option}
                  style={[styles.opt, on ? styles.optOn : null]}
                  onPress={() => setPicked(on ? null : option)}
                  disabled={locked}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on, disabled: locked }}
                >
                  <Text style={styles.optText}>{option}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <View style={[styles.drow, !online ? styles.disabled : null]}>
          {picked ? (
            <Pressable
              style={[styles.button, styles.send]}
              onPress={() => void send()}
              disabled={locked}
              accessibilityRole="button"
            >
              <Text style={[styles.buttonText, styles.sendText]}>Send</Text>
            </Pressable>
          ) : (
            <Pressable
              style={styles.button}
              onPress={onOpen}
              disabled={!online}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>
                {options.length > 0 ? 'Other answer' : 'Answer'}
              </Text>
            </Pressable>
          )}
        </View>
        <Text style={styles.meta}>
          {machineName} {'\u00b7'} {calloutAge(callout.created_at, now)}
        </Text>
        {!online ? (
          <Text style={[styles.meta, styles.offline]}>{machineName} is offline</Text>
        ) : null}
        <LinkNotice message={message} />
      </View>
    </Pressable>
  );
}

/** An unread note: who posted it, its title and the first lines of its body. */
export function LaneNoteCard({
  item,
  machineKind,
  now,
  onOpen,
}: {
  item: CalloutItem;
  machineKind?: MachineKind;
  now: number;
  onOpen: () => void;
}) {
  const { machineId, machineName, online, callout } = item;
  const agent = useCalloutAgent(machineId, callout.agent, machineName);
  const { onLink, message } = useLinks(terminalKey(machineId, callout.agent));
  const lead = leadOf(callout.body);

  return (
    <Pressable
      style={[styles.card, !online ? styles.offlineCard : null]}
      onPress={onOpen}
      accessibilityRole="button"
    >
      {machineKind ? <MachineBadge kind={machineKind} style={styles.cardBadge} /> : null}
      <View style={styles.in}>
        <Who agent={agent} extra={whereOf(agent, callout)} badge={machineKind !== undefined} />
        <InlineRichText text={callout.title} style={styles.q} onLink={onLink} />
        {lead ? (
          <InlineRichText text={lead} style={styles.lead} onLink={onLink} numberOfLines={3} />
        ) : null}
        <Text style={styles.meta}>{calloutAge(callout.created_at, now)}</Text>
        {!online ? <Text style={[styles.meta, styles.offline]}>Offline</Text> : null}
        <LinkNotice message={message} />
      </View>
    </Pressable>
  );
}

function EarlierRow({
  item,
  machineKind,
  first,
  now,
  onOpen,
}: {
  item: CalloutItem;
  machineKind?: MachineKind;
  first: boolean;
  now: number;
  onOpen: () => void;
}) {
  const { machineId, machineName, online, callout } = item;
  const agent = useCalloutAgent(machineId, callout.agent, machineName);
  const { onLink, message } = useLinks(terminalKey(machineId, callout.agent));
  const state = calloutState(callout);
  const where = whereOf(agent, callout);

  return (
    <Pressable
      style={[styles.cr, first ? null : styles.crDivider, !online ? styles.offlineCard : null]}
      onPress={onOpen}
      accessibilityRole="button"
    >
      <InlineRichText text={callout.title} style={styles.crTitle} onLink={onLink} />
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
      <View style={styles.crMetaRow}>
        <Text style={[styles.crMeta, styles.crMetaText]}>
          {[agent.title, where, calloutAge(callout.created_at, now)].filter(Boolean).join(' \u00b7 ')}
        </Text>
        {machineKind ? <MachineIcon kind={machineKind} size={13} color={rd.faint} /> : null}
      </View>
      <LinkNotice message={message} />
    </Pressable>
  );
}

/** Answered decisions and read notes, in one card. */
export function EarlierList({
  items,
  machineKinds,
  now,
  onOpen,
}: {
  items: readonly CalloutItem[];
  machineKinds: ReadonlyMap<string, MachineKind>;
  now: number;
  onOpen: (item: CalloutItem) => void;
}) {
  return (
    <View style={styles.card}>
      {items.map((item, index) => (
        <EarlierRow
          key={`${item.machineId}:${item.callout.id}`}
          item={item}
          machineKind={machineKinds.get(item.machineId)}
          first={index === 0}
          now={now}
          onOpen={() => onOpen(item)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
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
  cardBadge: {
    position: 'absolute',
    top: 8,
    right: 10,
    zIndex: 1,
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
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  bandText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 11.5,
    lineHeight: 15,
    color: rd.muted,
  },
  in: {
    paddingTop: 11,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  who: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  whoWithBadge: {
    paddingRight: 30,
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
    flexShrink: 0,
  },
  whoExtra: {
    flexShrink: 1,
  },
  q: {
    marginTop: 6,
    fontFamily: fontFamilies.semiBold,
    fontSize: 15,
    lineHeight: 21,
    color: rd.text,
  },
  lead: {
    marginTop: 5,
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: rd.muted,
  },
  opts: {
    marginTop: 11,
    gap: 6,
  },
  opt: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  // color-mix(in srgb, #f0849a 14%, transparent)
  optOn: {
    borderColor: rd.needs,
    backgroundColor: withAlpha(rd.needs, 0.14),
  },
  optText: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 19,
    color: rd.text,
  },
  drow: {
    marginTop: 8,
    flexDirection: 'row',
    gap: 8,
  },
  button: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  send: {
    backgroundColor: rd.needs,
  },
  buttonText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 14,
    lineHeight: 18,
    color: rd.text,
  },
  sendText: {
    color: '#2a0d14',
  },
  meta: {
    marginTop: 3,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  offline: {
    marginTop: 2,
  },
  disabled: {
    opacity: 0.5,
  },
  cr: {
    paddingVertical: 11,
    paddingHorizontal: 16,
  },
  crDivider: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  crTitle: {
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
  crMetaRow: {
    marginTop: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  crMeta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
  },
  crMetaText: {
    flex: 1,
    minWidth: 0,
  },
});
