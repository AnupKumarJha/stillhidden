import { randomBytes } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  applyPlan,
  checkSurvey,
  explainProblem,
  type InputFile,
  InputProblem,
  type Language,
  type Level,
  openOriginal,
  openSurvey,
  type PlanName,
  planRepairs,
  writeReport,
} from '../core/index.ts';
import { openRelated } from '../core/internal/read/survey.ts';
import { required } from '../core/internal/required.ts';
import { groups } from '../proof/checks.ts';
import { runAll, summarise } from '../proof/harness.ts';

const help = `stillhidden columns FILE
stillhidden check FILE --sensitive NAME [--level 1|0.1|0.01|0.001]
stillhidden fix FILE --sensitive NAME --out NEW_DIRECTORY [--plan recommended|links|links-wider|links-neighbours|leave-out]
stillhidden proof
--all | --sensitive NAME (repeatable) | --sensitive-file LIST.txt
--original FILE --older FILE --photos DIR --dates dmy|mdy --comma thousands|decimal --column role=name
--report NEW_FILE --lang en|es --format text|json|csv --round-heights
One local dataset. Exit 0 no leak found or selected records omitted, 1 leaks, 2 input error or inconclusive, 3 written, but a leak or an older copy that gives rows away remains.
Keep PRIVATE- files off the public portal.`;
function local(path: string) {
  if (!path || /^(?:\w+:|\/\/)/.test(path)) throw new InputProblem('one');
  return path;
}
function files(path: string): InputFile[] {
  const stat = lstatSync(local(path));
  if (stat.isDirectory())
    return readdirSync(path)
      .filter((n) => !n.startsWith('.'))
      .sort()
      .map((name) => {
        const file = join(path, name);
        if (!lstatSync(file).isFile()) throw new InputProblem('one');
        return { name, bytes: readFileSync(file) };
      });
  if (!stat.isFile()) throw new InputProblem('path');
  return [{ name: basename(path), bytes: readFileSync(path) }];
}
let language: Language = 'en';
async function main() {
  const str = { type: 'string' } as const,
    multi = { ...str, multiple: true } as const,
    flag = { type: 'boolean' } as const;
  const {
    positionals: [cmd, path, ...rest],
    values: v,
  } = parseArgs({
    allowPositionals: true,
    options: {
      help: flag,
      all: flag,
      'round-heights': flag,
      sensitive: multi,
      'sensitive-file': str,
      column: multi,
      dates: str,
      comma: str,
      level: str,
      original: str,
      older: str,
      photos: str,
      lang: str,
      format: str,
      report: str,
      out: str,
      plan: str,
    },
  });
  if (v.lang === 'es') language = 'es';
  if (v.help || !cmd) {
    console.log(
      language === 'es'
        ? help.split('One local dataset.')[0] +
            'Un conjunto de datos local. Salida 0 sin fugas detectadas o registros omitidos, 1 fugas, 2 error o resultado no concluyente, 3 copia escrita, pero queda una fuga o una copia anterior que revela filas.\nNo publiques archivos PRIVATE-. Traducción automática pendiente de revisión.'
        : help,
    );
    return;
  }
  if (rest.length) throw new InputProblem('one');
  if (cmd === 'proof' && !path) {
    const s = summarise(await runAll(groups));
    console.log(s);
    process.exitCode = s.error + s.fail ? 1 : 0;
    return;
  }
  const format = v.format ?? 'text',
    dateOrder = v.dates;
  if (
    !path ||
    !['columns', 'check', 'fix'].includes(cmd) ||
    (format !== 'text' && format !== 'json' && format !== 'csv') ||
    (dateOrder && dateOrder !== 'mdy' && dateOrder !== 'dmy') ||
    (v.comma && v.comma !== 'thousands' && v.comma !== 'decimal') ||
    (v.lang && v.lang !== 'es' && v.lang !== 'en')
  )
    throw new InputProblem('option');
  const columns = Object.fromEntries((v.column ?? []).map((x) => x.split('=')));
  const survey = openSurvey([...files(path), ...(v.photos ? files(v.photos) : [])], {
    dateOrder: dateOrder === 'dmy' || dateOrder === 'mdy' ? dateOrder : undefined,
    comma: v.comma === 'thousands' || v.comma === 'decimal' ? v.comma : undefined,
    columns,
  });
  if (cmd === 'columns') {
    console.log(JSON.stringify(survey, null, 2));
    return;
  }
  const names = [
    ...(v.sensitive ?? []),
    ...(v['sensitive-file']
      ? readFileSync(local(v['sensitive-file']), 'utf8').split(/\r?\n/).filter(Boolean)
      : []),
  ];
  const o = {
    sensitive: v.all ? ('all' as const) : names,
    level: v.level ? (Number(v.level) as Level) : undefined,
    original: v.original ? openOriginal(files(v.original), survey) : undefined,
    older: v.older ? openRelated(files(v.older), survey) : undefined,
    salt: randomBytes(24).toString('hex'),
    roundHeights: v['round-heights'],
  };
  let result = checkSurvey(survey, o);
  for (const p of survey.problems) console.error(explainProblem(p, language));
  process.exitCode = result.outcome === 'leaks-found' ? 1 : result.outcome === 'inconclusive' ? 2 : 0;
  if (cmd === 'fix') {
    if (!v.out) throw new InputProblem('option');
    const plan =
      !v.plan || v.plan === 'recommended'
        ? required(planRepairs(survey, o).find((p) => p.recommended)).name
        : (v.plan as PlanName);
    const output = applyPlan(survey, plan, o);
    const dir = local(v.out);
    mkdirSync(dir, { mode: 0o700 });
    for (const file of [...output.files, ...output.note, ...(output.privateKey ? [output.privateKey] : [])]) {
      const dest = join(dir, file.name);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, file.bytes, { mode: 0o600, flag: 'wx' });
    }
    if (output.privateKey)
      console.error(
        language === 'es'
          ? 'Conserva PRIVATE-identifiers.csv. No lo publiques.'
          : 'Keep PRIVATE-identifiers.csv. Do not publish it.',
      );
    const prior = output.recheck.findings.some((f) => f.alreadyPublic);
    if (prior)
      console.error(
        language === 'es'
          ? 'Pide la retirada de la copia anterior.'
          : 'Ask the portal to withdraw the older copy.',
      );
    result = output.recheck;
    process.exitCode = result.outcome === 'leaks-found' || result.outcome === 'inconclusive' ? 3 : 0;
  }
  const report = writeReport(result, { language, format });
  if (v.report) writeFileSync(local(v.report), report, { flag: 'wx', mode: 0o600 });
  else console.log(report);
}
main().catch((e) => {
  const { problem } = e instanceof InputProblem ? e : new InputProblem('option');
  console.error(explainProblem(problem, language));
  if (problem.code === 'comma') console.error('--comma thousands | --comma decimal');
  if (problem.code === 'date-order') console.error('--dates dmy | --dates mdy');
  process.exitCode = 2;
});
