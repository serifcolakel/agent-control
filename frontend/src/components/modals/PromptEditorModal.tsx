import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { DocumentIcon, LightningIcon } from "@/components/icons/Icons";
import { Color, FontFamily } from "@/constants/theme";
import { font } from "@/constants/typography";
import { getAgentPrompt, getAgentPromptPreview, getPrompts, setAgentDocs, setAgentPrompt } from "@/services/api";
import { useAgentStore } from "@/stores/agentStore";

const DEFAULT_IMPROVE_INSTRUCTION =
  "Improve the following system/developer prompt for autonomous coding agents. " +
  "Keep intent unchanged, make it clearer, more testable, and robust for non-interactive execution. " +
  "Return only improved prompt text.";

const DEFAULT_PROMPT_SUGGESTIONS = [
  {
    name: "Dev - Strict Workflow",
    text: "Follow mandatory git workflow and include concrete commands run. If structured output is needed, define it explicitly in the prompt.",
  },
  {
    name: "Dev - Lint Fix",
    text: "Fix only lint errors for the task scope. Avoid formatter noise. Run lint command and report result with exact command and exit code.",
  },
  {
    name: "Dev - Bugfix Minimal",
    text: "Apply minimal fix with smallest safe diff. Keep existing architecture/patterns. Add focused tests only where behavior changed.",
  },
  {
    name: "Dev - Refactor Safe",
    text: "Refactor for duplication reduction without behavior change. Preserve public contracts and add regression checks.",
  },
  {
    name: "Reviewer - Code Review",
    text: "Review by severity first. Report only concrete issues with file references and risk impact. If no issue, say explicitly.",
  },
  {
    name: "QA - Regression Check",
    text: "List test scenarios with preconditions, steps, expected result, and edge cases. Mark untestable areas explicitly.",
  },
  {
    name: "PO - Technical Analysis",
    text: "Produce technical impact analysis in Turkish: Yapılan Değişiklikler, Etkilenen Alanlar, Riskler & Regresyon, Test Senaryoları.",
  },
  {
    name: "Git Blocker Handling",
    text: "If git/permissions block mandatory workflow, return status=blocked with exact stderr and next actionable remediation.",
  },
  {
    name: "Non-interactive CLI",
    text: "Never request interactive confirmations. Operate non-interactive and return structured output deterministically.",
  },
  {
    name: "PR Completion",
    text: "Ensure commit message follows conventional format, push branch, create PR to feature, include PR link in final summary.",
  },
];

interface Props {
  data: Record<string, unknown>;
  onClose: () => void;
}

