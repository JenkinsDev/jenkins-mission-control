import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, TextInput, ToastAndroid } from 'react-native';

import { useCore, useConnection, useEnvironments } from '../../app/hooks.ts';
import { useNav } from '../../app/routes.ts';
import { SPACE_CREATE_FEATURE, createSpace } from '../../core/connection.ts';
import type { FolderInfo } from '../../core/protocol.ts';
import { rd } from '../../ui/tokens';
import { FolderSearchPanel } from '../new/FolderSearchPanel';
import { LoadingBlock, OfflineNotice, PairingNotice } from '../new/Notices';
import { chooseEnvironment, errorMessage, mayHaveStarted } from '../new/rules.ts';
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

// The + sheet's New space form. The machine's bridge starts a shell in the folder as the
// space's first tab (space.create in features/mobile/notes/contract.md).

export interface NewSpaceFormProps {
  /** Back to the + sheet's chooser. */
  onBack: () => void;
  /** The space was created: close the + sheet. */
  onDone: () => void;
}

type Feedback = { kind: 'failed'; message: string } | { kind: 'timeout' };

export function NewSpaceForm({ onBack, onDone }: NewSpaceFormProps) {
  const nav = useNav();
  const core = useCore();
  const environments = useEnvironments();

  const [environmentId, setEnvironmentId] = useState<string | null>(() =>
    chooseEnvironment(environments, (id) => core.connection(id)?.getSnapshot().status ?? null),
  );
  const connection = useConnection(environmentId);
  const status = connection?.status ?? null;
  const [name, setName] = useState('');
  const [folder, setFolder] = useState<FolderInfo | null>(null);
  const [folderMode, setFolderMode] = useState(false);
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const creatingRef = useRef(false);

  const selectedEnvironment = environments.find((env) => env.id === environmentId) ?? null;
  const online = status === 'online';
  const supported = connection?.features.includes(SPACE_CREATE_FEATURE) ?? false;
  const ready = online && supported && !creating;

  useEffect(() => {
    if (!environmentId) return;
    if (environments.some((env) => env.id === environmentId)) return;
    setEnvironmentId(null);
  }, [environments, environmentId]);

  useEffect(() => {
    setFolder(null);
    setFolderMode(false);
    setFeedback(null);
  }, [environmentId]);

  const pickFolder = useCallback((picked: FolderInfo) => {
    setFolder(picked);
    setFolderMode(false);
    setFeedback(null);
  }, []);

  const handleCreate = useCallback(() => {
    if (creatingRef.current || !ready || !environmentId || !selectedEnvironment) return;
    const target = core.connection(environmentId);
    if (!target) return;
    const wanted = name.trim();
    const machine = selectedEnvironment.name;
    creatingRef.current = true;
    setCreating(true);
    setFeedback(null);
    createSpace(target, {
      ...(wanted ? { name: wanted } : {}),
      ...(folder ? { folder: folder.path } : {}),
    })
      .then((result) => {
        if (!result.named) {
          ToastAndroid.show(
            wanted
              ? `The space is made, but Herdr on ${machine} hasn't picked it up yet, so it will be named after its folder.`
              : `The space is made. It will show up when Herdr on ${machine} picks it up.`,
            ToastAndroid.LONG,
          );
        }
        onDone();
      })
      .catch((err: unknown) => {
        setFeedback(
          mayHaveStarted(err) ? { kind: 'timeout' } : { kind: 'failed', message: errorMessage(err) },
        );
      })
      .finally(() => {
        creatingRef.current = false;
        setCreating(false);
      });
  }, [ready, environmentId, selectedEnvironment, core, name, folder, onDone]);

  let body = null;
  if (selectedEnvironment) {
    if (!connection || status === null || status === 'connecting') {
      body = <LoadingBlock />;
    } else if (status === 'unauthorised') {
      body = <PairingNotice name={selectedEnvironment.name} onPair={() => nav.pair()} />;
    } else {
      const disabled = !online || creating;
      body = (
        <>
          {!online ? (
            <OfflineNotice
              name={selectedEnvironment.name}
              seenAt={connection.seenAt}
              hasState={connection.state !== null}
              onRetry={() => core.connection(selectedEnvironment.id)?.resume()}
            />
          ) : null}
          {online && !supported ? (
            <FormText>
              {`The bridge on ${selectedEnvironment.name} needs updating before it can make spaces.`}
            </FormText>
          ) : null}
          <FormLabel>Name</FormLabel>
          <TextInput
            style={formStyles.input}
            placeholder={folder ? folder.name : 'Named after its folder'}
            placeholderTextColor={rd.faint}
            value={name}
            onChangeText={(text) => {
              setName(text);
              setFeedback(null);
            }}
            editable={!disabled}
            autoCapitalize="sentences"
            returnKeyType="done"
            accessibilityLabel="Name"
          />
          <FormLabel>Folder</FormLabel>
          <Seg>
            {folder && !folderMode ? (
              <SegButton
                label={folder.name}
                on
                disabled={disabled}
                onPress={() => setFolderMode(true)}
                accessibilityLabel={`Folder ${folder.name}, change folder`}
              />
            ) : null}
            <Pressable
              style={[
                formStyles.find,
                folderMode ? formStyles.segOn : null,
                disabled ? formStyles.disabled : null,
              ]}
              onPress={() => setFolderMode(true)}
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
          {folder && !folderMode ? (
            <Text style={formStyles.hint} numberOfLines={1} ellipsizeMode="middle">
              {folder.path}
            </Text>
          ) : null}
          {!folder && !folderMode ? (
            <FormText>With no folder, the space starts in the home folder.</FormText>
          ) : null}
          {folderMode ? (
            <FolderSearchPanel
              environmentId={selectedEnvironment.id}
              disabled={disabled}
              onPick={pickFolder}
            />
          ) : null}
          {feedback?.kind === 'failed' ? (
            <FormText tone="error">{`Could not make the space: ${feedback.message}`}</FormText>
          ) : null}
          {feedback?.kind === 'timeout' ? (
            <FormText tone="error">
              The machine didn't answer. The space may have been made. Check Spaces before trying
              again.
            </FormText>
          ) : null}
          <GoButton
            label={creating ? 'Creating…' : feedback?.kind === 'failed' ? 'Try again' : 'Create space'}
            disabled={!ready}
            onPress={handleCreate}
          />
        </>
      );
    }
  }

  return (
    <>
      <FormHeader title="New space" onBack={onBack} />
      <FormLabel>Machine</FormLabel>
      {environments.length === 0 ? (
        <>
          <FormText style={{ marginTop: 0 }}>
            No machines are paired. Pair a machine to make a space from your phone.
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
              onSelect={setEnvironmentId}
            />
          ))}
        </Seg>
      )}
      {body}
    </>
  );
}
