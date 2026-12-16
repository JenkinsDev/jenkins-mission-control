import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button, Field, Sheet, colors, spacing, typography } from '../../ui';

export interface RenameTarget {
  kind: 'space' | 'tab';
  environment: string;
  id: string;
  name: string;
  context?: string;
}

export interface RenameSheetProps {
  target: RenameTarget;
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (typeof error === 'string' && error.trim()) return error.trim();
  return 'Something went wrong.';
}

export function RenameSheet({ target, onClose, onSubmit }: RenameSheetProps) {
  const [name, setName] = useState(target.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(): Promise<void> {
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit(trimmed);
      onClose();
    } catch (err) {
      setError(`Couldn't rename ${target.kind}. ${errorMessage(err)}`);
      setSaving(false);
    }
  }

  return (
    <Sheet title={`Rename ${target.kind}`} onClose={onClose}>
      {target.context ? (
        <Text style={styles.context}>
          {target.kind === 'tab' ? `In ${target.context}` : target.context}
        </Text>
      ) : null}
      <Field
        label="Name"
        value={name}
        onChangeText={(text) => {
          setName(text);
          if (error) setError(null);
        }}
        placeholder="Name"
        editable={!saving}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <View style={styles.actions}>
        <Button label="Cancel" onPress={onClose} disabled={saving} style={styles.action} />
        <Button
          label={saving ? 'Saving…' : 'Save'}
          variant="primary"
          onPress={() => void save()}
          disabled={saving}
          style={styles.action}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  context: {
    ...typography.small,
    color: colors.dim,
    marginBottom: spacing.x4,
  },
  error: {
    ...typography.small,
    color: colors.blocked,
    marginTop: spacing.x8,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.x8,
    marginTop: spacing.x16,
  },
  action: {
    flex: 1,
  },
});
