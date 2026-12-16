import { useConnection } from '../../app/hooks.ts';
import type { InboxMachine } from '../../core/index.ts';
import { Icon, Panel, Row } from '../../ui';
import { offlineSubtitle } from './model.ts';

export interface OfflineMachinesProps {
  machines: InboxMachine[];
  counts: Map<string, number>;
  now: number;
  onPress: () => void;
}

interface OfflineMachineRowProps {
  machine: InboxMachine;
  agentCount: number;
  now: number;
  divider: boolean;
  onPress: () => void;
}

function OfflineMachineRow({
  machine,
  agentCount,
  now,
  divider,
  onPress,
}: OfflineMachineRowProps) {
  const connection = useConnection(machine.id);
  const unauthorised = machine.status === 'unauthorised';
  const title = unauthorised
    ? `${machine.name} needs pairing again`
    : `${machine.name} is offline`;
  const subtitle = unauthorised
    ? 'Pair it again to see its agents'
    : offlineSubtitle(connection?.seenAt ?? null, now, agentCount);
  return (
    <Row
      title={title}
      subtitle={subtitle}
      leading={<Icon name="desk" />}
      align="center"
      titleWeight="medium"
      divider={divider}
      onPress={onPress}
    />
  );
}

export function OfflineMachines({ machines, counts, now, onPress }: OfflineMachinesProps) {
  if (machines.length === 0) return null;
  return (
    <Panel>
      {machines.map((machine, index) => (
        <OfflineMachineRow
          key={machine.id}
          machine={machine}
          agentCount={counts.get(machine.id) ?? 0}
          now={now}
          divider={index > 0}
          onPress={onPress}
        />
      ))}
    </Panel>
  );
}
