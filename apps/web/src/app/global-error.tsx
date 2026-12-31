'use client';

import { BRAND } from '@luxora/shared-types';
import './globals.css';

/** Only for a failure in the root layout itself, so it uses nothing that could fail again. */
export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="en-IN">
      <body>
        <main className="grid min-h-dvh place-items-center p-6 text-center">
          <div>
            <h1 className="text-3xl font-semibold">{BRAND.name} did not load</h1>
            <p className="mt-3 text-muted">Something went wrong on our side. Please try again in a moment.</p>
            <button type="button" onClick={reset} className="mt-6 h-11 rounded-full bg-fill px-6 font-semibold text-white">Try again</button>
          </div>
        </main>
      </body>
    </html>
  );
}
