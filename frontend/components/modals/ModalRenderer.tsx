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

const TITLES: Record<string, string> = {
  "settings": "Settings",
  "secrets": "Secrets",
  "prompts": "Prompts",
  "create-agent": "Agent Control Plane",
  "edit-agent": "Agent Control Plane",
  "runtime-inspector": "Runtime Inspector",
  "git-projects": "Git Projects",
  "cli-tools": "CLI Tools",
  "logs": "Logs",
  "hooks": "Hooks",
  "prompt-editor": "Prompt Editor",
  "agent-dossier": "Agent Dossier",
};

const MODALS: Record<string, React.ComponentType<{ data: Record<string, unknown>; onClose: () => void }>> = {
  "settings": SettingsModal,
  "secrets": SecretsModal,
  "prompts": PromptsModal,
  "create-agent": ControlPlaneModal,
  "edit-agent": ControlPlaneModal,
  "runtime-inspector": RuntimeInspectorModal,
  "git-projects": GitProjectsModal,
  "cli-tools": CliToolsModal,
  "logs": LogsModal,
  "hooks": HooksModal,
  "prompt-editor": PromptEditorModal,
  "agent-dossier": AgentDossier,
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
      : activeModal === "create-agent" || activeModal === "edit-agent"
      ? "xlarge"
      : "medium";

  return (
    <Modal
      visible
      title={TITLES[activeModal] || activeModal}
      onClose={closeModal}
      showHeader={showHeader}
      size={size}
    >
      <Content data={modalData} onClose={closeModal} />
    </Modal>
  );
}
