import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { t } from "@/i18n";
import { createGitProject, deleteGitProject, getGitProjects } from "@/services/api";
import { useUiStore } from "@/stores/uiStore";
import type { GitProject } from "@/types";
import { ModalType } from "@/types";
import InfoBanner from "../shared/InfoBanner";

interface GitProjectsModalProps {
  data: Record<string, unknown>;
  onClose: () => void;
}

type GitHubRepo = {
  clone_url: string;
  full_name: string;
  private: boolean;
};

export default function GitProjectsModal({ onClose: _onClose }: GitProjectsModalProps) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 768;
  const openModal = useUiStore((s) => s.openModal);

  const [projects, setProjects] = useState<GitProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [cloning, setCloning] = useState(false);
  const [syncingPath, setSyncingPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("main");
  const [path, setPath] = useState("");

  const [githubRepos, setGithubRepos] = useState<GitHubRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [showRepoDropdown, setShowRepoDropdown] = useState(false);

  const fetchProjects = useCallback(async () => {
    try {
      const data = await getGitProjects();
      setProjects(data || []);
    } catch {
      setError("Failed to fetch git projects");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchGitHubRepos = useCallback(async () => {
    try {
      const cookies = typeof document !== "undefined" ? document.cookie : "";
      const match = cookies.match(/github_user=([^;]+)/);
      if (!match) return;

      const decoded = decodeURIComponent(escape(window.atob(match[1])));
      const user = JSON.parse(decoded);
      const token = user.access_token;
      if (!token) return;

      setLoadingRepos(true);
      const res = await fetch("https://api.github.com/user/repos?per_page=100&sort=updated", {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
        },
      });
      if (!res.ok) throw new Error("GitHub API error");
      const repos: Array<{ clone_url: string; full_name: string; private: boolean }> = await res.json();
      setGithubRepos(
        repos.map((r) => ({
          clone_url: r.clone_url,
          full_name: r.full_name,
          private: r.private,
        })),
      );
    } catch {
      // noop
    } finally {
      setLoadingRepos(false);
    }
  }, []);

  useEffect(() => {
    fetchProjects();
    fetchGitHubRepos();
  }, [fetchProjects, fetchGitHubRepos]);

  const handleRepoUrlChange = useCallback(
    (url: string) => {
      setRepo(url);
      if (!url) return;
      let name = url.trim().split("/").pop() || "";
      if (name.endsWith(".git")) name = name.slice(0, -4);
      name = name.replace(/[^a-zA-Z0-9_-]/g, "");
      if (name) {
        const b = branch || "main";
        setPath(`${name}-${b}`);
      }
    },
    [branch],
  );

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
      const errMsg = (res as { error?: string })?.error;
      if (errMsg) throw new Error(errMsg);
      setStatusMsg("Project cloned successfully!");
      setRepo("");
      setBranch("main");
      setPath("");
      await fetchProjects();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to clone repository");
      setStatusMsg(null);
    } finally {
      setCloning(false);
    }
  };

  const handleSync = async (project: GitProject) => {
    if (typeof window !== "undefined" && typeof window.confirm === "function") {
      if (!window.confirm(`Sync project at "${project.path}"?`)) return;
    }
    setSyncingPath(project.path);
    setError(null);
    try {
      const res = await createGitProject({
        repo: project.repo,
        branch: project.branch,
        path: project.path,
      });
      const syncErrMsg = (res as { error?: string })?.error;
      if (syncErrMsg) throw new Error(syncErrMsg);
      await fetchProjects();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncingPath(null);
    }
  };

  const handleDelete = (project: GitProject) => {
    const performDelete = async () => {
      setLoading(true);
      setError(null);
      try {
        await deleteGitProject(project.path);
        await fetchProjects();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Failed to delete project");
        setLoading(false);
      }
    };

    if (typeof window !== "undefined" && typeof window.confirm === "function") {
      if (
        window.confirm(`Delete and wipe directory: ${project.path}? This will permanently delete the folder from disk!`)
      ) {
        performDelete();
      }
    } else {
      Alert.alert("Delete Project", `Delete and wipe directory: ${project.path}?`, [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: performDelete },
      ]);
    }
  };

  if (loading && projects.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={Color.accent} />
      </View>
    );
  }

  const formContent = (
    <>
      <Text style={styles.formTitle}>Clone & Register Project</Text>

      {githubRepos.length > 0 && (
        <View style={styles.repoListSection}>
          {loadingRepos ? (
            <Text style={styles.repoLoading}>Loading repositories...</Text>
          ) : (
            <>
              <Text style={styles.fieldLabel}>or select from GitHub</Text>
              <Pressable
                style={styles.repoDropdownBtn}
                onPress={() => setShowRepoDropdown(!showRepoDropdown)}
                testID="git-projects-repo-dropdown-toggle-button"
              >
                <Text style={[styles.repoDropdownText, !repo && { color: Color.textMuted }]} numberOfLines={1}>
                  {repo || "Select a repository..."}
                </Text>
                <Text style={styles.repoDropdownArrow}>{showRepoDropdown ? "▴" : "▾"}</Text>
              </Pressable>
              {showRepoDropdown && (
                <View style={styles.repoDropdownList}>
                  <ScrollView style={{ maxHeight: 180 }} nestedScrollEnabled>
                    {githubRepos.map((r) => (
                      <Pressable
                        key={r.clone_url}
                        style={[styles.repoDropdownItem, repo === r.clone_url && styles.repoDropdownItemActive]}
                        onPress={() => {
                          setRepo(r.clone_url);
                          setShowRepoDropdown(false);
                          handleRepoUrlChange(r.clone_url);
                        }}
                        testID={`git-projects-repo-dropdown-item-${r.full_name}`}
                      >
                        <Text style={styles.repoDropdownItemName} numberOfLines={1}>
                          {r.full_name}
                        </Text>
                        {r.private && <Text style={styles.repoBadge}>Private</Text>}
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              )}
            </>
          )}
        </View>
      )}

      <Text style={styles.fieldLabel}>Git Repository URL</Text>
      <TextInput
        style={styles.formInput}
        placeholder="https://github.com/user/repo.git"
        placeholderTextColor={Color.textSecondary}
        value={repo}
        onChangeText={handleRepoUrlChange}
        autoCapitalize="none"
        autoCorrect={false}
        testID="git-projects-repo-url-input"
      />

      <Text style={styles.fieldLabel}>Branch</Text>
      <TextInput
        style={styles.formInput}
        placeholder="main"
        placeholderTextColor={Color.textSecondary}
        value={branch}
        onChangeText={setBranch}
        autoCapitalize="none"
        autoCorrect={false}
        testID="git-projects-branch-input"
      />

      <Text style={styles.fieldLabel}>Target Directory</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={[styles.formInput, { flex: 1 }]}
          placeholder={`target-${branch}`}
          placeholderTextColor={Color.textSecondary}
          value={path}
          onChangeText={setPath}
          autoCapitalize="none"
          autoCorrect={false}
          testID="git-projects-target-directory-input"
        />
        <Pressable
          style={styles.browseBtn}
          onPress={() =>
            openModal(ModalType.DirBrowser, {
              target: "gitCloneTarget",
              initialPath: path || ".",
              onSelect: (p: string) => setPath(p),
            })
          }
          testID="git-projects-target-directory-browse-button"
        >
          <Text style={styles.browseBtnText}>BROWSE</Text>
        </Pressable>
      </View>

      <Pressable
        style={[styles.cloneBtn, cloning && { opacity: 0.7 }]}
        onPress={handleClone}
        disabled={cloning}
        testID="git-projects-clone-button"
      >
        {cloning ? (
          <ActivityIndicator size="small" color={Color.bg} />
        ) : (
          <Text style={styles.cloneBtnText}>Clone & Register</Text>
        )}
      </Pressable>

      {statusMsg && <Text style={styles.statusMessage}>{statusMsg}</Text>}
      {error && <Text style={styles.errorText}>{error}</Text>}
    </>
  );

  return (
    <View style={styles.container}>
      <InfoBanner title={t("infoBanners.gitProjects.title")} desc={t("infoBanners.gitProjects.desc")} />
      {isDesktop ? (
        <View style={styles.grid}>
          <View style={styles.gridLeft}>{formContent}</View>
          <View style={styles.gridRight}>
            <Text style={styles.listTitle}>Registered Git Projects</Text>
            <ProjectList projects={projects} syncingPath={syncingPath} onSync={handleSync} onDelete={handleDelete} />
          </View>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          {formContent}
          <View style={styles.mobileDivider} />
          <Text style={styles.listTitle}>Registered Git Projects</Text>
          <ProjectList projects={projects} syncingPath={syncingPath} onSync={handleSync} onDelete={handleDelete} />
        </ScrollView>
      )}
    </View>
  );
}

function ProjectList({
  projects,
  syncingPath,
  onSync,
  onDelete,
}: {
  projects: GitProject[];
  syncingPath: string | null;
  onSync: (p: GitProject) => void;
  onDelete: (p: GitProject) => void;
}) {
  if (projects.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>No Git projects registered yet. Use the form to clone one.</Text>
      </View>
    );
  }

  return (
    <View style={styles.projectsList}>
      {projects.map((project) => (
        <View key={project.path} style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.projectName} numberOfLines={1}>
              {project.name}
            </Text>
            <View style={styles.branchBadge}>
              <Text style={styles.branchText}>{project.branch}</Text>
            </View>
          </View>
          <View style={styles.cardMeta}>
            <Text style={styles.metaIcon}>📦</Text>
            <Text style={styles.repoUrl} numberOfLines={1}>
              {project.repo}
            </Text>
          </View>
          <View style={styles.cardMeta}>
            <Text style={styles.metaIcon}>📁</Text>
            <Text style={styles.pathText} numberOfLines={1}>
              {project.path}
            </Text>
          </View>
          <View style={styles.cardActions}>
            <Pressable
              style={({ pressed }) => [
                styles.actionBtn,
                styles.syncBtn,
                pressed && { opacity: 0.8 },
                syncingPath === project.path && { opacity: 0.6 },
              ]}
              onPress={() => onSync(project)}
              disabled={syncingPath === project.path}
              testID={`git-projects-sync-button-${project.name}`}
            >
              <Text style={styles.syncBtnText}>{syncingPath === project.path ? "Syncing..." : "SYNC"}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.actionBtn, styles.deleteBtn, pressed && { opacity: 0.8 }]}
              onPress={() => onDelete(project)}
              testID={`git-projects-delete-button-${project.name}`}
            >
              <Text style={styles.deleteBtnText}>DELETE</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    maxHeight: 560,
  },
  center: {
    padding: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: {
    padding: 16,
    paddingBottom: 24,
  },
  grid: {
    flexDirection: "row",
    flex: 1,
  },
  gridLeft: {
    flex: 1,
    padding: 20,
    borderRightWidth: 1,
    borderRightColor: "rgba(129, 236, 255, 0.1)",
  },
  gridRight: {
    flex: 1,
    padding: 20,
  },
  formTitle: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.accent,
    textTransform: "uppercase",
    letterSpacing: 0.08,
    marginBottom: 16,
  },
  fieldLabel: {
    fontSize: font.xs,
    fontWeight: "600",
    color: Color.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.1,
    marginBottom: 5,
    marginTop: 10,
  },
  formInput: {
    backgroundColor: "#0a1622",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: font.mini,
    color: Color.text,
    fontFamily: FontFamily.mono,
  },
  repoListSection: {
    marginBottom: 4,
  },
  repoLoading: {
    fontSize: font.xs,
    color: Color.textMuted,
    marginTop: 6,
  },
  repoDropdownBtn: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#0a1622",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 6,
  },
  repoDropdownText: {
    flex: 1,
    fontSize: font.mini,
    color: Color.text,
    fontFamily: FontFamily.mono,
  },
  repoDropdownArrow: {
    fontSize: font.xs,
    color: Color.accent,
  },
  repoDropdownList: {
    backgroundColor: "#0C1A28",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.25)",
    borderRadius: 6,
    marginTop: 2,
    overflow: "hidden",
  },
  repoDropdownItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.04)",
    gap: 6,
  },
  repoDropdownItemActive: {
    backgroundColor: "rgba(129, 236, 255, 0.08)",
  },
  repoDropdownItemName: {
    flex: 1,
    fontSize: font.mini,
    color: Color.text,
    fontFamily: FontFamily.mono,
  },
  repoBadge: {
    fontSize: font.xs,
    fontWeight: "600",
    color: Color.warning,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: "rgba(255, 215, 9, 0.3)",
  },
  cloneBtn: {
    backgroundColor: Color.accent,
    borderRadius: 6,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    marginTop: 16,
    gap: 6,
  },
  cloneBtnText: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.bg,
  },
  listTitle: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.accent,
    textTransform: "uppercase",
    letterSpacing: 0.08,
    marginBottom: 12,
  },
  projectsList: {
    gap: 10,
  },
  card: {
    backgroundColor: "rgba(23, 32, 44, 0.4)",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.15)",
    padding: 12,
    gap: 5,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  projectName: {
    fontSize: font.sm,
    fontWeight: "700",
    color: Color.accent,
    fontFamily: FontFamily.mono,
    flex: 1,
  },
  branchBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: "rgba(129, 236, 255, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(129, 236, 255, 0.2)",
  },
  branchText: {
    fontSize: font.xs,
    color: Color.accent,
    fontFamily: FontFamily.mono,
    fontWeight: "500",
  },
  cardMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  metaIcon: {
    fontSize: font.xs,
    width: 16,
    textAlign: "center",
  },
  repoUrl: {
    fontSize: font.xs,
    color: "rgba(232, 238, 252, 0.6)",
    fontFamily: FontFamily.mono,
    flex: 1,
  },
  pathText: {
    fontSize: font.xs,
    color: "rgba(232, 238, 252, 0.5)",
    fontFamily: FontFamily.mono,
    flex: 1,
  },
  cardActions: {
    flexDirection: "row",
    gap: 8,
    justifyContent: "flex-end",
    marginTop: 6,
  },
  actionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
  },
  syncBtn: {
    borderColor: "rgba(129, 236, 255, 0.25)",
  },
  syncBtnText: {
    fontSize: font.xs,
    fontWeight: "600",
    color: Color.accent,
  },
  deleteBtn: {
    borderColor: "rgba(255, 107, 107, 0.25)",
  },
  deleteBtnText: {
    fontSize: font.xs,
    fontWeight: "600",
    color: Color.error,
  },
  empty: {
    alignItems: "center",
    paddingVertical: 24,
  },
  emptyText: {
    fontSize: font.mini,
    color: Color.textMuted,
    textAlign: "center",
  },
  mobileDivider: {
    height: 1,
    backgroundColor: "rgba(129, 236, 255, 0.1)",
    marginVertical: 20,
  },
  inputRow: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
  },
  browseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.2)",
    backgroundColor: "#0a1622",
  },
  browseBtnText: {
    fontSize: font.xs,
    fontWeight: "700",
    color: Color.accent,
    fontFamily: FontFamily.mono,
  },
  statusMessage: {
    color: Color.success,
    fontSize: font.mini,
    textAlign: "center",
    marginTop: 10,
    fontFamily: FontFamily.mono,
  },
  errorText: {
    color: Color.error,
    fontSize: font.mini,
    textAlign: "center",
    marginTop: 10,
    fontFamily: FontFamily.mono,
  },
});
