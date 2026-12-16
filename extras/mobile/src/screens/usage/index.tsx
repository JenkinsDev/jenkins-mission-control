import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  type ListRenderItem,
} from 'react-native';

import { useCore, useUsage } from '../../app/hooks';
import { useNav } from '../../app/routes';
import {
  Button,
  Empty,
  Icon,
  Panel,
  Row,
  Screen,
  TitleBar,
  colors,
  usePageInsets,
} from '../../ui';
import { MachineNotice } from './MachineNotice';
import { MeterCard } from './MeterCard';
import { UsageSkeleton } from './UsageSkeleton';
import { buildMeterView, type MeterView } from './format';
import { useMachineSummaries } from './useMachines';
import { useNow } from './useNow';

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (typeof error === 'string' && error.trim()) return error.trim();
  return 'Something went wrong.';
}

export function UsageScreen() {
  const { meters } = useUsage();
  const core = useCore();
  const nav = useNav();
  const summaries = useMachineSummaries();
  const now = useNow(30_000);
  const insets = usePageInsets();
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(
    async (pull: boolean): Promise<void> => {
      if (pull) setRefreshing(true);
      try {
        await core.usage.refresh();
        setError(null);
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setInitialLoading(false);
        if (pull) setRefreshing(false);
      }
    },
    [core],
  );

  useEffect(() => {
    void refresh(false);
  }, [refresh]);

  const views = useMemo(
    () => meters.map((meter) => buildMeterView(meter, now)),
    [meters, now],
  );

  const pair = useCallback(() => nav.pair(), [nav]);
  const retryMachine = useCallback(
    (id: string) => {
      core.connection(id)?.resume();
    },
    [core],
  );

  const severalMachines = summaries.length > 1;
  const renderItem = useCallback<ListRenderItem<MeterView>>(
    ({ item }) => <MeterCard view={item} showMachine={severalMachines} />,
    [severalMachines],
  );

  const anyOnline = summaries.some((summary) => summary.status === 'online');
  const anyConnecting = summaries.some((summary) => summary.status === 'connecting');
  const notices = summaries.filter(
    (summary) => summary.status === 'offline' || summary.status === 'unauthorised',
  );
  const showLoading = initialLoading || (views.length === 0 && anyConnecting);

  let emptyElement: ReactElement | null = null;
  if (showLoading) {
    emptyElement = <UsageSkeleton />;
  } else if (error) {
    emptyElement = (
      <Empty
        icon="usage"
        title="Couldn't refresh usage"
        message={error}
        actionLabel="Try again"
        onAction={() => void refresh(false)}
        style={styles.empty}
      />
    );
  } else if (summaries.length === 0) {
    emptyElement = (
      <Empty
        icon="usage"
        title="No machines yet"
        message="Pair a machine to see its usage."
        actionLabel="Pair a machine"
        onAction={pair}
        style={styles.empty}
      />
    );
  } else if (anyOnline || anyConnecting) {
    emptyElement = (
      <Empty
        icon="usage"
        title="No usage readings"
        message="Usage appears once a machine reports a plan. Pull down to refresh."
        actionLabel="Try again"
        onAction={() => void refresh(false)}
        style={styles.empty}
      />
    );
  }

  const headerElement = (
    <>
      <TitleBar title="Usage" />
      {error && views.length > 0 ? (
        <Panel>
          <Row
            divider={false}
            leading={<Icon name="usage" size={20} color={colors.muted} />}
            title="Couldn't refresh usage"
            subtitle={error}
            titleLines={3}
            descriptionLines={3}
            trailing={<Button label="Try again" onPress={() => void refresh(false)} />}
          />
        </Panel>
      ) : null}
      {notices.map((summary) => (
        <MachineNotice
          key={summary.id}
          summary={summary}
          now={now}
          onRetry={retryMachine}
          onPair={pair}
        />
      ))}
    </>
  );

  return (
    <Screen>
      <FlatList
        data={views}
        keyExtractor={(item) => item.key}
        renderItem={renderItem}
        ListHeaderComponent={headerElement}
        ListEmptyComponent={emptyElement ?? undefined}
        contentContainerStyle={insets}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            progressViewOffset={insets.paddingTop}
            refreshing={refreshing}
            onRefresh={() => void refresh(true)}
            tintColor={colors.text}
            colors={[colors.accent]}
            progressBackgroundColor={colors.sheet}
          />
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  empty: {
    paddingTop: 48,
  },
});
