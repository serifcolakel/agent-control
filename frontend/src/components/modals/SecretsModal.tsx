import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { getSecrets, updateSecrets } from "@/services/api";

interface Props {
  data: Record<string, unknown>;
  onClose: () => void;
}

interface Secret {
  key: string;
  value: string;
  isNew?: boolean;
}

export default function SecretsModal({ onClose }: Props) {
  const [secrets, setSecrets] = useState<Secret[]>([]);
  const [revealedKeys, setRevealedKeys] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // New secret form state
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);

  useEffect(() => {
    async function loadSecrets() {
      try {
        const data = await getSecrets();
        const list = Object.entries(data || {}).map(([key, value]) => ({
          key,
          value,
        }));
        setSecrets(list);
      } catch (_err: unknown) {
        setError(t("secrets.errors.load"));
      } finally {
        setLoading(false);
      }
    }
    loadSecrets();
  }, []);

  const toggleReveal = (key: string) => {
    setRevealedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const handleDelete = (key: string) => {
    setSecrets((prev) => prev.filter((s) => s.key !== key));
  };

  const handleAddSecret = () => {
    if (!newKey.trim()) return;
    setSecrets((prev) => [...prev, { key: newKey.trim(), value: newValue.trim(), isNew: true }]);
    setNewKey("");
    setNewValue("");
    setShowAddForm(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, string> = {};
      // biome-ignore lint/complexity/noForEach: N/A
      secrets.forEach((s) => {
        payload[s.key] = s.value;
      });
      await updateSecrets(payload);
      setSaved(true);
      setTimeout(() => {
        setSaved(false);
        onClose();
      }, 1000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("secrets.errors.save"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Color.accent} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        {secrets.map((secret) => (
          <View key={secret.key} style={styles.row}>
            <View style={styles.rowContent}>
              <Text style={styles.keyText}>
                {secret.key} {secret.isNew ? <Text style={styles.newBadge}>{t("secrets.newBadge")}</Text> : null}
              </Text>
              {revealedKeys.has(secret.key) ? (
                <TextInput
                  style={styles.valueInput}
                  value={secret.value}
                  secureTextEntry={false}
                  onChangeText={(text) =>
                    setSecrets((prev) => prev.map((s) => (s.key === secret.key ? { ...s, value: text } : s)))
                  }
                  autoCapitalize="none"
                  autoCorrect={false}
                  testID={`secrets-value-input-${secret.key}`}
                />
              ) : (
                <Text style={styles.valueText}>{"\u25CF".repeat(16)}</Text>
              )}
            </View>
            <View style={styles.rowActions}>
              <Pressable
                style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
                onPress={() => toggleReveal(secret.key)}
                hitSlop={4}
                testID={`secrets-toggle-reveal-button-${secret.key}`}
              >
                <Text style={styles.iconText}>
                  {revealedKeys.has(secret.key) ? t("secrets.hide") : t("secrets.edit")}
                </Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.iconBtn, styles.deleteBtn, pressed && styles.pressed]}
                onPress={() => handleDelete(secret.key)}
                hitSlop={4}
                testID={`secrets-delete-button-${secret.key}`}
              >
                <Text style={[styles.iconText, styles.deleteText]}>{t("secrets.del")}</Text>
              </Pressable>
            </View>
          </View>
        ))}

        {secrets.length === 0 && !showAddForm && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{t("secrets.noSecrets")}</Text>
          </View>
        )}

        {showAddForm ? (
          <View style={styles.addForm}>
            <Text style={styles.formTitle}>{t("secrets.newSecret")}</Text>
            <TextInput
              style={styles.formInput}
              placeholder={t("secrets.keyPlaceholder")}
              placeholderTextColor={Color.textSecondary}
              value={newKey}
              onChangeText={setNewKey}
              autoCapitalize="characters"
              autoCorrect={false}
              testID="secrets-new-key-input"
            />
            <TextInput
              style={styles.formInput}
              placeholder={t("secrets.valuePlaceholder")}
              placeholderTextColor={Color.textSecondary}
              value={newValue}
              onChangeText={setNewValue}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              testID="secrets-new-value-input"
            />
            <View style={styles.formButtons}>
              <Pressable style={styles.formAddBtn} onPress={handleAddSecret} testID="secrets-new-add-button">
                <Text style={styles.formAddText}>{t("secrets.add")}</Text>
              </Pressable>
              <Pressable
                style={styles.formCancelBtn}
                onPress={() => setShowAddForm(false)}
                testID="secrets-new-cancel-button"
              >
                <Text style={styles.formCancelText}>{t("modal.cancel")}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
            onPress={() => setShowAddForm(true)}
            testID="secrets-add-secret-key-button"
          >
            <Text style={styles.addBtnIcon}>+</Text>
            <Text style={styles.addBtnText}>{t("secrets.addSecretKey")}</Text>
          </Pressable>
        )}
      </ScrollView>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <Pressable
        style={({ pressed }) => [styles.saveBtn, pressed && styles.pressed, saving && { opacity: 0.8 }]}
        onPress={handleSave}
        disabled={saving}
        testID="secrets-save-button"
      >
        {saving ? (
          <ActivityIndicator color={Color.bg} />
        ) : (
          <Text style={styles.saveBtnText}>{saved ? t("secrets.saved") : t("secrets.saveSecrets")}</Text>
        )}
      </Pressable>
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
  scroll: {
    paddingBottom: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: Color.bg,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
  },
  rowContent: {
    flex: 1,
    marginRight: 12,
  },
  keyText: {
    fontSize: font.base,
    fontWeight: "700",
    color: Color.text,
    marginBottom: 4,
    fontFamily: FontFamily.mono,
  },
  newBadge: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
  },
  valueText: {
    fontSize: font.sm,
    color: Color.textSecondary,
    fontFamily: FontFamily.mono,
    paddingVertical: 4,
  },
  valueInput: {
    backgroundColor: "#0F1A2E",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: font.sm,
    color: Color.accent,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    fontFamily: FontFamily.mono,
  },
  rowActions: {
    flexDirection: "row",
    gap: 6,
  },
  iconBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: "rgba(129, 236, 255, 0.1)",
  },
  deleteBtn: {
    backgroundColor: "rgba(255, 80, 80, 0.12)",
  },
  iconText: {
    fontSize: font.mini,
    fontWeight: "600",
    color: Color.accent,
  },
  deleteText: {
    color: "#FF5050",
  },
  pressed: {
    opacity: 0.6,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 32,
  },
  emptyText: {
    fontSize: font.md,
    color: Color.textSecondary,
  },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(129, 236, 255, 0.08)",
    borderRadius: 10,
    paddingVertical: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    borderStyle: "dashed",
    gap: 6,
  },
  addBtnIcon: {
    fontSize: font.xl,
    fontWeight: "700",
    color: Color.accent,
  },
  addBtnText: {
    fontSize: font.md,
    fontWeight: "600",
    color: Color.accent,
  },
  addForm: {
    backgroundColor: "#0F1A2E",
    borderRadius: 10,
    padding: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    gap: 8,
  },
  formTitle: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.accent,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  formInput: {
    backgroundColor: Color.bg,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: font.base,
    color: Color.text,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    fontFamily: FontFamily.mono,
  },
  formButtons: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  formAddBtn: {
    flex: 1,
    backgroundColor: Color.accent,
    borderRadius: 6,
    paddingVertical: 8,
    alignItems: "center",
  },
  formAddText: {
    fontSize: font.base,
    fontWeight: "700",
    color: Color.bg,
  },
  formCancelBtn: {
    flex: 1,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 6,
    paddingVertical: 8,
    alignItems: "center",
  },
  formCancelText: {
    fontSize: font.base,
    fontWeight: "600",
    color: Color.textSecondary,
  },
  saveBtn: {
    backgroundColor: Color.accent,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 16,
  },
  saveBtnText: {
    color: Color.bg,
    fontSize: font.md,
    fontWeight: "700",
  },
  errorText: {
    color: Color.error,
    fontSize: font.base,
    marginTop: 12,
    textAlign: "center",
  },
});
