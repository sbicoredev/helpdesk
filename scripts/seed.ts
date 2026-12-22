/**
 * Creates a demo company with an owner, an agent and tickets in every state.
 *
 *   pnpm db:seed                                # dev@example.com
 *   SEED_EMAIL=me@co.com SEED_PASSWORD='...' pnpm db:seed
 *
 * The accounts are made with the secret key (the Auth admin API), the company
 * and its tickets with DIRECT_URL. The agent gets the owner's address with
 * "+agent" added and the same password. An account that already belongs to a
 * company is left as it is.
 */
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { Client } from "pg";

config({ quiet: true });

const {
  SUPABASE_URL = "",
  SUPABASE_SECRET_KEY = "",
  DIRECT_URL = "",
} = process.env;

const isLocal = (url: string) =>
  ["127.0.0.1", "localhost"].includes(URL.parse(url)?.hostname ?? "");
const email = (process.env.SEED_EMAIL ?? "dev@example.com").toLowerCase();
const agentEmail = email.replace("@", "+agent@");
const password = process.env.SEED_PASSWORD ?? "Password123!";

// The default password is public (it's in this file): local stacks only.
if (
  !((isLocal(SUPABASE_URL) && isLocal(DIRECT_URL)) || process.env.SEED_PASSWORD)
) {
  console.error(
    "Refusing to use the default password on a non-local project. Set SEED_EMAIL and SEED_PASSWORD."
  );
  process.exit(1);
}

const COMPANY = { name: "Demo Bike Shop", slug: "demo-bike-shop" };
const OWNER_NAME = "Dana Owner";
const AGENT_NAME = "Alex Agent";

interface DemoTicket {
  subject: string;
  requester: string;
  priority: "low" | "normal" | "high" | "urgent";
  status: "open" | "pending" | "resolved";
  assignee?: "owner" | "agent";
  /** How long ago it was filed. */
  ageMinutes: number;
  /** The customer's first message, then what followed. */
  message: string;
  replies?: {
    from: "customer" | "agent" | "note";
    afterMinutes: number;
    body: string;
  }[];
}

const DAY = 1440;

/**
 * Finished work from the past month, so the dashboard has a history: days ago,
 * requester, priority, who had it, minutes to the first reply, minutes until it
 * was resolved, subject. A few miss their targets.
 */
const HISTORY = [
  [29, "Ada Novak", "normal", "agent", 120, 1500, "Do you service e-bikes?"],
  [27, "Ben Ortiz", "low", "owner", 600, 4000, "Gift card balance"],
  [25, "Cleo Martin", "high", "agent", 90, 900, "Gears slip under load"],
  [23, "Dev Patel", "normal", "agent", 700, 3000, "Wrong size helmet"],
  [21, "Eli Brandt", "urgent", "owner", 30, 300, "Chain snapped on my commute"],
  [19, "Fay Lindqvist", "normal", "agent", 200, 5000, "Parcel never arrived"],
  [17, "Gus Ferreira", "low", "agent", 300, 2000, "Opening hours in January"],
  [15, "Hana Sato", "normal", "owner", 90, 1000, "Child seat fitting"],
  [12, "Ivo Petrov", "high", "agent", 400, 2000, "Bent rear wheel"],
  [10, "Jo Mensah", "normal", "agent", 60, 800, "Invoice has the wrong name"],
  [8, "Kai Werner", "normal", "owner", 100, 2500, "Saddle warranty"],
  [6, "Lena Kovac", "urgent", "agent", 100, 400, "Front brake lever broke"],
  [4, "Milo Grant", "normal", "agent", 150, 1200, "Trading in an old bike"],
  [3, "Nia Campbell", "low", "owner", 200, 1400, "Mudguards for a gravel bike"],
] as const;

const PAST_TICKETS: DemoTicket[] = HISTORY.map(
  ([daysAgo, requester, priority, assignee, reply, resolved, subject]) => ({
    subject,
    requester,
    priority,
    assignee,
    status: "resolved",
    ageMinutes: daysAgo * DAY,
    message: `I am writing about this: ${subject}`,
    replies: [
      {
        from: "agent",
        afterMinutes: reply,
        body: "Thanks for getting in touch. Here is what we can do.",
      },
      { from: "customer", afterMinutes: resolved, body: "That sorted it." },
    ],
  })
);

