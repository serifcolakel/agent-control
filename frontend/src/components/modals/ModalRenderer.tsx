import { Platform } from "react-native";
import AgentDossier from "@/components/panels/AgentDossier";
import Modal from "@/components/shared/Modal";
import { t } from "@/i18n";
import { useUiStore } from "@/stores/uiStore";
import { ModalType } from "@/types";
import AnalyticsModal from "./AnalyticsModal";
import CliDocsHelpModal from "./CliDocsHelpModal";
import CliToolsModal from "./CliToolsModal";
import ControlPlaneModal from "./ControlPlaneModal";
import DirBrowserModal from "./DirBrowserModal";
import GitProjectsModal from "./GitProjectsModal";
import GlobalAgentsModal from "./GlobalAgentsModal";
import HooksModal from "./HooksModal";
import LeftPanelModal from "./LeftPanelModal";
import LogsModal from "./LogsModal";
import PipelinesModal from "./PipelinesModal";
import PromptEditorModal from "./PromptEditorModal";
import PromptsModal from "./PromptsModal";
import ProviderTestModal from "./ProviderTestModal";
import RightPanelModal from "./RightPanelModal";
import RuntimeInspectorModal from "./RuntimeInspectorModal";
import SecretsModal from "./SecretsModal";
import SettingsModal from "./SettingsModal";
import TaskDetailModal from "./TaskDetailModal";
import TaskPreviewModal from "./TaskPreviewModal";

const MODAL_TITLE_KEYS: Record<ModalType, string> = {
  [ModalType.CliDocsHelp]: "modal.cliDocsHelp",
  [ModalType.Analytics]: "modal.analytics",
  [ModalType.Pipelines]: "modal.pipelines",
  [ModalType.Settings]: "modal.settings",
  [ModalType.Secrets]: "modal.secrets",
  [ModalType.Prompts]: "modal.prompts",
  [ModalType.CreateAgent]: "modal.createAgent",
  [ModalType.EditAgent]: "modal.editAgent",
  [ModalType.RuntimeInspector]: "modal.runtimeInspector",
  [ModalType.GitProjects]: "modal.gitProjects",
  [ModalType.CliTools]: "modal.cliTools",
  [ModalType.GlobalAgents]: "modal.globalAgents",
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
  [ModalType.GlobalAgents]: GlobalAgentsModal,
  [ModalType.Logs]: LogsModal,
  [ModalType.Hooks]: HooksModal,
  [ModalType.PromptEditor]: PromptEditorModal,
  [ModalType.AgentDossier]: AgentDossier as React.ComponentType<{ data: Record<string, unknown>; onClose: () => void }>,
  [ModalType.ProviderTest]: ProviderTestModal,
  [ModalType.TaskPreview]: TaskPreviewModal,
  [ModalType.TaskDetail]: TaskDetailModal,
  [ModalType.LeftPanel]: LeftPanelModal,
  [ModalType.RightPanel]: RightPanelModal,
  [ModalType.DirBrowser]: DirBrowserModal as unknown as React.ComponentType<{
    data: Record<string, unknown>;
    onClose: () => void;
  }>,
  [ModalType.Analytics]: AnalyticsModal,
  [ModalType.Pipelines]: PipelinesModal,
  [ModalType.CliDocsHelp]: CliDocsHelpModal,
};

const XLARGE_MODALS = new Set([ModalType.ControlPlane, ModalType.AgentDossier, ModalType.PromptEditor]);

const LARGE_MODALS = new Set([
  ModalType.CreateAgent,
  ModalType.EditAgent,
  ModalType.Settings,
  ModalType.GitProjects,
  ModalType.Hooks,
  ModalType.LeftPanel,
  ModalType.RightPanel,
  ModalType.Pipelines,
  ModalType.CliDocsHelp,
  ModalType.CliTools,
  ModalType.GlobalAgents,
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

  if (Platform.OS !== "web") {
    const entry = modalStack[modalStack.length - 1];
    const Content = MODALS[entry.modal];
    if (!Content) return null;

    const size = getModalSize(entry.modal);
    const isLargeOrXLarge = size === "large" || size === "xlarge";
    const isScrollable =
      !isLargeOrXLarge && entry.modal !== ModalType.DirBrowser && entry.modal !== ModalType.RuntimeInspector;

    return (
      <Modal
        visible
        title={t(MODAL_TITLE_KEYS[entry.modal] || `modal.${entry.modal}`)}
        onClose={closeModal}
        showHeader={entry.modal !== ModalType.AgentDossier}
        size={size}
        scrollable={isScrollable}
        testID={`modal-${entry.modal}`}
      >
        <Content data={entry.data || {}} onClose={closeModal} />
      </Modal>
    );
  }

  return (
    <>
      {modalStack.map((entry, i) => {
        const Content = MODALS[entry.modal];
        if (!Content) return null;

        const size = getModalSize(entry.modal);
        const isLargeOrXLarge = size === "large" || size === "xlarge";
        const isScrollable =
          !isLargeOrXLarge && entry.modal !== ModalType.DirBrowser && entry.modal !== ModalType.RuntimeInspector;

        return (
          <Modal
            key={`${entry.modal}-${i}`}
            visible
            title={t(MODAL_TITLE_KEYS[entry.modal] || `modal.${entry.modal}`)}
            onClose={closeModal}
            showHeader={entry.modal !== ModalType.AgentDossier}
            size={size}
            scrollable={isScrollable}
            testID={`modal-${entry.modal}`}
          >
            <Content data={entry.data} onClose={closeModal} />
          </Modal>
        );
      })}
    </>
  );
}
