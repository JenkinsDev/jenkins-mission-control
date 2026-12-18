import { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  useCalloutActions,
  useCallouts,
  useCore,
  useInbox,
} from '../../app/hooks.ts';
import { useNav } from '../../app/routes.ts';
import { answeredOptions, type Callout } from '../../core/callouts.ts';
import { terminalKey } from '../../core/index.ts';
import {
  ProgramIcon,
  Sheet,
  fontFamilies,
  rd,
} from '../../ui';
import { useLinks } from '../agent/useLinks.ts';
import { DecisionBlock } from './DecisionBlock.tsx';
import { CalloutBody, InlineRichText, LinkNotice } from './RichText.tsx';
import {
  calloutAge,
  calloutState,
  calloutStateColor,
  calloutStateWeight,
  programKey,
  replyMessage,
  withAlpha,
} from './model.ts';
import { useCalloutAgent } from './useAgents.ts';
import { useNow } from './useNow.ts';

export interface CalloutSheetProps {
  machineId: string;
  callout: Callout;
  onClose: () => void;
}


export function CalloutSheet({ machineId, callout, onClose }: CalloutSheetProps) {
  const [view, setView] = useState<Callout>(callout);
  useEffect(() => {
    setView(callout);
  }, [callout.id]);

  const calloutsSnapshot = useCallouts();
  const inbox = useInbox();
  const core = useCore();
  const nav = useNav();
  const actions = useCalloutActions();
  const now = useNow();

  const machine = calloutsSnapshot.machines.find(
    (entry) => entry.machineId === machineId,
  );
  const machineName =
    machine?.machineName ??
    inbox.machines.find((entry) => entry.id === machineId)?.name ??
    core.connection(machineId)?.getSnapshot().environment.name ??
    machineId;
  const online = machine
    ? machine.online
    : core.connection(machineId)?.getSnapshot().status === 'online';
  const agent = useCalloutAgent(machineId, view.agent, machineName);
  const { onLink, message } = useLinks(terminalKey(machineId, view.agent));

  const state = calloutState(view);
  const open = view.kind === 'decision' && !view.closed_at;
  const options = view.options ?? [];
  const chosen = view.answer ? answeredOptions(options, view.answer, view.multiple === true) : [];
  const program = agent.present ? programKey(agent.program) : '';
  const metaText = `${agent.present && agent.spaceName ? `${agent.spaceName} \u00b7 ` : ''}${machineName} \u00b7 ${calloutAge(view.created_at, now)}`;

  const [reply, setReply] = useState('');
  // Sending a reply or opening the chat slides the sheet out before it closes.
  const [closing, setClosing] = useState(false);
  const requestClose = useCallback(() => setClosing(true), []);

  useEffect(() => {
    if (view.kind !== 'note' || view.read_at !== null || !online) return;
    void actions.markRead(machineId, view.id).catch(() => {});
  }, [actions.markRead, machineId, online, view.id, view.kind, view.read_at]);

  const sendReply = async () => {
    const value = reply.trim();
    if (!value || !online) return;
    try {
      core.outbox.enqueue({
        environment: machineId,
        terminal: view.agent,
        text: replyMessage(view, value),
      });
    } catch {
      return;
    }
    if (view.read_at === null) {
      try {
        await actions.markRead(machineId, view.id);
      } catch {
        // The reply is already queued.
      }
    }
    setReply('');
    requestClose();
  };

  const openChat = () => {
    nav.agent({ environment: machineId, terminal: view.agent });
    requestClose();
  };

  return (
    <Sheet onClose={onClose} closing={closing}>
        <View style={styles.cdh}>
          <Text
            style={[
              styles.cst,
              {
                color: calloutStateColor(state.kind),
                fontFamily: fontFamilies[calloutStateWeight(state.kind)],
              },
            ]}
          >
            {state.sheetLabel}
          </Text>
        </View>
        <InlineRichText text={view.title} style={styles.ct} onLink={onLink} />
        <View style={styles.cwho}>
          {program ? (
            <View style={styles.logo}>
              <ProgramIcon program={program} size={13} />
            </View>
          ) : null}
          <Text style={styles.cwhoText}>{agent.title}</Text>
        </View>
        <Text style={styles.meta}>{metaText}</Text>
        {!online ? (
          <Text style={[styles.meta, styles.offline]}>
            {machineName} is offline
          </Text>
        ) : null}
        <CalloutBody text={view.body} onLink={onLink} />
        <LinkNotice message={message} />

        {open ? (
          <View style={styles.crow}>
            <Text style={styles.cl}>Your answer</Text>
            <DecisionBlock
              key={view.id}
              options={options}
              multiple={view.multiple}
              disabled={!online}
              onAnswer={(answer) => actions.answer(machineId, view.id, answer)}
              onCloseDecision={() => actions.close(machineId, view.id)}
              onDone={requestClose}
            />
          </View>
        ) : view.kind === 'decision' ? (
          view.answer ? (
            <View style={styles.crow}>
              <Text style={styles.cl}>Your answer</Text>
              {options.length > 0 ? (
                <View style={styles.optsDone}>
                  {options.map((option) => {
                    const on = chosen.includes(option);
                    return (
                      <View
                        key={option}
                        style={[styles.optDone, on ? styles.optDoneOn : null]}
                      >
                        <Text
                          style={[
                            styles.optDoneText,
                            on ? styles.optDoneTextOn : null,
                          ]}
                        >
                          {option}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ) : null}
              {chosen.length > 0 ? null : (
                <Text style={styles.ans}>{view.answer}</Text>
              )}
            </View>
          ) : (
            <View style={styles.crow}>
              <Text style={styles.cmsg}>
                You closed this without an answer.
              </Text>
            </View>
          )
        ) : null}

        {!open ? (
          agent.present ? (
            <View style={styles.crow}>
              <Text style={[styles.cl, styles.clReply]}>
                Reply to {agent.title}
              </Text>
              <TextInput
                style={[
                  styles.replyInput,
                  !online ? styles.disabled : null,
                ]}
                value={reply}
                onChangeText={setReply}
                multiline
                editable={online}
                placeholder="Your reply goes to the agent's chat"
                placeholderTextColor={rd.faint}
                selectionColor={rd.needs}
                textAlignVertical="top"
              />
              <Pressable
                style={[styles.go, !online ? styles.disabled : null]}
                onPress={() => void sendReply()}
                disabled={!online}
                accessibilityRole="button"
              >
                <Text style={styles.goText}>Send reply</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.crow}>
              <Text style={styles.cmsg}>
                This agent's terminal is closed, so you can't reply.
              </Text>
            </View>
          )
        ) : null}

        {agent.present ? (
          <Pressable
            style={styles.ghost}
            onPress={openChat}
            accessibilityRole="button"
          >
            <Text style={styles.ghostText}>
              Open the chat where this was posted
            </Text>
          </Pressable>
        ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  cdh: {},
  cst: {
    fontSize: 12.5,
    lineHeight: 17,
  },

  ct: {
    marginTop: 4,
    marginBottom: 6,
    fontFamily: fontFamilies.semiBold,
    fontSize: 20,
    lineHeight: 26,
    color: rd.text,
  },
  // .cwho's 2px top margin collapses with .ct's 6px bottom margin in the mock.
  cwho: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  logo: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cwhoText: {
    fontFamily: fontFamilies.regular,
    fontSize: 13.5,
    lineHeight: 18,
    color: rd.muted,
    flexShrink: 1,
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
  crow: {
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  cl: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
  },
  clReply: {
    marginBottom: 6,
  },
  cmsg: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.dim,
  },
  optsDone: {
    marginTop: 6,
    flexDirection: 'column',
    gap: 6,
  },
  optDone: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.1)',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  optDoneOn: {
    borderColor: rd.needs,
    backgroundColor: withAlpha(rd.needs, 0.14),
  },
  optDoneText: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 19,
    color: rd.muted,
    textAlign: 'left',
  },
  optDoneTextOn: {
    color: rd.text,
  },
  ans: {
    marginTop: 10,
    fontFamily: fontFamilies.medium,
    fontSize: 15,
    lineHeight: 19,
    color: rd.text,
  },
  replyInput: {
    marginTop: 8,
    minHeight: 70,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    paddingVertical: 10,
    paddingHorizontal: 12,
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    color: rd.text,
  },
  go: {
    marginTop: 23,
    height: 50,
    borderRadius: 12,
    backgroundColor: '#e9e7f3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goText: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15.5,
    lineHeight: 20,
    color: '#11121c',
  },
  ghost: {
    marginTop: 8,
    height: 42,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostText: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 18,
    color: rd.text,
  },
  disabled: {
    opacity: 0.5,
  },
});
