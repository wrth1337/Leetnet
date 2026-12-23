import { characterCount, cleanText } from './text';
import { parseBerlinLocalTime, toBerlinLocalInput } from './schedule';

export const minimumPollOptions = 2;
export const maximumPollOptions = 8;
export const maximumPollQuestionLength = 200;
export const maximumPollOptionLength = 100;

export type PollProblem = 'poll-invalid' | 'poll-options' | 'poll-duplicate' | 'poll-end-past';

export type PollInput = { question: string; options: string[]; multiple: boolean; endsAt: Date | null };

// What the editor sends: unchecked fields of the form.
export type PollFields = { question: unknown; options: readonly unknown[]; multiple: unknown; endsAt: unknown };

const clean = (value: unknown) => (typeof value === 'string' ? cleanText(value) : '');
const fits = (text: string, maximum: number) => characterCount(text) <= maximum && !text.includes('\0');

// Empty answers are dropped, so a row left blank in the editor does no harm. Two answers that only differ in case
// would be indistinguishable on the ballot.
export function normalizePollInput(fields: PollFields): PollInput | PollProblem {
  const question = clean(fields.question);
  if (!question || !fits(question, maximumPollQuestionLength)) return 'poll-invalid';
  const options = (Array.isArray(fields.options) ? fields.options : []).map(clean).filter((option) => option !== '');
  if (options.length < minimumPollOptions || options.length > maximumPollOptions) return 'poll-options';
  if (!options.every((option) => fits(option, maximumPollOptionLength))) return 'poll-invalid';
  if (new Set(options.map((option) => option.toLocaleLowerCase('en-US'))).size !== options.length) return 'poll-duplicate';
  let endsAt: Date | null = null;
  if (typeof fields.endsAt === 'string' && fields.endsAt !== '') {
    endsAt = parseBerlinLocalTime(fields.endsAt);
    if (!endsAt) return 'poll-invalid';
  }
  return { question, options, multiple: fields.multiple === 'on', endsAt };
}

export const isPollEnded = (endsAt: Date | null, now: Date) => endsAt !== null && endsAt.getTime() <= now.getTime();

// A new or changed end has to lie ahead. The editor shows the end to the minute, so an end that is unchanged to the
// minute (for example one set by "Close", to the second) is not a change.
export function pollEndInPast(endsAt: Date | null, stored: Date | null, now: Date): boolean {
  if (!endsAt) return false;
  if (stored && toBerlinLocalInput(stored) === toBerlinLocalInput(endsAt)) return false;
  return endsAt.getTime() <= now.getTime();
}

// Question, answers (in their order) and the way of choosing: what is fixed once a vote exists.
export function samePollContent(
  a: Pick<PollInput, 'question' | 'options' | 'multiple'>, b: Pick<PollInput, 'question' | 'options' | 'multiple'>,
): boolean {
  return a.question === b.question && a.multiple === b.multiple
    && a.options.length === b.options.length && a.options.every((option, index) => option === b.options[index]);
}

// A poll as the editor shows it. `endsAt` is the wall clock a datetime-local field spells, `locked`: a vote exists, so
// question and answers are fixed.
export type PollForEditor = {
  question: string; options: string[]; multiple: boolean; endsAt: string | null; locked: boolean; ended: boolean;
};

// A poll as a voter sees it. `votes` of an answer and `voters` are null until the viewer may see the result: after the
// own vote or once the poll has ended. Nobody learns who voted, so the view holds counts and the viewer's own choice only.
export type PollView = {
  question: string;
  multiple: boolean;
  // Voting is over: the end has passed or the announcement is withdrawn.
  ended: boolean;
  endsAt: string | null;
  options: { id: string; label: string; votes: number | null; own: boolean }[];
  voters: number | null;
};

// The result shows after the own vote or when the poll is over, so nobody is steered by an early lead.
export const showsResult = (ended: boolean, voted: boolean) => ended || voted;

export type VoteProblem = 'vote-invalid';

// The answers a vote chooses: known answers of this poll, each once, exactly one unless several are allowed.
export function normalizeVote(chosen: readonly unknown[], answers: readonly string[], multiple: boolean): string[] | VoteProblem {
  const ids = [...new Set(chosen.filter((id): id is string => typeof id === 'string'))];
  if (ids.length === 0 || (!multiple && ids.length !== 1) || chosen.length > answers.length) return 'vote-invalid';
  return ids.every((id) => answers.includes(id)) ? ids : 'vote-invalid';
}

// Share of the voters that chose an answer, in whole percent. With several answers allowed the shares exceed 100 together.
export const percentOfVoters = (votes: number, voters: number) => (voters === 0 ? 0 : Math.round((votes / voters) * 100));
