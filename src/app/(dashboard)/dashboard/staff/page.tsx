"use client";
import type { ColumnDef } from "@tanstack/react-table";
import { KeyRound, MailPlus, MonitorSmartphone, Pencil, ShieldCheck, UserX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { LoadMore, useLoadMore } from "@/components/shared/load-more";
import { Field, SelectInput, TextInput } from "@/components/ui/field";
import { Badge, EmptyState } from "@/components/ui/misc";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { AdminHead, LoadBanner, Panel, StatCard, focusFirstInvalid, tdCls, thCls } from "@/features/admin/shared";
import { formatPhone } from "@/lib/format";
import {
  accessMatrix, deactivateStaff, fetchPermissions, fetchRoles, fetchStaff, inviteStaff,
  reactivateStaff, resendStaffInvite, updateStaff,
  type AccessLevel, type AdminModule, type AdminStaff, type StaffRoleLabel,
} from "@/features/admin/api";
import { apiErrorMessage, logout } from "@/lib/api/client";
import { sessionsPanelState } from "@/features/admin/sessions-state";
import { DataTable } from "@/features/dashboard/data-table";
import { emailSchema, fieldErrors, nameSchema, phoneSchema } from "@/lib/validation/schemas";
import { cn } from "@/lib/utils";

/**
 * Staff & access — backend-module coverage page.
 * System-consistent module — no design frame in handover; built from the
 * shared admin tokens/components. Sample data only until the staff,
 * roles/permissions and sessions endpoints are connected.
 */

const ROLES = ["Owner", "Manager", "Host", "Kitchen"] as const;
type Role = StaffRoleLabel;
type StaffStatus = AdminStaff["status"];
type StaffMember = AdminStaff;
const isRole = (v: string): v is Role => ROLES.some((r) => r === v);

interface Session {
  id: string;
  person: string;
  device: string;
  location: string;
  started: string;
  lastSeen: string;
  current?: boolean;
}

const INITIAL_STAFF: StaffMember[] = ([
  { id: "st1", name: "Elena Brooks", role: "Owner", email: "elena@emberandoak.example", phone: "(555) 014-2901", status: "Active", lastActive: "Now" },
  { id: "st2", name: "Marcus Reid", role: "Manager", email: "marcus@emberandoak.example", phone: "(555) 014-2902", status: "Active", lastActive: "12 min ago" },
  { id: "st3", name: "Sofia Lane", role: "Host", email: "sofia@emberandoak.example", phone: "(555) 014-2903", status: "Active", lastActive: "38 min ago" },
  { id: "st4", name: "Dev Patel", role: "Kitchen", email: "dev@emberandoak.example", phone: "(555) 014-2904", status: "Active", lastActive: "1 hr ago" },
  { id: "st5", name: "June Okafor", role: "Host", email: "june@emberandoak.example", phone: "(555) 014-2905", status: "Invited", lastActive: "Invite sent Tue" },
  { id: "st6", name: "Tom Alvarez", role: "Kitchen", email: "tom.a@emberandoak.example", phone: "(555) 014-2906", status: "Suspended", lastActive: "3 weeks ago" },
] as const).map((m) => ({
  ...m, firstName: m.name.split(" ")[0], lastName: m.name.split(" ").slice(1).join(" "),
  backendRoles: [m.role.toUpperCase()],
  rawStatus: m.status === "Active" ? "ACTIVE" : m.status === "Invited" ? "INVITED" : "SUSPENDED",
}));

const INITIAL_SESSIONS: Session[] = [
  { id: "se1", person: "Elena Brooks", device: "This browser · MacBook Pro", location: "Restaurant office", started: "Today, 9:02 AM", lastSeen: "Now", current: true },
  { id: "se2", person: "Marcus Reid", device: "iPhone · Ember & Oak app", location: "Dining room", started: "Today, 4:15 PM", lastSeen: "12 min ago" },
  { id: "se3", person: "Sofia Lane", device: "Host stand tablet", location: "Front door", started: "Today, 4:30 PM", lastSeen: "38 min ago" },
  { id: "se4", person: "Dev Patel", device: "Kitchen display", location: "Kitchen pass", started: "Today, 3:48 PM", lastSeen: "1 hr ago" },
  { id: "se5", person: "Marcus Reid", device: "Windows laptop · Chrome", location: "Home", started: "Yesterday, 10:41 PM", lastSeen: "Yesterday, 11:20 PM" },
];

const MODULES = [
  "Dashboard", "Reservations", "Orders", "Menu", "Customers",
  "Reports", "Staff & access", "Operations", "Settings",
] as const satisfies readonly AdminModule[];
type Access = AccessLevel;
const MATRIX: Record<Role, Record<(typeof MODULES)[number], Access>> = {
  Owner: {
    Dashboard: "Edit", Reservations: "Edit", Orders: "Edit", Menu: "Edit", Customers: "Edit",
    Reports: "Edit", "Staff & access": "Edit", Operations: "Edit", Settings: "Edit",
  },
  Manager: {
    Dashboard: "View", Reservations: "Edit", Orders: "Edit", Menu: "Edit", Customers: "View",
    Reports: "View", "Staff & access": "View", Operations: "Edit", Settings: "No access",
  },
  Host: {
    Dashboard: "View", Reservations: "Edit", Orders: "View", Menu: "View", Customers: "No access",
    Reports: "No access", "Staff & access": "No access", Operations: "View", Settings: "No access",
  },
  Kitchen: {
    Dashboard: "No access", Reservations: "No access", Orders: "Edit", Menu: "Edit", Customers: "No access",
    Reports: "No access", "Staff & access": "No access", Operations: "View", Settings: "No access",
  },
};
const ROLE_BLURB: Record<Role, string> = {
  Owner: "Full control, including staff, billing and settings.",
  Manager: "Runs service day to day; cannot change settings or roles.",
  Host: "Bookings and the waitlist at the door.",
  Kitchen: "Order queue and menu availability at the pass.",
};

const inviteSchema = z.object({
  email: emailSchema,
  role: z.enum(ROLES, { message: "Choose a role — access is deny-by-default, so pick the smallest role that fits." }),
});
const editSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  role: z.enum(ROLES, { message: "Choose a role — access is deny-by-default, so pick the smallest role that fits." }),
});

