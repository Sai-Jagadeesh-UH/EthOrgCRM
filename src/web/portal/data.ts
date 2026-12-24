export const months = [
  "December",
  "November",
  "October",
  "September",
  "August",
  "July",
  "June",
  "May",
  "April",
  "March",
  "February",
  "January",
];
export const money = (amount: number) =>
  amount.toLocaleString("en-US", { style: "currency", currency: "USD" });
export const statements = [
  2840, 2650, 2780, 2590, 2420, 2550, 2480, 2600, 2500, 2410, 2350, 2450,
].map((amount, i) => ({
  month: months[i],
  amount,
  id: "ST-2026-" + String(12 - i).padStart(2, "0"),
  status: i ? "Paid" : "Pending",
  items: [
    ["Monthly care payment", amount - 340],
    ["Transportation", 140],
    ["Clothing allowance", 200],
  ] as [string, number][],
}));
export type Message = {
  documents?: File[];
  author: string;
  text: string;
  at: string;
};
export type VendorTicket = {
  transaction?: string;
  requestedAmount?: number;
  id: string;
  title: string;
  month: string;
  open: boolean;
  decision?: "Approved" | "Rejected";
  files: string;
  messages: Message[];
};

function conversation(
  day: number,
  request: string,
  response: string,
): Message[] {
  return [
    {
      author: "Client",
      text: request,
      at: "2026-12-" + day + "T09:15:00",
    },
    {
      author: "EAG Support",
      text: response,
      at: "2026-12-" + day + "T11:30:00",
    },
  ];
}

export const initialTickets: VendorTicket[] = [
  {
    id: "1043",
    transaction: "Transportation",
    title: "Transportation reimbursement",
    month: months[0],
    open: true,
    files: "",
    messages: conversation(
      18,
      "Can you check whether my December bus passes are included in the transportation amount?",
      "We have the first pass on file. Could you confirm the purchase date of the second pass?",
    ),
  },
  {
    id: "1042",
    transaction: "Clothing allowance",
    title: "Clothing allowance adjustment",
    month: months[0],
    open: true,
    files: "",
    messages: conversation(
      15,
      "I submitted a winter coat receipt. Will the allowance cover it?",
      "We’re checking the receipt against your remaining allowance. We’ll post an update here.",
    ),
  },
  {
    id: "1041",
    title: "Payment confirmation",
    month: months[0],
    open: false,
    files: "",
    messages: conversation(
      10,
      "Has my November payment been issued?",
      "Yes, the November payment was issued on December 8. You can see it under Statements.",
    ),
  },
];

export function report(
  s: (typeof statements)[number],
  tickets: VendorTicket[],
) {
  const related = tickets.filter((t) => t.month === s.month);
  function row(title: string, value: number, ticket?: VendorTicket) {
    return {
      title,
      value,
      ticket,
      status: !ticket
        ? "Approved"
        : ticket.open
          ? "Pending"
          : (ticket.decision ?? "Closed"),
    };
  }
  const rows = s.items.map(([title, value]) => {
    const matches = related.filter((t) => t.transaction === title);
    const t = matches.find((t) => t.open) ?? matches[0];
    return row(title, t?.open ? (t.requestedAmount ?? value) : value, t);
  });
  for (const t of related)
    if (!t.transaction && (t.open || t.decision))
      rows.push(row(t.title, t.requestedAmount ?? 0, t));
  const amount =
    rows.reduce(
      (sum, r) =>
        sum + (r.status === "Approved" ? Math.round(r.value * 100) : 0),
      0,
    ) / 100;
  return { ...s, rows, amount };
}
