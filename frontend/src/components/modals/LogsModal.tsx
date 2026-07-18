import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { useAgentStore } from "@/stores/agentStore";
import { getItem } from "@/utils/storage";

interface LogsModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

type LogLevel = "INFO" | "WARN" | "ERROR";

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
}

const LEVEL_COLORS: Record<LogLevel, string> = {
  INFO: Color.accent,
  WARN: Color.warning,
  ERROR: Color.error,
};

const FILTERS = ["All", "Info", "Warn", "Error"] as const;

export default function LogsModal({ data }: LogsModalProps) {
  const agentId = String(data.id || data.agentId || "");
  const agentStates = useAgentStore((s) => s.agentStates);
  const [activeFilter, setActiveFilter] = useState<string>("All");
  const [liveLines, setLiveLines] = useState<string[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);

  useEffect(() => {
    let abortController: AbortController | null = null;
    let active = true;

    async function startStream() {
      const storedUrl = getItem("server_url") || "http://localhost:8080";
      const url = `${storedUrl.endsWith("/") ? storedUrl.slice(0, -1) : storedUrl}/api/agents/${agentId}/logstream`;

      abortController = new AbortController();
      setIsStreaming(true);

      try {
        const response = await fetch(url, {
          signal: abortController.signal,
          headers: {
            Accept: "text/event-stream",
          },
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const body = response.body;
        if (body && typeof body.getReader === "function") {
          const reader = body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (active) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const parts = buffer.split("\n\n");
            buffer = parts.pop() || "";

            for (const part of parts) {
              if (!active) break;
              if (part.startsWith("data: ")) {
                const raw = part.slice(6).trim();
                if (!raw) continue;
                try {
                  const line = JSON.parse(raw);
                  setLiveLines((prev) => [...prev, line].slice(-200));
                } catch {}
              }
            }
          }
        }
      } catch (err) {
        console.warn("Log stream error", err);
      } finally {
        if (active) {
          setIsStreaming(false);
        }
      }
    }

    startStream();

    return () => {
      active = false;
      if (abortController) {
        abortController.abort();
      }
    };
  }, [agentId]);

  const state = agentStates.get(agentId);
  const rawLogs = liveLines.length > 0 ? liveLines : state?.logs || [];

  // Parse log lines: "2026-07-02 22:31:00,087 ERROR Message" or similar formats
  const parsedLogs: LogEntry[] = rawLogs.map((line, _idx) => {
    try {
      // Split by spaces
      const parts = line.split(" ");
      let timestamp = "";
      let level: LogLevel = "INFO";
      let message = line;

      // Check if line looks like "2026-07-02 22:31:00,087 ERROR Message..."
      if (parts.length >= 3) {
        // Simple regex or check
        if (parts[0].match(/^\d{4}-\d{2}-\d{2}$/)) {
          // Date + Time format
          const timePart = parts[1].split(",")[0]; // ignore milliseconds
          timestamp = timePart;
          const levelStr = parts[2].toUpperCase();
          if (["INFO", "WARNING", "WARN", "ERROR"].includes(levelStr)) {
            level = levelStr === "WARNING" ? "WARN" : (levelStr as LogLevel);
            message = parts.slice(3).join(" ");
          }
        } else if (parts[0].match(/^\d{2}:\d{2}:\d{2}$/)) {
          // "14:32:01 INFO Message" format
          timestamp = parts[0];
          const levelStr = parts[1].toUpperCase();
          if (["INFO", "WARNING", "WARN", "ERROR"].includes(levelStr)) {
            level = levelStr === "WARNING" ? "WARN" : (levelStr as LogLevel);
            message = parts.slice(2).join(" ");
          }
        }
      }

      if (!timestamp) {
        timestamp = new Date().toTimeString().slice(0, 8);
      }

      return { timestamp, level, message };
    } catch {
      return {
        timestamp: new Date().toTimeString().slice(0, 8),
        level: "INFO" as LogLevel,
        message: line,
      };
    }
  });

  const filtered =
    activeFilter === "All" ? parsedLogs : parsedLogs.filter((log) => log.level === activeFilter.toUpperCase());

  return (
    <View style={styles.container}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text style={styles.agentTitle}>
          {t("logs.logsFor")}: {agentId || t("logs.allAgents")}
        </Text>
        {isStreaming && (
          <View style={styles.liveBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>LIVE</Text>
          </View>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {FILTERS.map((f) => (
          <Pressable
            key={f}
            style={({ pressed }) => [styles.chip, activeFilter === f && styles.chipActive, pressed && { opacity: 0.8 }]}
            onPress={() => setActiveFilter(f)}
            testID={`logs-filter-chip-${f.toLowerCase()}`}
          >
            <Text style={[styles.chipText, activeFilter === f && styles.chipTextActive]}>
              {t(`logs.${f.toLowerCase()}`)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView showsVerticalScrollIndicator={false} style={styles.logScroll}>
        <View style={styles.logList}>
          {filtered.map((log, index) => (
            <View key={`${log.timestamp}-${index}`} style={styles.logEntry}>
              <View style={styles.logHeader}>
                <Text style={styles.timestamp}>{log.timestamp}</Text>
                <View style={[styles.levelBadge, { backgroundColor: `${LEVEL_COLORS[log.level]}15` }]}>
                  <Text style={[styles.levelText, { color: LEVEL_COLORS[log.level] }]}>{log.level}</Text>
                </View>
              </View>
              <Text style={styles.message}>{log.message}</Text>
            </View>
          ))}
          {filtered.length === 0 ? <Text style={styles.empty}>{t("logs.noEntries")}</Text> : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
    paddingBottom: 20,
    maxHeight: 500,
  },
  agentTitle: {
    fontSize: font.md,
    fontWeight: "700",
    color: Color.text,
    fontFamily: FontFamily.mono,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: Color.bg,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.1)",
  },
  chipActive: {
    borderColor: Color.accent,
    backgroundColor: "rgba(129, 236, 255, 0.08)",
  },
  chipText: {
    fontSize: font.sm,
    color: Color.textSecondary,
    fontWeight: "500",
  },
  chipTextActive: {
    color: Color.accent,
    fontWeight: "600",
  },
  logScroll: {
    height: 320,
  },
  logList: {
    gap: 6,
  },
  logEntry: {
    backgroundColor: Color.bg,
    borderRadius: 10,
    padding: 12,
    gap: 6,
    borderLeftWidth: 3,
    borderLeftColor: "rgba(129, 236, 255, 0.15)",
  },
  logHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  timestamp: {
    fontSize: font.mini,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
  },
  levelBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  levelText: {
    fontSize: font.xs,
    fontWeight: "700",
    fontFamily: FontFamily.mono,
    letterSpacing: 0.5,
  },
  message: {
    fontSize: font.sm,
    color: Color.text,
    fontFamily: FontFamily.mono,
    lineHeight: 18,
  },
  empty: {
    fontSize: font.base,
    color: Color.textSecondary,
    textAlign: "center",
    paddingVertical: 24,
  },
  liveBadge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(46, 204, 113, 0.15)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 5,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#2ecc71",
  },
  liveText: {
    fontSize: font.mini,
    color: "#2ecc71",
    fontWeight: "700",
    fontFamily: FontFamily.mono,
  },
});
