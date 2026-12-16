import { Button, Icon, Panel, Row, colors } from '../../ui';
import { lastSeenText } from './format';
import type { MachineSummary } from './useMachines';

export interface MachineNoticeProps {
  summary: MachineSummary;
  now: number;
  onRetry: (id: string) => void;
  onPair: () => void;
}

function capitalize(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

export function MachineNotice({ summary, now, onRetry, onPair }: MachineNoticeProps) {
  if (summary.status === 'unauthorised') {
    return (
      <Panel>
        <Row
          divider={false}
          leading={<Icon name="desk" size={20} color={colors.muted} />}
          title={`${summary.name} needs pairing again`}
          subtitle="Pair it again to read its usage."
          titleLines={3}
          descriptionLines={3}
          trailing={<Button label="Pair again" onPress={onPair} />}
        />
      </Panel>
    );
  }
  if (summary.status === 'offline') {
    const seen = lastSeenText(summary.seenAt, now);
    return (
      <Panel>
        <Row
          divider={false}
          leading={
            <Icon
              name={summary.platform === 'darwin' ? 'laptop' : 'desk'}
              size={20}
              color={colors.muted}
            />
          }
          title={`${summary.name} is offline`}
          subtitle={seen ? capitalize(seen) : "It isn't answering."}
          titleLines={3}
          descriptionLines={3}
          trailing={<Button label="Try again" onPress={() => onRetry(summary.id)} />}
        />
      </Panel>
    );
  }
  return null;
}