const TICKETS: DemoTicket[] = [
  ...PAST_TICKETS,
  {
    subject: "Spare key for the frame lock",
    requester: "Oto Hale",
    priority: "low",
    status: "pending",
    assignee: "owner",
    ageMinutes: 5 * DAY,
    message: "I lost one of the two keys. Can I order another?",
    replies: [
      {
        from: "agent",
        afterMinutes: 180,
        body: "Yes. What is the number stamped on the other key?",
      },
    ],
  },
  {
    subject: "Where can I find my invoice?",
    requester: "Robin Vale",
    priority: "low",
    status: "resolved",
    assignee: "owner",
    ageMinutes: 4320,
    message: "I need the invoice for my last order for my expenses.",
    replies: [
      {
        from: "agent",
        afterMinutes: 90,
        body: "It is attached to your order confirmation. I have sent it again.",
      },
      { from: "customer", afterMinutes: 120, body: "Found it, thank you." },
    ],
  },
  {
    subject: "Saddle arrived in the wrong colour",
    requester: "Sam Okafor",
    priority: "normal",
    status: "pending",
    assignee: "agent",
    ageMinutes: 1500,
    message: "I ordered the brown saddle and received a black one.",
    replies: [
      {
        from: "agent",
        afterMinutes: 45,
        body: "Sorry about that. Could you send us a photo of the label on the box?",
      },
    ],
  },
  {
    subject: "Can I change my delivery address?",
    requester: "Kim Larsen",
    priority: "normal",
    status: "open",
    ageMinutes: 1800,
    message: "I moved last week. My order has not shipped yet, I think.",
  },
  {
    subject: "Brake squeals after the service",
    requester: "Noor Haddad",
    priority: "high",
    status: "open",
    assignee: "agent",
    ageMinutes: 300,
    message: "The rear brake has been squealing since I picked the bike up.",
    replies: [
      {
        from: "note",
        afterMinutes: 30,
        body: "Pads were replaced on this visit. Check the rotor for oil.",
      },
      {
        from: "agent",
        afterMinutes: 40,
        body: "That should not happen. Can you bring it in this week? No charge.",
      },
      {
        from: "customer",
        afterMinutes: 200,
        body: "I can come on Thursday afternoon.",
      },
    ],
  },
  {
    subject: "Battery will not charge",
    requester: "Lee Moreau",
    priority: "urgent",
    status: "open",
    ageMinutes: 15,
    message:
      "The charger light stays off and I need the bike for work tomorrow.",
  },
];

const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function createAccount(db: Client, address: string, name: string) {
  const { error } = await supabase.auth.admin.createUser({
    email: address,
    password,
    email_confirm: true,
    user_metadata: { name },
  });
  if (error && error.code !== "email_exists") {
    throw error;
  }
  console.log(
    error ? `${address} already exists.` : `Created ${address} (${name}).`
  );
  const { rows } = await db.query<{ id: string }>(
    "select id from app.profiles where email = $1",
    [address]
  );
  const [profile] = rows;
  if (!profile) {
    throw new Error(`${address} has no profile. Are the migrations applied?`);
  }
  return profile.id;
}

async function addTicket(
  db: Client,
  organizationId: string,
  ids: { owner: string; agent: string },
  number: number,
  ticket: DemoTicket
) {
  const address = `${ticket.requester.split(" ")[0]?.toLowerCase()}@example.com`;
  const {
    rows: [row],
  } = await db.query<{ id: string }>(
    `insert into app.tickets (organization_id, number, subject, requester_name,
       requester_email, priority, assignee_id, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7,
       now() - make_interval(mins => $8), now() - make_interval(mins => $8))
     returning id`,
    [
      organizationId,
      number,
      ticket.subject,
      ticket.requester,
      address,
      ticket.priority,
      ticket.assignee ? ids[ticket.assignee] : null,
      ticket.ageMinutes,
    ]
  );

  const thread = [
    { from: "customer" as const, afterMinutes: 0, body: ticket.message },
    ...(ticket.replies ?? []),
  ];
  for (const { from, afterMinutes, body } of thread) {
    const author = ticket.assignee ?? "owner";
    const staffName = author === "owner" ? OWNER_NAME : AGENT_NAME;
    await db.query(
      `insert into app.messages (ticket_id, organization_id, author_type,
         author_id, author_name, body, is_internal, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, now() - make_interval(mins => $8))`,
      [
        row?.id,
        organizationId,
        from === "customer" ? "customer" : "agent",
        from === "customer" ? null : ids[author],
        from === "customer" ? ticket.requester : staffName,
        body,
        from === "note",
        ticket.ageMinutes - afterMinutes,
      ]
    );
  }

  if (ticket.status !== "open") {
    await db.query("update app.tickets set status = $2 where id = $1", [
      row?.id,
      ticket.status,
    ]);
    // The triggers stamped "now"; date the change to the last message instead.
    await db.query(
      `update app.tickets t
       set paused_since = m.at, updated_at = m.at,
         resolved_at = case when t.status = 'resolved' then m.at end
       from (select max(created_at) as at from app.messages where ticket_id = $1) m
       where t.id = $1`,
      [row?.id]
    );
  }
}

async function main() {
  const db = new Client({ connectionString: DIRECT_URL });
  await db.connect();
  try {
    const owner = await createAccount(db, email, OWNER_NAME);
    const { rowCount } = await db.query(
      "select 1 from app.memberships where user_id = $1",
      [owner]
    );
    if (rowCount) {
      console.log(`${email} already has a company. Nothing else to do.`);
      return;
    }
    const agent = await createAccount(db, agentEmail, AGENT_NAME);

    await db.query("begin");
    const {
      rows: [company],
    } = await db.query<{ id: string }>(
      `insert into app.organizations (name, slug, next_ticket_number)
       values ($1, $2, $3) returning id`,
      [COMPANY.name, COMPANY.slug, TICKETS.length + 1]
    );
    const organizationId = company?.id ?? "";
    await db.query(
      `insert into app.memberships (user_id, organization_id, role)
       values ($1, $3, 'owner'), ($2, $3, 'agent')`,
      [owner, agent, organizationId]
    );
    for (const [index, ticket] of TICKETS.entries()) {
      await addTicket(db, organizationId, { owner, agent }, index + 1, ticket);
    }
    // Agent replies queue mail to the customers, who do not exist. Removed in
    // the same transaction, so the delivery job never sees it.
    await db.query(
      "delete from app.outbound_emails where organization_id = $1",
      [organizationId]
    );
    await db.query("commit");
    console.log(
      `Created ${COMPANY.name} with ${TICKETS.length} tickets: /support/${COMPANY.slug}`
    );
  } finally {
    // Closing the connection rolls back a transaction left open by an error.
    await db.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
