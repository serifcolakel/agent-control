import { useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';
import { Eye, EyeOff, RefreshCcw, Send, Shield, SquareTerminal } from 'lucide-react';
import { useRuntimeInspector, useSecrets, useSettings } from '@/api/settings.queries';
import { useUpdateSecrets, useUpdateSettings } from '@/api/settings.mutations';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { RuntimeInspectorView } from '@/features/runtime-inspector/RuntimeInspectorView';
import { apiRequest } from '@/api/client';
import { z } from 'zod';

type ConfigurationDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenInspector: () => void;
};

type KvRow = {
  key: string;
  value: string;
};

function toRows(items: Record<string, string>): KvRow[] {
  return Object.entries(items).map(([key, value]) => ({ key, value }));
}

function rowsToObject(rows: KvRow[]) {
  return rows.reduce<Record<string, string>>((acc, row) => {
    const key = row.key.trim();
    if (!key) return acc;
    acc[key] = row.value;
    return acc;
  }, {});
}

export function ConfigurationDialog({ open, onOpenChange, onOpenInspector }: ConfigurationDialogProps) {
  const settingsQuery = useSettings();
  const [revealSecrets, setRevealSecrets] = useState(false);
  const secretsQuery = useSecrets(revealSecrets);
  const runtimeInspector = useRuntimeInspector();
  const updateSettings = useUpdateSettings();
  const updateSecrets = useUpdateSecrets();
  const [settingsRows, setSettingsRows] = useState<KvRow[]>([]);
  const [secretsRows, setSecretsRows] = useState<KvRow[]>([]);
  const [notificationStatus, setNotificationStatus] = useState<string>('');

  useEffect(() => {
    if (settingsQuery.data?.items) {
      setSettingsRows(toRows(settingsQuery.data.items));
    }
  }, [settingsQuery.data?.items]);

  useEffect(() => {
    if (secretsQuery.data?.items) {
      setSecretsRows(toRows(secretsQuery.data.items));
    }
  }, [secretsQuery.data?.items]);

  const settingsMap = useMemo(() => rowsToObject(settingsRows), [settingsRows]);
  const secretsMap = useMemo(() => rowsToObject(secretsRows), [secretsRows]);

  const saveSettings = async () => {
    await updateSettings.mutateAsync(settingsMap);
  };

  const saveSecrets = async () => {
    if (!revealSecrets) return;
    await updateSecrets.mutateAsync(secretsMap);
  };

  const testNotification = async () => {
    setNotificationStatus('sending...');
    const response = await apiRequest(
      '/api/test/notification',
      z.object({ ok: z.boolean().optional(), error: z.string().optional() }),
      {
      method: 'POST',
      body: {},
      timeoutMs: 10_000,
      },
    ).catch((error) => ({ error: String(error) }));
    setNotificationStatus('error' in response ? `Notification error: ${response.error ?? 'unknown'}` : 'Notification sent');
  };

  const addRow = (setter: Dispatch<SetStateAction<KvRow[]>>) => setter((rows) => [...rows, { key: '', value: '' }]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-7xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle>Configuration</DialogTitle>
            <DialogDescription>Runtime settings, secrets ve inspector görünümü.</DialogDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setRevealSecrets((value) => !value)}>
              {revealSecrets ? <EyeOff size={12} /> : <Eye size={12} />}
              {revealSecrets ? 'Hide secrets' : 'Reveal secrets'}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={onOpenInspector}>
              <SquareTerminal size={12} /> Inspector
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-[1.2fr_1fr]">
          <section className="space-y-4 rounded-lg border border-border bg-surface-low/80 p-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Runtime Settings</h3>
                <div className="mt-1 text-xs text-on-surface-muted">Settings are stored in SQLite and propagated to agent runtime.</div>
              </div>
              <Badge tone="muted">{settingsRows.length}</Badge>
            </div>

            <div className="space-y-2">
              {settingsRows.map((row, index) => (
                <div key={`setting-${index}`} className="grid grid-cols-[1fr_2fr_auto] gap-2">
                  <Input value={row.key} onChange={(event) => setSettingsRows((rows) => rows.map((item, rowIndex) => (rowIndex === index ? { ...item, key: event.target.value } : item)))} placeholder="KEY" />
                  <Input value={row.value} onChange={(event) => setSettingsRows((rows) => rows.map((item, rowIndex) => (rowIndex === index ? { ...item, value: event.target.value } : item)))} placeholder="VALUE" />
                  <Button type="button" variant="outline" size="icon" onClick={() => setSettingsRows((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}>−</Button>
                </div>
              ))}
              {!settingsRows.length && <div className="text-xs text-on-surface-muted">No settings yet.</div>}
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => addRow(setSettingsRows)}>
                <RefreshCcw size={12} /> Add setting
              </Button>
              <Button type="button" size="sm" onClick={saveSettings} disabled={updateSettings.isPending}>
                <Send size={12} /> Save settings
              </Button>
            </div>

            <div className="space-y-3">
              <div>
                <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Secrets</h3>
                <div className="mt-1 text-xs text-on-surface-muted">Reveal mode is required before editing values.</div>
              </div>
              <div className="space-y-2">
                {secretsRows.map((row, index) => (
                  <div key={`secret-${index}`} className="grid grid-cols-[1fr_2fr_auto] gap-2">
                    <Input value={row.key} onChange={(event) => setSecretsRows((rows) => rows.map((item, rowIndex) => (rowIndex === index ? { ...item, key: event.target.value } : item)))} placeholder="SECRET_KEY" />
                    <Textarea
                      value={row.value}
                      onChange={(event) => setSecretsRows((rows) => rows.map((item, rowIndex) => (rowIndex === index ? { ...item, value: event.target.value } : item)))}
                      placeholder={revealSecrets ? 'SECRET_VALUE' : '********'}
                      className="min-h-10"
                      disabled={!revealSecrets}
                    />
                    <Button type="button" variant="outline" size="icon" onClick={() => setSecretsRows((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}>−</Button>
                  </div>
                ))}
                {!secretsRows.length && <div className="text-xs text-on-surface-muted">No secrets loaded.</div>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => addRow(setSecretsRows)}>
                  <Shield size={12} /> Add secret
                </Button>
                <Button type="button" size="sm" onClick={saveSecrets} disabled={updateSecrets.isPending || !revealSecrets}>
                  <Send size={12} /> Save secrets
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={testNotification}>
                  <SquareTerminal size={12} /> Test notify
                </Button>
              </div>
              {notificationStatus && <div className="rounded border border-border bg-surface-high/70 p-2 text-xs text-on-surface-muted">{notificationStatus}</div>}
            </div>
          </section>

          <section className="space-y-4 rounded-lg border border-border bg-surface-low/80 p-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Embedded Runtime Inspector</h3>
                <div className="mt-1 text-xs text-on-surface-muted">Readonly diagnostics grid.</div>
              </div>
              <Badge tone="muted">{runtimeInspector.data?.items.length ?? 0}</Badge>
            </div>
            <div className="max-h-[72vh] overflow-auto">
              <RuntimeInspectorView data={runtimeInspector.data} isLoading={runtimeInspector.isLoading} compact />
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
