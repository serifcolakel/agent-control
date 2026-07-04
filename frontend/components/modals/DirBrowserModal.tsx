import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  useWindowDimensions,
} from "react-native";
import { getDirectories } from "@/services/api";
import { FolderIcon, FolderOpenIcon } from "@/components/icons/Icons";

interface DirEntry {
  name: string;
  path: string;
  is_dir: boolean;
}

interface DirData {
  path: string;
  parent: string | null;
  items: DirEntry[];
}

interface DirBrowserModalProps {
  onClose: () => void;
  data: {
    target: string;
    initialPath: string;
    onSelect: (path: string) => void;
  };
}

export default function DirBrowserModal({ onClose, data }: DirBrowserModalProps) {
  const { target, initialPath, onSelect } = data;
  const { height } = useWindowDimensions();

  const [currentPath, setCurrentPath] = useState(initialPath || ".");
  const [dirData, setDirData] = useState<DirData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);

  const loadDir = useCallback(async (p: string, pushHistory = false) => {
    setLoading(true);
    setError(null);
    try {
      const res = await getDirectories(p);
      if (pushHistory) {
        setHistory((prev) => [...prev, currentPath]);
      }
      setDirData(res);
      setCurrentPath(res.path || p);
    } catch {
      setError("Failed to read directory on server.");
    } finally {
      setLoading(false);
    }
  }, [currentPath]);

  useEffect(() => {
    loadDir(initialPath || ".");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleNavigate = (path: string) => loadDir(path, true);

  const handleBack = () => {
    if (history.length > 0) {
      const prev = history[history.length - 1];
      setHistory((h) => h.slice(0, -1));
      loadDir(prev);
    }
  };

  const handleSelect = () => {
    onSelect(currentPath);
    onClose();
  };

  const labelText = target === "workingDir" ? "WORKING DIRECTORY" : target === "taskPath" ? "TASK FOLDER" : "DIRECTORY";
  const dirs = dirData?.items?.filter((item) => item.is_dir) ?? [];

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* Backdrop */}
      <Pressable style={styles.backdrop} onPress={onClose} />
      {/* Centered container for sheet */}
      <View style={styles.centerContainer}>
        <View style={[styles.sheet, { maxHeight: height * 0.85 }]}>
          {/* Neon top edge */}
          <View style={styles.neonTop} />

          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.headerIcon}>
                <FolderOpenIcon size={16} color="#81ECFF" />
              </View>
              <View>
                <Text style={styles.headerMeta}>BROWSE SERVER — {labelText}</Text>
                <Text style={styles.headerTitle}>SELECT DIRECTORY</Text>
              </View>
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={8}>
              <Text style={styles.closeIcon}>✕</Text>
            </Pressable>
          </View>

          {/* Path bar */}
          <View style={styles.pathBar}>
            <View style={styles.pathBarLeft}>
              <Text style={styles.pathBarLabel}>SERVER PATH</Text>
              <Text style={styles.pathBarValue} numberOfLines={1} ellipsizeMode="middle">
                {currentPath}
              </Text>
            </View>
            {history.length > 0 && (
              <Pressable style={styles.backBtn} onPress={handleBack} disabled={loading}>
                <Text style={styles.backBtnText}>← BACK</Text>
              </Pressable>
            )}
          </View>

          {/* Directory list */}
          <View style={styles.listWrapper}>
            {loading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="small" color="#81ECFF" />
                <Text style={styles.loadingText}>Reading server filesystem…</Text>
              </View>
            ) : error ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorIcon}>⚠</Text>
                <Text style={styles.errorText}>{error}</Text>
                <Pressable style={styles.retryBtn} onPress={() => loadDir(currentPath)}>
                  <Text style={styles.retryBtnText}>RETRY</Text>
                </Pressable>
              </View>
            ) : (
              <ScrollView
                style={styles.list}
                contentContainerStyle={styles.listContent}
                showsVerticalScrollIndicator
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
              >
                {dirData?.parent && (
                  <Pressable
                    style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                    onPress={() => handleNavigate(dirData.parent!)}
                  >
                    <View style={styles.rowIconWrap}>
                      <FolderOpenIcon size={13} color="#81ECFF" />
                    </View>
                    <View style={styles.rowText}>
                      <Text style={styles.rowNameParent}>..</Text>
                      <Text style={styles.rowHint}>Go to parent directory</Text>
                    </View>
                    <Text style={styles.rowChevron}>›</Text>
                  </Pressable>
                )}
                {dirs.map((item) => (
                  <Pressable
                    key={item.path}
                    style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                    onPress={() => handleNavigate(item.path)}
                  >
                    <View style={styles.rowIconWrap}>
                      <FolderIcon size={13} color="#4A6480" />
                    </View>
                    <View style={styles.rowText}>
                      <Text style={styles.rowName}>{item.name}</Text>
                      <Text style={styles.rowHint} numberOfLines={1} ellipsizeMode="tail">
                        {item.path}
                      </Text>
                    </View>
                    <Text style={styles.rowChevron}>›</Text>
                  </Pressable>
                ))}
                {dirs.length === 0 && !dirData?.parent && (
                  <View style={styles.emptyBox}>
                    <Text style={styles.emptyIcon}>∅</Text>
                    <Text style={styles.emptyText}>No subdirectories found</Text>
                    <Text style={styles.emptyHint}>This folder has no child directories.</Text>
                  </View>
                )}
              </ScrollView>
            )}
          </View>

          {/* Footer actions */}
          <View style={styles.footer}>
            <View style={styles.footerInfo}>
              <Text style={styles.footerLabel}>CURRENT SELECTION</Text>
              <Text style={styles.footerPath} numberOfLines={1} ellipsizeMode="middle">
                {currentPath}
              </Text>
            </View>
            <View style={styles.footerBtns}>
              <Pressable style={styles.cancelBtn} onPress={onClose}>
                <Text style={styles.cancelBtnText}>CANCEL</Text>
              </Pressable>
              <Pressable style={styles.selectBtn} onPress={handleSelect} disabled={loading}>
                <Text style={styles.selectBtnText}>✓ USE THIS</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(2, 5, 8, 0.7)",
  },
  centerContainer: {
    ...StyleSheet.absoluteFill,
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  sheet: {
    width: "100%",
    maxWidth: 620,
    backgroundColor: "#080F18",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.22)",
    overflow: "hidden",
    flexDirection: "column",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 24,
    elevation: 16,
  },
  neonTop: {
    height: 2,
    backgroundColor: "#81ECFF",
    opacity: 0.8,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
    backgroundColor: "#0C141E",
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  headerIcon: {
    width: 32,
    height: 32,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.25)",
    backgroundColor: "rgba(129, 236, 255, 0.06)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerMeta: {
    fontSize: 8,
    color: "#6F7682",
    fontFamily: "JetBrains Mono",
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  headerTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#E8EEFC",
    fontFamily: "Space Grotesk",
    textTransform: "uppercase",
    letterSpacing: 1.2,
  },
  closeBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    justifyContent: "center",
    alignItems: "center",
  },
  closeIcon: {
    fontSize: 11,
    color: "#8899AA",
  },
  pathBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.04)",
    backgroundColor: "#050C14",
  },
  pathBarLeft: {
    flex: 1,
    gap: 2,
  },
  pathBarLabel: {
    fontSize: 8,
    color: "#4A5568",
    fontFamily: "JetBrains Mono",
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  pathBarValue: {
    fontSize: 11,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
  },
  backBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.2)",
    backgroundColor: "rgba(129,236,255,0.05)",
  },
  backBtnText: {
    fontSize: 9,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  loadingBox: {
    height: 220,
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#08121D",
  },
  loadingText: {
    fontSize: 10,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
  },
  errorBox: {
    height: 220,
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#08121D",
    padding: 24,
  },
  errorIcon: {
    fontSize: 22,
    color: "#FF716C",
  },
  errorText: {
    fontSize: 10,
    color: "#FF716C",
    fontFamily: "JetBrains Mono",
    textAlign: "center",
  },
  retryBtn: {
    marginTop: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(255,113,108,0.3)",
  },
  retryBtnText: {
    fontSize: 9,
    color: "#FF716C",
    fontFamily: "JetBrains Mono",
    fontWeight: "700",
  },
  emptyBox: {
    paddingVertical: 40,
    alignItems: "center",
    gap: 6,
  },
  emptyIcon: {
    fontSize: 20,
    color: "#2A3549",
  },
  emptyText: {
    fontSize: 11,
    color: "#4A5568",
    fontFamily: "JetBrains Mono",
    fontWeight: "600",
  },
  emptyHint: {
    fontSize: 9,
    color: "#2A3549",
    fontFamily: "JetBrains Mono",
  },
  listWrapper: {
    minHeight: 180,
    maxHeight: 320,
    backgroundColor: "#08121D",
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingVertical: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderBottomWidth: 0.5,
    borderBottomColor: "rgba(255,255,255,0.04)",
  },
  rowPressed: {
    backgroundColor: "rgba(129, 236, 255, 0.05)",
  },
  rowIconWrap: {
    width: 28,
    height: 28,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.12)",
    backgroundColor: "rgba(129,236,255,0.04)",
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: {
    flex: 1,
    gap: 1,
  },
  rowName: {
    fontSize: 11,
    fontWeight: "600",
    color: "#C8D0DC",
    fontFamily: "JetBrains Mono",
  },
  rowNameParent: {
    fontSize: 11,
    fontWeight: "700",
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
  },
  rowHint: {
    fontSize: 9,
    color: "#4A5568",
    fontFamily: "JetBrains Mono",
  },
  rowChevron: {
    fontSize: 16,
    color: "#2A3549",
    fontWeight: "300",
  },
  footer: {
    backgroundColor: "#0C141E",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.05)",
    padding: 14,
    gap: 12,
  },
  footerInfo: {
    gap: 3,
  },
  footerLabel: {
    fontSize: 8,
    color: "#4A5568",
    fontFamily: "JetBrains Mono",
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  footerPath: {
    fontSize: 11,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
  },
  footerBtns: {
    flexDirection: "row",
    gap: 8,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  cancelBtnText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    letterSpacing: 0.8,
  },
  selectBtn: {
    flex: 1.6,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#81ECFF",
    borderWidth: 1,
    borderColor: "#81ECFF",
  },
  selectBtnText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#080F18",
    fontFamily: "JetBrains Mono",
    letterSpacing: 0.8,
  },
});
