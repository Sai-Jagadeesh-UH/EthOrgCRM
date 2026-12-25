import { report } from "./data";
import { useConfirmation } from "./Confirmation";
import { useState, useEffect } from "react";

import {
  Eye,
  EyeOff,
  Menu,
  LayoutDashboard,
  Files,
  Ticket,
  UserRound,
  Plus,
  ArrowRight,
  ChevronRight,
  FileText,
  X,
  HeartHandshake,
  CalendarDays,
  PanelLeft,
  ShieldCheck,
} from "lucide-react";
import { months, statements as seed, money, initialTickets } from "./data";
import { Landscape } from "./Landscape";
import "./style.css";

const pages = [
  "Dashboard",
  "Statements",
  "Tickets",
  "Manage Profile",
  "Admin home",
  "Add client",
  "Update statement",
  "Review tickets",
];
const icons = [
  LayoutDashboard,
  Files,
  Ticket,
  UserRound,
  ShieldCheck,
  Plus,
  Files,
  Ticket,
];

const routes = [
  "dashboard",
  "statements",
  "tickets",
  "profile",
  "admin",
  "add-client",
  "edit-statement",
  "review",
];
import { Documents, Status, TicketPage } from "./TicketPage";

import type { Admin as AdminView, Client } from "./Admin";
function StatementList({
  amountsVisible,
  statements,
  select,
}: {
  amountsVisible: boolean;
  statements: typeof seed;
  select: (index: number) => void;
}) {
  return (
    <section className="list">
      <div className="row labels">
        <span>Statement period</span>
        <span>Statement ID</span>
        <span>Amount</span>
        <span>Status</span>
      </div>
      {statements.slice(0, 4).map((s, i) => (
        <button className="row" key={s.id} onClick={() => select(i)}>
          <strong>
            <i>
              <FileText />
            </i>
            {s.month} 2026
          </strong>
          <span>{s.id}</span>
          <b>{amountsVisible ? money(s.amount) : "••••"}</b>
          <Status value={s.status} />
          <ChevronRight />
        </button>
      ))}
    </section>
  );
}

