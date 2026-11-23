import { Router, type Response } from "express";
import { Db, pool } from "../db";
import { html, render, type User } from "../html";

export const users = Router();

// Users that the report uses in its examples
const EXAMPLES = [
  { id: 17500, note: "Books two tickets in transaction T1 (section 12.1)" },
  { id: 4242, note: "Booking history in v_user_booking_history (section 11.1)" },
  { id: 296, note: "Most active organizer in Q8" },
  { id: 251, note: "Organizer and speaker: the overlapping specialization (section 5)" },
];

/** The user we act as, with their roles from the EER subclasses ORGANIZERS and SPEAKERS. */
export async function findUser(id: number): Promise<User | undefined> {
  const { rows } = await pool.query(
    `SELECT u.user_id, u.full_name, o.organization_name,
            o.user_id IS NOT NULL AS is_organizer,
            s.user_id IS NOT NULL AS is_speaker
     FROM users u
     LEFT JOIN organizers o ON o.user_id = u.user_id
     LEFT JOIN speakers s   ON s.user_id = u.user_id
     WHERE u.user_id = $1`,
    [id],
  );
  const row = rows[0];
  return row && {
    id: row.user_id,
    name: row.full_name,
    isOrganizer: row.is_organizer,
    organization: row.organization_name,
    isSpeaker: row.is_speaker,
  };
}

/** Only local paths, so ?next= can't send the browser to another site. */
const safeNext = (value: unknown) =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/tickets";

users.get("/user", async (req, res) => {
  await showChooser(res, safeNext(req.query.next));
});

users.post("/user", async (req, res) => {
  const next = safeNext(req.body?.next);
  const id = String(req.body?.user_id ?? "").trim();
  const user = /^\d+$/.test(id) ? await findUser(Number(id)) : undefined;
  if (!user) {
    res.locals.notice = { kind: "error", text: `There is no user with ID "${id}".`, sql: [] };
    return showChooser(res, next);
  }
  res.cookie("user_id", String(user.id), { httpOnly: true, sameSite: "lax" });
  res.redirect(next);
});

async function showChooser(res: Response, next: string) {
  const db = new Db();
  const rows = await db.query(`
    SELECT u.user_id, u.full_name, o.organization_name,
           o.user_id IS NOT NULL AS is_organizer,
           s.user_id IS NOT NULL AS is_speaker
    FROM users u
    LEFT JOIN organizers o ON o.user_id = u.user_id
    LEFT JOIN speakers s   ON s.user_id = u.user_id
    WHERE u.user_id IN (${EXAMPLES.map((e) => e.id).join(", ")})`);

  const roles = (u: (typeof rows)[number]) =>
    [u.is_organizer && `organizer (${u.organization_name})`, u.is_speaker && "speaker"].filter(Boolean).join(", ") ||
    "attendee";

  render(res, {
    title: "Choose a user",
    sql: db.log,
    body: html`
      <h1>Choose a user</h1>
      <p class="lead">The database stores no passwords (administrators work through database roles), so the demo lets you act as any user.</p>

      <form class="inline" method="post" action="/user">
        <input type="hidden" name="next" value="${next}">
        <label>User ID <input name="user_id" inputmode="numeric" required autofocus></label>
        <button type="submit">Act as this user</button>
      </form>

      <h2>Users from the report</h2>
      <div class="scroll">
        <table>
          <thead><tr><th>ID</th><th>Name</th><th>Roles</th><th>In the report</th><th></th></tr></thead>
          <tbody>
            ${EXAMPLES.map((example) => {
              const u = rows.find((row) => row.user_id === example.id);
              return u && html`
            <tr>
              <td class="nowrap">#${u.user_id}</td>
              <td>${u.full_name}</td>
              <td>${roles(u)}</td>
              <td class="muted">${example.note}</td>
              <td class="actions-cell">
                <form method="post" action="/user">
                  <input type="hidden" name="user_id" value="${u.user_id}">
                  <input type="hidden" name="next" value="${next}">
                  <button type="submit" class="small secondary">Act as</button>
                </form>
              </td>
            </tr>`;
            })}
          </tbody>
        </table>
      </div>`,
  });
}
