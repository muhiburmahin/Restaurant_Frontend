"use client";
export default function GlobalError({ reset }: {
  error: Error & { digest?: string }; reset: () => void;
}) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#F5EEDD", color: "#14100B", padding: 40, textAlign: "center" }}>
        <h1>Something went wrong on our side.</h1>
        <p>Please try again, or call us at (555) 014-2900.</p>
        <button onClick={reset} style={{ minHeight: 48, padding: "12px 28px", borderRadius: 999, background: "#C9A24B", border: "none", fontWeight: 600, cursor: "pointer" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
