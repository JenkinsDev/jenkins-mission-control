import { useEffect, useState } from 'react';
import { TextInput } from 'react-native';

import { rd } from '../../ui/tokens';
import { useBoardData } from '../kanban/useBoardData';
import { FormHeader, FormLabel, FormText, GoButton, Seg, SegButton, formStyles } from './formParts';

// The + sheet's New card form. It reads boards and adds the card through the Kanban
// screen's useBoardData, like the old NewCardSheet did. It is mounted only while the
// form is open so it doesn't fetch the boards for nothing.

export interface NewCardFormProps {
  onBack: () => void;
  /** The card was added: close the + sheet. */
  onDone: () => void;
}

export function NewCardForm({ onBack, onDone }: NewCardFormProps) {
  const data = useBoardData();
  const [title, setTitle] = useState('');
  const [columnId, setColumnId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Every board on every machine, in the machines' order.
  const choices = data.boards.flatMap((machine) =>
    (data.lists[machine.id]?.projects ?? []).map((project) => ({
      machineId: machine.id,
      project,
    })),
  );
  // A board's name is enough unless another machine has a board with the same name.
  const nameCounts = new Map<string, number>();
  for (const { project } of choices) {
    nameCounts.set(project.name, (nameCounts.get(project.name) ?? 0) + 1);
  }

  const loadingLists = data.boards.some(
    (machine) => machine.online && !(data.lists[machine.id]?.loaded ?? false),
  );

  const boardReady =
    data.board !== null &&
    data.boardMachineId === data.activeMachineId &&
    data.boardProjectId === data.selectedProjectId;
  const columns = boardReady ? (data.board?.columns ?? []) : [];

  // A new board starts on its first column.
  useEffect(() => {
    setColumnId(columns[0]?.id ?? null);
  }, [boardReady, data.boardMachineId, data.boardProjectId]);

  const busy = data.busy;
  const trimmed = title.trim();
  const canAdd = boardReady && !busy && trimmed.length > 0 && columnId !== null;

  const add = () => {
    if (!canAdd || columnId === null) return;
    setError(null);
    void data.createCard(trimmed, columnId).then((problem) => {
      if (problem) setError(problem);
      else onDone();
    });
  };

  return (
    <>
      <FormHeader title="New card" onBack={onBack} />
      <FormLabel>Board</FormLabel>
      {choices.length === 0 ? (
        <FormText style={{ marginTop: 0 }}>
          {loadingLists ? 'Loading boards.' : 'There are no boards on your machines.'}
        </FormText>
      ) : (
        <Seg>
          {choices.map(({ machineId, project }) => (
            <SegButton
              key={`${machineId}\u0000${project.id}`}
              label={project.name}
              trail={
                (nameCounts.get(project.name) ?? 0) > 1
                  ? (data.boards.find((machine) => machine.id === machineId)?.name ?? null)
                  : null
              }
              on={data.activeMachineId === machineId && data.selectedProjectId === project.id}
              disabled={busy}
              onPress={() => {
                setError(null);
                data.selectBoard(machineId, project.id);
              }}
            />
          ))}
        </Seg>
      )}
      <FormLabel>Title</FormLabel>
      <TextInput
        style={formStyles.input}
        placeholder="Card title"
        placeholderTextColor={rd.faint}
        value={title}
        onChangeText={setTitle}
        editable={!busy}
        returnKeyType="done"
        onSubmitEditing={add}
        accessibilityLabel="Card title"
      />
      <FormLabel>Column</FormLabel>
      {columns.length === 0 ? (
        <FormText style={{ marginTop: 0 }}>
          {data.loadError ?? (data.selectedProjectId ? 'Loading columns.' : 'Pick a board first.')}
        </FormText>
      ) : (
        <Seg>
          {columns.map((column) => (
            <SegButton
              key={column.id}
              label={column.name}
              on={column.id === columnId}
              disabled={busy}
              onPress={() => setColumnId(column.id)}
            />
          ))}
        </Seg>
      )}
      {error ? <FormText tone="error">{error}</FormText> : null}
      <GoButton label="Add card" disabled={!canAdd} onPress={add} />
    </>
  );
}
