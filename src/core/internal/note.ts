import { rasd } from './check.ts';
import { label } from './read/survey.ts';
import { csv, fileOf } from './read/table.ts';
export const types = {
  grid: 'coordinatesReplacedByGrid',
  month: 'generaliseDateToMonth',
  year: 'generaliseDateToYear',
  cut: 'withholdAttributes',
  order: 'withholdAttributes',
  locality: 'generaliseLocality',
  omit: 'withholdRecords',
};
export type Change = keyof typeof types;
export const fields =
  'treatmentID treatmentField verbatimTreatmentReason treatmentReason treatmentReasonIRI treatmentReasonSource treatmentType verbatimTreatmentType treatmentTypeIRI treatmentTypeSource treatmentDescription treatmentStartDate treatmentEndDate treatmentOrganization treatmentOrganizationID treatmentInEffect'.split(
    ' ',
  );
/**
 * The note is published beside the survey. It must not list records in the order they came, nor name a record
 * without an identifier by its old row number. `published` gives the identifier each record has now.
 */
export function note(
  log: Map<Change, Set<string>>,
  published: ReadonlyMap<string, string>,
  date = '',
  org = '',
) {
  const treatments = [fields],
    joins = [['occurrenceID', 'treatmentID']];
  for (const [action, ids] of log) {
    const k = `T${treatments.length}`,
      reason = ['cut', 'order', 'year', 'month'].includes(action)
        ? 'exposureViaSurveyInformation'
        : 'speciesLocation',
      type = types[action];
    const field = {
      grid: 'decimalLatitude decimalLongitude',
      month: 'eventDate',
      year: 'eventDate',
      cut: 'attributes',
      omit: 'record',
      order: 'row order',
      locality: 'locality',
    }[action];
    treatments.push([
      k,
      field,
      '',
      reason,
      `${rasd}reason/${reason}`,
      'RASD v0.3',
      type,
      '',
      `${rasd}treatment/${type}`,
      'RASD v0.3',
      action === 'order'
        ? `${ids.size} records moved to the end of the table and shuffled. Their place in the file no longer shows when or where they were recorded.`
        : `${ids.size} records`,
      /^\d{4}-\d\d-\d\d$/.test(date) ? date : '',
      '',
      label(org),
      '',
      'true',
    ]);
    if (action === 'omit') continue;
    const names = [...ids].map((from) => published.get(from) ?? '').filter((id) => id && label(id) === id);
    for (const id of names.sort()) joins.push([id, k]);
  }
  return [fileOf('treatment.csv', csv(treatments)), fileOf('occurrence-treatment.csv', csv(joins))];
}
