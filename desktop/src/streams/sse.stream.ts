import { Observable, defer, timer } from 'rxjs';
import { retry, shareReplay } from 'rxjs/operators';
import { sidecarBaseUrl } from '@/api/client';
import { stateItemSchema, type StateItem } from '@/types/api';

const backoffMs = [500, 1000, 2000, 4000, 8000];

function createSseObservable() {
  return defer(
    () =>
      new Observable<StateItem[]>((subscriber) => {
        let source: EventSource | null = null;
        let closed = false;

        sidecarBaseUrl()
          .then((baseUrl) => {
            if (closed) return;
            source = new EventSource(`${baseUrl}/api/stream`);

            source.onmessage = (event) => {
              try {
                const raw = JSON.parse(event.data) as unknown;
                const parsed = stateItemSchema.array().parse(raw);
                subscriber.next(parsed);
              } catch (err) {
                subscriber.error(err);
              }
            };

            source.onerror = () => {
              subscriber.error(new Error('sse disconnected'));
            };
          })
          .catch((err) => subscriber.error(err));

        return () => {
          closed = true;
          if (source) source.close();
        };
      }),
  );
}

export const agentStates$ = createSseObservable().pipe(
  retry({
    delay: (_error, retryCount) => timer(backoffMs[Math.min(retryCount - 1, backoffMs.length - 1)]),
  }),
  shareReplay({ bufferSize: 1, refCount: true }),
);
