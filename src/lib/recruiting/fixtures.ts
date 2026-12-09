import type {
  ApplicationHistoryEntry,
  RecruitingApplication,
  RecruitingCandidate,
  RecruitingJob,
  RecruitingJobDetail,
} from "./contracts";

const fixtureTime = "2030-01-10T12:00:00.000Z";

export const recruitingFixtureOrganizations = {
  north: "10000000-0000-4000-8000-000000000001",
  south: "10000000-0000-4000-8000-000000000002",
} as const;

const northJobId = "20000000-0000-4000-8000-000000000001";
const secondNorthJobId = "20000000-0000-4000-8000-000000000002";
const southJobId = "20000000-0000-4000-8000-000000000003";
const appliedId = "30000000-0000-4000-8000-000000000001";
const interviewId = "30000000-0000-4000-8000-000000000002";
const secondAppliedId = "30000000-0000-4000-8000-000000000003";
const southAppliedId = "30000000-0000-4000-8000-000000000004";

export const recruitingFixtureJob: RecruitingJobDetail = {
  id: northJobId,
  orgId: recruitingFixtureOrganizations.north,
  title: "Vacante de prueba norte",
  status: "open",
  capacity: 2,
  updatedAt: fixtureTime,
  stages: [
    { id: appliedId, jobId: northJobId, name: "Ingreso", type: "applied", position: 0 },
    { id: interviewId, jobId: northJobId, name: "Entrevista", type: "interview", position: 1 },
  ],
};

export const recruitingFixtureJobs: RecruitingJob[] = [
  recruitingFixtureJob,
  {
    id: secondNorthJobId,
    orgId: recruitingFixtureOrganizations.north,
    title: "Segunda vacante de prueba norte",
    status: "open",
    capacity: 1,
    updatedAt: fixtureTime,
  },
  {
    id: southJobId,
    orgId: recruitingFixtureOrganizations.south,
    title: "Vacante de prueba sur",
    status: "open",
    capacity: 1,
    updatedAt: fixtureTime,
  },
];

export const recruitingFixtureCandidates: RecruitingCandidate[] = [
  {
    id: "40000000-0000-4000-8000-000000000001",
    orgId: recruitingFixtureOrganizations.north,
    firstName: "Candidatura",
    lastName: "Sintética Norte",
    email: "candidatura-norte@example.invalid",
  },
  {
    id: "40000000-0000-4000-8000-000000000002",
    orgId: recruitingFixtureOrganizations.south,
    firstName: "Candidatura",
    lastName: "Sintética Sur",
  },
];

const northCandidate = recruitingFixtureCandidates[0];
const southCandidate = recruitingFixtureCandidates[1];
const firstApplicationId = "50000000-0000-4000-8000-000000000001";

export const recruitingFixtureApplications: RecruitingApplication[] = [
  {
    id: firstApplicationId,
    orgId: northCandidate.orgId,
    jobId: northJobId,
    candidateId: northCandidate.id,
    stageId: interviewId,
    status: "active",
    version: 2,
    updatedAt: "2030-01-10T12:05:00.000Z",
    source: "manual",
  },
  {
    id: "50000000-0000-4000-8000-000000000002",
    orgId: northCandidate.orgId,
    jobId: secondNorthJobId,
    candidateId: northCandidate.id,
    stageId: secondAppliedId,
    status: "active",
    version: 1,
    updatedAt: fixtureTime,
  },
  {
    id: "50000000-0000-4000-8000-000000000003",
    orgId: southCandidate.orgId,
    jobId: southJobId,
    candidateId: southCandidate.id,
    stageId: southAppliedId,
    status: "active",
    version: 1,
    updatedAt: fixtureTime,
  },
];

export const recruitingFixtureHistory: ApplicationHistoryEntry[] = [
  {
    id: "60000000-0000-4000-8000-000000000001",
    applicationId: firstApplicationId,
    occurredAt: fixtureTime,
    applicationVersion: 1,
    type: "application.created",
    stageId: appliedId,
  },
  {
    id: "60000000-0000-4000-8000-000000000002",
    applicationId: firstApplicationId,
    occurredAt: "2030-01-10T12:05:00.000Z",
    applicationVersion: 2,
    type: "application.stage_changed",
    fromStageId: appliedId,
    toStageId: interviewId,
  },
];
