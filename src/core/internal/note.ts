import { rasd } from './check.ts';
import { label } from './read/survey.ts';
import { csv, fileOf } from './read/table.ts';
export const types = {
  grid: 'coordinatesReplacedByGrid',
  month: 'generaliseDateToMonth',
  year: 'generaliseDateToYear',
  cut: 'withholdAttributes',
  locality: 'generaliseLocality',
  omit: 'withholdRecords',
};
export type Change = keyof typeof types;
export const fields =
  'treatmentID treatmentField verbatimTreatmentReason treatmentReason treatmentReasonIRI treatmentReasonSource treatmentType verbatimTreatmentType treatmentTypeIRI treatmentTypeSource treatmentDescription treatmentStartDate treatmentEndDate treatmentOrganization treatmentOrganizationID treatmentInEffect'.split(
    ' ',
  );
export function note(log: Map<Change, Set<string>>, date = '', org = '') {
  const treatments = [fields],
    joins = [['occurrenceID', 'treatmentID']];
  for (const [action, ids] of log) {
    const k = 'T' + treatments.length,
      reason = ['cut', 'year', 'month'].includes(action) ? 'exposureViaSurveyInformation' : 'speciesLocation',
      type = types[action];
    const field = {
      grid: 'decimalLatitude decimalLongitude',
      month: 'eventDate',
      year: 'eventDate',
      cut: 'attributes',
      omit: 'record',
      locality: 'locality',
    }[action];
    treatments.push([
      k,
      field,
      '',
      reason,
      rasd + 'reason/' + reason,
      'RASD v0.3',
      type,
      '',
      rasd + 'treatment/' + type,
      'RASD v0.3',
      ids.size + ' records',
      /^\d{4}-\d\d-\d\d$/.test(date) ? date : '',
      '',
      label(org),
      '',
      'true',
    ]);
    if (action !== 'omit') for (const id of ids) if (id && label(id) === id) joins.push([id, k]);
  }
  return [fileOf('treatment.csv', csv(treatments)), fileOf('occurrence-treatment.csv', csv(joins))];
}
