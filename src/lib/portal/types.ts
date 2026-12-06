/** Employee portal DTOs (B14 part A). */
export type PortalAccount = {
  organizationId: string;
  organizationName: string;
  organizationTimezone: string;
  employeeId: string;
  logoUrl: string | null;
};

export type PortalMe = {
  employeeId: string;
  firstName: string;
  lastName: string;
  position: string | null;
  department: string | null;
  hireDate: string;
  stage: string;
  managerName: string | null;
  hasReports: boolean;
  /** B14 part B: open approvals assigned to me and an active delegation to me (decision 28). */
  pendingApprovals: number;
  delegatedToMe: boolean;
  organization: {
    id: string;
    name: string;
    timezone: string;
    locale: "es" | "en";
    logoUrl: string | null;
  };
};
