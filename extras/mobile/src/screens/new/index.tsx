import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { useCore, useConnection, useEnvironments } from '../../app/hooks.ts';
import { useNav } from '../../app/routes.ts';
import type { NewParams } from '../../app/routes.ts';
import type { ConnectionStatus } from '../../core/connection.ts';
import type { AgentStartResult, Space, Starter } from '../../core/protocol.ts';
import { Button, Field, KeyboardSpace, Screen, TitleBar, usePageInsets } from '../../ui';
import { AgentPicker } from './AgentPicker';
import { MachinePicker } from './MachinePicker';
import { ModelPicker } from './ModelPicker';
import { LoadingBlock, OfflineNotice, PairingNotice } from './Notices';
import {
  buildStartParams,
  canStart,
  chooseEnvironment,
  findStarter,
  modelChoices,
  paramsKey,
  prefillTarget,
  unsentMessage,
} from './rules.ts';
import type { WhereTarget } from './rules.ts';
import { createStartRunner } from './start.ts';
import { styles } from './styles.ts';
import { WherePicker } from './WherePicker';

const EMPTY_SPACES: readonly Space[] = [];
const EMPTY_STARTERS: readonly Starter[] = [];

type Feedback =
  | { kind: 'failed'; message: string }
  | { kind: 'timeout' }
  | { kind: 'unsent'; terminal: string; reason: string | null };

interface PendingPrefill {
  environment: string | null;
  space?: string;
  folder?: string;
}

export interface NewScreenProps {
  params?: NewParams;
}

function prefillFrom(params: NewParams | undefined): PendingPrefill | null {
  if (!params || (!params.space && !params.folder)) return null;
  return {
    environment: params.environment ?? null,
    ...(params.space ? { space: params.space } : {}),
    ...(params.folder ? { folder: params.folder } : {}),
  };
}

