import { report } from "./data";
import { useConfirmation } from "./Confirmation";
import { useState } from "react";
import { money, statements as seed, type VendorTicket } from "./data";
import { Status } from "./TicketPage";
import { ChevronRight } from "lucide-react";

export type Client = {
  profile: { name: string; email: string };
  statements: typeof seed;
  tickets: VendorTicket[];
};

export function Admin({
  page,
  detail,
  initialPeriod,
  client,
  clients,
  add,
  update,
}: {
  page: number;
  detail: boolean;
  initialPeriod: number;
  client: Client;
  clients: Client[];
  add: (client: Client) => void;
  update: (change: Partial<Client>) => void;
}) {
  const { confirm, popup } = useConfirmation();
  const [period, setPeriod] = useState(
    client.statements[initialPeriod] ? initialPeriod : 0,
  );
  const [notice, setNotice] = useState("");
  const { statements, tickets, profile } = client;
  const statement = statements[period];
  const owner = clients.indexOf(client);
  if (page === 4 && !detail) {
    const pending = clients.flatMap((c, i) =>
      c.tickets
        .filter((t) => t.open)
        .map((t) => (
          <a
            className="line ticket-row"
            key={t.id}
            href={"#review/" + t.id + "/" + i}
          >
            <div>
              {t.title}
              <small>
                {c.profile.name} · {t.month} 2026 · #{t.id}
              </small>
            </div>
            <ChevronRight />
          </a>
        )),
    );
    return (
      <div className="directory">
        <section>
          <div className="heading">
            <h2>All clients ({clients.length})</h2>
            <a className="link" href="#add-client">
              Add client
            </a>
          </div>
          {clients.map((c, i) => (
            <a className="line ticket-row" key={i} href={"#admin/" + i}>
              <div>
                {c.profile.name}
                <small>{c.profile.email}</small>
              </div>
              <ChevronRight />
            </a>
          ))}
        </section>
        <section>
          <h2>Pending tickets ({pending.length})</h2>
          {pending.length ? pending : <p>No pending tickets.</p>}
        </section>
      </div>
    );
  }
  if (page === 5)
    return (
      <section>
        <form
          onChange={() => setNotice("")}
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const name = String(data.get("name")).trim();
            const email = String(data.get("email")).trim();
            if (!name) return setNotice("Enter a client name.");
            if (
              clients.some(
                (c) => c.profile.email.toLowerCase() === email.toLowerCase(),
              )
            )
              return setNotice("This email already belongs to a client.");
            add({
              profile: { name, email },
              tickets: [],
              statements: seed.map((s) => ({
                ...s,
                id: s.id + "-" + (clients.length + 1),
                amount: 0,
                status: "Pending",
                items: s.items.map(([label]) => [label, 0]),
              })),
            });
          }}
        >
          <label>
            Full name
            <input required name="name" />
          </label>
          <label>
            Email address
            <input required type="email" name="email" />
          </label>
          <button className="primary">Create client</button>
          <p role="alert">{notice}</p>
        </form>
      </section>
    );
  if (page === 6)
    return (
      <section>
        <label>
          Statement period
          <select
            value={period}
            onChange={(e) => {
              setPeriod(Number(e.target.value));
              setNotice("");
            }}
          >
            {statements.map((s, i) => (
              <option key={s.id} value={i}>
                {s.month} 2026
              </option>
            ))}
          </select>
        </label>
        {popup}
        <form
          key={period}
          onChange={() => setNotice("")}
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const items = statement.items.map(([label]): [string, number] => [
              label,
              Number(data.get(label)),
            ]);
            const amount = report(
              { ...statement, items },
              client.tickets,
            ).amount;

            confirm(
              "Save statement",
              profile.name +
                " · " +
                statement.month +
                " 2026\n" +
                money(amount) +
                " · " +
                data.get("status"),
              () => {
                update({
                  statements: statements.map((s) =>
                    s === statement
                      ? {
                          ...s,
                          items,
                          amount,
                          status: String(data.get("status")),
                        }
                      : s,
                  ),
                });
                setNotice("Statement saved · " + money(amount));
              },
            );
          }}
        >
          {statement.items.map(([label, value]) => (
            <label key={label}>
              {label} ($)
              <input
                required
                type="number"
                min="0"
                step="0.01"
                name={label}
                defaultValue={value}
              />
            </label>
          ))}
          <label>
            Payment status
            <select name="status" defaultValue={statement.status}>
              <option>Pending</option>
              <option>Paid</option>
            </select>
          </label>
          <button className="primary">Save statement</button>
          <p role="status">{notice}</p>
        </form>
      </section>
    );
  return (
    <div className="directory">
      {detail && (
        <>
          <section>
            <a className="link" href="#admin">
              ← All clients
            </a>
            <h2>{profile.name}</h2>
            <p>{profile.email}</p>
          </section>
          <section>
            <h2>Statements</h2>
            {statements.map((s, i) => (
              <a
                className="line ticket-row"
                key={s.id}
                href={"#edit-statement/" + owner + "/" + i}
              >
                <div>
                  {s.month} 2026<small>{s.status}</small>
                </div>
                <b>{money(report(s, client.tickets).amount)}</b>
                <ChevronRight />
              </a>
            ))}
          </section>
        </>
      )}
      <section>
        <h2>Tickets</h2>
        {!tickets.length && <p>No tickets for this client.</p>}
        {tickets.map((t) => (
          <a
            className="line ticket-row"
            key={t.id}
            href={"#review/" + t.id + "/" + owner}
          >
            <div>
              {t.title}
              <small>
                #{t.id} · {t.month} 2026
              </small>
            </div>
            <Status value={t.open ? "Open" : (t.decision ?? "Closed")} />
            <ChevronRight />
          </a>
        ))}
      </section>
    </div>
  );
}
