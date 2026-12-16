import { StyleSheet, View } from 'react-native';

import { Panel, Skeleton, spacing } from '../../ui';

export function UsageSkeleton() {
  return (
    <View>
      {[0, 1].map((index) => (
        <Panel key={index}>
          <View style={styles.body}>
            <View style={styles.header}>
              <Skeleton width={20} height={20} />
              <Skeleton width={130} height={20} />
            </View>
            <Skeleton width="35%" height={13} />
            <Skeleton height={7} />
            <Skeleton width="55%" height={13} />
          </View>
        </Panel>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingVertical: 14,
    paddingHorizontal: spacing.x16,
    gap: spacing.x12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x12,
  },
});
