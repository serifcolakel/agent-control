import { combineLatest, type Observable } from 'rxjs';
import { debounceTime, map } from 'rxjs/operators';
import type { StateItem } from '@/types/api';

type StatusFilter = 'all' | 'working' | 'blocked' | 'offline' | 'ready';

export function createFilteredAgentStates(
  events$: Observable<StateItem[]>,
  filter$: Observable<StatusFilter>,
  search$: Observable<string>,
): Observable<StateItem[]> {
  return combineLatest([events$, filter$, search$.pipe(debounceTime(150))]).pipe(
    map(([items, filter, search]) => {
      const query = search.trim().toLowerCase();
      return items.filter((item) => {
        if (filter !== 'all' && item.status.toLowerCase() !== filter) {
          return false;
        }
        if (!query) return true;
        return [item.id, item.role ?? '', item.task, item.room].join(' ').toLowerCase().includes(query);
      });
    }),
  );
}
