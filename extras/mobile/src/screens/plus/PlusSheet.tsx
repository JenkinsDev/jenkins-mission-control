import { useEffect, type ReactNode } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import type { NewParams } from '../../app/routes';
import { fontFamilies } from '../../ui/theme';
import { Sheet } from '../../ui/Sheet';
import { rd } from '../../ui/tokens';
import { NewAgentForm } from './NewAgentForm';
import { NewCardForm } from './NewCardForm';
import { NewMachineForm } from './NewMachineForm';
import { NewSpaceForm } from './NewSpaceForm';

export type PlusForm = 'agent' | 'space' | 'card' | 'machine';

export interface PlusSheetProps {
  open: boolean;
  form: PlusForm | null;
  agentKey: number;
  agentParams: NewParams;
  onFormChange(form: PlusForm | null): void;
  onOpenAgent(): void;
  onClose(): void;
}

function AgentIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 7l5 5-5 5M12 18h7"
        stroke="#f1eff8"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function SpaceIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Rect
        x={4}
        y={4}
        width={16}
        height={16}
        rx={4}
        stroke="#f1eff8"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Path
        d="M12 9v6M9 12h6"
        stroke="#f1eff8"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function CardIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Rect
        x={4}
        y={5}
        width={16}
        height={14}
        rx={3}
        stroke="#f1eff8"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Path
        d="M8 10h8M8 14h5"
        stroke="#f1eff8"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

// Lucide "monitor".
function MachineIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Rect
        x={2}
        y={3}
        width={20}
        height={14}
        rx={2}
        stroke="#f1eff8"
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Path
        d="M8 21h8M12 17v4"
        stroke="#f1eff8"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ChooserRow({
  icon,
  title,
  description,
  onPress,
  label,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  onPress: () => void;
  label: string;
}) {
  return (
    <Pressable
      style={styles.choice}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <View style={styles.choiceIcon}>{icon}</View>
      <View style={styles.choiceText}>
        <Text style={styles.choiceTitle}>{title}</Text>
        <Text style={styles.choiceDescription}>{description}</Text>
      </View>
    </Pressable>
  );
}

function Chooser({
  onOpenAgent,
  onFormChange,
}: {
  onOpenAgent(): void;
  onFormChange(form: PlusForm | null): void;
}) {
  return (
    <>
      <Text style={styles.chooserTitle}>Start something</Text>
      <ChooserRow
        icon={<AgentIcon />}
        title="New agent"
        description="Pick a machine and a space, the agent and model, and its first message."
        onPress={onOpenAgent}
        label="New agent"
      />
      <ChooserRow
        icon={<SpaceIcon />}
        title="New space"
        description="Name a space and pick its folder."
        onPress={() => onFormChange('space')}
        label="New space"
      />
      <ChooserRow
        icon={<CardIcon />}
        title="New card"
        description="Add a card to a kanban board."
        onPress={() => onFormChange('card')}
        label="New card"
      />
      <ChooserRow
        icon={<MachineIcon />}
        title="New machine"
        description="Pair a computer running Mission Control."
        onPress={() => onFormChange('machine')}
        label="New machine"
      />
    </>
  );
}

export function PlusSheet({
  open,
  form,
  agentKey,
  agentParams,
  onFormChange,
  onOpenAgent,
  onClose,
}: PlusSheetProps) {
  // Back on a form goes to the chooser before it closes the sheet. This listener is added
  // after the Sheet's own, so Android calls it first.
  useEffect(() => {
    if (!open || form === null) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onFormChange(null);
      return true;
    });
    return () => subscription.remove();
  }, [open, form, onFormChange]);

  if (!open) return null;

  const back = () => onFormChange(null);

  let content: ReactNode;
  if (form === 'agent') {
    content = <NewAgentForm key={agentKey} params={agentParams} onBack={back} onDone={onClose} />;
  } else if (form === 'card') {
    content = <NewCardForm onBack={back} onDone={onClose} />;
  } else if (form === 'machine') {
    content = <NewMachineForm onBack={back} onDone={onClose} />;
  } else if (form === 'space') {
    content = <NewSpaceForm onBack={back} onDone={onClose} />;
  } else {
    content = <Chooser onOpenAgent={onOpenAgent} onFormChange={onFormChange} />;
  }

  return <Sheet onClose={onClose}>{content}</Sheet>;
}

const styles = StyleSheet.create({
  chooserTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 20,
    lineHeight: 26,
    color: rd.text,
    marginBottom: 2,
  },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    width: '100%',
    padding: 14,
    marginTop: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  choiceIcon: {
    width: 42,
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 2,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  choiceText: {
    flex: 1,
    minWidth: 0,
  },
  choiceTitle: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 15.5,
    lineHeight: 21,
    color: rd.text,
  },
  choiceDescription: {
    marginTop: 2,
    fontFamily: fontFamilies.regular,
    fontSize: 13,
    lineHeight: 18,
    color: rd.dim,
  },
});
