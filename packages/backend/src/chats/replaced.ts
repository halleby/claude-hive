import { imagesAsWords } from "@hive/shared";

/** What a project chat's edit_idea replaced: only what changed. `waitedFor` holds titles, empty when it waited for nothing. */
export interface ReplacedIdea {
  title?: string;
  text?: string;
  waitedFor?: string[];
}

/** The replaced words, one field a line, for the chat's note and the tool's answer alike. */
export const replacedLines = ({ title, text, waitedFor }: ReplacedIdea): string[] => [
  ...(title !== undefined ? [`Title was: ${title}`] : []),
  ...(text !== undefined ? [`Text was: ${imagesAsWords(text)}`] : []),
  ...(waitedFor !== undefined ? [`Waited for: ${waitedFor.length ? waitedFor.map((t) => `“${t}”`).join(", ") : "nothing"}`] : []),
];
