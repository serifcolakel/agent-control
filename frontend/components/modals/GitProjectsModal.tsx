import { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
} from "react-native";
import { getGitProjects, createGitProject, deleteGitProject } from "@/services/api";
import type { GitProject } from "@/types";

interface GitProjectsModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

export default function GitProjectsModal({ onClose: _onClose }: GitProjectsModalProps) {
  const [projects, setProjects] = useState<GitProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [cloning, setCloning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("main");
  const [path, setPath] = useState("");

  const fetchProjects = async () => {
    try {
      const data = await getGitProjects();
      setProjects(data || []);
    } catch (err: any) {
      setError("Failed to fetch git projects");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProjects();
  }, []);

  const handleClone = async () => {
    if (!repo.trim() || !path.trim()) {
      setError("Repo URL and Destination Path are required");
      return;
    }
    setCloning(true);
    setError(null);
    setStatusMsg("Cloning repository...");
    try {
      const res = await createGitProject({
        repo: repo.trim(),
        branch: branch.trim() || "main",
        path: path.trim(),
      });
      if ((res as any)?.error) {
        throw new Error((res as any).error);
      }
      setStatusMsg("Successfully cloned and registered project!");
      setRepo("");
      setBranch("main");
      setPath("");
      setShowAddForm(false);
      await fetchProjects();
    } catch (err: any) {
      setError(err?.message || "Failed to clone repository");
      setStatusMsg(null);
    } finally {
      setCloning(false);
    }
  };

  const handleDelete = (project: GitProject) => {
    const performDelete = async () => {
      setLoading(true);
      setError(null);
      try {
        await deleteGitProject(project.path);
        await fetchProjects();
      } catch (err: any) {
        setError(err?.message || "Failed to delete project");
        setLoading(false);
      }
    };

    // Use window.confirm for web, Alert for native
    if (typeof window !== "undefined" && typeof window.confirm === "function") {
      if (window.confirm(`Are you sure you want to delete and wipe the directory: ${project.path}?`)) {
        performDelete();
      }
    } else {
      Alert.alert(
        "Delete Project",
        `Are you sure you want to delete and wipe the directory: ${project.path}?`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Delete", style: "destructive", onPress: performDelete },
        ]
      );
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
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
        <View style={styles.list}>
          {projects.map((project) => (
            <View key={project.path} style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.projectName}>{project.name}</Text>
                <View style={styles.branchBadge}>
                  <Text style={styles.branchText}>{project.branch}</Text>
                </View>
              </View>
              <Text style={styles.repoUrl} numberOfLines={1}>
                {project.repo}
              </Text>
              <Text style={styles.pathText} numberOfLines={1}>
                Path: {project.path}
              </Text>
              <View style={styles.cardActions}>
                <Pressable
                  style={({ pressed }) => [
                    styles.deleteBtn,
                    pressed && { opacity: 0.8 },
                  ]}
                  onPress={() => handleDelete(project)}
                >
                  <Text style={styles.deleteBtnText}>Wipe & Delete</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>

        {projects.length === 0 && !showAddForm && (
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No git projects registered</Text>
          </View>
        )}

        {showAddForm ? (
          <View style={styles.addForm}>
            <Text style={styles.formTitle}>Clone & Register Git Project</Text>
            
            <Text style={styles.fieldLabel}>Repository URL</Text>
            <TextInput
              style={styles.formInput}
              placeholder="https://github.com/user/repo.git"
              placeholderTextColor="#8899AA"
              value={repo}
              onChangeText={setRepo}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.fieldLabel}>Branch</Text>
            <TextInput
              style={styles.formInput}
              placeholder="main"
              placeholderTextColor="#8899AA"
              value={branch}
              onChangeText={setBranch}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <Text style={styles.fieldLabel}>Destination Path (Relative to Workspace Root)</Text>
            <TextInput
              style={styles.formInput}
              placeholder="data/workspaces/my-repo"
              placeholderTextColor="#8899AA"
              value={path}
              onChangeText={setPath}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <View style={styles.formButtons}>
              <Pressable
                style={[styles.formSubmitBtn, cloning && { opacity: 0.7 }]}
                onPress={handleClone}
                disabled={cloning}
              >
                {cloning ? (
                  <ActivityIndicator size="small" color="#080F18" />
                ) : (
                  <Text style={styles.formSubmitText}>Clone Project</Text>
                )}
              </Pressable>
              <Pressable
                style={styles.formCancelBtn}
                onPress={() => setShowAddForm(false)}
                disabled={cloning}
              >
                <Text style={styles.formCancelText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable
            style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.85 }]}
            onPress={() => setShowAddForm(true)}
          >
            <Text style={styles.addBtnIcon}>+</Text>
            <Text style={styles.addBtnText}>Clone New Git Repository</Text>
          </Pressable>
        )}
      </ScrollView>

      {statusMsg ? <Text style={styles.statusMessage}>{statusMsg}</Text> : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    maxHeight: 520,
  },
  center: {
    padding: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: {
    paddingBottom: 16,
  },
  list: {
    gap: 10,
  },
  card: {
    backgroundColor: "#080F18",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.08)",
    padding: 14,
    gap: 8,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  projectName: {
    fontSize: 15,
    fontWeight: "600",
    color: "#E8EEFC",
  },
  branchBadge: {
    backgroundColor: "rgba(129, 236, 255, 0.08)",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  branchText: {
    fontSize: 11,
    color: "#81ECFF",
    fontFamily: "JetBrains Mono",
    fontWeight: "500",
  },
  repoUrl: {
    fontSize: 12,
    color: "#8899AA",
    fontFamily: "JetBrains Mono",
  },
  pathText: {
    fontSize: 11,
    color: "rgba(136, 153, 170, 0.7)",
    fontFamily: "JetBrains Mono",
  },
  cardActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 4,
  },
  deleteBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: "rgba(255, 113, 108, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(255, 113, 108, 0.2)",
  },
  deleteBtnText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#FF716C",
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
    gap: 8,
    backgroundColor: "rgba(129, 236, 255, 0.06)",
    borderRadius: 12,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    borderStyle: "dashed",
    marginTop: 16,
  },
  addBtnIcon: {
    fontSize: 18,
    color: "#81ECFF",
  },
  addBtnText: {
    fontSize: 14,
    color: "#81ECFF",
    fontWeight: "600",
  },
  addForm: {
    backgroundColor: "#0F1A2E",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    marginTop: 16,
    gap: 8,
  },
  formTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#81ECFF",
    textTransform: "uppercase",
    marginBottom: 8,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: "#8899AA",
    textTransform: "uppercase",
  },
  formInput: {
    backgroundColor: "#080F18",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: "#E8EEFC",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    fontFamily: "JetBrains Mono",
    marginBottom: 8,
  },
  formButtons: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  formSubmitBtn: {
    flex: 1,
    backgroundColor: "#81ECFF",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  formSubmitText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#080F18",
  },
  formCancelBtn: {
    flex: 1,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  formCancelText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#8899AA",
  },
  statusMessage: {
    color: "#81ECFF",
    fontSize: 13,
    textAlign: "center",
    marginTop: 10,
  },
  errorText: {
    color: "#FF716C",
    fontSize: 13,
    textAlign: "center",
    marginTop: 10,
  },
});
