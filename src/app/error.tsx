"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="wrap message">
      <h1>Something went wrong</h1>
      <p>Your saved expenses are safe. Check your connection and try again.</p>
      <button className="primary" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
