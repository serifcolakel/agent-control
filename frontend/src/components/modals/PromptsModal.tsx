import { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
} from "react-native";
import { getPrompts } from "@/services/api";
import type { PromptData } from "@/types";
import { Color, FontFamily, Spacing } from "@/constants/theme";
import { font } from "@/constants/typography";

interface Props {
  data: Record<string, unknown>;
  onClose: () => void;
}

export default function PromptsModal({ onClose }: Props) {
  const [prompts, setPrompts] = useState<PromptData[]>([]);
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function loadPrompts() {
      try {
        const data = await getPrompts();
        setPrompts(data || []);
      } catch (err: any) {
        setError("Failed to load prompt templates");
      } finally {
        setLoading(false);
      }
    }
    loadPrompts();
  }, []);

  const filtered = prompts.filter(
    (p) =>
      (p.path || "").toLowerCase().includes(search.toLowerCase()) ||
      (p.prompt || "").toLowerCase().includes(search.toLowerCase())
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Color.accent} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.searchInput}
        value={search}
        onChangeText={setSearch}
        placeholder="Search prompts..."
        placeholderTextColor={Color.textSecondary}
        autoCapitalize="none"
        autoCorrect={false}
      />

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {filtered.map((prompt) => {
          const isExpanded = expandedId === prompt.id;
          const filename = (prompt.path || "").split("/").pop() || prompt.id;
          return (
            <Pressable
              key={prompt.id}
              style={({ pressed }) => [
                styles.row,
                isExpanded && styles.rowExpanded,
                pressed && styles.pressed,
              ]}
              onPress={() =>
                setExpandedId(isExpanded ? null : prompt.id)
              }
            >
              <View style={styles.rowHeader}>
                <Text style={styles.filename}>{filename}</Text>
                <Text style={styles.chevron}>
                  {isExpanded ? "\u25B2" : "\u25BC"}
                </Text>
              </View>
              <Text style={styles.pathLabel} numberOfLines={1}>
                {prompt.path}
              </Text>
              <Text
                style={styles.preview}
                numberOfLines={isExpanded ? undefined : 2}
              >
                {prompt.prompt}
              </Text>
            </Pressable>
          );
        })}

        {filtered.length === 0 && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No prompts match "{search}"</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    maxHeight: 480,
  },
  center: {
    padding: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  searchInput: {
    backgroundColor: Color.bg,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: font.md,
    color: Color.text,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    marginBottom: 12,
  },
  scroll: {
    paddingBottom: 24,
  },
  row: {
    backgroundColor: Color.bg,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  rowExpanded: {
    borderColor: "rgba(129, 236, 255, 0.25)",
  },
  rowHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 2,
  },
  filename: {
    fontSize: font.md,
    fontWeight: "700",
    color: Color.accent,
    fontFamily: FontFamily.mono,
  },
  pathLabel: {
    fontSize: font.xs,
    color: "rgba(136, 153, 170, 0.6)",
    fontFamily: FontFamily.mono,
    marginBottom: 6,
  },
  chevron: {
    fontSize: font.xs,
    color: Color.textSecondary,
  },
  preview: {
    fontSize: font.sm,
    color: Color.textSecondary,
    lineHeight: 18,
    fontFamily: FontFamily.mono,
  },
  pressed: {
    opacity: 0.8,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 32,
  },
  emptyText: {
    fontSize: font.md,
    color: Color.textSecondary,
  },
  errorText: {
    color: Color.error,
    fontSize: font.base,
    textAlign: "center",
    marginVertical: 10,
  },
});
