import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useConnection, useCore, useEnvironments } from '../../app/hooks';
import { useNotificationPermission } from '../../app/notifications';
import { useNav } from '../../app/routes';
import type { ConnectionStatus, EnvironmentRecord } from '../../core/index.ts';
import { Confirm, Icon, Screen, Sheet, fontFamilies, rd, usePageInsets } from '../../ui';
import { Card, CardRow, PageHeader, SecondaryButton, pageStyles } from '../pairing/parts';
import { FormLabel, GoButton, formStyles } from '../plus/formParts';
import { Developer } from './Developer';
import {
  STATUS_LABELS,
  machineDescription,
  notificationDescription,
  permissionDescription,
} from './status';

const STATUS_COLORS: Record<ConnectionStatus, string> = {
  online: rd.running,
  connecting: rd.dim,
  offline: rd.faint,
  unauthorised: rd.needs,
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
    <CardRow
      icon={icon}
      title={record.name}
      description={description}
      descriptionLines={2}
      trailing={
        <Text style={[styles.status, { color: STATUS_COLORS[status] }]} numberOfLines={2}>
          {STATUS_LABELS[status]}
        </Text>
      }
      divider={divider}
      onPress={onPress}
    />
  );
}

function NotificationRow({ record, onPress }: { record: EnvironmentRecord; onPress(): void }) {
  const snapshot = useConnection(record.id);
  const icon = snapshot?.environment.platform === 'linux' ? 'desk' : 'laptop';
  return (
    <CardRow
      icon={icon}
      title={record.name}
      description={notificationDescription(snapshot)}
      descriptionLines={2}
      divider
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
  const notifications = useNotificationPermission();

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
    <View style={pageStyles.root}>
      <Screen backdrop={false} scrim={false} style={pageStyles.root}>
        <PageHeader title="Machines" onBack={nav.back} topInset={insets.paddingTop} />
        <ScrollView
          contentContainerStyle={[pageStyles.content, { paddingBottom: insets.paddingBottom }]}
          showsVerticalScrollIndicator={false}
        >
          {environments.length > 0 ? (
            <Card>
              {environments.map((record, index) => (
                <MachineRow
                  key={record.id}
                  record={record}
                  now={now}
                  divider={index > 0}
                  onPress={() => openSheet(record)}
                />
              ))}
            </Card>
          ) : null}

          {environments.length > 0 ? (
            <Card>
              <CardRow
                icon="inbox"
                title="Notifications"
                description={permissionDescription(notifications.permission)}
                descriptionLines={2}
                trailing={
                  notifications.permission === 'ask' || notifications.permission === 'settings' ? (
                    <Icon name="ch" size={18} color={rd.faint} />
                  ) : undefined
                }
                onPress={notifications.request}
              />
              {environments.map((record) => (
                <NotificationRow key={record.id} record={record} onPress={() => openSheet(record)} />
              ))}
            </Card>
          ) : null}

          <GoButton label="Scan a code" onPress={() => nav.pair()} style={styles.scanButton} />

          {__DEV__ ? (
            <Card>
              <CardRow
                icon="term"
                title="Developer"
                description="Test screen and UI Gallery"
                trailing={<Icon name="ch" size={18} color={rd.faint} />}
                onPress={() => setShowDeveloper(true)}
              />
            </Card>
          ) : null}
        </ScrollView>
      </Screen>

      {sheetMachine && sheet ? (
        sheet.mode === 'actions' ? (
          <Sheet title={sheetMachine.name} onClose={closeSheet}>
            <CardRow
              icon="edit"
              title="Rename"
              onPress={() => setSheet({ id: sheetMachine.id, mode: 'rename' })}
            />
            <CardRow
              icon="stop"
              iconColor={rd.needs}
              title="Remove from this phone"
              divider
              onPress={askRemove}
            />
          </Sheet>
        ) : (
          <Sheet title="Rename machine" onClose={closeSheet}>
            <FormLabel>Name</FormLabel>
            <TextInput
              style={formStyles.input}
              value={draftName}
              onChangeText={setDraftName}
              placeholder="Machine name"
              placeholderTextColor={rd.faint}
              accessibilityLabel="Name"
              selectionColor={rd.text}
            />
            <View style={styles.sheetActions}>
              <SecondaryButton label="Cancel" onPress={closeSheet} style={styles.sheetButton} />
              <GoButton
                label="Save"
                onPress={saveRename}
                disabled={!draftName.trim()}
                style={styles.sheetButton}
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
  scanButton: {
    marginTop: 0,
  },
  status: {
    maxWidth: 110,
    fontFamily: fontFamilies.medium,
    fontSize: 12.5,
    lineHeight: 17,
    textAlign: 'right',
  },
  sheetActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 18,
  },
  sheetButton: {
    flex: 1,
    width: undefined,
    marginTop: 0,
  },
});
