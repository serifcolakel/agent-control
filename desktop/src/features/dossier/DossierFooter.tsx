import type { ReactNode } from 'react';
import { Power, Plug, Play, RefreshCcw, Square, Trash2, Unplug } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type DossierAction = 'run_once' | 'clear_cooldown' | 'clear_agent_runtime' | 'stop' | 'install' | 'uninstall' | 'restart';

type FooterButton = {
  action: DossierAction;
  label: string;
  icon: ReactNode;
  variant: 'outline' | 'secondary' | 'default';
};

type DossierFooterProps = {
  agentId: string;
  taskId: string | null;
  onAction: (action: DossierAction) => void;
  isPending?: boolean;
  pendingAction?: DossierAction | null;
};

const buttons: FooterButton[] = [
  { action: 'run_once', label: 'Run Once', icon: <Play size={12} />, variant: 'secondary' },
  { action: 'clear_cooldown', label: 'Clear Cooldown', icon: <RefreshCcw size={12} />, variant: 'outline' },
  { action: 'clear_agent_runtime', label: 'Clear Runtime', icon: <Trash2 size={12} />, variant: 'outline' },
  { action: 'stop', label: 'Halt Node', icon: <Square size={12} />, variant: 'outline' },
  { action: 'install', label: 'Install', icon: <Plug size={12} />, variant: 'outline' },
  { action: 'uninstall', label: 'Uninstall', icon: <Unplug size={12} />, variant: 'outline' },
  { action: 'restart', label: 'Reboot', icon: <Power size={12} />, variant: 'default' },
];

export function DossierFooter({
  agentId,
  taskId,
  onAction,
  isPending = false,
  pendingAction = null,
}: DossierFooterProps) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {buttons.map((button) => {
        const disabled =
          !agentId.length ||
          isPending ||
          (button.action === 'clear_cooldown' && !taskId);
        const label = button.action === 'clear_cooldown' && !taskId ? 'Clear Cooldown' : button.label;
        const variant = button.action === 'run_once' ? 'secondary' : button.variant;

        return (
          <Button
            key={button.action}
            type="button"
            variant={variant}
            size="sm"
            disabled={disabled}
            onClick={() => onAction(button.action)}
            className="font-mono text-[10px] uppercase tracking-[0.18em]"
          >
            {button.icon}
            {label}
            {pendingAction === button.action && <span className="ml-1 animate-pulse">...</span>}
          </Button>
        );
      })}
    </div>
  );
}
