import { ExternalLink, ShieldAlert } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { open as openExternal } from '@tauri-apps/plugin-shell';
import { useLinearIssue } from '@/api/linear.queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';

type TaskDetailDialogProps = {
  open: boolean;
  issueId: string;
  onOpenChange: (open: boolean) => void;
};

export function TaskDetailDialog({ open, issueId, onOpenChange }: TaskDetailDialogProps) {
  const issue = useLinearIssue(issueId);
  const payload = issue.data;
  const linearUrl = issueId ? `https://linear.app/fonyx/issue/${issueId}` : '';

  const viewOnLinear = async () => {
    if (linearUrl) {
      await openExternal(linearUrl);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <DialogTitle>Task Detail</DialogTitle>
            <DialogDescription>{issueId || 'No task selected'}</DialogDescription>
          </div>
          <div className="flex items-center gap-2">
            {payload?.state?.name && <Badge tone="muted">{payload.state.name}</Badge>}
            {typeof payload?.priority === 'number' && <Badge tone="outline">P{payload.priority}</Badge>}
          </div>
        </div>

        {payload?.error && (
          <div className="mt-4 flex items-center gap-2 rounded border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            <ShieldAlert size={14} />
            {payload.error}
          </div>
        )}

        <div className="mt-4 rounded-lg border border-border bg-surface-low/80 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="font-display text-lg font-semibold text-on-surface">{payload?.title || (issue.isLoading ? 'Loading...' : 'No title')}</div>
              <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">{issueId}</div>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={viewOnLinear} disabled={!linearUrl}>
              <ExternalLink size={12} /> VIEW ON LINEAR
            </Button>
          </div>

          <article className="mt-4 rounded border border-border bg-surface-high/60 p-4 text-sm leading-7 text-on-surface-soft">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: (props) => <a {...props} className="text-primary underline underline-offset-4" />,
                code: (props) => <code {...props} className="rounded bg-surface-low px-1 py-0.5 font-mono text-[11px] text-accent" />,
                h1: (props) => <h1 {...props} className="font-display text-lg text-on-surface" />,
                h2: (props) => <h2 {...props} className="font-display text-base text-on-surface" />,
                h3: (props) => <h3 {...props} className="font-display text-sm text-on-surface" />,
              }}
            >
              {payload?.description || 'No description available.'}
            </ReactMarkdown>
          </article>
        </div>
      </DialogContent>
    </Dialog>
  );
}
