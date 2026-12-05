/** Org chart (B13 part A): minimal, non-sensitive fields of one active employee. */
export type OrgChartPerson = {
  id: string;
  fullName: string;
  position: string | null;
  departmentId: string;
  departmentName: string;
  /** "City, Country" or whichever part exists. */
  location: string | null;
  managerId: string | null;
};

export type OrgChartData = { people: OrgChartPerson[] };
