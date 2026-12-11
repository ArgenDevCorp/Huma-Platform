/**
 * Stage rules of the vacancy editor (ATS-09). The database enforces the same ones
 * (recruiting_save_stage, recruiting_delete_stage).
 */
import type { RecruitingJobDetail } from "./contracts";

type Stage = Pick<RecruitingJobDetail["stages"][number], "id" | "type">;
export type StageType = Stage["type"];

const REGULAR: readonly StageType[] = ["screening", "interview", "offer"];
const FINAL: readonly StageType[] = ["hired", "rejected"];

/**
 * Types offered for a new stage: the regular ones, plus Contratada or Descartada only while the
 * vacancy has none of that kind (old vacancies created before the suggested circuit).
 */
export function newStageTypes(stages: readonly Stage[]): StageType[] {
  return [...REGULAR, ...FINAL.filter((type) => !stages.some((stage) => stage.type === type))];
}

/**
 * Whether the editor offers "Eliminar etapa". "Recibida" and the only final stage of its kind
 * stay; the database also refuses a stage with applications or history ("stage_in_use").
 */
export function stageDeletable(stage: Stage, stages: readonly Stage[]): boolean {
  if (stage.type === "applied") return false;
  if (FINAL.includes(stage.type))
    return stages.some((other) => other.type === stage.type && other.id !== stage.id);
  return true;
}
