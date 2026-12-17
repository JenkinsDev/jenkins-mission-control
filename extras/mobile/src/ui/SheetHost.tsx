import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, View } from 'react-native';

// Sheets opened inside a page would stop at the page's edges, below the status bar and
// above the navigation bar. SheetPortal draws them in SheetHost instead, which covers the
// whole screen, so their dim reaches every edge.

interface Host {
  set(key: number, node: ReactNode | null): void;
}

const HostContext = createContext<Host | null>(null);

/** Covers the whole screen. Put it at the root, above everything a sheet should dim. */
export function SheetHost({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<ReadonlyMap<number, ReactNode>>(() => new Map());
  const host = useMemo<Host>(
    () => ({
      set(key, node) {
        setEntries((previous) => {
          if (node === null && !previous.has(key)) return previous;
          const next = new Map(previous);
          if (node === null) next.delete(key);
          else next.set(key, node);
          return next;
        });
      },
    }),
    [],
  );

  return (
    <HostContext.Provider value={host}>
      {children}
      {[...entries].map(([key, node]) => (
        <View key={key} style={styles.layer} pointerEvents="box-none">
          {node}
        </View>
      ))}
    </HostContext.Provider>
  );
}

let nextKey = 1;

/** Draws its children in the SheetHost. Without a host it draws them where it is. */
export function SheetPortal({ children }: { children: ReactNode }) {
  const host = useContext(HostContext);
  const [key] = useState(() => nextKey++);

  useLayoutEffect(() => {
    host?.set(key, children);
  });
  useLayoutEffect(() => () => host?.set(key, null), [host, key]);

  return host ? null : <>{children}</>;
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFill,
    zIndex: 50,
  },
});
