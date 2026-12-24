import { useConfirmation } from "./Confirmation";
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Send,
  Paperclip,
  UserRound,
  Headphones,
} from "lucide-react";
import type { VendorTicket } from "./data";

const timestamp = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function Status({ value }: { value: string }) {
  return <span className={"badge " + value}>{value}</span>;
}

export function TicketPage({
  ticket,
  reply,
  decide,
  proposed,
}: {
  proposed?: number;
  decide?: (
    value: NonNullable<VendorTicket["decision"]>,
    amount?: number,
  ) => void;
  ticket?: VendorTicket;
  reply: (text: string, documents: File[]) => void;
}) {
  const { confirm, popup } = useConfirmation();
  const [value, setValue] = useState(String(proposed ?? ""));
  const amount = Number(value);
  const [files, setFiles] = useState<File[]>([]);
  const [draft, setDraft] = useState("");
  return (
    <article className="ticket">
      {popup}
      <a className="link" href={decide ? "#review" : "#tickets"}>
        <ArrowLeft />
        Back to tickets
      </a>
      {!ticket ? (
        <h1>Ticket unavailable in this session</h1>
      ) : (
        <>
          <small>
            Ticket #{ticket.id} · {ticket.month} 2026
          </small>
          <div className="heading">
            <h1>{ticket.title}</h1>
            <Status
              value={ticket.open ? "Open" : (ticket.decision ?? "Closed")}
            />
          </div>
          {decide && ticket.open && (
            <div className="actions">
              <label>
                Approval amount ($)
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
              <button
                disabled={
                  !(
                    amount > 0 &&
                    Number.isSafeInteger(Math.round(amount * 100)) &&
                    Math.round(amount * 100) / 100 === amount
                  )
                }
                className="primary"
                onClick={() =>
                  confirm(
                    "Approve ticket",
                    ticket.title +
                      " · $" +
                      amount.toFixed(2) +
                      "\nThis will close the ticket and record the decision on the timeline." +
                      (draft.trim() || files.length
                        ? " Any unsent reply will be discarded."
                        : ""),
                    () => decide("Approved", amount),
                    false,
                  )
                }
              >
                Approve ticket
              </button>
              <button
                onClick={() =>
                  confirm(
                    "Reject ticket",
                    ticket.title +
                      "\nThis will close the ticket and record the decision on the timeline." +
                      (draft.trim() || files.length
                        ? " Any unsent reply will be discarded."
                        : ""),
                    () => decide("Rejected"),
                    true,
                  )
                }
              >
                Reject ticket
              </button>
            </div>
          )}
          <section>
            <h2>Communication timeline</h2>
            <ol aria-live="polite">
              {ticket.messages.map(({ author, text, at, documents }, index) => (
                <li key={index}>
                  <i>
                    {author === "EAG Support" ? <Headphones /> : <UserRound />}
                  </i>
                  <strong>
                    {author}
                    <time dateTime={at}>{timestamp.format(new Date(at))}</time>
                  </strong>
                  <p>{text}</p>
                  {documents?.map((file, i) => (
                    <Attachment key={i} file={file} />
                  ))}
                </li>
              ))}
            </ol>
            {ticket.open ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!draft.trim() && !files.length) return;
                  const form = event.currentTarget;
                  confirm(
                    decide ? "Post ticket update" : "Post comment",
                    [ticket.title, draft.trim(), ...files.map((f) => f.name)]
                      .filter(Boolean)
                      .join("\n"),
                    () => {
                      reply(draft.trim(), files);
                      setFiles([]);
                      form.reset();
                      setDraft("");
                    },
                  );
                }}
              >
                <label>
                  Reply
                  <textarea
                    rows={3}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="Write a message…"
                  />
                </label>
                <label>
                  Supporting documents
                  <Documents onFiles={setFiles} />
                </label>
                <button
                  className="primary"
                  disabled={!draft.trim() && !files.length}
                >
                  <Send />
                  Post reply
                </button>
              </form>
            ) : (
              <small>This ticket is closed.</small>
            )}
          </section>
        </>
      )}
    </article>
  );
}

const types = ["application/pdf", "image/jpeg", "image/png"];
export function Documents({ onFiles }: { onFiles?: (files: File[]) => void }) {
  return (
    <>
      <input
        type="file"
        name="docs"
        multiple
        accept={types.join(",")}
        onChange={({ currentTarget: input }) => {
          const files = Array.from(input.files ?? []);
          input.setCustomValidity(
            files.every((f) => types.includes(f.type))
              ? ""
              : "Choose PDF, JPEG or PNG files.",
          );
          input.reportValidity();
          onFiles?.(files);
        }}
      />
      <small>PDF, JPEG or PNG</small>
    </>
  );
}
function Attachment({ file }: { file: File }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const link = URL.createObjectURL(file);
    setUrl(link);
    return () => URL.revokeObjectURL(link);
  }, [file]);
  return (
    <div className="attachment">
      <Paperclip />
      <span>{file.name}</span>
      {url && (
        <>
          <a
            className="link"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
          >
            View
          </a>
          <a className="link" href={url} download={file.name}>
            Download
          </a>
        </>
      )}
    </div>
  );
}
