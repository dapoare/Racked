/** "Built by Dapper" credit. `footer` renders the full footer bar. */
export default function Credit({ footer = false }: { footer?: boolean }) {
  const tag = (
    <span className="credit">
      Built by <b>Dapper</b>
    </span>
  );
  if (!footer) return tag;
  return (
    <footer className="site-foot">
      <span>© {new Date().getFullYear()} RACKED</span>
      {tag}
    </footer>
  );
}
