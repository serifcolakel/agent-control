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
      } catch (err: any) {
        setError("Failed to load secrets");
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
    setSecrets((prev) => [
      ...prev,
      { key: newKey.trim(), value: newValue.trim(), isNew: true },
    ]);
    setNewKey("");
    setNewValue("");
    setShowAddForm(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, string> = {};
      secrets.forEach((s) => {
        payload[s.key] = s.value;
      });
      await updateSecrets(payload);
      setSaved(true);
      setTimeout(() => {
        setSaved(false);
        onClose();
      }, 1000);
    } catch (err: any) {
      setError(err?.message || "Failed to save secrets");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#81ECFF" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
      >
        {secrets.map((secret) => (
          <View key={secret.key} style={styles.row}>
            <View style={styles.rowContent}>
              <Text style={styles.keyText}>
                {secret.key} {secret.isNew ? <Text style={styles.newBadge}>[NEW]</Text> : null}
              </Text>
              {revealedKeys.has(secret.key) ? (
                <TextInput
                  style={styles.valueInput}
                  value={secret.value}
                  secureTextEntry={false}
                  onChangeText={(text) =>
                    setSecrets((prev) =>
                      prev.map((s) => (s.key === secret.key ? { ...s, value: text } : s))
                    )
                  }
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              ) : (
                <Text style={styles.valueText}>{"\u25CF".repeat(16)}</Text>
              )}
            </View>
            <View style={styles.rowActions}>
              <Pressable
                style={({ pressed }) => [
                  styles.iconBtn,
                  pressed && styles.pressed,
                ]}
                onPress={() => toggleReveal(secret.key)}
                hitSlop={4}
              >
                <Text style={styles.iconText}>
                  {revealedKeys.has(secret.key) ? "Hide" : "Edit"}
                </Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [
                  styles.iconBtn,
                  styles.deleteBtn,
                  pressed && styles.pressed,
                ]}
                onPress={() => handleDelete(secret.key)}
                hitSlop={4}
              >
                <Text style={[styles.iconText, styles.deleteText]}>Del</Text>
              </Pressable>
            </View>
          </View>
        ))}

        {secrets.length === 0 && !showAddForm && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No secrets configured</Text>
          </View>
        )}

        {showAddForm ? (
          <View style={styles.addForm}>
            <Text style={styles.formTitle}>New Secret</Text>
            <TextInput
              style={styles.formInput}
              placeholder="SECRET_KEY"
              placeholderTextColor="#8899AA"
              value={newKey}
              onChangeText={setNewKey}
              autoCapitalize="characters"
              autoCorrect={false}
            />
            <TextInput
              style={styles.formInput}
              placeholder="Value"
              placeholderTextColor="#8899AA"
              value={newValue}
              onChangeText={setNewValue}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={styles.formButtons}>
              <Pressable style={styles.formAddBtn} onPress={handleAddSecret}>
                <Text style={styles.formAddText}>Add</Text>
              </Pressable>
              <Pressable style={styles.formCancelBtn} onPress={() => setShowAddForm(false)}>
                <Text style={styles.formCancelText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            style={({ pressed }) => [styles.addBtn, pressed && styles.pressed]}
            onPress={() => setShowAddForm(true)}
          >
            <Text style={styles.addBtnIcon}>+</Text>
            <Text style={styles.addBtnText}>Add Secret Key</Text>
          </Pressable>
        )}
      </ScrollView>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <Pressable
        style={({ pressed }) => [
          styles.saveBtn,
          pressed && styles.pressed,
          saving && { opacity: 0.8 },
        ]}
        onPress={handleSave}
        disabled={saving}
      >
        {saving ? (
          <ActivityIndicator color="#080F18" />
        ) : (
          <Text style={styles.saveBtnText}>
            {saved ? "Saved" : "Save Secrets"}
          </Text>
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
    backgroundColor: "#080F18",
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
    fontSize: 13,
    fontWeight: "700",
    color: "#E8EEFC",
    marginBottom: 4,
    fontFamily: "JetBrains Mono",
  },
  newBadge: {
    fontSize: 10,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
  },
  valueText: {
    fontSize: 12,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
    paddingVertical: 4,
  },
  valueInput: {
    backgroundColor: "#0F1A2E",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 12,
    color: "#81ECFF",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    fontFamily: "JetBrains Mono",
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
    fontSize: 11,
    fontWeight: "600",
    color: "#81ECFF",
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
    fontSize: 14,
    color: "#8899AA",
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
    fontSize: 18,
    fontWeight: "700",
    color: "#81ECFF",
  },
  addBtnText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#81ECFF",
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
    fontSize: 12,
    fontWeight: "700",
    color: "#81ECFF",
    textTransform: "uppercase",
    marginBottom: 4,
  },
  formInput: {
    backgroundColor: "#080F18",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: "#E8EEFC",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    fontFamily: "JetBrains Mono",
  },
  formButtons: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  formAddBtn: {
    flex: 1,
    backgroundColor: "#81ECFF",
    borderRadius: 6,
    paddingVertical: 8,
    alignItems: "center",
  },
  formAddText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#080F18",
  },
  formCancelBtn: {
    flex: 1,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 6,
    paddingVertical: 8,
    alignItems: "center",
  },
  formCancelText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#8899AA",
  },
  saveBtn: {
    backgroundColor: "#81ECFF",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 16,
  },
  saveBtnText: {
    color: "#080F18",
    fontSize: 14,
    fontWeight: "700",
  },
  errorText: {
    color: "#FF716C",
    fontSize: 13,
    marginTop: 12,
    textAlign: "center",
  },
});
