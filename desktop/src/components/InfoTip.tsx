import {
  Tooltip,
  TooltipArrow,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

type InfoTipProps = {
  content: string;
};

export function InfoTip({ content }: InfoTipProps) {
  return (
    <TooltipProvider delayDuration={120}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-current/50 text-[10px] leading-none text-primary shadow-[0_0_0_0_hsl(187_100%_75%_/_0.0)] transition hover:shadow-[0_0_14px_2px_hsl(187_100%_75%_/_0.35)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Bilgi"
          >
            <svg viewBox="0 0 16 16" className="h-3 w-3" aria-hidden="true">
              <circle cx="8" cy="8" r="7.25" fill="none" stroke="currentColor" strokeWidth="1.2" />
              <path d="M6.25 6.1c0-1.2.9-2.1 2.2-2.1 1.23 0 2.15.8 2.15 1.92 0 .88-.48 1.38-1.35 1.87-.88.49-1.17.88-1.17 1.77v.3" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.15" />
              <circle cx="8" cy="12.05" r="0.7" fill="currentColor" />
            </svg>
          </button>
        </TooltipTrigger>
        <TooltipContent side="top">
          {content}
          <TooltipArrow />
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
