import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { useCore, useConnection, useEnvironments } from '../../app/hooks.ts';
import { useNav } from '../../app/routes.ts';
import type { NewParams } from '../../app/routes.ts';
import type { ConnectionStatus } from '../../core/connection.ts';
import type { EnvironmentRecord } from '../../core/environments.ts';
import type { AgentStartResult, FolderInfo, Space, Starter } from '../../core/protocol.ts';
import { ProgramIcon, resolveSpaceColor } from '../../ui';
import { rd } from '../../ui/tokens';
import { FolderSearchPanel } from '../new/FolderSearchPanel';
import { LoadingBlock, OfflineNotice, PairingNotice } from '../new/Notices';
import {
  buildStartParams,
  canStart,
  chooseEnvironment,
  findStarter,
  modelChoices,
  paramsKey,
  prefillTarget,
  starterProgram,
  unsentMessage,
} from '../new/rules.ts';
import type { WhereTarget } from '../new/rules.ts';
import { createStartRunner } from '../new/start.ts';
import {
  FormHeader,
  FormLabel,
  FormText,
  GoButton,
  MachineChip,
  Seg,
  SegButton,
  formStyles,
} from './formParts';

// The + sheet's New agent form. It keeps NewScreen's rules and start flow (src/screens/new)
// and draws them as the mock's segmented choices.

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

// chooseEnvironment's rule, and when it picks nothing without a named machine, the one
// machine that is online if exactly one is.
function initialEnvironment(
  environments: readonly EnvironmentRecord[],
  statusOf: (id: string) => ConnectionStatus | null,
  preferredId: string | undefined,
): string | null {
  const chosen = chooseEnvironment(environments, statusOf, preferredId);
  if (chosen || preferredId) return chosen;
  const online = environments.filter((env) => statusOf(env.id) === 'online');
  return online.length === 1 ? online[0].id : null;
}

function prefillFrom(params: NewParams | undefined): PendingPrefill | null {
  if (!params || (!params.space && !params.folder)) return null;
  return {
    environment: params.environment ?? null,
    ...(params.space ? { space: params.space } : {}),
    ...(params.folder ? { folder: params.folder } : {}),
  };
}

function WhereChoices({
  environmentId,
  spaces,
  target,
  disabled,
  onTargetChange,
}: {
  environmentId: string;
  spaces: readonly Space[];
  target: WhereTarget | null;
  disabled: boolean;
  onTargetChange: (target: WhereTarget | null) => void;
}) {
  const [folderMode, setFolderMode] = useState(false);

  useEffect(() => {
    setFolderMode(false);
  }, [environmentId]);

  const openFolderSearch = useCallback(() => {
    if (disabled) return;
    setFolderMode(true);
    onTargetChange(null);
  }, [disabled, onTargetChange]);

  const pickFolder = useCallback(
    (folder: FolderInfo) => {
      setFolderMode(false);
      onTargetChange({ kind: 'folder', folder });
    },
    [onTargetChange],
  );

  const selectedFolder = target?.kind === 'folder' ? target.folder : null;

  return (
    <>
      <FormLabel>Where</FormLabel>
      <Seg>
        {spaces.map((space) => (
          <SegButton
            key={space.id}
            label={space.name}
            on={target?.kind === 'space' && target.id === space.id}
            disabled={disabled}
            lead={
              <View
                style={[formStyles.square, { backgroundColor: resolveSpaceColor(space.color) }]}
              />
            }
            onPress={() => {
              setFolderMode(false);
              onTargetChange({ kind: 'space', id: space.id });
            }}
          />
        ))}
        {selectedFolder && !folderMode ? (
          <SegButton
            label={selectedFolder.name}
            on
            disabled={disabled}
            onPress={openFolderSearch}
            accessibilityLabel={`Folder ${selectedFolder.name}, change folder`}
          />
        ) : null}
        <Pressable
          style={[formStyles.find, folderMode ? formStyles.segOn : null, disabled ? formStyles.disabled : null]}
          onPress={openFolderSearch}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Find a folder"
          accessibilityState={{ selected: folderMode, disabled }}
        >
          <Text style={formStyles.findText} numberOfLines={1}>
            Find a folder
          </Text>
        </Pressable>
      </Seg>
      {spaces.length === 0 && !folderMode ? (
        <FormText>No spaces are open on this machine.</FormText>
      ) : null}
      {selectedFolder && !folderMode ? (
        <Text style={formStyles.hint} numberOfLines={1} ellipsizeMode="middle">
          {selectedFolder.path}
        </Text>
      ) : null}
      {folderMode ? (
        <FolderSearchPanel environmentId={environmentId} disabled={disabled} onPick={pickFolder} />
      ) : null}
    </>
  );
}

export interface NewAgentFormProps {
  params?: NewParams;
  onBack: () => void;
  /** The agent's chat opened: close the + sheet. */
  onDone: () => void;
}

