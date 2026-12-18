import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { Icon, fontFamilies, rd } from '../../ui';
import { pickedAnswer, togglePick } from '../../core/callouts.ts';
import { withAlpha } from './model';

export interface DecisionBlockProps {
  options: string[];
  /** The user may tick more than one option. */
  multiple?: boolean;
  disabled?: boolean;
  onAnswer: (answer: string) => Promise<void> | void;
  onCloseDecision: () => Promise<void> | void;
  onDone?: () => void;
}

export function DecisionBlock({
  options,
  multiple = false,
  disabled = false,
  onAnswer,
  onCloseDecision,
  onDone,
}: DecisionBlockProps) {
  const [picked, setPicked] = useState<string[]>([]);
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (!writing || disabled) return;
    inputRef.current?.focus();
  }, [disabled, writing]);

  const pickOption = (option: string) => {
    if (disabled || busy) return;
    setPicked((current) => togglePick(current, option, multiple));
    setWriting(false);
  };

  const startWriting = () => {
    if (disabled || busy) return;
    setWriting(true);
    setPicked([]);
  };

  const cancel = () => {
    setWriting(false);
    setPicked([]);
    setText('');
    inputRef.current?.blur();
  };

  const send = async () => {
    const answer = writing ? text.trim() : pickedAnswer(options, picked);
    if (!answer || disabled || busy) return;
    setBusy(true);
    try {
      await onAnswer(answer);
      setBusy(false);
      onDone?.();
    } catch {
      setBusy(false);
    }
  };

  const closeDecision = async () => {
    if (disabled || busy) return;
    setBusy(true);
    try {
      await onCloseDecision();
      setBusy(false);
      onDone?.();
    } catch {
      setBusy(false);
    }
  };

  const active = writing || picked.length > 0;
  const otherLabel = options.length > 0 ? 'Other answer' : 'Answer';
  const controlsDisabled = disabled || busy;

  return (
    <View>
      {options.length > 0 ? (
        <View style={[styles.opts, disabled ? styles.disabled : null]}>
          {options.map((option) => {
            const on = picked.includes(option);
            return (
              <Pressable
                key={option}
                style={[styles.opt, multiple ? styles.optRow : null, on ? styles.optOn : null]}
                onPress={(event) => {
                  event.stopPropagation?.();
                  pickOption(option);
                }}
                disabled={controlsDisabled}
                accessibilityRole={multiple ? 'checkbox' : 'button'}
                accessibilityState={
                  multiple
                    ? { checked: on, disabled: controlsDisabled }
                    : { selected: on, disabled: controlsDisabled }
                }
              >
                {multiple ? (
                  <View style={[styles.box, on ? styles.boxOn : null]}>
                    {on ? <Icon name="check" size={12} color={rd.phone} /> : null}
                  </View>
                ) : null}
                <Text style={[styles.optText, multiple ? styles.optTextBox : null]}>
                  {option}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {writing ? (
        <TextInput
          ref={inputRef}
          style={[styles.textarea, disabled ? styles.disabled : null]}
          value={text}
          onChangeText={setText}
          multiline
          editable={!disabled}
          placeholder="Your answer"
          placeholderTextColor={rd.faint}
          selectionColor={rd.needs}
          textAlignVertical="top"
        />
      ) : null}

      <View style={[styles.drow, disabled ? styles.disabled : null]}>
        {active ? (
          <>
            <Pressable
              style={[styles.button, styles.send]}
              onPress={(event) => {
                event.stopPropagation?.();
                void send();
              }}
              disabled={controlsDisabled}
              accessibilityRole="button"
            >
              <Text style={[styles.buttonText, styles.sendText]}>Send</Text>
            </Pressable>
            <Pressable
              style={styles.button}
              onPress={(event) => {
                event.stopPropagation?.();
                cancel();
              }}
              disabled={controlsDisabled}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>Cancel</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Pressable
              style={styles.button}
              onPress={(event) => {
                event.stopPropagation?.();
                startWriting();
              }}
              disabled={controlsDisabled}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>{otherLabel}</Text>
            </Pressable>
            <Pressable
              style={styles.button}
              onPress={(event) => {
                event.stopPropagation?.();
                void closeDecision();
              }}
              disabled={controlsDisabled}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>Close</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  opts: {
    marginTop: 11,
    flexDirection: 'column',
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
  optOn: {
    borderColor: rd.needs,
    backgroundColor: withAlpha(rd.needs, 0.14),
  },
  optRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  box: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: {
    borderColor: rd.needs,
    backgroundColor: rd.needs,
  },
  optTextBox: {
    flex: 1,
  },
  optText: {
    fontFamily: fontFamilies.medium,
    fontSize: 14,
    lineHeight: 19,
    color: rd.text,
    textAlign: 'left',
  },
  textarea: {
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
  disabled: {
    opacity: 0.5,
  },
});