export default function PromptEditorModal({ data, onClose }: Props) {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 900;
  const agents = useAgentStore((s) => s.agents);
  const initialAgentId = String(data.id || agents[0]?.id || "");

  const [selectedAgent, setSelectedAgent] = useState<string>(initialAgentId);
  const [promptText, setPromptText] = useState("");
  const [promptPath, setPromptPath] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showPreview, setShowPreview] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [promptLibrary, setPromptLibrary] = useState<{ name?: string; path?: string; prompt?: string }[]>([]);
  const [selectedLibIdx, setSelectedLibIdx] = useState<number | null>(null);

  // Suggestions
  const [suggestions, setSuggestions] = useState(DEFAULT_PROMPT_SUGGESTIONS);
  const [selectedSuggIdx, setSelectedSuggIdx] = useState(0);
  const [suggName, setSuggName] = useState(suggestions[0]?.name || "");
  const [suggPreview, setSuggPreview] = useState(suggestions[0]?.text || "");
  const [improveInstruction, setImproveInstruction] = useState(DEFAULT_IMPROVE_INSTRUCTION);
  const [improving, setImproving] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);

  useEffect(() => {
    getPrompts()
      .then((items) => setPromptLibrary(items || []))
      .catch(() => {});
  }, []);

  const fetchAgentPrompt = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    setError(null);
    setSelectedLibIdx(null);
    try {
      const res = await getAgentPrompt(id);
      setPromptText(res.prompt || "");
      setPromptPath(res.path || "");
    } catch {
      setError(`Failed to load prompt for agent: ${id}`);
      setPromptText("");
      setPromptPath("");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (data.text !== undefined) {
      setPromptText(String(data.text));
      setPromptPath(String(data.path || "Unsaved Buffer"));
    } else {
      fetchAgentPrompt(selectedAgent);
    }
  }, [selectedAgent, data.text, fetchAgentPrompt, data.path]);

  const selectSuggestion = (idx: number) => {
    const s = suggestions[idx];
    if (!s) return;
    setSelectedSuggIdx(idx);
    setSuggName(s.name);
    setSuggPreview(s.text);
    setShowDropdown(false);
  };

  const persistSuggestions = async (updated: typeof DEFAULT_PROMPT_SUGGESTIONS) => {
    try {
      const _res = await fetch("/api/settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: { PROMPT_SUGGESTIONS_JSON: JSON.stringify(updated) } }),
      });
    } catch {}
  };

  const handleSaveSuggestionItem = () => {
    const updated = [...suggestions];
    const s = updated[selectedSuggIdx];
    if (s) {
      s.name = suggName;
      s.text = suggPreview;
    }
    setSuggestions(updated);
    persistSuggestions(updated);
  };

  const handleDeleteSuggestionItem = () => {
    if (suggestions.length <= 1) return;
    const updated = suggestions.filter((_, i) => i !== selectedSuggIdx);
    setSuggestions(updated);
    const nextIdx = Math.min(selectedSuggIdx, updated.length - 1);
    selectSuggestion(nextIdx);
    persistSuggestions(updated);
  };

  const handleInsertSuggestion = () => {
    setPromptText((prev) => (prev ? `${prev}\n\n${suggPreview}` : suggPreview));
  };

  const handleReplaceWithSuggestion = () => {
    setPromptText(suggPreview);
  };

  const handleImprove = async () => {
    if (!suggPreview) return;
    setImproving(true);
    try {
      const res = await fetch("/api/llm/improve-prompt", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prompt: suggPreview,
          instruction: improveInstruction,
        }),
      });
      const data = await res.json();
      if (data.ok && data.result) {
        setSuggPreview(data.result);
      }
    } catch {}
    setImproving(false);
  };

  const loadLibraryItem = (idx: number) => {
    const item = promptLibrary[idx];
    if (!item) return;
    setSelectedLibIdx(idx);
    setPromptText(item.prompt || "");
    setPromptPath(item.path || item.name || "");
  };

  const handleApply = async () => {
    if (data.onSave) {
      (data.onSave as (text: string) => void)(promptText);
      if (data.id && data.path === "AGENTS.md") {
        try {
          await setAgentDocs(data.id as string, promptText);
        } catch {}
      }
      onClose();
      return;
    }
    if (!selectedAgent) return;
    setSaving(true);
    setError(null);
    try {
      await setAgentPrompt(selectedAgent, promptText);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save prompt");
    } finally {
      setSaving(false);
    }
  };

  const togglePreview = useCallback(async () => {
    if (showPreview) {
      setShowPreview(false);
      return;
    }
    setShowPreview(true);
    if (!previewHtml) {
      setPreviewLoading(true);
      try {
        const preview = await getAgentPromptPreview(selectedAgent);
        setPreviewHtml(
          (preview as { rendered?: string; preview?: string })?.rendered ||
            (preview as { rendered?: string; preview?: string })?.preview ||
            "No preview available",
        );
      } catch {
        setPreviewHtml("Preview unavailable");
      } finally {
        setPreviewLoading(false);
      }
    }
  }, [showPreview, previewHtml, selectedAgent]);

  if (agents.length === 0 && !data.onSave) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>No agents registered to edit prompts.</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrapper}>
      {isDesktop ? (
        /* Desktop: 3-column row layout */
        <View style={styles.gridRow}>
          {!data.onSave && (
            <View style={styles.colLeft}>
              <ScrollView contentContainerStyle={{ gap: 8 }} showsVerticalScrollIndicator={false} nestedScrollEnabled>
                <Text style={styles.ctrlLabel}>EXISTING PROMPT FILES</Text>
                <Text style={styles.ctrlMini}>Select a prompt to load into the editor.</Text>
                <AgentLibraryList
                  agents={agents}
                  selectedAgent={selectedAgent}
                  selectedLibIdx={selectedLibIdx}
                  promptLibrary={promptLibrary}
                  onSelectAgent={setSelectedAgent}
                  onSelectLibrary={loadLibraryItem}
                />
              </ScrollView>
            </View>
          )}

          <EditorColumn
            loading={loading}
            promptPath={promptPath}
            promptText={promptText}
            setPromptText={setPromptText}
            showPreview={showPreview}
            togglePreview={togglePreview}
            previewHtml={previewHtml}
            previewLoading={previewLoading}
            error={error}
            isMobile={!isDesktop}
          />

          <View style={{ width: 300 }}>
            <SuggestionsColumn
              suggestions={suggestions}
              selectedSuggIdx={selectedSuggIdx}
              suggName={suggName}
              setSuggName={setSuggName}
              suggPreview={suggPreview}
              setSuggPreview={setSuggPreview}
              improveInstruction={improveInstruction}
              setImproveInstruction={setImproveInstruction}
              improving={improving}
              showDropdown={showDropdown}
              isMobile={!isDesktop}
              setShowDropdown={setShowDropdown}
              onSelectSuggestion={selectSuggestion}
              onInsert={handleInsertSuggestion}
              onReplace={handleReplaceWithSuggestion}
              onImprove={handleImprove}
              onSaveItem={handleSaveSuggestionItem}
              onDeleteItem={handleDeleteSuggestionItem}
            />
          </View>
        </View>
      ) : (
        /* Mobile: stacked column layout */
        <ScrollView
          style={{ flex: 1 }}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 8 }}
        >
          {!data.onSave && (
            <View style={styles.mobileSection}>
              <Text style={styles.ctrlLabel}>EXISTING PROMPT FILES</Text>
              <Text style={styles.ctrlMini}>Select a prompt to load into the editor.</Text>
              <AgentLibraryList
                agents={agents}
                selectedAgent={selectedAgent}
                selectedLibIdx={selectedLibIdx}
                promptLibrary={promptLibrary}
                onSelectAgent={setSelectedAgent}
                onSelectLibrary={loadLibraryItem}
              />
            </View>
          )}

          <View style={styles.mobileSection}>
            <EditorColumn
              loading={loading}
              promptPath={promptPath}
              promptText={promptText}
              setPromptText={setPromptText}
              showPreview={showPreview}
              togglePreview={togglePreview}
              previewHtml={previewHtml}
              previewLoading={previewLoading}
              error={error}
              isMobile
            />
          </View>

          <View style={styles.mobileSection}>
            <SuggestionsColumn
              suggestions={suggestions}
              selectedSuggIdx={selectedSuggIdx}
              suggName={suggName}
              setSuggName={setSuggName}
              suggPreview={suggPreview}
              setSuggPreview={setSuggPreview}
              improveInstruction={improveInstruction}
              setImproveInstruction={setImproveInstruction}
              improving={improving}
              showDropdown={showDropdown}
              setShowDropdown={setShowDropdown}
              onSelectSuggestion={selectSuggestion}
              onInsert={handleInsertSuggestion}
              onReplace={handleReplaceWithSuggestion}
              onImprove={handleImprove}
              onSaveItem={handleSaveSuggestionItem}
              onDeleteItem={handleDeleteSuggestionItem}
              isMobile
            />
          </View>
        </ScrollView>
      )}

      {/* Footer */}
      <View style={styles.footer}>
        <Pressable style={styles.closeBtn} onPress={onClose} disabled={saving} testID="prompt-editor-close-button">
          <Text style={styles.closeBtnText}>CLOSE</Text>
        </Pressable>
        <Pressable
          style={[styles.applyBtn, saving && { opacity: 0.8 }, saved && styles.applyBtnSaved]}
          onPress={handleApply}
          disabled={saving || (!selectedAgent && !data.onSave)}
          testID="prompt-editor-apply-button"
        >
          {saving ? (
            <ActivityIndicator size="small" color={Color.bg} />
          ) : (
            <Text style={styles.applyBtnText}>{saved ? "APPLIED" : "APPLY"}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

// ─── Sub-components ──────────────────────────────────────────

function AgentLibraryList({
  agents,
  selectedAgent,
  selectedLibIdx,
  promptLibrary,
  onSelectAgent,
  onSelectLibrary,
}: {
  agents: { id: string; role?: string }[];
  selectedAgent: string | null;
  selectedLibIdx: number | null;
  promptLibrary: { name?: string; path?: string }[];
  onSelectAgent: (id: string) => void;
  onSelectLibrary: (idx: number) => void;
}) {
  return (
    <View style={{ flexShrink: 1 }}>
      <Text style={[styles.ctrlLabel, { marginTop: 8, fontSize: 8 }]}>AGENT PROMPTS</Text>
      {agents.map((agent) => {
        const isSel = selectedAgent === agent.id && selectedLibIdx === null;
        return (
          <Pressable
            key={agent.id}
            style={[styles.listItem, styles.listItemAgent, isSel && styles.listItemActive]}
            onPress={() => onSelectAgent(agent.id)}
            testID={`prompt-editor-agent-list-item-${agent.id}`}
          >
            <View style={styles.listItemRow}>
              <LightningIcon size={10} color={isSel ? Color.accent : Color.textSecondary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.listItemName, isSel && styles.textActive]}>{agent.id}</Text>
                <Text style={[styles.listItemSub, isSel && styles.textActive]}>{agent.role || "No Role"}</Text>
              </View>
            </View>
          </Pressable>
        );
      })}
      {promptLibrary.length > 0 && (
        <>
          <Text style={[styles.ctrlLabel, { marginTop: 12, fontSize: 8 }]}>SYSTEM PROMPTS</Text>
          {promptLibrary.map((item, idx: number) => {
            const isSel = selectedLibIdx === idx;
            return (
              <Pressable
                key={item.path || idx}
                style={[styles.listItem, styles.listItemFile, isSel && styles.listItemActive]}
                onPress={() => onSelectLibrary(idx)}
                testID={`prompt-editor-system-prompt-list-item-${item.name || idx}`}
              >
                <View style={styles.listItemRow}>
                  <DocumentIcon size={10} color={isSel ? Color.accent : Color.textMuted} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.listItemName, isSel && styles.textActive]}>{item.name || "?"}</Text>
                    <Text style={[styles.listItemSub, isSel && styles.textActive]}>{item.path || ""}</Text>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </>
      )}
    </View>
  );
}

function EditorColumn({
  loading,
  promptPath,
  promptText,
  setPromptText,
  showPreview,
  togglePreview,
  previewHtml,
  previewLoading,
  error,
  isMobile,
}: {
  loading: boolean;
  promptPath: string;
  promptText: string;
  setPromptText: (text: string) => void;
  showPreview: boolean;
  togglePreview: () => void;
  previewHtml: string | null;
  previewLoading: boolean;
  error: string | null;
  isMobile: boolean;
}) {
  return (
    <View style={isMobile ? styles.colMidMobile : styles.colMid}>
      <View style={styles.editorHead}>
        <View style={styles.editorLabelRow}>
          <Text style={styles.ctrlLabel}>EDITOR</Text>
          <View style={styles.infoTipWrap}>
            <Text style={styles.infoTipIcon}>?</Text>
          </View>
        </View>
        <Pressable style={styles.ghostBtn} onPress={togglePreview}>
          <Text style={styles.ghostBtnText}>⬡ {showPreview ? "HIDE PREVIEW" : "VAR PREVIEW"}</Text>
        </Pressable>
      </View>
      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="small" color={Color.accent} />
          <Text style={styles.loadingText}>Loading prompt...</Text>
        </View>
      ) : (
        <>
          {promptPath ? <Text style={styles.ctrlMini}>{promptPath}</Text> : null}
          <TextInput
            style={styles.editor}
            value={promptText}
            onChangeText={setPromptText}
            multiline
            textAlignVertical="top"
            placeholder="Enter prompt here..."
            placeholderTextColor="#3A4A5A"
          />
          {showPreview && (
            <View style={styles.previewPanel}>
              <View style={styles.previewHead}>
                <Text style={styles.sectionHeading}>VARIABLE RESOLUTION</Text>
                <Pressable style={styles.ghostBtn}>
                  <Text style={styles.ghostBtnText}>↻</Text>
                </Pressable>
              </View>
              {previewLoading ? (
                <View style={styles.previewLoadingBox}>
                  <ActivityIndicator size="small" color={Color.accent} />
                </View>
              ) : (
                <View style={styles.varTable}>
                  {(previewHtml as string)
                    ?.split("\n")
                    .slice(0, 20)
                    .map((line: string, i: number) => (
                      <Text key={`${i}-${line}`} style={styles.varLine}>
                        {line}
                      </Text>
                    )) || <Text style={styles.noVarText}>No {"{{variables}}"} detected.</Text>}
                </View>
              )}
              <Text style={[styles.sectionHeading, { marginTop: 8 }]}>RENDERED PREVIEW</Text>
              <View style={styles.renderedPreview}>
                <Text style={styles.varLine}>{previewHtml || "(no variables)"}</Text>
              </View>
            </View>
          )}
        </>
      )}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

function SuggestionsColumn({
  suggestions,
  selectedSuggIdx,
  suggName,
  setSuggName,
  suggPreview,
  setSuggPreview,
  improveInstruction,
  setImproveInstruction,
  improving,
  showDropdown,
  setShowDropdown,
  onSelectSuggestion,
  onInsert,
  onReplace,
  onImprove,
  onSaveItem,
  onDeleteItem,
  isMobile,
}: {
  suggestions: { name: string; text: string }[];
  selectedSuggIdx: number;
  suggName: string;
  setSuggName: (name: string) => void;
  suggPreview: string;
  setSuggPreview: (preview: string) => void;
  improveInstruction: string;
  setImproveInstruction: (instruction: string) => void;
  improving: boolean;
  showDropdown: boolean;
  setShowDropdown: (show: boolean) => void;
  onSelectSuggestion: (idx: number) => void;
  onInsert: () => void;
  onReplace: () => void;
  onImprove: () => void;
  onSaveItem: () => void;
  onDeleteItem: () => void;
  isMobile: boolean;
}) {
  return (
    <View style={isMobile ? styles.colRightMobile : styles.colRight}>
      {isMobile ? (
        <>
          <Text style={styles.ctrlLabel}>SUGGESTIONS POOL</Text>
          <Text style={styles.ctrlMini}>Select a suggestion, edit text, save or improve with AI.</Text>
          <View style={styles.selectWrap}>
            <Pressable style={styles.selectBox} onPress={() => setShowDropdown(!showDropdown)}>
              <Text style={styles.selectText} numberOfLines={1}>
                {suggestions[selectedSuggIdx]?.name || "Select..."}
              </Text>
              <Text style={styles.selectArrow}>{showDropdown ? "▴" : "▾"}</Text>
            </Pressable>
          </View>
          {showDropdown && (
            <View style={styles.dropdown}>
              {suggestions.map((s, i: number) => (
                <Pressable
                  key={`${s.name}-${i}`}
                  style={[styles.dropdownItem, i === selectedSuggIdx && styles.dropdownItemActive]}
                  onPress={() => onSelectSuggestion(i)}
                >
                  <Text style={[styles.dropdownItemText, i === selectedSuggIdx && styles.dropdownItemTextActive]}>
                    {s.name}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          <View style={styles.suggActions}>
            <Pressable style={styles.suggBtn}>
              <Text style={styles.suggBtnLabel}>+ NEW</Text>
            </Pressable>
            <Pressable style={styles.suggBtn} onPress={onSaveItem}>
              <Text style={styles.suggBtnLabel}>✓ SAVE ITEM</Text>
            </Pressable>
            <Pressable style={styles.suggBtn} onPress={onDeleteItem}>
              <Text style={[styles.suggBtnLabel, { color: Color.error }]}>🗑 DELETE</Text>
            </Pressable>
          </View>
          <Text style={styles.fieldLabel}>SUGGESTION NAME</Text>
          <TextInput
            style={styles.fieldInput}
            value={suggName}
            onChangeText={setSuggName}
            placeholder="Suggestion name"
            placeholderTextColor="#3A4A5A"
          />
          <View style={styles.actionRow}>
            <Pressable style={styles.ghostCompactBtn} onPress={onInsert}>
              <Text style={styles.ghostCompactBtnText}>+ INSERT</Text>
            </Pressable>
            <Pressable style={styles.ghostCompactBtn} onPress={onReplace}>
              <Text style={styles.ghostCompactBtnText}>≡ REPLACE</Text>
            </Pressable>
            <Pressable style={styles.primaryCompactBtn} onPress={onImprove} disabled={improving}>
              <Text style={styles.primaryCompactBtnText}>{improving ? "..." : "★ IMPROVE (AI)"}</Text>
            </Pressable>
          </View>
          <Text style={styles.fieldLabel}>SUGGESTION PREVIEW</Text>
          <Text style={styles.fieldHint}>Edit the suggestion text directly above.</Text>
          <TextInput
            style={[
              styles.fieldInput,
              { minHeight: 100, textAlignVertical: "top", fontSize: font.mini, lineHeight: 16 },
            ]}
            value={suggPreview}
            onChangeText={setSuggPreview}
            multiline
            placeholder="Suggestion preview..."
            placeholderTextColor="#3A4A5A"
            textAlignVertical="top"
          />
          <Text style={styles.fieldLabel}>IMPROVE INSTRUCTION</Text>
          <TextInput
            style={[styles.fieldInput, { minHeight: 50, textAlignVertical: "top" }]}
            value={improveInstruction}
            onChangeText={setImproveInstruction}
            multiline
            placeholder="AI improvement instruction..."
            placeholderTextColor="#3A4A5A"
            textAlignVertical="top"
          />
          <Text style={styles.fieldHelp}>Sent as system instruction to AI improvement call.</Text>
        </>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: 8 }}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          <Text style={styles.ctrlLabel}>SUGGESTIONS POOL</Text>
          <Text style={styles.ctrlMini}>Select a suggestion, edit text, save or improve with AI.</Text>

          <View style={styles.selectWrap}>
            <Pressable style={styles.selectBox} onPress={() => setShowDropdown(!showDropdown)}>
              <Text style={styles.selectText} numberOfLines={1}>
                {suggestions[selectedSuggIdx]?.name || "Select..."}
              </Text>
              <Text style={styles.selectArrow}>{showDropdown ? "▴" : "▾"}</Text>
            </Pressable>
          </View>
          {showDropdown && (
            <View style={styles.dropdown}>
              <ScrollView style={{ maxHeight: 140 }} nestedScrollEnabled>
                {suggestions.map((s, i: number) => (
                  <Pressable
                    key={`${s.name}-${i}`}
                    style={[styles.dropdownItem, i === selectedSuggIdx && styles.dropdownItemActive]}
                    onPress={() => onSelectSuggestion(i)}
                  >
                    <Text style={[styles.dropdownItemText, i === selectedSuggIdx && styles.dropdownItemTextActive]}>
                      {s.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          )}

          <View style={styles.suggActions}>
            <Pressable style={styles.suggBtn}>
              <Text style={styles.suggBtnLabel}>+ NEW</Text>
            </Pressable>
            <Pressable style={styles.suggBtn} onPress={onSaveItem}>
              <Text style={styles.suggBtnLabel}>✓ SAVE ITEM</Text>
            </Pressable>
            <Pressable style={styles.suggBtn} onPress={onDeleteItem}>
              <Text style={[styles.suggBtnLabel, { color: Color.error }]}>🗑 DELETE</Text>
            </Pressable>
          </View>

          <Text style={styles.fieldLabel}>SUGGESTION NAME</Text>
          <TextInput
            style={styles.fieldInput}
            value={suggName}
            onChangeText={setSuggName}
            placeholder="Suggestion name"
            placeholderTextColor="#3A4A5A"
          />

          <View style={styles.actionRow}>
            <Pressable style={styles.ghostCompactBtn} onPress={onInsert}>
              <Text style={styles.ghostCompactBtnText}>+ INSERT</Text>
            </Pressable>
            <Pressable style={styles.ghostCompactBtn} onPress={onReplace}>
              <Text style={styles.ghostCompactBtnText}>≡ REPLACE</Text>
            </Pressable>
            <Pressable style={styles.primaryCompactBtn} onPress={onImprove} disabled={improving}>
              <Text style={styles.primaryCompactBtnText}>{improving ? "..." : "★ IMPROVE (AI)"}</Text>
            </Pressable>
          </View>

          <Text style={styles.fieldLabel}>SUGGESTION PREVIEW</Text>
          <Text style={styles.fieldHint}>Edit the suggestion text directly above.</Text>
          <TextInput
            style={[
              styles.fieldInput,
              { minHeight: 120, textAlignVertical: "top", fontSize: font.mini, lineHeight: 16 },
            ]}
            value={suggPreview}
            onChangeText={setSuggPreview}
            multiline
            placeholder="Suggestion preview..."
            placeholderTextColor="#3A4A5A"
            textAlignVertical="top"
          />

          <Text style={styles.fieldLabel}>IMPROVE INSTRUCTION</Text>
          <TextInput
            style={[styles.fieldInput, { minHeight: 50, textAlignVertical: "top" }]}
            value={improveInstruction}
            onChangeText={setImproveInstruction}
            multiline
            placeholder="AI improvement instruction..."
            placeholderTextColor="#3A4A5A"
            textAlignVertical="top"
          />
          <Text style={styles.fieldHelp}>Sent as system instruction to AI improvement call.</Text>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1, flexDirection: "column" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 40 },
  gridRow: { flex: 1, minHeight: 0, flexDirection: "row" },
  mobileSection: { padding: 6 },
  colLeft: { width: 300, borderRightWidth: 1, borderRightColor: "rgba(255,255,255,0.06)", padding: 10, gap: 8 },
  colMid: { flex: 1, padding: 10, gap: 10, paddingBottom: 0 },
  colMidMobile: { width: "100%", padding: 10, gap: 8, paddingBottom: 0 },
  colRight: {
    width: "100%",
    maxWidth: 300,
    padding: 10,
    gap: 8,
    borderLeftWidth: 1,
    borderLeftColor: "rgba(255,255,255,0.06)",
  },
  colRightMobile: { width: "100%", padding: 10, gap: 8 },
  ctrlLabel: {
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.12,
    marginBottom: 4,
  },
  ctrlMini: {
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    marginBottom: 6,
    lineHeight: 16,
  },
  list: { flex: 1 },
  listItem: { padding: 10, borderWidth: 1, borderColor: "rgba(129,236,255,0.14)", marginBottom: 5 },
  listItemAgent: { borderColor: "rgba(129,236,255,0.10)" },
  listItemFile: { borderColor: "rgba(129,236,255,0.06)" },
  listItemActive: { backgroundColor: "rgba(129,236,255,0.14)", borderColor: "rgba(129,236,255,0.45)" },
  listItemRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  listItemName: { fontSize: font.base, fontWeight: "700", fontFamily: FontFamily.mono, color: Color.text },
  listItemSub: { fontSize: font.mini, fontFamily: FontFamily.mono, color: Color.textMuted, marginTop: 2 },
  textActive: { color: Color.accent },
  editorHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  editorLabelRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  infoTipWrap: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: "rgba(129,236,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  infoTipIcon: { fontSize: font.xs, fontWeight: "700", color: Color.accent },
  ghostBtn: { paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: "rgba(129,236,255,0.15)" },
  ghostBtnText: { fontSize: font.xs, fontWeight: "700", color: Color.accent, letterSpacing: 0.8 },
  loadingBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 6, fontSize: font.base, color: Color.textMuted, fontFamily: FontFamily.mono },
  editor: {
    flex: 1,
    minHeight: 280,
    backgroundColor: "#07131F",
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.22)",
    color: Color.text,
    padding: 12,
    fontSize: font.base,
    fontFamily: FontFamily.mono,
    lineHeight: 20,
    textAlignVertical: "top",
  },
  previewPanel: { marginTop: 8 },
  previewHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  sectionHeading: {
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    color: Color.accent,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.08,
    margin: 0,
  },
  previewLoadingBox: { padding: 16, alignItems: "center" },
  varTable: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    borderRadius: 4,
    padding: 8,
    backgroundColor: "rgba(0,0,0,0.2)",
    maxHeight: 120,
    overflow: "hidden",
  },
  varLine: { fontSize: font.mini, fontFamily: FontFamily.mono, color: Color.textMuted, lineHeight: 16 },
  noVarText: { fontSize: font.mini, fontFamily: FontFamily.mono, color: Color.textMuted },
  renderedPreview: {
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.04)",
    borderRadius: 4,
    padding: 10,
    backgroundColor: "rgba(0,0,0,0.3)",
    maxHeight: 140,
    overflow: "hidden",
  },
  errorText: { color: Color.error, fontSize: font.sm, textAlign: "center", marginTop: 8, fontFamily: FontFamily.mono },
  // Right column: suggestions
  selectWrap: { marginBottom: 6 },
  selectBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#07131F",
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.22)",
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  selectText: { fontSize: font.sm, fontFamily: FontFamily.mono, color: Color.textMuted, flex: 1 },
  selectArrow: { fontSize: font.mini, color: Color.textMuted },
  dropdown: {
    backgroundColor: "#0C1A28",
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.25)",
    marginBottom: 6,
    overflow: "hidden",
  },
  dropdownItem: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.04)",
  },
  dropdownItemActive: { backgroundColor: "rgba(129,236,255,0.08)" },
  dropdownItemText: { fontSize: font.sm, fontFamily: FontFamily.mono, color: Color.text },
  dropdownItemTextActive: { color: Color.accent },
  suggActions: { flexDirection: "row", gap: 6, marginBottom: 10 },
  suggBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.15)",
  },
  suggBtnLabel: { fontSize: font.xs, fontWeight: "700", color: Color.accent, letterSpacing: 0.8 },
  fieldLabel: {
    fontSize: font.mini,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    marginBottom: 4,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  fieldInput: {
    backgroundColor: "#07131F",
    borderWidth: 1,
    borderColor: "rgba(129,236,255,0.22)",
    color: Color.text,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: font.sm,
    fontFamily: FontFamily.mono,
  },
  fieldHelp: {
    fontSize: font.xs,
    fontFamily: FontFamily.mono,
    color: Color.textMuted,
    marginTop: 3,
    lineHeight: 14,
    marginBottom: 8,
  },
  fieldHint: { fontSize: font.xs, fontFamily: FontFamily.mono, color: "#4A5568", marginBottom: 4, lineHeight: 13 },
  actionRow: { flexDirection: "row", gap: 6, marginVertical: 10 },
  ghostCompactBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  ghostCompactBtnText: { fontSize: font.xs, fontWeight: "700", color: Color.textTertiary, letterSpacing: 0.8 },
  primaryCompactBtn: {
    flex: 1.2,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: Color.accent,
    backgroundColor: Color.accent,
  },
  primaryCompactBtnText: { fontSize: font.xs, fontWeight: "700", color: Color.bg, letterSpacing: 0.8 },
  suggPreviewArea: { minHeight: 200, textAlignVertical: "top", fontSize: font.sm, lineHeight: 18 },
  // Footer
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(129,236,255,0.12)",
    backgroundColor: "rgba(8,15,24,0.98)",
  },
  closeBtn: { paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  closeBtnText: { fontSize: font.mini, fontWeight: "700", color: Color.textTertiary, letterSpacing: 0.8 },
  applyBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: Color.accent,
    backgroundColor: Color.accent,
  },
  applyBtnSaved: { backgroundColor: Color.success, borderColor: Color.success },
  applyBtnText: { fontSize: font.mini, fontWeight: "700", color: Color.bg, letterSpacing: 0.8 },
});