export function NewAgentForm({ params, onBack, onDone }: NewAgentFormProps) {
  const nav = useNav();
  const core = useCore();
  const environments = useEnvironments();

  const [environmentId, setEnvironmentId] = useState<string | null>(() =>
    initialEnvironment(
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
  const selectedStarter = useMemo(() => findStarter(starters, starterId), [starters, starterId]);
  const models = useMemo(() => modelChoices(selectedStarter, modelPick), [selectedStarter, modelPick]);
  const selectedModel = models.picked;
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
    setEnvironmentId(
      initialEnvironment(
        environments,
        (id) => core.connection(id)?.getSnapshot().status ?? null,
        params.environment,
      ),
    );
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

  const selectEnvironment = useCallback(
    (id: string) => {
      if (id === environmentId) return;
      setEnvironmentId(id);
      setTarget(null);
      setStarterId(null);
      setFeedback(null);
      setPendingPrefill(null);
    },
    [environmentId],
  );

  const changeTarget = useCallback((next: WhereTarget | null) => {
    setTarget(next);
    setFeedback(null);
  }, []);

  const changeMessage = useCallback((text: string) => {
    setMessage(text);
    setFeedback((current) => (current && current.kind === 'unsent' ? current : null));
  }, []);

  const retryConnection = useCallback(() => {
    if (!environmentId) return;
    core.connection(environmentId)?.resume();
  }, [core, environmentId]);

  const openAgent = useCallback(
    (environment: string, terminal: string) => {
      nav.agent({ environment, terminal });
      onDone();
    },
    [nav, onDone],
  );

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
        openAgent(id, result.terminal);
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
  }, [ready, environmentId, selectedStarter, selectedModel, target, message, openAgent]);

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
          <WhereChoices
            key={selectedEnvironment.id}
            environmentId={selectedEnvironment.id}
            spaces={spaces}
            target={target}
            disabled={offline}
            onTargetChange={changeTarget}
          />
          <FormLabel>Agent</FormLabel>
          {starters.length === 0 ? (
            <FormText style={{ marginTop: 0 }}>No agents are available on this machine.</FormText>
          ) : (
            <Seg>
              {starters.map((starter) => (
                <SegButton
                  key={starter.id}
                  label={starter.name}
                  on={selectedStarter?.id === starter.id}
                  disabled={offline}
                  lead={
                    <View style={formStyles.logo}>
                      <ProgramIcon program={starterProgram(starter)} size={13} />
                    </View>
                  }
                  onPress={() => {
                    setStarterId(starter.id);
                    setFeedback(null);
                  }}
                />
              ))}
            </Seg>
          )}
          {models.list.length > 0 ? (
            <>
              <FormLabel>Model</FormLabel>
              <Seg>
                {models.list.map((model) => (
                  <SegButton
                    key={model.family}
                    label={model.name}
                    on={selectedModel?.family === model.family}
                    disabled={offline}
                    onPress={() => {
                      setModelPick((current) => ({ ...current, [models.program]: model.family }));
                      setFeedback(null);
                    }}
                  />
                ))}
              </Seg>
            </>
          ) : null}
          <FormLabel>First message</FormLabel>
          <TextInput
            style={formStyles.textarea}
            placeholder="What should it do?"
            placeholderTextColor={rd.faint}
            value={message}
            onChangeText={changeMessage}
            multiline
            textAlignVertical="top"
            accessibilityLabel="First message"
          />
          {feedback?.kind === 'failed' ? (
            <FormText tone="error">{`Could not start the agent: ${feedback.message}`}</FormText>
          ) : null}
          {feedback?.kind === 'timeout' ? (
            <>
              <FormText tone="error">
                The machine didn't answer. The agent may have started. Check the Agents page before
                trying again.
              </FormText>
              <Pressable
                style={formStyles.back}
                onPress={() => nav.tab('inbox')}
                accessibilityRole="button"
                accessibilityLabel="Open Agents"
              >
                <Text style={[formStyles.backText, { marginTop: 8 }]}>Open Agents</Text>
              </Pressable>
            </>
          ) : null}
          {feedback?.kind === 'unsent' ? (
            <>
              <FormText tone="error">{unsentMessage(feedback.reason)}</FormText>
              <GoButton
                label="Open agent"
                onPress={() => openAgent(selectedEnvironment.id, feedback.terminal)}
              />
            </>
          ) : (
            <GoButton
              label={starting ? 'Starting…' : feedback?.kind === 'failed' ? 'Try again' : 'Start'}
              disabled={!ready}
              onPress={handleStart}
              style={feedback ? null : formStyles.goAfterTextarea}
            />
          )}
        </>
      );
    }
  }

  return (
    <>
      <FormHeader title="New agent" onBack={onBack} />
      <FormLabel>Machine</FormLabel>
      {environments.length === 0 ? (
        <>
          <FormText style={{ marginTop: 0 }}>
            No machines are paired. Pair a machine to start an agent from your phone.
          </FormText>
          <GoButton label="Open machines" onPress={() => nav.machines()} />
        </>
      ) : (
        <Seg>
          {environments.map((environment) => (
            <MachineChip
              key={environment.id}
              environment={environment}
              on={environment.id === environmentId}
              onSelect={selectEnvironment}
            />
          ))}
        </Seg>
      )}
      {body}
    </>
  );
}
