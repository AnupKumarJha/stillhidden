export type Level = 1 | 0.1 | 0.01 | 0.001; // degrees
export type Language = 'en' | 'es';
export type Stage = 'read' | 'columns' | 'links' | 'photos' | 'repair' | 'recheck';
export type Progress = (stage: Stage, done: number, total: number) => void;

export interface InputFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

export type ColumnRole =
  | 'occurrenceID'
  | 'scientificName'
  | 'decimalLatitude'
  | 'decimalLongitude'
  | 'coordinateUncertaintyInMeters'
  | 'eventDate'
  | 'eventTime'
  | 'recordedBy'
  | 'recordNumber'
  | 'associatedMedia'
  | 'eventID'
  | 'parentEventID'
  | 'locationID'
  | 'deploymentID'
  | 'organismID'
  | 'locality'
  | 'verbatimLocality'
  | 'habitat'
  | 'catalogNumber'
  | 'occurrenceRemarks';

export interface OpenOptions {
  dateOrder?: 'dmy' | 'mdy';
  /** What the comma in an uncertainty of "15,500" stands for. */
  comma?: 'thousands' | 'decimal';
  columns?: Partial<Record<ColumnRole, string>>;
  onProgress?: Progress;
}

/** A sentence for the user is explainProblem(problem, language). */
export interface Problem {
  code: ProblemCode; // a string union, one per row of section 3.11 and 3.3
  file: string;
  rows?: readonly number[]; // spreadsheet rows
  column?: string;
  stops: boolean;
}
export class InputProblem extends Error {
  readonly problem: Problem;
  constructor(code: ProblemCode, rows?: number[], column?: string) {
    super(code);
    this.problem = { code, rows, column, file: 'input', stops: true };
  }
}

/** Opaque. JSON.stringify(survey) gives the public fields below and nothing else. */
export interface Survey {
  readonly kind: 'table' | 'darwin-core-archive' | 'camera-trap-package' | 'photographs';
  readonly rows: number;
  readonly photographs: number;
  readonly species: readonly { name: string; rows: number; alreadyMarked: number }[];
  readonly columns: readonly { table: string; name: string; role: ColumnRole | null }[];
  readonly problems: readonly Problem[];
}
export interface Original {
  readonly matched: number;
  readonly unmatched: number;
}

export type DetectorNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type Severity = 'leak' | 'narrows' | 'look';
export interface CheckOptions {
  sensitive: readonly string[] | 'all';
  level?: Level;
  older?: Survey;
  original?: Original;
  onProgress?: Progress;
}
export interface Finding {
  readonly id: string; // "2-000030-time": detector, row, family
  readonly detector: DetectorNumber;
  readonly severity: Severity;
  readonly table: string;
  readonly row: number | null; // null for a whole-column or whole-file remark
  readonly columns: readonly string[];
  readonly reason: ReasonCode; // string union
  readonly helpers: number; // how many other rows help; never which
  readonly within: number | null; // metres
  readonly usuallyWithin: number | null; // metres
  readonly basis: 'this-file' | 'other-surveys' | 'written' | 'none';
  readonly measured: number | 'missed' | null; // reserved, always null in public results
  readonly finerThanBlur: boolean; // a leak whose distance may be withheld. Never a range
  readonly alreadyPublic: boolean;
  readonly leakType: { iri: string; label: string } | null;
  readonly repair: RepairCode | null; // string union
}
export interface SelfTest {
  tested: number;
  half: number;
  nineInTen: number;
  family: string;
  columns: readonly string[]; // the clue that did it
  samePlace: boolean; // half came back no farther off than the positions were recorded
}
export interface CheckResult {
  readonly toolVersion: string;
  readonly outcome: 'no-leak-found' | 'leaks-found' | 'inconclusive' | 'withheld'; // leaks-found if any leak or narrows
  readonly level: Level;
  readonly sensitiveRows: number;
  readonly openRows: number;
  readonly openUncertainty: number | null; // median stated by all open rows, a property of the file
  readonly rowsWithLeaks: number;
  /** Selected rows an older copy still gives away. 0 if only its files or headings do, null if nothing was found. */
  readonly alreadyPublicRows: number | null;
  readonly closest: number | null; // smallest within of any leak or narrows
  readonly findings: readonly Finding[];
  readonly detectors: readonly {
    number: DetectorNumber;
    ran: boolean;
    findings: number;
    whyNot?: NotRunCode;
  }[];
  readonly selfTest: SelfTest | null;
  readonly notChecked: readonly { code: NotCheckedCode; count?: number }[];
}

export type PlanName = 'links' | 'links-wider' | 'links-neighbours' | 'leave-out';
export interface Plan {
  readonly name: PlanName;
  readonly recommended: boolean;
  readonly reachesLevel: boolean; // false while an older copy still gives a row away
  readonly closestBefore: number | null;
  readonly closestAfter: number | null; // surroundings and strict links included
  readonly squareBefore: number | null; // median equivalent square side in metres
  readonly squareAfter: number | null;
  readonly leaksBefore: number; // selected rows given away by this file
  readonly leaksAfter: number;
  readonly alreadyPublicRows: number | null; // as in CheckResult. No plan can lower it
  readonly dates: { instant: number; day: number; month: number; year: number; withheld: number };
  readonly fieldsWithheld: Readonly<Record<string, number>>;
  readonly otherRowsChanged: number;
  readonly rowsLeftOut: number;
  readonly photographsCleaned: number;
  readonly rowsMoved: number; // hidden rows now shuffled together at the end of the table
  readonly passes: number;
}
export interface PlanOptions extends CheckOptions {
  salt: string;
  roundHeights?: boolean;
}

export interface Cleaned {
  readonly files: readonly InputFile[];
  readonly note: readonly InputFile[]; // treatment.csv, occurrence-treatment.csv
  readonly privateKey: InputFile | null;
  readonly recheck: CheckResult;
}

export type ProblemCode =
  | 'encoding-guessed'
  | 'width'
  | 'second-header'
  | 'position'
  | 'swapped'
  | 'comma'
  | 'uncertainty-unread'
  | 'date-contradiction'
  | 'date-order'
  | 'mixed-order'
  | 'clock'
  | 'empty'
  | 'format'
  | 'package'
  | 'size'
  | 'one'
  | 'original'
  | 'selection'
  | 'jpeg'
  | 'option'
  | 'date'
  | 'path'
  | 'repair';
export type ReasonCode =
  | 'written'
  | 'words'
  | 'equal'
  | 'mention'
  | 'order'
  | 'row-order'
  | 'gap'
  | 'time'
  | 'period'
  | 'repeat'
  | 'precision'
  | 'unblurred'
  | 'uncertainty'
  | 'surroundings'
  | 'photo'
  | 'unmatched'
  | 'offset'
  | 'height'
  | 'place'
  | 'older'
  | 'deployment'
  | 'overlap';
export type RepairCode =
  | 'redact'
  | 'cut'
  | 'name'
  | 'move'
  | 'reduce'
  | 'reuse'
  | 'grid'
  | 'strip'
  | 'round'
  | 'withdraw'
  | 'review';
export type NotRunCode =
  'no-open' | 'no-photo' | 'no-older' | 'no-table' | 'no-position' | 'no-match' | 'unreadable';
export type NotCheckedCode =
  | NotRunCode
  | 'dates'
  | 'few'
  | 'terrain'
  | 'outside'
  | 'pixels'
  | 'missing'
  | 'unsupported'
  | 'private-distance'
  | 'unmatched-original';
export const version = '0.1.0';
