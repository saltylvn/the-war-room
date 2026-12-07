// Recent Linear comments, newest first, as plain text.
import type { ActivityItem } from "@/src/adapters/linear/linear-adapter";
import { Time } from "./ui";

export function Activity({ items }: { items: ActivityItem[] }) {
  if (items.length === 0) return <p className="text-ink-3">No recent comments.</p>;
  return (
    <ol className="space-y-2">
      {items.map((a) => (
        <li key={`${a.issue ?? "none"}-${a.createdAt}`}>
          <p className="font-mono text-xs text-ink-3"><Time iso={a.createdAt} /> · {a.issue ?? "—"} · {a.author}</p>
          <p className="break-words text-ink-2">{a.excerpt}</p>
        </li>
      ))}
    </ol>
  );
}
