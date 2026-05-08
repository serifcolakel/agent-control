import { useEffect, useState } from 'react';
import type { Observable } from 'rxjs';

export function useObservableState<T>(observable$: Observable<T>, initial: T): T {
  const [state, setState] = useState<T>(initial);

  useEffect(() => {
    const sub = observable$.subscribe((value) => setState(value));
    return () => sub.unsubscribe();
  }, [observable$]);

  return state;
}
