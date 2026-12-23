/**
 * The last idea project (docs/changelog/2026-12-23-new-idea-remembers-its-last-project.md): the project of the last idea
 * New idea added in this browser, kept like the theme and the last chat. No hook: the form reads it once each time it
 * opens, and writes it on a successful add. A value storage refused is kept in this module for the rest of the visit.
 */

export const LAST_IDEA_PROJECT_KEY = "hive.lastIdeaProject";

/** The project id a refused write left behind for this visit, or null. A write storage takes clears it. */
let refused: string | null = null;

/** The project id, or null: a missing or empty value and a storage that throws read as nothing remembered. */
export function readLastIdeaProject(): string | null {
  if (refused !== null) return refused;
  try {
    return localStorage.getItem(LAST_IDEA_PROJECT_KEY) || null;
  } catch {
    return null;
  }
}

export function rememberIdeaProject(projectId: string) {
  try {
    localStorage.setItem(LAST_IDEA_PROJECT_KEY, projectId);
    refused = null;
  } catch {
    refused = projectId;
  }
}
