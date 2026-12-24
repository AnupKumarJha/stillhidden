import { InputProblem } from '../types.ts';
// A missing input must stop the check before arithmetic or serialization.
// Never include the record, value or file name in an error.
export function required<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new InputProblem('format');
  return value;
}
