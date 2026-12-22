"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="wide not-found">
      <h1>We couldn’t display this workspace.</h1>
      <p className="lead">Your last saved work is still in this browser. Try again, or reload the page.</p>
      <button type="button" className="button main" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
