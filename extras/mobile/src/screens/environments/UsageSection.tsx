import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { ProgramIcon, fontFamilies, rd } from '../../ui';
import type { EnvironmentUsage, EnvironmentUsageLimit } from './model';
import { UWrap } from './UWrap';

function UsageBar({ limit }: { limit: EnvironmentUsageLimit }) {
  const label = limit.label === 'Fable' ? 'Fable' : limit.label.toLowerCase();
  const reset = limit.reset ? `Resets ${limit.reset}` : null;
  return (
    <View style={styles.bar}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${limit.percent}%` }]} />
      </View>
      <Text style={styles.cap}>
        <Text style={styles.capBold}>{limit.percent}% left</Text>
        {` ${label}${reset ? `\n${reset}` : ''}`}
      </Text>
    </View>
  );
}

function limitRows(limits: EnvironmentUsageLimit[]): EnvironmentUsageLimit[][] {
  const rows: EnvironmentUsageLimit[][] = [];
  for (let index = 0; index < limits.length; index += 2) {
    rows.push(limits.slice(index, index + 2));
  }
  return rows;
}

export interface UsageSectionProps {
  usage: EnvironmentUsage;
  divider: boolean;
}

export function UsageSection({ usage, divider }: UsageSectionProps) {
  const [open, setOpen] = useState(false);

  return (
    <UWrap
      label="Usage"
      meta={usage.summary}
      open={open}
      onToggle={() => setOpen((value) => !value)}
      divider={divider}
    >
      <View style={styles.usage}>
        {usage.accounts.map((account) => (
          <View key={account.key}>
            <View style={styles.an}>
              <View style={styles.logo}>
                <ProgramIcon program={account.program} size={13} />
              </View>
              <Text style={styles.anName}>{account.title}</Text>
            </View>
            {account.read ? <Text style={styles.acctMeta}>{account.read}</Text> : null}
            {account.limits.length > 0 ? (
              <View style={styles.bars}>
                {limitRows(account.limits).map((row, rowIndex) => (
                  <View key={rowIndex} style={styles.barRow}>
                    {row.map((limit) => (
                      <UsageBar key={limit.key} limit={limit} />
                    ))}
                    {row.length === 1 ? <View style={styles.barSpacer} /> : null}
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ))}
      </View>
    </UWrap>
  );
}

const styles = StyleSheet.create({
  usage: {
    paddingTop: 2,
    paddingRight: 16,
    paddingBottom: 12,
    paddingLeft: 16,
    gap: 12,
  },
  an: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  logo: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  anName: {
    fontFamily: fontFamilies.medium,
    fontSize: 13.5,
    lineHeight: 18,
    color: rd.muted,
    flexShrink: 1,
  },
  acctMeta: {
    fontFamily: fontFamilies.regular,
    fontSize: 12.5,
    lineHeight: 17,
    color: rd.faint,
    marginTop: 3,
  },
  bars: {
    marginTop: 8,
    gap: 12,
  },
  barRow: {
    flexDirection: 'row',
    gap: 12,
  },
  bar: {
    flex: 1,
    minWidth: 0,
  },
  barSpacer: {
    flex: 1,
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: 'rgba(233, 231, 243, 0.75)',
  },
  cap: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 16,
    color: rd.faint,
    marginTop: 5,
  },
  capBold: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: rd.muted,
  },
});
