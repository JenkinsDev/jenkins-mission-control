import { StyleSheet, View } from 'react-native';

import { Button, Sheet, spacing } from '../../ui';

export interface SpaceMenuSheetProps {
  spaceName: string;
  onClose: () => void;
  onNew: () => void;
  onRename: () => void;
}

export function SpaceMenuSheet({ spaceName, onClose, onNew, onRename }: SpaceMenuSheetProps) {
  return (
    <Sheet title={spaceName} onClose={onClose}>
      <View style={styles.actions}>
        <Button label="New agent" icon="plus" variant="primary" onPress={onNew} />
        <Button label="Rename space" icon="edit" onPress={onRename} />
        <Button label="Cancel" onPress={onClose} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: {
    gap: spacing.x8,
    marginTop: spacing.x4,
  },
});
