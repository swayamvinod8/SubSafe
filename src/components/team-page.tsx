import { useState } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MailPlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { roleLabel, useRestaurant } from "@/components/subsafe-shell";
import { cancelInvite, inviteMember, removeMember } from "@/lib/restaurant.functions";
import type { Role } from "@/lib/staff-access";
import { teamQuery } from "@/lib/subsafe";

export function TeamPage() {
  const { restaurant, role } = useRestaurant();
  const { data } = useSuspenseQuery(teamQuery(restaurant.id));
  const client = useQueryClient();
  const invite = useServerFn(inviteMember);
  const remove = useServerFn(removeMember);
  const cancel = useServerFn(cancelInvite);
  const [email, setEmail] = useState("");
  const [newRole, setNewRole] = useState<"staff" | "manager">("staff");
  const [busy, setBusy] = useState(false);
  async function act(task: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setBusy(true);
    try {
      const result = await task();
      if (!result.ok) { toast.error(result.error ?? "That could not be saved."); return false; }
      toast.success(success);
      await client.invalidateQueries({ queryKey: ["staff", "team", restaurant.id] });
      return true;
    } catch { toast.error("SubSafe could not connect. Try again."); return false; }
    finally { setBusy(false); }
  }
  return <div className="ss-team">
    <section className="inventory-section">
      <div className="section-heading"><h2>Invite someone</h2></div>
      <form className="ss-invite" onSubmit={async e => {
        e.preventDefault();
        if (await act(() => invite({ data: { restaurantId: restaurant.id, email, role: newRole } }), `Invited ${email}. They join when they sign in with that email.`)) setEmail("");
      }}>
        <label htmlFor="invite-email" className="sr-only">Email</label>
        <input id="invite-email" type="email" required placeholder="name@restaurant.com" value={email} onChange={e => setEmail(e.target.value)} />
        <select aria-label="Role" className="ss-select" value={newRole} onChange={e => setNewRole(e.target.value as "staff" | "manager")}>
          <option value="staff">Staff</option>
          {role === "owner" && <option value="manager">Manager</option>}
        </select>
        <Button type="submit" disabled={busy}><MailPlus />Invite</Button>
      </form>
      <p className="ss-hint">SubSafe doesn’t send the email for you. Tell them to sign up at this site with that address.</p>
    </section>
    <section className="inventory-section">
      <div className="section-heading"><h2>People</h2></div>
      <ul className="ss-people">
        {data.members.map(m => <li key={m.user_id}><span><strong>{m.email || "Unknown email"}</strong><small>{roleLabel(m.role as Role)}{m.user_id === data.me ? " · you" : ""}</small></span>
          {m.role !== "owner" && m.user_id !== data.me && (role === "owner" || m.role === "staff") && <Button variant="ghost" size="sm" disabled={busy} onClick={() => void act(() => remove({ data: { restaurantId: restaurant.id, userId: m.user_id } }), "Removed.")}><Trash2 />Remove</Button>}
        </li>)}
        {data.invites.map(i => <li key={i.id} className="pending"><span><strong>{i.email}</strong><small>{roleLabel(i.role as Role)} · invited, hasn’t signed in yet</small></span>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void act(() => cancel({ data: { inviteId: i.id } }), "Invite cancelled.")}><Trash2 />Cancel</Button></li>)}
      </ul>
    </section>
  </div>;
}
