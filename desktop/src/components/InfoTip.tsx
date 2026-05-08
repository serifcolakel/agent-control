import * as Tooltip from '@radix-ui/react-tooltip';

type InfoTipProps = {
  content: string;
};

export function InfoTip({ content }: InfoTipProps) {
  return (
    <Tooltip.Provider delayDuration={120}>
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-current/40 text-[10px] text-primary shadow-[0_0_0_0_hsl(187_100%_75%_/_0.0)] transition hover:shadow-[0_0_14px_2px_hsl(187_100%_75%_/_0.35)]"
            aria-label="Bilgi"
          >
            ?
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="top"
            sideOffset={8}
            className="z-50 max-w-[320px] rounded border border-border bg-surface-high px-2 py-1 font-mono text-[0.58rem] leading-relaxed text-on-surface"
          >
            {content}
            <Tooltip.Arrow className="fill-surface-high" />
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
