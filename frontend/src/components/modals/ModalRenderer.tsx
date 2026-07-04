import { useUiStore } from "@/stores/uiStore";
import Modal from "@/components/shared/Modal";
import SettingsModal from "./SettingsModal";
import SecretsModal from "./SecretsModal";
import PromptsModal from "./PromptsModal";
import RuntimeInspectorModal from "./RuntimeInspectorModal";
import GitProjectsModal from "./GitProjectsModal";
import CliToolsModal from "./CliToolsModal";
import LogsModal from "./LogsModal";
import HooksModal from "./HooksModal";
import PromptEditorModal from "./PromptEditorModal";
import AgentDossier from "@/components/panels/AgentDossier";
import ControlPlaneModal from "./ControlPlaneModal";
import ProviderTestModal from "./ProviderTestModal";
import TaskPreviewModal from "./TaskPreviewModal";
import TaskDetailModal from "./TaskDetailModal";
import LeftPanelModal from "./LeftPanelModal";
import RightPanelModal from "./RightPanelModal";
import DirBrowserModal from "./DirBrowserModal";
import { t } from "@/i18n";

const MODAL_TITLE_KEYS: Record<string, string> = {
  "settings": "modal.settings",
  "secrets": "modal.secrets",
  "prompts": "modal.prompts",
  "create-agent": "modal.createAgent",
  "edit-agent": "modal.editAgent",
  "runtime-inspector": "modal.runtimeInspector",
  "git-projects": "modal.gitProjects",
  "cli-tools": "modal.cliTools",
  "logs": "modal.logs",
  "hooks": "modal.hooks",
  "prompt-editor": "modal.promptEditor",
  "control-plane": "modal.controlPlane",
  "agent-dossier": "modal.agentDossier",
  "provider-test": "modal.providerTest",
  "task-preview": "modal.taskPreview",
  "task-detail": "modal.taskDetail",
  "left-panel": "modal.leftPanel",
  "right-panel": "modal.rightPanel",
  "dir-browser": "modal.dirBrowser",
};

const MODALS: Record<string, React.ComponentType<{ data: Record<string, unknown>; onClose: () => void }>> = {
  "settings": SettingsModal,
  "secrets": SecretsModal,
  "prompts": PromptsModal,
  "control-plane": ControlPlaneModal,
  "create-agent": ControlPlaneModal,
  "edit-agent": ControlPlaneModal,
  "runtime-inspector": RuntimeInspectorModal,
  "git-projects": GitProjectsModal,
  "cli-tools": CliToolsModal,
  "logs": LogsModal,
  "hooks": HooksModal,
  "prompt-editor": PromptEditorModal,
  "agent-dossier": AgentDossier,
  "provider-test": ProviderTestModal,
  "task-preview": TaskPreviewModal,
  "task-detail": TaskDetailModal,
  "left-panel": LeftPanelModal as any,
  "right-panel": RightPanelModal as any,
  "dir-browser": DirBrowserModal as any,
};

export default function ModalRenderer() {
  const modalStack = useUiStore((s) => s.modalStack);
  const closeModal = useUiStore((s) => s.closeModal);

  if (modalStack.length === 0) return null;

  // Bottom modal: rendered as a full Modal (with RNModal)
  const bottom = modalStack[0];
  const BottomContent = MODALS[bottom.modal];
  if (!BottomContent) return null;

  const isLarge =
    bottom.modal === "agent-dossier"
      ? "large"
      : bottom.modal === "create-agent" ||
        bottom.modal === "edit-agent" ||
        bottom.modal === "settings" ||
        bottom.modal === "prompt-editor" ||
        bottom.modal === "control-plane" ||
        bottom.modal === "git-projects" ||
        bottom.modal === "hooks"
      ? "large"
      : "medium";

  // Overlay modals rendered as absolute overlays OVER the RNModal overlay
  const overlays = modalStack.slice(1);

  return (
    <Modal
      visible
      title={t(MODAL_TITLE_KEYS[bottom.modal] || "modal." + bottom.modal)}
      onClose={closeModal}
      showHeader={bottom.modal !== "agent-dossier"}
      size={isLarge}
      overlay={
        overlays.length > 0 ? (
          <>
            {overlays.map((entry, i) => {
              const OverlayContent = MODALS[entry.modal];
              if (!OverlayContent) return null;
              return (
                <OverlayContent key={entry.modal + "-" + i} data={entry.data} onClose={closeModal} />
              );
            })}
          </>
        ) : undefined
      }
    >
      <BottomContent data={bottom.data} onClose={closeModal} />
    </Modal>
  );
}
