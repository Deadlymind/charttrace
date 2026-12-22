export const metadata = {
  title: { absolute: "Page not found · ChartTrace" },
  robots: { index: false },
};

export default function NotFound() {
  return (
    <section className="wide not-found">
      <h1>Page not found</h1>
      <p className="lead">There is nothing filed under this address. It may have been mistyped, or the page has moved.</p>
      <div className="row">
        <a href="/editor/" className="button main">
          Open the editor
        </a>
        <a href="/">Home</a>
      </div>
    </section>
  );
}
