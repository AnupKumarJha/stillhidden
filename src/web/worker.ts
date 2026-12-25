import {
  applyPlan,
  type CheckResult,
  checkSurvey,
  type InputFile,
  InputProblem,
  type Language,
  type OpenOptions,
  openOriginal,
  openSurvey,
  type PlanName,
  type PlanOptions,
  type Progress,
  planRepairs,
  type Survey,
  writeReport,
} from '../core/index.ts';
import { zip } from '../core/internal/read/archive.ts';
import { openRelated, selection, state } from '../core/internal/read/survey.ts';
import { required } from '../core/internal/required.ts';
export type Request = {
  action: 'open' | 'check' | 'plans' | 'apply' | 'level' | 'report';
  files?: File[];
  settings?: OpenOptions;
  sensitive?: string[] | 'all';
  level?: PlanOptions['level'];
  round?: boolean;
  older?: File[];
  original?: File[];
  photos?: File[];
  plan?: PlanName;
  lang?: Language;
  date?: string;
};
export type Response = {
  progress?: [string, number, number];
  problem?: InputProblem['problem'];
  survey?: Survey;
  result?: CheckResult;
  plans?: ReturnType<typeof planRepairs>;
  level?: number;
  downloads?: Record<string, Blob>;
  key?: Blob;
  note?: Blob;
  report?: Blob;
};
async function read(files: File[] = []) {
  return Promise.all(
    files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })),
  );
}
const send = (message: Response) => postMessage(message);
const progress: Progress = (stage, n, m) => send({ progress: [stage, n, m] });
function blob(files: readonly InputFile[]) {
  return new Blob([new Uint8Array(files.length === 1 ? required(files[0]).bytes : zip(files))]);
}
let survey: Survey,
  options: PlanOptions,
  result: CheckResult,
  inputs: File[] = [],
  settings: OpenOptions = {};
self.onmessage = async ({ data: r }: { data: Request }) => {
  try {
    if (r.action === 'open') {
      inputs = r.files ?? inputs;
      settings = r.settings ?? {};
      survey = openSurvey(await read(inputs), { ...settings, onProgress: progress });
      send({ survey });
      return;
    }
    if (r.action === 'level') {
      send({ level: selection(state(survey), { sensitive: required(r.sensitive) }).level });
      return;
    }
    if (r.action === 'check') {
      survey = openSurvey(await read([...inputs, ...(r.photos ?? [])]), {
        ...settings,
        onProgress: progress,
      });
      options = {
        salt: crypto.getRandomValues(new Uint32Array(6)).join('-'),
        sensitive: required(r.sensitive),
        level: r.level,
        roundHeights: r.round,
        onProgress: progress,
        older: r.older?.length ? openRelated(await read(r.older), survey) : undefined,
        original: r.original?.length ? openOriginal(await read(r.original), survey) : undefined,
      };
      result = checkSurvey(survey, options);
      send({ result });
      return;
    }
    if (r.action === 'plans') {
      send({ plans: planRepairs(survey, options) });
      return;
    }
    if (r.action === 'report') {
      send({
        report: new Blob([writeReport(result, { format: 'text', language: required(r.lang), date: r.date })]),
      });
      return;
    }
    const output = applyPlan(survey, required(r.plan), options);
    const ext =
      output.files.length === 1 ? (required(output.files[0]).name.split('.').at(-1) ?? 'zip') : 'zip';
    result = output.recheck;
    send({
      result,
      downloads: output.files.length ? { [`survey.${ext}`]: blob(output.files) } : {},
      note: blob(output.note),
      key: output.privateKey ? blob([output.privateKey]) : undefined,
    });
  } catch (e) {
    send({ problem: (e instanceof InputProblem ? e : new InputProblem('format')).problem });
  }
};
