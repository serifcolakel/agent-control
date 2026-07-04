import { useUiStore } from "@/stores/uiStore";
import Modal from "@/components/shared/Modal";
import { ModalType } from "@/types";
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

const MODAL_TITLE_KEYS: Record<ModalType, string> = {
  [ModalType.Settings]: "modal.settings",
  [ModalType.Secrets]: "modal.secrets",
  [ModalType.Prompts]: "modal.prompts",
  [ModalType.CreateAgent]: "modal.createAgent",
  [ModalType.EditAgent]: "modal.editAgent",
  [ModalType.RuntimeInspector]: "modal.runtimeInspector",
  [ModalType.GitProjects]: "modal.gitProjects",
  [ModalType.CliTools]: "modal.cliTools",
  [ModalType.Logs]: "modal.logs",
  [ModalType.Hooks]: "modal.hooks",
  [ModalType.PromptEditor]: "modal.promptEditor",
  [ModalType.ControlPlane]: "modal.controlPlane",
  [ModalType.AgentDossier]: "modal.agentDossier",
  [ModalType.ProviderTest]: "modal.providerTest",
  [ModalType.TaskPreview]: "modal.taskPreview",
  [ModalType.TaskDetail]: "modal.taskDetail",
  [ModalType.LeftPanel]: "modal.leftPanel",
  [ModalType.RightPanel]: "modal.rightPanel",
  [ModalType.DirBrowser]: "modal.dirBrowser",
};

const MODALS: Record<ModalType, React.ComponentType<{ data: Record<string, unknown>; onClose: () => void }>> = {
  [ModalType.Settings]: SettingsModal,
  [ModalType.Secrets]: SecretsModal,
  [ModalType.Prompts]: PromptsModal,
  [ModalType.ControlPlane]: ControlPlaneModal,
  [ModalType.CreateAgent]: ControlPlaneModal,
  [ModalType.EditAgent]: ControlPlaneModal,
  [ModalType.RuntimeInspector]: RuntimeInspectorModal,
  [ModalType.GitProjects]: GitProjectsModal,
  [ModalType.CliTools]: CliToolsModal,
  [ModalType.Logs]: LogsModal,
  [ModalType.Hooks]: HooksModal,
  [ModalType.PromptEditor]: PromptEditorModal,
  [ModalType.AgentDossier]: AgentDossier,
  [ModalType.ProviderTest]: ProviderTestModal,
  [ModalType.TaskPreview]: TaskPreviewModal,
  [ModalType.TaskDetail]: TaskDetailModal,
  [ModalType.LeftPanel]: LeftPanelModal as any,
  [ModalType.RightPanel]: RightPanelModal as any,
  [ModalType.DirBrowser]: DirBrowserModal as any,
};

const XLARGE_MODALS = new Set([
  ModalType.ControlPlane,
  ModalType.AgentDossier,
  ModalType.PromptEditor,
]);

const LARGE_MODALS = new Set([
  ModalType.CreateAgent,
  ModalType.EditAgent,
  ModalType.Settings,
  ModalType.GitProjects,
  ModalType.Hooks,
]);

function getModalSize(modal: ModalType): "medium" | "large" | "xlarge" {
  if (XLARGE_MODALS.has(modal)) return "xlarge";
  if (LARGE_MODALS.has(modal)) return "large";
  return "medium";
}

export default function ModalRenderer() {
  const modalStack = useUiStore((s) => s.modalStack);
  const closeModal = useUiStore((s) => s.closeModal);

  if (modalStack.length === 0) return null;

  const bottom = modalStack[0];
  const BottomContent = MODALS[bottom.modal];
  if (!BottomContent) return null;

  const overlays = modalStack.slice(1);

  return (
    <Modal
      visible
      title={t(MODAL_TITLE_KEYS[bottom.modal] || "modal." + bottom.modal)}
      onClose={closeModal}
      showHeader={bottom.modal !== ModalType.AgentDossier}
      size={getModalSize(bottom.modal)}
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
