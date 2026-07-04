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
import { t } from "@/i18n";

const MODAL_TITLE_KEYS: Record<string, string> = {
  "settings": "modal.settings",
  "secrets": "modal.secrets",
  "prompts": "modal.prompts",
  "create-agent": "modal.controlPlane",
  "edit-agent": "modal.controlPlane",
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
};

export default function ModalRenderer() {
  const activeModal = useUiStore((s) => s.activeModal);
  const modalData = useUiStore((s) => s.modalData);
  const closeModal = useUiStore((s) => s.closeModal);

  if (!activeModal) return null;

  const Content = MODALS[activeModal];
  if (!Content) return null;

  const showHeader = activeModal !== "agent-dossier";
  const size =
    activeModal === "agent-dossier"
      ? "large"
      : activeModal === "create-agent" ||
        activeModal === "edit-agent" ||
        activeModal === "settings" ||
        activeModal === "prompt-editor" ||
        activeModal === "control-plane"
      ? "xlarge"
      : "medium";

  return (
    <Modal
      visible
      title={t(MODAL_TITLE_KEYS[activeModal] || "modal.settings")}
      onClose={closeModal}
      showHeader={showHeader}
      size={size}
    >
      <Content data={modalData} onClose={closeModal} />
    </Modal>
  );
}
