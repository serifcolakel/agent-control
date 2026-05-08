import type { StateItem } from '@/types/api';

export type AgentStateTheme = {
  badgeClassName: string;
  accentColor: string;
  ringColor: string;
};

function normalizeStatus(status: string) {
  return status.trim().toLowerCase();
}

export function getAgentStateTheme(item: Pick<StateItem, 'status' | 'active'>): AgentStateTheme {
  const status = normalizeStatus(item.status);

  if (!item.active || status === 'offline') {
    return {
      badgeClassName: 'border-border bg-surface-high text-on-surface-muted',
      accentColor: '#64748b',
      ringColor: '#64748b',
    };
  }

  if (status === 'working' || status === 'executing') {
    return {
      badgeClassName: 'border-primary/35 bg-primary/10 text-primary',
      accentColor: '#5eead4',
      ringColor: '#5eead4',
    };
  }

  if (status === 'blocked') {
    return {
      badgeClassName: 'border-destructive/35 bg-destructive/10 text-destructive',
      accentColor: '#fb7185',
      ringColor: '#fb7185',
    };
  }

  if (status === 'ready') {
    return {
      badgeClassName: 'border-success/35 bg-success/10 text-success',
      accentColor: '#34d399',
      ringColor: '#34d399',
    };
  }

  if (status === 'idle' || status === 'standby') {
    return {
      badgeClassName: 'border-warning/35 bg-warning/10 text-warning',
      accentColor: '#fbbf24',
      ringColor: '#fbbf24',
    };
  }

  return {
    badgeClassName: 'border-primary/35 bg-primary/10 text-primary',
    accentColor: '#5eead4',
    ringColor: '#5eead4',
  };
}