export function Portal({identity, role, logout, manageClients, Admin}: {identity: Client["profile"]; Admin?: typeof AdminView; role: "client" | "admin"; logout: React.ReactNode; manageClients?: React.ReactNode}) {
  const [amountsVisible, setAmountsVisible] = useState(false);
  const [hash, setHash] = useState(location.hash);
  const requested = hash.slice(1).split("/");
  const routeIndex = routes.indexOf(requested[0]);
  const isAdmin = role === "admin";
  const [route, part, extra] = routeIndex >= 0 && (routeIndex >= 4) === isAdmin
    ? requested : [isAdmin ? "admin" : "dashboard"];
  const ticketId = route === "tickets" || route === "review" ? part : undefined;
  const page = Math.max(0, routes.indexOf(route));
  useEffect(() => {
    const sync = () => {
      setAmountsVisible(false);
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const [collapsed, toggle] = useState(false);
  const [index, setIndex] = useState(0);

  const [period, setPeriod] = useState("All months");
  const [filter, setFilter] = useState("All tickets");
  const admin = page >= 4;
  const [clients, setClients] = useState<Client[]>([
    {
      profile: isAdmin ? { name: "Demo Client", email: "demo@example.com" } : { name: identity.name, email: identity.email },
      statements: seed,
      tickets: initialTickets,
    },
  ]);
  const [selected, choose] = useState(0);
  const owner = Number(
    page === 7 ? extra : page === 4 || page === 6 ? part : undefined,
  );
  const active = clients[owner] ? owner : selected;
  useEffect(() => {
    choose(active);
  }, [active]);
  const detail = page === 4 && !!part;
  const { profile, statements: raw, tickets } = clients[active];
  const [from, setFrom] = useState(5);
  const [to, setTo] = useState(0);
  const range = months.slice(to, from + 1);
  const statements = raw.slice(to, from + 1).map((x) => report(x, tickets));
  const current = tickets.find((t) => t.id === ticketId);
  const proposed =
    current?.requestedAmount ??
    raw
      .find((x) => x.month === current?.month)
      ?.items.find(([name]) => name === current?.transaction)?.[1];
  function resetSelection() {
    setPeriod("All months");
    setIndex(0);
    setEditing(null);
  }
  function update(change: Partial<Client>) {
    setClients((list) =>
      list.map((c, i) => (i === active ? { ...c, ...change } : c)),
    );
  }
  function setTickets(
    next:
      Client["tickets"] | ((current: Client["tickets"]) => Client["tickets"]),
  ) {
    update({ tickets: typeof next === "function" ? next(tickets) : next });
  }
  const setProfile = (profile: Client["profile"]) => update({ profile });
  const [saved, setSaved] = useState(false);
  const { confirm, popup } = useConfirmation();
  const [editing, setEditing] = useState<string | null>(null);
  const s = statements[index];
  const matching = tickets.filter(
    (t) =>
      (admin || range.includes(t.month)) &&
      (period === "All months" || period === t.month),
  );
  const groups = {
    "All tickets": matching,
    Open: matching.filter((t) => t.open),
    Closed: matching.filter((t) => !t.open),
  };
  const navigate = (n: number) => {
    setEditing(null);
    location.hash = routes[n];
    if (n === 0) setPeriod("All months");
    setSaved(false);
    if (matchMedia("(max-width: 760px)").matches) toggle(false);
    window.scrollTo(0, 0);
  };
  const select = (n: number) => {
    setIndex(n);
    navigate(1);
  };
  const add = (
    <button
      className="primary"
      onClick={() => {
        if (page === 0) select(0);
        setEditing("");
      }}
    >
      <Plus />
      Add an expense
    </button>
  );
  const summary = (
    <div className="counts">
      {Object.entries(groups).map(([label, list]) => (
        <button
          key={label}
          aria-pressed={page === 2 && filter === label}
          onClick={() => {
            setFilter(label);
            navigate(2);
          }}
        >
          {label}
          <b>{list.length}</b>
        </button>
      ))}
    </div>
  );
  return (
    <div
      className={
        "shell" + (collapsed ? " toggle" : "") + (admin ? "" : " client")
      }
    >
      <header>
        <button
          aria-label="Toggle navigation"
          onClick={() => toggle(!collapsed)}
        >
          <Menu />
        </button>
        <button className="brand" onClick={() => navigate(admin ? 4 : 0)}>
          <i>
            <HeartHandshake />
          </i>
          EAG Vendor Portal
        </button>
        {admin ? (
          <span className="account"><ShieldCheck /> {identity.name} · Administrator</span>
        ) : (
          <button className="account" onClick={() => navigate(3)}>
            <i>
              {profile.name
                .split(" ")
                .map((w) => w[0])
                .join("")
                .slice(0, 2)}
            </i>
            <span>
              {profile.name}
              <small>Client</small>
            </span>
          </button>
        )}
      </header>
      <nav>
        {pages.map((label, i) => {
          if (admin ? i < 4 : i >= 4) return null;
          const Icon = icons[i];
          return (
            <button
              key={label}
              aria-current={page === i ? "page" : undefined}
              onClick={() => navigate(i)}
            >
              <Icon />
              {i === 4 && !admin ? "Admin" : label}
            </button>
          );
        })}
        <button className="collapse" onClick={() => toggle(true)}>
          <PanelLeft />
          Collapse sidebar
        </button>
        {logout}
      </nav>
      <main>
        <div className="wrap">
          <h1 className="sr-dashboard">{admin ? "Admin" : "Client"} dashboard</h1>
          {admin && ((page === 4 && !detail) || page === 5) && manageClients}
          <p className="sample-label" role="note">
            <strong>Sample data.</strong> The{admin ? " clients," : ""} statements, tickets and amounts below are made-up placeholders, not real records.
          </p>
          {admin && page !== 4 && (
            <label className="client-picker">
              Client
              <select
                value={active}
                onChange={(e) => {
                  choose(Number(e.target.value));
                  setIndex(0);
                  setSaved(false);
                  if (ticketId || part) navigate(page);
                }}
              >
                {clients.map((c, i) => (
                  <option key={i} value={i}>
                    {c.profile.name} · {c.profile.email}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!admin && page <= 2 && !ticketId && (
            <div className="date-range">
              {(["From", "To"] as const).map((label) => (
                <label key={label}>
                  {label}
                  <select
                    aria-label={label + " month"}
                    value={label === "From" ? from : to}
                    onChange={(e) => {
                      (label === "From" ? setFrom : setTo)(
                        Number(e.target.value),
                      );
                      resetSelection();
                    }}
                  >
                    {months.map((m, i) => (
                      <option
                        key={m}
                        value={i}
                        disabled={label === "From" ? i < to : i > from}
                      >
                        {m} 2026
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <button
                onClick={() => {
                  setFrom(5);
                  setTo(0);
                  resetSelection();
                }}
              >
                Last 6 months
              </button>
            </div>
          )}
          {(page === 2 || page === 7) && ticketId ? (
            <TicketPage
              key={active + route + ticketId}
              proposed={proposed}
              decide={
                admin
                  ? (decision, amount) => {
                      if (!current?.open) return;
                      const name =
                        current.transaction ??
                        current.title + " #" + current.id.slice(0, 8);
                      update({
                        statements: raw.map((x) => {
                          if (x.month !== current.month || amount === undefined)
                            return x;
                          const items = current.transaction
                            ? x.items.map(([label, v]): [string, number] => [
                                label,
                                label === name ? amount : v,
                              ])
                            : [...x.items, [name, amount] as [string, number]];
                          return { ...x, items };
                        }),
                        tickets: tickets.map((t) =>
                          t === current
                            ? {
                                ...t,
                                transaction:
                                  amount === undefined ? t.transaction : name,
                                open: false,
                                decision,
                                messages: [
                                  ...t.messages,
                                  {
                                    author: "EAG Support",
                                    text:
                                      "Ticket " +
                                      decision.toLowerCase() +
                                      (amount === undefined
                                        ? ""
                                        : " · " +
                                          money(amount) +
                                          (proposed === undefined
                                            ? ""
                                            : " (proposed " +
                                              money(proposed) +
                                              ")")),
                                    at: new Date().toISOString(),
                                  },
                                ],
                              }
                            : t,
                        ),
                      });
                    }
                  : undefined
              }
              ticket={tickets.find((t) => t.id === ticketId)}
              reply={(text, documents) => {
                const message = {
                  documents,
                  author: admin ? "EAG Support" : profile.name,
                  text,
                  at: new Date().toISOString(),
                };
                setTickets((current) =>
                  current.map((t) =>
                    t.id === ticketId
                      ? { ...t, messages: [...t.messages, message] }
                      : t,
                  ),
                );
              }}
            />
          ) : (
            <div className="heading">
              <h1>{detail ? "Client profile" : pages[page]}</h1>
              {page === 0 && add}
            </div>
          )}
          {page === 0 && (
            <>
              <div className="grid">
                <section className="hero">
                  <Landscape />
                  <div>
                    <strong>
                      <CalendarDays />
                      {statements[0].month} 2026
                    </strong>
                    <div className="amount-line">
                      <h2>
                        {amountsVisible ? money(statements[0].amount) : "••••"}
                      </h2>
                      <button
                        type="button"
                        onClick={() => setAmountsVisible((v) => !v)}
                      >
                        {amountsVisible ? (
                          <>
                            <EyeOff /> Hide amounts
                          </>
                        ) : (
                          <>
                            <Eye /> Show amounts
                          </>
                        )}
                      </button>
                    </div>
                    Current statement amount
                    <button onClick={() => select(0)}>
                      View statement <ArrowRight />
                    </button>
                  </div>
                </section>
                <section className="summary">
                  <h2>
                    <Ticket />
                    Ticket overview
                  </h2>
                  {summary}
                  <button
                    className="link"
                    onClick={() => {
                      setFilter("All tickets");
                      setPeriod("All months");
                      navigate(2);
                    }}
                  >
                    View all tickets <ArrowRight />
                  </button>
                </section>
              </div>
              <div className="heading">
                <h2>Recent statements</h2>
                <button className="link" onClick={() => select(0)}>
                  View all statements <ArrowRight />
                </button>
              </div>
              <StatementList
                amountsVisible={amountsVisible}
                statements={statements}
                select={select}
              />
            </>
          )}
          {page === 1 && (
            <div className="detail">
              <section>
                <h2>
                  {s.month} 2026 <Status value={s.status} />
                </h2>
                <div className="statement-meta">
                  {s.id}
                  <a
                    download={s.id + ".txt"}
                    href={
                      "data:text/plain;charset=utf-8," +
                      encodeURIComponent(
                        [
                          s.id,
                          s.month + " 2026",
                          ...s.rows.map(
                            (r) =>
                              r.title + "  " + money(r.value) + "  " + r.status,
                          ),
                          "Total  " + money(s.amount),
                        ].join("\n"),
                      )
                    }
                  >
                    Download statement
                  </a>
                </div>
                {editing !== null ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const data = new FormData(e.currentTarget);
                      const description = String(
                        data.get("description"),
                      ).trim();
                      const details = [
                        editing,
                        data.get("date"),
                        data.get("amount") && money(Number(data.get("amount"))),
                        description,
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      const form = e.currentTarget;
                      confirm(
                        "Submit statement update",
                        [
                          data.get("month") + " 2026",
                          details,
                          ...data.getAll("docs").map((f) => (f as File).name),
                        ]
                          .filter(Boolean)
                          .join("\n"),
                        () => {
                          setTickets([
                            {
                              id: crypto.randomUUID(),
                              transaction: editing || undefined,
                              requestedAmount: data.get("amount")
                                ? Number(data.get("amount"))
                                : undefined,
                              title: description,
                              messages: [
                                {
                                  author: profile.name,
                                  text: details,
                                  documents: data
                                    .getAll("docs")
                                    .filter(
                                      (f): f is File =>
                                        f instanceof File && !!f.name,
                                    ),
                                  at: new Date().toISOString(),
                                },
                              ],
                              month: String(data.get("month")),
                              open: true,
                              files: data
                                .getAll("docs")
                                .map((f) => (f as File).name)
                                .join(", "),
                            },
                            ...tickets,
                          ]);
                          setPeriod("All months");
                          setFilter("Open");
                          form.reset();
                          setEditing(null);
                          navigate(2);
                        },
                      );
                    }}
                  >
                    <div className="heading">
                      <h2>
                        {editing ? "Update " + editing : "Add an expense"}
                      </h2>
                      <button
                        type="button"
                        aria-label="Close"
                        onClick={() => setEditing(null)}
                      >
                        <X />
                      </button>
                    </div>
                    <label>
                      Statement period
                      <select
                        name="month"
                        key={index}
                        defaultValue={range[index]}
                      >
                        {(editing ? [s.month] : range).map((m) => (
                          <option key={m} value={m}>
                            {m} 2026
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="fields">
                      <label>
                        Expense date
                        <input type="date" name="date" />
                      </label>
                      <label>
                        Amount ($)
                        <input
                          name="amount"
                          type="number"
                          step="0.01"
                          min="0.01"
                          placeholder="0.00"
                        />
                      </label>
                    </div>
                    <label>
                      Description / comments
                      <textarea name="description" required rows={4} />
                    </label>
                    <label>
                      Supporting documents
                      <Documents />
                    </label>
                    <small>Files stay in this tab until refresh.</small>
                    <button className="primary">Submit ticket</button>
                  </form>
                ) : (
                  <>
                    {s.rows.map(({ title, value, status, ticket }) => (
                      <div className="line" key={ticket?.id ?? title}>
                        {ticket ? (
                          <a href={"#tickets/" + ticket.id}>
                            {title} · {status}
                          </a>
                        ) : (
                          <span>
                            {title} · {status}
                          </span>
                        )}
                        <b>{money(value)}</b>
                        <button
                          className="edit-line"
                          disabled={
                            !!ticket?.open || (!ticket?.transaction && !!ticket)
                          }
                          aria-label={"Request update for " + title}
                          onClick={() => setEditing(title)}
                        >
                          Edit
                        </button>
                      </div>
                    ))}
                    <div className="line">
                      <b>Total</b>
                      <b>{money(s.amount)}</b>
                    </div>

                    {add}
                  </>
                )}
              </section>
              <section>
                <h2>Statement period</h2>
                {range.map((m, i) => (
                  <button
                    key={m}
                    aria-pressed={index === i}
                    onClick={() => select(i)}
                  >
                    {m} 2026
                  </button>
                ))}
              </section>
            </div>
          )}
          {page === 2 && !ticketId && (
            <div className="detail ticket-layout">
              <section>
                {groups[filter as keyof typeof groups].map((t) => (
                  <a
                    className="line ticket-row"
                    href={"#tickets/" + t.id}
                    key={t.id}
                  >
                    <div>
                      {t.title}
                      <small>
                        #{t.id} · {t.month} 2026 {t.files}
                      </small>
                    </div>
                    <Status
                      value={t.open ? "Open" : (t.decision ?? "Closed")}
                    />
                    <ChevronRight />
                  </a>
                ))}
                {!groups[filter as keyof typeof groups].length && (
                  <p>No matching tickets.</p>
                )}
              </section>
              <section>
                {" "}
                <select
                  aria-label="Ticket month"
                  value={period}
                  onChange={(e) => setPeriod(e.target.value)}
                >
                  {["All months", ...(admin ? months : range)].map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
                {summary}
              </section>
            </div>
          )}
          {page === 3 && (
            <section>
              <form
                onChange={() => setSaved(false)}
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  setProfile({
                    name: String(data.get("name")),
                    email: String(data.get("email")),
                  });
                  setSaved(true);
                }}
              >
                <label>
                  Full name
                  <input
                    required
                    pattern=".*\S.*"
                    name="name"
                    defaultValue={profile.name}
                  />
                </label>
                <label>
                  Email
                  <input
                    required
                    type="email"
                    name="email"
                    defaultValue={profile.email}
                  />
                </label>
                <button className="primary">Save changes</button>
                {saved && <p role="status">Saved for this session.</p>}
              </form>
            </section>
          )}
          {admin && Admin && !ticketId && (
            <Admin
              key={hash + active}
              detail={detail}
              initialPeriod={Number(extra) || 0}
              page={page}
              clients={clients}
              client={clients[active]}
              update={update}
              add={(client) => {
                setClients([...clients, client]);
                choose(clients.length);
                setIndex(0);
                location.hash = "admin/" + clients.length;
              }}
            />
          )}
        </div>
        <footer>
          © 2026 Empowering Angels{" "}
          <span>Demo · Changes last until refresh</span>
        </footer>
      </main>
      {popup}
    </div>
  );
}