export function NewScreen(props: NewScreenProps = {}) {
  const params = props.params;
  const nav = useNav();
  const core = useCore();
  const environments = useEnvironments();
  const insets = usePageInsets();

  const [environmentId, setEnvironmentId] = useState<string | null>(() =>
    chooseEnvironment(
      environments,
      (id) => core.connection(id)?.getSnapshot().status ?? null,
      params?.environment,
    ),
  );
  const connection = useConnection(environmentId);
  const state = connection?.state ?? null;
  const status: ConnectionStatus | null = connection?.status ?? null;
  const spaces = state?.spaces ?? EMPTY_SPACES;
  const starters = state?.starters ?? EMPTY_STARTERS;

  const [target, setTarget] = useState<WhereTarget | null>(null);
  const [starterId, setStarterId] = useState<string | null>(null);
  const [modelPick, setModelPick] = useState<Record<string, string>>({});
  const [message, setMessage] = useState(params?.message ?? '');
  const [starting, setStarting] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [pendingPrefill, setPendingPrefill] = useState<PendingPrefill | null>(() =>
    prefillFrom(params),
  );

  const appliedParamsRef = useRef<string | null>(params ? paramsKey(params) : null);
  const selectedEnvironment = environments.find((env) => env.id === environmentId) ?? null;
  const selectedStarter = useMemo(
    () => findStarter(starters, starterId),
    [starters, starterId],
  );
  const selectedModel = useMemo(
    () => modelChoices(selectedStarter, modelPick).picked,
    [selectedStarter, modelPick],
  );
  const ready = canStart({
    status,
    stateLoaded: state !== null,
    target,
    spaces,
    starter: selectedStarter,
    starting,
    pendingAgent: feedback?.kind === 'unsent',
  });

  const startEnvironmentRef = useRef<string | null>(null);
  const runnerRef = useRef<ReturnType<typeof createStartRunner> | null>(null);
  if (!runnerRef.current) {
    runnerRef.current = createStartRunner((startParams) => {
      const id = startEnvironmentRef.current;
      const targetConnection = id ? core.connection(id) : null;
      if (!targetConnection) return Promise.reject(new Error('The machine is not connected'));
      return targetConnection.request<AgentStartResult>('agent.start', startParams);
    });
  }

  useEffect(() => {
    if (!params) return;
    const key = paramsKey(params);
    if (appliedParamsRef.current === key) return;
    appliedParamsRef.current = key;
    const nextEnvironment = chooseEnvironment(
      environments,
      (id) => core.connection(id)?.getSnapshot().status ?? null,
      params.environment,
    );
    setEnvironmentId(nextEnvironment);
    setTarget(null);
    setStarterId(null);
    setFeedback(null);
    setMessage(params.message ?? '');
    setPendingPrefill(prefillFrom(params));
  }, [params, environments, core]);

  useEffect(() => {
    if (!environmentId) return;
    if (environments.some((env) => env.id === environmentId)) return;
    setEnvironmentId(null);
    setTarget(null);
    setStarterId(null);
    setFeedback(null);
    setPendingPrefill(null);
  }, [environments, environmentId]);

  useEffect(() => {
    if (!pendingPrefill || !environmentId || !state) return;
    if (pendingPrefill.environment && pendingPrefill.environment !== environmentId) return;
    if (target === null) {
      const next = prefillTarget(state.spaces, pendingPrefill.space, pendingPrefill.folder);
      if (next) setTarget(next);
    }
    setPendingPrefill(null);
  }, [pendingPrefill, environmentId, state, target]);

  const selectEnvironment = useCallback((id: string) => {
    setEnvironmentId(id);
    setTarget(null);
    setStarterId(null);
    setFeedback(null);
    setPendingPrefill(null);
  }, []);

  const changeMachine = useCallback(() => {
    setEnvironmentId(null);
    setTarget(null);
    setStarterId(null);
    setFeedback(null);
    setPendingPrefill(null);
  }, []);

  const changeTarget = useCallback((next: WhereTarget | null) => {
    setTarget(next);
    setFeedback(null);
  }, []);

  const selectStarter = useCallback((id: string) => {
    setStarterId(id);
    setFeedback(null);
  }, []);

  const pickModel = useCallback((program: string, family: string) => {
    setModelPick((current) => ({ ...current, [program]: family }));
    setFeedback(null);
  }, []);

  const changeMessage = useCallback((text: string) => {
    setMessage(text);
    setFeedback((current) =>
      current && current.kind === 'unsent' ? current : null,
    );
  }, []);

  const retryConnection = useCallback(() => {
    if (!environmentId) return;
    core.connection(environmentId)?.resume();
  }, [core, environmentId]);

  const handleStart = useCallback(() => {
    const runner = runnerRef.current;
    if (!runner || runner.busy) return;
    if (!ready || !environmentId || !selectedStarter || !target) return;
    const id = environmentId;
    const startParams = buildStartParams(target, selectedStarter, message, selectedModel);
    startEnvironmentRef.current = id;
    setStarting(true);
    setFeedback(null);
    void runner.start(startParams).then((result) => {
      setStarting(false);
      if (!result) return;
      if (result.kind === 'opened') {
        setMessage('');
        nav.agent({ environment: id, terminal: result.terminal });
        return;
      }
      if (result.kind === 'unsent') {
        setFeedback({ kind: 'unsent', terminal: result.terminal, reason: result.reason });
        return;
      }
      if (result.kind === 'timeout') {
        setFeedback({ kind: 'timeout' });
        return;
      }
      setFeedback({ kind: 'failed', message: result.message });
    });
  }, [ready, environmentId, selectedStarter, selectedModel, target, message, nav]);

  let body = null;
  if (selectedEnvironment) {
    if (!connection || status === null || status === 'connecting') {
      body = <LoadingBlock />;
    } else if (status === 'unauthorised') {
      body = <PairingNotice name={selectedEnvironment.name} onPair={() => nav.pair()} />;
    } else if (!state) {
      body =
        status === 'offline' ? (
          <OfflineNotice
            name={selectedEnvironment.name}
            seenAt={connection.seenAt}
            hasState={false}
            onRetry={retryConnection}
          />
        ) : (
          <LoadingBlock />
        );
    } else {
      const offline = status === 'offline';
      const controlsDisabled = offline;
      body = (
        <>
          {offline ? (
            <OfflineNotice
              name={selectedEnvironment.name}
              seenAt={connection.seenAt}
              hasState
              onRetry={retryConnection}
            />
          ) : null}
          <WherePicker
            key={selectedEnvironment.id}
            environmentId={selectedEnvironment.id}
            spaces={spaces}
            target={target}
            disabled={controlsDisabled}
            onTargetChange={changeTarget}
          />
          <AgentPicker
            starters={starters}
            selectedId={starterId}
            disabled={controlsDisabled}
            onSelect={selectStarter}
          />
          <ModelPicker
            starter={selectedStarter}
            picks={modelPick}
            disabled={controlsDisabled}
            onPick={pickModel}
          />
          <Field
            label="First message"
            placeholder="What should it do?"
            value={message}
            onChangeText={changeMessage}
            multiline
          />
          {feedback?.kind === 'failed' ? (
            <Text style={styles.error}>{`Could not start the agent: ${feedback.message}`}</Text>
          ) : null}
          {feedback?.kind === 'timeout' ? (
            <>
              <Text style={styles.error}>
                The machine didn't answer. The agent may have started. Check the Inbox before
                trying again.
              </Text>
              <Button
                label="Open Inbox"
                variant="plain"
                onPress={() => nav.tab('inbox')}
                style={styles.secondaryButton}
              />
            </>
          ) : null}
          {feedback?.kind === 'unsent' ? (
            <Text style={styles.error}>{unsentMessage(feedback.reason)}</Text>
          ) : null}
          {feedback?.kind === 'unsent' ? (
            <Button
              label="Open agent"
              variant="primary"
              onPress={() =>
                nav.agent({
                  environment: selectedEnvironment.id,
                  terminal: feedback.terminal,
                })
              }
              style={styles.startButton}
            />
          ) : (
            <Button
              label={starting ? 'Starting…' : feedback?.kind === 'failed' ? 'Try again' : 'Start'}
              variant="primary"
              onPress={handleStart}
              disabled={!ready}
              style={styles.startButton}
            />
          )}
        </>
      );
    }
  }

  return (
    <Screen>
      <KeyboardSpace>
        <ScrollView
          contentContainerStyle={insets}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TitleBar title="New agent" />
          <View style={styles.page}>
        <MachinePicker
          environments={environments}
          selected={selectedEnvironment}
          onSelect={selectEnvironment}
          onChange={changeMachine}
        />
        {body}
          </View>
        </ScrollView>
      </KeyboardSpace>
    </Screen>
  );
}