type InviteForm = z.infer<typeof inviteSchema>;
type EditForm = z.infer<typeof editSchema>;

const STATUS_TONE: Record<StaffStatus, "success" | "warning" | "error"> = {
  Active: "success", Invited: "warning", Suspended: "error",
};
const ACCESS_TONE: Record<Access, "success" | "info" | "surface"> = {
  Edit: "success", View: "info", "No access": "surface",
};

export default function AdminStaffPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [staff, setStaff] = useState<StaffMember[]>(INITIAL_STAFF);
  const [staffTotal, setStaffTotal] = useState(INITIAL_STAFF.length);
  const [sessions, setSessions] = useState<Session[]>(INITIAL_SESSIONS);
  const [matrix, setMatrix] = useState(MATRIX);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSample, setIsSample] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setLoadError(null);
    try {
      const [list, roles] = await Promise.all([fetchStaff(INITIAL_STAFF), fetchRoles(), fetchPermissions()]);
      setStaff(list.data);
      setStaffTotal(list.total);
      setIsSample(list.isSample);
      if (!list.isSample) {
        // No sessions endpoint exists in the backend — never show sample
        // sessions as if they were live. Deactivate revokes sessions.
        setSessions([]);
        if (roles.data.items.length)
          setMatrix(accessMatrix(roles.data.items, MODULES, ROLES));
      }
    } catch (e) { setLoadError(apiErrorMessage(e)); }
    finally { setLoading(false); }
  }, []);
  // Initial data load from the backend (external system sync).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  const staffPager = useLoadMore({
    items: staff, total: staffTotal, enabled: !isSample && !loading,
    fetchPage: async (page) => {
      const r = await fetchStaff([], page);
      return {
        items: r.data,
        total: r.total,
      };
    },
    getId: (m) => m.id,
    onAppend: (items, total) => { setStaff(items); setStaffTotal(total); },
  });
  const replaceMember = (m: AdminStaff) =>
    setStaff((s) => s.map((x) => (x.id === m.id ? m : x)));

  const [invite, setInvite] = useState<InviteForm>({ email: "", role: "Host" });
  const [inviteErrors, setInviteErrors] = useState<Record<string, string>>({});

  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({ name: "", phone: "", role: "Host" });
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});

  const activeCount = staff.filter((s) => s.status === "Active").length;
  const invitedCount = staff.filter((s) => s.status === "Invited").length;

  function sendInvite(e: React.FormEvent): void {
    e.preventDefault();
    const parsed = inviteSchema.safeParse(invite);
    const errors: Record<string, string> = parsed.success ? {} : fieldErrors(parsed.error);
    if (!invite.email.trim()) errors.email = "Enter the staff member's work email — the invite link goes there.";
    const email = invite.email.trim().toLowerCase();
    if (!errors.email) {
      const existing = staff.find((s) => s.email.toLowerCase() === email);
      if (existing) {
        errors.email = existing.status === "Invited"
          ? `${existing.email} already has a pending invite — revoke it below before re-inviting.`
          : `${existing.name} already has a staff account with ${existing.email}.`;
      }
    }
    setInviteErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstInvalid(
        Object.fromEntries(Object.entries(errors).map(([k, v]) => [`invite-${k}`, v])),
        ["invite-email", "invite-role"],
      );
      return;
    }
    const fallback: StaffMember = {
      id: `st-${Date.now()}`, name: "Pending invite", firstName: "", lastName: "",
      role: invite.role, backendRoles: [], email,
      phone: "—", status: "Invited", rawStatus: "INVITED", lastActive: "Invite sent just now",
    };
    void inviteStaff(email, invite.role, fallback).then((r) => {
      setStaff((s) => [...s, { ...r.data, role: invite.role }]);
      setInvite({ email: "", role: "Host" });
      toast(`Invite sent to ${email} as ${invite.role}. They set their own password from the email link.`);
    }).catch((e) => setInviteErrors({ email: apiErrorMessage(e) }));
  }

  function revokeInvite(member: StaffMember): void {
    void deactivateStaff(member).then(() => {
      setStaff((s) => s.filter((x) => x.id !== member.id));
      toast(`Invite to ${member.email} revoked — the sign-up link no longer works.`);
    }).catch((e) => toast(apiErrorMessage(e), "error"));
  }
  function memberAction(member: StaffMember, action: "deactivate" | "reactivate" | "resend") {
    const fn = action === "deactivate" ? deactivateStaff : action === "reactivate" ? reactivateStaff : resendStaffInvite;
    void fn(member).then((r) => {
      replaceMember(r.data);
      toast(action === "deactivate" ? `${member.name} deactivated — all their sessions were revoked.`
        : action === "reactivate" ? `${member.name} reactivated.`
        : `Invite re-sent to ${member.email}.`);
    }).catch((e) => toast(apiErrorMessage(e), "error"));
  }

  function openEdit(member: StaffMember): void {
    setEditing(member);
    setEditForm({ name: member.name, phone: member.phone === "—" ? "" : member.phone, role: member.role });
    setEditErrors({});
  }

  function saveEdit(e: React.FormEvent): void {
    e.preventDefault();
    if (!editing) return;
    const parsed = editSchema.safeParse(editForm);
    if (!parsed.success) {
      const errors = fieldErrors(parsed.error);
      setEditErrors(errors);
      focusFirstInvalid(
        Object.fromEntries(Object.entries(errors).map(([k, v]) => [`edit-${k}`, v])),
        ["edit-name", "edit-phone", "edit-role"],
      );
      return;
    }
    void updateStaff(editing, parsed.data.name, parsed.data.phone, parsed.data.role).then((r) => {
      replaceMember(r.data);
      toast(`${parsed.data.name} updated — role is now ${parsed.data.role}.`);
      setEditing(null);
    }).catch((e) => toast(apiErrorMessage(e), "error"));
  }

  function revokeSession(session: Session) {
    setSessions((s) => s.filter((x) => x.id !== session.id));
    toast(`${session.person} signed out on ${session.device}. They will need to sign in again there.`);
  }

  const [revokingCurrent, setRevokingCurrent] = useState(false);
  async function revokeCurrentSession(): Promise<void> {
    // Configured mode has no sessions-list endpoint; the one real
    // revocation available is this device's own session via logout.
    setRevokingCurrent(true);
    await logout();
    toast("This device is signed out. Sign in again to continue.");
    router.push("/login");
  }

  function revokeOtherSessions() {
    const count = sessions.filter((s) => !s.current).length;
    setSessions((s) => s.filter((x) => x.current));
    toast(`Revoked ${count} other session${count === 1 ? "" : "s"} — only this browser stays signed in.`);
  }

  const columns = useMemo<ColumnDef<StaffMember, unknown>[]>(() => [
    {
      id: "Name", accessorKey: "name", header: "Name",
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="font-semibold">{row.original.name}</p>
          <p className="text-sm text-ink-muted">{formatPhone(row.original.phone)}</p>
        </div>
      ),
    },
    {
      id: "Role", accessorKey: "role", header: "Role",
      cell: ({ row }) => <Badge tone={row.original.role === "Owner" ? "gold" : "surface"}>{row.original.role}</Badge>,
    },
    {
      id: "Email", accessorKey: "email", header: "Email",
      cell: ({ row }) => { const [local, domain] = row.original.email.split("@"); return <span>{local}@<wbr />{domain}</span>; },
    },
    {
      id: "Status", accessorKey: "status", header: "Status",
      cell: ({ row }) => <Badge tone={STATUS_TONE[row.original.status]}>{row.original.status}</Badge>,
    },
    { id: "Last active", accessorKey: "lastActive", header: "Last active" },
    {
      id: "Actions", header: "Actions", enableSorting: false, enableHiding: false,
      cell: ({ row }) => row.original.status === "Invited" ? (
        <span className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => memberAction(row.original, "resend")}>
            <MailPlus className="size-4" aria-hidden /> Resend invite
          </Button>
          <Button size="sm" variant="secondary" onClick={() => revokeInvite(row.original)}>
            <UserX className="size-4" aria-hidden /> Revoke invite
          </Button>
        </span>
      ) : (
        <span className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => openEdit(row.original)}>
            <Pencil className="size-4" aria-hidden /> Edit
          </Button>
          {row.original.status === "Suspended" ? (
            <Button size="sm" variant="ghost" onClick={() => memberAction(row.original, "reactivate")}>Reactivate</Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => memberAction(row.original, "deactivate")}>Deactivate</Button>
          )}
        </span>
      ),
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], []);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <AdminHead
        eyebrow="Staff & access"
        title="Who can do what"
        line="Invite your team, keep roles tight, and sign out stray sessions. Nobody gets access you did not grant."
      />
      <LoadBanner loading={loading} error={loadError} isSample={isSample} onRetry={() => void load()} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Team members" value={String(staff.length)} note="Including pending invites" />
        <StatCard label="Active" value={String(activeCount)} note="Can sign in today" tone="good" />
        <StatCard label="Pending invites" value={String(invitedCount)} note="Waiting on sign-up" tone={invitedCount > 0 ? "warn" : undefined} />
        <StatCard label="Live sessions"
          value={sessionsPanelState({ isSample, sessionCount: sessions.length }).statValue}
          note={sessionsPanelState({ isSample, sessionCount: sessions.length }).statNote} />
      </div>

      <Panel title="Staff profiles">
        <DataTable data={staff} columns={columns} searchLabel="Search staff by name, role or email" searchPlaceholder="Search staff…" getRowId={(s) => s.id} />
        <LoadMore shown={staff.length} total={staffTotal}
          label="staff" pager={staffPager} />
      </Panel>

      <div className="grid gap-6 lg:grid-cols-5">
        <Panel title="Invite staff" className="lg:col-span-2">
          <form onSubmit={sendInvite} noValidate className="space-y-4">
            <Field id="invite-email" label="Work email" required error={inviteErrors.email}
              hint="The invite link expires in 7 days.">
              <TextInput id="invite-email" type="email" autoComplete="off" placeholder="name@emberandoak.example"
                value={invite.email} error={inviteErrors.email}
                onChange={(e) => setInvite((v) => ({ ...v, email: e.target.value }))} />
            </Field>
            <Field id="invite-role" label="Role" required error={inviteErrors.role}
              hint={ROLE_BLURB[invite.role]}>
              <SelectInput id="invite-role" value={invite.role} error={inviteErrors.role}
                onChange={(e) => {
                  const role = e.target.value;
                  if (isRole(role)) setInvite((v) => ({ ...v, role }));
                }}>
                {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </SelectInput>
            </Field>
            <Button type="submit" className="w-full sm:w-auto">
              <MailPlus className="size-4" aria-hidden /> Send invite
            </Button>
            {isSample && (
              <p className="text-sm text-ink-muted">
                Demo only — no email is actually sent. The pending invite appears in the table above.
              </p>
            )}
          </form>
        </Panel>

        <Panel title="Active sessions" className="lg:col-span-3"
          action={sessions.some((s) => !s.current) ? (
            <Button size="sm" variant="secondary" onClick={revokeOtherSessions}>
              <KeyRound className="size-4" aria-hidden /> Revoke all other sessions
            </Button>
          ) : undefined}>
          {sessions.length === 0 ? (
            <>
              <EmptyState icon={<MonitorSmartphone className="size-8" aria-hidden />}
                title={sessionsPanelState({ isSample, sessionCount: 0 }).emptyTitle}
                line={sessionsPanelState({ isSample, sessionCount: 0 }).emptyLine} />
              {sessionsPanelState({ isSample, sessionCount: 0 }).canRevokeCurrent && (
                <div className="mt-4 flex justify-center">
                  <Button size="sm" variant="secondary" loading={revokingCurrent}
                    onClick={() => void revokeCurrentSession()}>
                    <KeyRound className="size-4" aria-hidden /> Sign out this device
                  </Button>
                </div>
              )}
            </>
          ) : (
            <ul className="divide-y divide-line/70">
              {sessions.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {s.person}
                      {s.current && <Badge tone="success">This device</Badge>}
                    </p>
                    <p className="text-sm text-ink-muted">
                      {s.device} · {s.location} · started {s.started} · last seen {s.lastSeen}
                    </p>
                  </div>
                  {s.current ? (
                    <span className="text-sm text-ink-muted">Sign out from the account menu</span>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => revokeSession(s)}
                      aria-label={`Revoke session for ${s.person} on ${s.device}`}>
                      Revoke
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-sm text-ink-muted">
            {isSample
              ? "Revoking a session signs that device out immediately — use it for lost phones or people who have left."
              : "The backend has no live-sessions list yet. Deactivating a staff member above revokes all of their sessions immediately."}
          </p>
        </Panel>
      </div>

      <Panel title="Roles & permissions">
        <p className="mb-4 flex items-start gap-2 text-ink-muted">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-gold-text" aria-hidden />
          <span>
            <strong className="text-ink">Deny by default:</strong> every module starts at “No access”.
            A role only sees what is granted here — if it is not listed as View or Edit, it does not exist for them.
          </span>
        </p>

        <div className="hidden overflow-x-auto rounded-lg border border-line md:block">
          <table className="w-full border-collapse text-[15px]">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className={thCls}>Module</th>
                {ROLES.map((r) => <th scope="col" key={r} className={thCls}>{r}</th>)}
              </tr>
            </thead>
            <tbody>
              {MODULES.map((m) => (
                <tr key={m} className="border-b border-line/60 hover:bg-surface/60">
                  <th scope="row" className={cn(tdCls, "text-left font-medium")}>{m}</th>
                  {ROLES.map((r) => (
                    <td key={r} className={tdCls}>
                      <Badge tone={ACCESS_TONE[matrix[r][m]]}>{matrix[r][m]}</Badge>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 md:hidden">
          {ROLES.map((r) => (
            <div key={r} className="rounded-lg border border-line bg-surface/40 p-4">
              <p className="font-display text-lg font-semibold">{r}</p>
              <p className="mt-0.5 text-sm text-ink-muted">{ROLE_BLURB[r]}</p>
              <ul className="mt-3 space-y-1.5">
                {MODULES.map((m) => (
                  <li key={m} className="flex items-center justify-between gap-3 text-sm">
                    <span>{m}</span>
                    <Badge tone={ACCESS_TONE[matrix[r][m]]}>{matrix[r][m]}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <ul className="mt-4 grid gap-2 text-sm text-ink-muted sm:grid-cols-2">
          {ROLES.map((r) => (
            <li key={r}><strong className="text-ink">{r}:</strong> {ROLE_BLURB[r]}</li>
          ))}
        </ul>
      </Panel>

      {editing && (
        <Modal title={`Edit ${editing.name}`} onClose={() => setEditing(null)}>
          <form onSubmit={saveEdit} noValidate className="space-y-4">
            <Field id="edit-name" label="Full name" required error={editErrors.name}>
              <TextInput id="edit-name" autoComplete="off" value={editForm.name} error={editErrors.name}
                onChange={(e) => setEditForm((v) => ({ ...v, name: e.target.value }))} />
            </Field>
            <Field id="edit-phone" label="Phone" required error={editErrors.phone}
              hint="Used for shift alerts and sign-in recovery.">
              <TextInput id="edit-phone" type="tel" autoComplete="off" placeholder="+1 555 010 2211"
                value={editForm.phone} error={editErrors.phone}
                onChange={(e) => setEditForm((v) => ({ ...v, phone: e.target.value }))} />
            </Field>
            <Field id="edit-role" label="Role" required error={editErrors.role} hint={ROLE_BLURB[editForm.role]}>
              <SelectInput id="edit-role" value={editForm.role} error={editErrors.role}
                onChange={(e) => {
                  const role = e.target.value;
                  if (isRole(role)) setEditForm((v) => ({ ...v, role }));
                }}>
                {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
              </SelectInput>
            </Field>
            <p className="text-sm text-ink-muted">
              Email stays {editing.email} — ask them to change it from their own account so sign-in stays verified.
              {editing.role === "Owner" && editForm.role !== "Owner"
                ? " Removing the last Owner is blocked by the backend; add another Owner first."
                : ""}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Save changes</Button>
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
