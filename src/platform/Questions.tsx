import { useEffect, useState } from "react";
import { api } from "./api";
import { displayDate } from "./types";
type Item = {
  id: string;
  topic: string;
  message: string;
  created_at: string;
  due_at: string;
  resolved_at: string | null;
  name: string;
  email: string;
};
// Questions the site assistant handed on. Josh replies by email, then marks
// the question done. TODO(Josh): an in-app reply is not built.
export function Questions() {
  const [items, setItems] = useState<Item[] | null>(null),
    [error, setError] = useState("");
  const load = () =>
    api<{ items: Item[] }>("/admin/handoffs").then((r) => setItems(r.items));
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, []);
  async function resolve(id: string) {
    setError("");
    try {
      await api(`/admin/handoffs/${id}/resolve`, "POST");
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const open = items?.filter((i) => !i.resolved_at) ?? [];
  return (
    <section className="academy-panel" aria-label="Customer questions">
      <h2>Questions for you ({open.length} open)</h2>
      <p>
        Passed on by the site assistant. Customers were told they would hear
        back within 48 hours. Reply by email, then mark it done.
      </p>
      {error && (
        <p role="alert" className="academy-error">
          {error}
        </p>
      )}
      {items && !items.length && <p>No questions yet.</p>}
      <div className="academy-table-wrap">
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Topic</th>
              <th>Message</th>
              <th>Reply by</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(items ?? []).map((i) => (
              <tr key={i.id}>
                <td>
                  {i.name}
                  <br />
                  <a href={`mailto:${i.email}`}>{i.email}</a>
                </td>
                <td>{i.topic}</td>
                <td>{i.message}</td>
                <td>
                  {i.resolved_at
                    ? `Done ${displayDate(i.resolved_at)}`
                    : displayDate(i.due_at)}
                </td>
                <td>
                  {!i.resolved_at && (
                    <button onClick={() => void resolve(i.id)}>
                      Mark done
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
