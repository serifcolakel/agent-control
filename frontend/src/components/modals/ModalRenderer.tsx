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

  return (
    <>
      {modalStack.map((entry, i) => {
        const isTop = i === modalStack.length - 1;
        const Content = MODALS[entry.modal];
        if (!Content) return null;

        if (entry.modal === ModalType.LeftPanel || entry.modal === ModalType.RightPanel) {
          return <Content key={entry.modal + "-" + i} data={entry.data} onClose={closeModal} />;
        }

        return (
          <Modal
            key={entry.modal + "-" + i}
            visible
            title={t(MODAL_TITLE_KEYS[entry.modal] || "modal." + entry.modal)}
            onClose={closeModal}
            showHeader={entry.modal !== ModalType.AgentDossier}
            size={getModalSize(entry.modal)}
          >
            <Content data={entry.data} onClose={closeModal} />
          </Modal>
        );
      })}
    </>
  );
}
