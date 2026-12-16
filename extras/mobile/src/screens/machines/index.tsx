import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useConnection, useCore, useEnvironments } from '../../app/hooks';
import { useNav } from '../../app/routes';
import type { ConnectionStatus, EnvironmentRecord } from '../../core/index.ts';
import {
  BackBar,
  Button,
  Confirm,
  Field,
  Icon,
  Panel,
  Row,
  Screen,
  Sheet,
  colors,
  spacing,
  typography,
  usePageInsets,
} from '../../ui';
import { Developer } from './Developer';
import { STATUS_LABELS, machineDescription } from './status';

const STATUS_COLORS: Record<ConnectionStatus, string> = {
  online: colors.added,
  connecting: colors.muted,
  offline: colors.dim,
  unauthorised: colors.urgent,
};

interface MachineRowProps {
  record: EnvironmentRecord;
  now: number;
  divider: boolean;
  onPress(): void;
}

function MachineRow({ record, now, divider, onPress }: MachineRowProps) {
  const snapshot = useConnection(record.id);
  const status = snapshot?.status ?? 'connecting';
  const platform = snapshot?.environment.platform;
  const icon = platform === 'linux' ? 'desk' : 'laptop';
  const description = machineDescription(snapshot, now);

  return (
    <Row
      title={record.name}
      description={description}
      descriptionLines={2}
      leading={<Icon name={icon} color={colors.muted} />}
      trailing={
        <Text
          style={[styles.status, { color: STATUS_COLORS[status] }]}
          numberOfLines={2}
        >
          {STATUS_LABELS[status]}
        </Text>
      }
      divider={divider}
      onPress={onPress}
    />
  );
}

type SheetState = { id: string; mode: 'actions' | 'rename' };

export function MachinesScreen() {
  const insets = usePageInsets();
  const core = useCore();
  const nav = useNav();
  const environments = useEnvironments();
  const [now, setNow] = useState(() => Date.now());
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [draftName, setDraftName] = useState('');
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [showDeveloper, setShowDeveloper] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const sheetMachine = sheet ? environments.find((record) => record.id === sheet.id) ?? null : null;
  const removeMachine = removeId
    ? environments.find((record) => record.id === removeId) ?? null
    : null;

  if (showDeveloper) {
    return <Developer onBack={() => setShowDeveloper(false)} />;
  }

  const closeSheet = () => setSheet(null);

  const openSheet = (record: EnvironmentRecord) => {
    setDraftName(record.name);
    setSheet({ id: record.id, mode: 'actions' });
  };

  const saveRename = () => {
    if (!sheetMachine) return;
    const name = draftName.trim();
    if (!name) return;
    core.environments.rename(sheetMachine.id, name);
    setSheet(null);
  };

  const askRemove = () => {
    if (!sheetMachine) return;
    setRemoveId(sheetMachine.id);
    setSheet(null);
  };

  const confirmRemove = () => {
    if (!removeMachine) return;
    core.environments.remove(removeMachine.id);
    setRemoveId(null);
  };

  return (
    <View style={styles.root}>
      <Screen>
        <ScrollView contentContainerStyle={insets} showsVerticalScrollIndicator={false}>
          <BackBar title="Machines" onBack={nav.back} actions={null} />
          {environments.length > 0 ? (
            <Panel>
              {environments.map((record, index) => (
                <MachineRow
                  key={record.id}
                  record={record}
                  now={now}
                  divider={index > 0}
                  onPress={() => openSheet(record)}
                />
              ))}
            </Panel>
          ) : null}

          <Button
            label="Scan a code"
            variant="primary"
            icon="scan"
            onPress={() => nav.pair()}
            style={styles.scanButton}
          />

          {__DEV__ ? <Panel>
            <Row
              title="Developer"
              description="Test screen and UI Gallery"
              leading={<Icon name="term" color={colors.muted} />}
              trailing={<Icon name="ch" color={colors.dim} />}
              divider={false}
              onPress={() => setShowDeveloper(true)}
            />
          </Panel> : null}
        </ScrollView>
      </Screen>

      {sheetMachine && sheet ? (
        sheet.mode === 'actions' ? (
          <Sheet title={sheetMachine.name} onClose={closeSheet}>
            <Row
              title="Rename"
              leading={<Icon name="edit" color={colors.muted} />}
              divider={false}
              onPress={() => setSheet({ id: sheetMachine.id, mode: 'rename' })}
            />
            <Row
              title="Remove from this phone"
              leading={<Icon name="stop" color={colors.removed} />}
              onPress={askRemove}
            />
          </Sheet>
        ) : (
          <Sheet title="Rename machine" onClose={closeSheet}>
            <Field
              label="Name"
              value={draftName}
              onChangeText={setDraftName}
              placeholder="Machine name"
            />
            <View style={styles.sheetActions}>
              <Button label="Cancel" variant="plain" onPress={closeSheet} />
              <Button
                label="Save"
                variant="primary"
                onPress={saveRename}
                disabled={!draftName.trim()}
              />
            </View>
          </Sheet>
        )
      ) : null}

      <Confirm
        visible={removeMachine !== null}
        title={removeMachine ? `Remove ${removeMachine.name}?` : 'Remove machine?'}
        message="This only removes it from this phone. The machine, its agents and its files are not changed."
        confirmLabel="Remove"
        cancelLabel="Cancel"
        onConfirm={confirmRemove}
        onCancel={() => setRemoveId(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scroll: {
    paddingBottom: 24,
  },
  scanButton: {
    height: 52,
    marginHorizontal: spacing.screenEdge,
    marginBottom: spacing.screenEdge,
  },
  status: {
    ...typography.small,
    maxWidth: 110,
    textAlign: 'right',
  },
  sheetActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.x8,
    marginTop: spacing.x16,
  },
});
