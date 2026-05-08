import { GitBranch, GitCommit, PencilLine } from 'lucide-react';
import { useGitStatus } from '@/api/system.queries';
import { Badge } from '@/components/ui/badge';

export function GitStatus() {
  const gitStatus = useGitStatus();
  const files = gitStatus.data?.changed_files ?? [];

  return (
    <section className="rounded-lg border border-border bg-surface-low/80 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-mono text-[10px] uppercase tracking-[0.24em] text-on-surface-muted">Git Status</h2>
        <Badge tone="muted">{files.length}</Badge>
      </div>

      <div className="rounded-md border border-border bg-surface-high/70 p-3">
        <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.16em] text-on-surface">
          <GitBranch size={13} />
          {gitStatus.data?.branch ?? (gitStatus.isLoading ? 'loading...' : 'detached')}
        </div>
        <div className="mt-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-on-surface-muted">
          <GitCommit size={11} />
          {gitStatus.isError ? 'git status unavailable' : `${files.length} changed files`}
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {files.length === 0 && !gitStatus.isLoading && (
          <div className="text-xs text-on-surface-muted">working tree clean</div>
        )}
        {files.slice(0, 8).map((file) => (
          <div key={file} className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface-high/70 px-3 py-2">
            <span className="min-w-0 truncate font-mono text-[10px] text-on-surface-soft">{file}</span>
            <PencilLine size={11} className="shrink-0 text-primary" />
          </div>
        ))}
      </div>
    </section>
  );
}
