import { useMemo } from 'react';
import { ExternalLink, Loader2, ShieldAlert } from 'lucide-react';
import { marked } from 'marked';
import { open as openExternal } from '@tauri-apps/plugin-shell';
import { useLinearIssue } from '@/api/linear.queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type TaskModalProps = {
  open: boolean;
  issueId: string;
  onOpenChange: (open: boolean) => void;
};

function getIssueErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);

  if (message === 'NoKey') return 'Linear API key is not configured.';
  if (message === 'NotFound') return 'Linear issue was not found.';

  return `Linear API request failed: ${message}`;
}

function renderMarkdown(markdown: string) {
  return { __html: marked.parse(markdown) as string };
}

export function TaskModal({ open, issueId, onOpenChange }: TaskModalProps) {
  const normalizedIssueId = issueId.trim();
  const issue = useLinearIssue(normalizedIssueId, open);
  const payload = issue.data;
  const linearUrl = normalizedIssueId ? `https://linear.app/fonyx/issue/${encodeURIComponent(normalizedIssueId)}` : '';

  const descriptionHtml = useMemo(() => {
    const description = payload?.description?.trim() || '_No description available._';
    return renderMarkdown(description);
  }, [payload?.description]);

  const viewOnLinear = async () => {
    if (!linearUrl) return;
    await openExternal(linearUrl);
  };

  const isLoading = issue.isLoading;
  const isErrored = issue.isError;
  const errorMessage = isErrored ? getIssueErrorMessage(issue.error) : '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="!w-[min(94vw,46rem)] !max-w-none !grid-rows-[auto_minmax(0,1fr)]">
        <DialogHeader className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <DialogTitle className="text-xl">{payload?.title || (isLoading ? 'Loading task...' : 'Task Detail')}</DialogTitle>
            <DialogDescription className="mt-1 flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">Linear API | Agent Control Workspace</span>
              {normalizedIssueId ? <Badge tone="outline">{normalizedIssueId}</Badge> : <Badge tone="muted">No task selected</Badge>}
            </DialogDescription>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {payload?.state?.name && <Badge tone="muted">{payload.state.name}</Badge>}
            {typeof payload?.priority === 'number' && <Badge tone="outline">P{payload.priority}</Badge>}
          </div>
        </DialogHeader>

        <DialogBody className="pt-4">
        <div className="rounded-lg border border-border bg-surface-low/80 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="font-display text-lg font-semibold text-on-surface">{payload?.title || (isLoading ? 'Loading Linear issue...' : 'No task selected')}</div>
              <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-on-surface-muted">
                {normalizedIssueId || 'ISSUE_ID_REQUIRED'}
              </div>
            </div>
            <Button type="button" variant="gold" size="sm" onClick={viewOnLinear} disabled={!linearUrl || isLoading}>
              <ExternalLink size={12} /> VIEW ON LINEAR
            </Button>
          </div>

          {isLoading && (
            <div className="mt-4 flex items-center gap-2 rounded border border-border bg-surface-high/60 p-4 text-sm text-on-surface-muted">
              <Loader2 size={14} className="animate-spin" />
              Loading Linear issue...
            </div>
          )}

          {isErrored && (
            <div className="mt-4 flex items-start gap-2 rounded border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              <ShieldAlert size={14} className="mt-0.5 shrink-0" />
              <div>
                <div className="font-medium">Linear issue could not be loaded</div>
                <div className="mt-1 font-mono text-[11px] uppercase tracking-[0.12em]">{errorMessage}</div>
              </div>
            </div>
          )}

          {!isLoading && !isErrored && (
            <article
              className="task-markdown mt-4 rounded border border-border bg-surface-high/60 p-4 text-sm leading-7 text-on-surface-soft
                [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4
                [&_code]:rounded [&_code]:bg-surface-low [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[11px] [&_code]:text-accent
                [&_h1]:font-display [&_h1]:text-lg [&_h1]:text-on-surface
                [&_h2]:font-display [&_h2]:text-base [&_h2]:text-on-surface
                [&_h3]:font-display [&_h3]:text-sm [&_h3]:text-on-surface
                [&_p]:mt-0 [&_p]:mb-3 [&_p:last-child]:mb-0
                [&_ul]:my-3 [&_ol]:my-3 [&_li]:my-1"
              dangerouslySetInnerHTML={descriptionHtml}
            />
          )}
        </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
