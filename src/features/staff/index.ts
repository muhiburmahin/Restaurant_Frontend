/** Staff profiles, invites, roles/permissions/RBAC, sessions — dashboard/staff + settings roles. */
export {};
export {
  accessMatrix, deactivateStaff, fetchPermissions, fetchRoles, fetchStaff, inviteStaff,
  reactivateStaff, resendStaffInvite, updateStaff, type AdminStaff,
  type StaffRoleLabel,
} from "@/features/admin/api";
