import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router";
import { sortWaits, stillWaits, waitsLeft, type WaitLink, type WaitOption } from "@hive/shared";
import { api } from "../api/client";
import { usePhoneWidth } from "./phone";
import { Button } from "./ui/Button";
import { Icon } from "./ui/Icon";
import { ProjectMark } from "./ui/ProjectMark";
import { TextField } from "./ui/TextField";
import { laneName, WaitFrom, WaitWhere } from "./WaitParts";
import styles from "./WaitsForPicker.module.css";

export interface WaitsForPickerProps {
  /** The project the idea is in; null until one is chosen, which disables the picker. */
  projectId: string | null;
  /** The idea being edited, so the server leaves it out and flags the cards that wait for it; left out for a new idea. */
  forCard?: string;
  /** The picked cards, in `sortWaits`' order. */
  value: readonly WaitLink[];
  onChange(links: WaitLink[]): void;
  /** The line under the picker; false leaves it out, as Make it phases' phase 1 does. */
  note?: boolean;
  /** Greyed while the form it sits in is held or sending. */
  disabled?: boolean;
  /**
   * The idea's saved links as the live card has them now. A picked card that is one of them reads its lane from here,
   * and the options are fetched again when one of those lanes changes, so a card that lands while the form is open reads
   * on main.
   */
  current?: readonly WaitLink[];
  /** The rows' titles link to their cards: the card page only, since the other forms hold no router link to a card. */
  links?: boolean;
  /** New idea drops over the page, so its list is the shorter one. */
  short?: boolean;
}

const optionLink = ({ id, title, lane, project, landed }: WaitOption): WaitLink => ({
  id, title, lane, project, ...(landed ? { landed } : {}),
});

/**
 * What Start waits for, as the line under the picker says it (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md,
 * Choosing the cards). "ready" is the line with the done circle in front.
 */
function noteFor(links: readonly WaitLink[]): string | { ready: string } {
  const count = links.length;
  if (count === 0) return "Pick the cards this idea builds on, and Start waits until they're on main.";
  const left = waitsLeft(links);
  if (count === 1) {
    const link = links[0]!;
    if (left.length === 0) return { ready: link.title === null ? "The card it waited for is on main" : `${link.title} is on main` };
    return `Start waits until “${link.title}” is on main. It's in ${laneName(link.lane!)} now.`;
  }
  const all = count === 2 ? "both" : `all ${count}`;
  if (left.length === 0) return { ready: `${all === "both" ? "Both" : "All " + count} cards are on main` };
  const landed = count - left.length;
  return `Start waits until ${all} are on main.${landed ? ` ${landed} ${landed === 1 ? "is" : "are"} now.` : ""}`;
}

/**
 * What an idea waits for (docs/specs/2026-12-10-ideas-that-wait-for-several-cards-across.md, Choosing the cards): the
 * picked cards as rows, and a list to tick more from, searchable, grouped by project, of any project. A card that waits
 * for this idea is greyed, so the picker and the server's 409 can't disagree. A pick missing from the list, a card that
 * has landed since or is gone, stays as a row.
 */
export function WaitsForPicker({
  projectId, forCard, value, onChange, note = true, disabled = false, current = [], links = false, short = false,
}: WaitsForPickerProps) {
  const [options, setOptions] = useState<WaitOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const labelId = useId();
  const phone = usePhoneWidth();
  const searchRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  // The fetch is keyed by the saved links' lanes, so a card that lands while the form is open reads on main.
  const savedLanes = current.map((link) => `${link.id}:${link.lane ?? ""}`).join(",");
  useEffect(() => {
    setOptions(null);
    setError(null);
    if (!projectId) return;
    let alive = true;
    api
      .waitOptions(projectId, forCard)
      .then((answer) => {
        if (alive) setOptions(answer.options);
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, [projectId, forCard, savedLanes]);

  // The list opens with the cursor in its search, but not on a phone, where the keyboard would cover the list.
  useEffect(() => {
    if (open && !phone) searchRef.current?.focus({ preventScroll: true });
    if (open) searchRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [open, phone]);
  // Closed by Done or Esc, the cursor goes back to the button that opened it.
  useEffect(() => {
    if (!open && refocus.current) {
      refocus.current = false;
      toggleRef.current?.focus({ preventScroll: true });
    }
  }, [open]);
  useEffect(() => {
    if (!projectId) setOpen(false);
  }, [projectId]);

  function close() {
    refocus.current = true;
    setOpen(false);
  }
  // Esc closes the list and nothing around it: on the window in the capture phase, before Edit's or New idea's own Esc.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  // The live link wins, then the fetched option, then the copy that was picked.
  const resolve = useMemo(() => {
    const live = new Map(current.map((link) => [link.id, link]));
    const listed = new Map((options ?? []).map((option) => [option.id, option]));
    return (link: WaitLink): WaitLink => {
      const saved = live.get(link.id);
      if (saved) return saved;
      const option = listed.get(link.id);
      return option ? optionLink(option) : link;
    };
  }, [current, options]);
  // Home's order, as the options come: the idea's own project first, then the rest.
  const order = useMemo(() => [...new Set((options ?? []).map((option) => option.project.id))], [options]);
  const sorted = (links: WaitLink[]) => sortWaits(links, projectId ?? "", order);
  // Sorted again here, so a card that lands, or a change of New idea's project, moves its row.
  const picked = sorted(value.map(resolve));

  const add = (option: WaitOption) => onChange(sorted([...picked, optionLink(option)]));
  const remove = (id: string) => onChange(picked.filter((link) => link.id !== id));
  const pickedIds = new Set(value.map((link) => link.id));

  const needle = query.trim().toLowerCase();
  const groups: { project: WaitOption["project"]; options: WaitOption[] }[] = [];
  for (const option of options ?? []) {
    if (needle && !option.title.toLowerCase().includes(needle) && !option.project.name.toLowerCase().includes(needle)) continue;
    const group = groups.find((g) => g.project.id === option.project.id);
    if (group) group.options.push(option);
    else groups.push({ project: option.project, options: [option] });
  }

  // Enter in the search field or on a tick saves nothing: one-line fields keep the browser's Enter, which would send
  // the form around the picker.
  const noEnter = (event: KeyboardEvent) => {
    if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") event.preventDefault();
  };

  const line = !projectId
    ? "Choose a project first."
    : error
      ? `The cards couldn't be loaded: ${error}`
      : !note
        ? null
        : noteFor(picked);
  const off = disabled || !projectId;

  return (
    <div
      className={styles.picker}
      role="group"
      aria-labelledby={labelId}
      data-takes-escape={open || undefined}
      data-short={short || undefined}
    >
      <span id={labelId} className={styles.label}>
        Waits for
      </span>
      <div className={styles.box}>
        {open ? (
          <div onKeyDown={noEnter}>
            <TextField
              ref={searchRef}
              className={styles.search}
              aria-label="Find a card"
              placeholder="Find a card or a project"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <div className={styles.list}>
              {options === null && !error ? (
                <p className={styles.none}>Loading…</p>
              ) : groups.length === 0 ? (
                <p className={styles.none}>{needle ? `No card matches “${query.trim()}”.` : "No cards to pick."}</p>
              ) : (
                groups.map(({ project, options: inProject }) => (
                  <div key={project.id} role="group" aria-label={project.name}>
                    <div className={styles.group}>
                      <ProjectMark color={project.color} icon={project.icon} size="sm" />
                      <span>{project.name}</span>
                      {project.id === projectId ? <span className={styles.own}>this project</span> : null}
                    </div>
                    {inProject.map((option) => {
                      const hint = `${option.id}-hint`;
                      return (
                        <label key={option.id} className={styles.option} data-loop={option.loop || undefined}>
                          <input
                            type="checkbox"
                            aria-label={option.title}
                            aria-describedby={`${labelId}${hint}`}
                            checked={pickedIds.has(option.id)}
                            disabled={option.loop || disabled}
                            onChange={(event) => (event.target.checked ? add(option) : remove(option.id))}
                          />
                          <span className={styles.name}>{option.title}</span>
                          <span id={`${labelId}${hint}`} className={styles.where}>
                            {option.loop ? <span className={styles.loop}>waits for this idea</span> : <WaitWhere link={optionLink(option)} />}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                ))
              )}
            </div>
            <div className={styles.foot}>
              <span aria-live="polite">
                {value.length === 0 ? "No cards picked" : `${value.length} ${value.length === 1 ? "card" : "cards"} picked`}
              </span>
              <Button compact onClick={close}>
                Done
              </Button>
            </div>
          </div>
        ) : (
          <>
            {picked.length > 0 ? (
              <ul className={styles.rows}>
                {picked.map((link) => (
                  <li key={link.id} className={styles.row} data-main={!stillWaits(link) || undefined}>
                    <span className={styles.name}>
                      <WaitName link={link} ownId={projectId} linked={links} />
                    </span>
                    <WaitWhere link={link} />
                    <button
                      type="button"
                      className={styles.remove}
                      disabled={disabled}
                      aria-label={`Remove ${link.title ?? "the deleted card"}`}
                      onClick={() => remove(link.id)}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <button
              ref={toggleRef}
              type="button"
              className={styles.toggle}
              data-add={picked.length > 0 || undefined}
              aria-expanded={false}
              disabled={off}
              onClick={() => {
                setQuery("");
                setOpen(true);
              }}
            >
              {picked.length > 0 ? "Add a card" : "Nothing"}
              <Icon name="controls.expand" size="md" />
            </button>
          </>
        )}
      </div>
      {line && (
        <p className={styles.note} data-error={error ? true : undefined}>
          {typeof line === "string" ? (
            line
          ) : (
            <span className={styles.ready}>
              <Icon name="lanes.done" size="md" />
              {line.ready}
            </span>
          )}
        </p>
      )}
    </div>
  );
}

/** A picked card's name: its project first when that's another one, then its title; a gone card says so. */
function WaitName({ link, ownId, linked }: { link: WaitLink; ownId: string | null; linked: boolean }) {
  if (link.title === null) return <>A deleted card</>;
  return (
    <>
      <WaitFrom project={link.project} ownProjectId={ownId} quiet={!stillWaits(link)} />
      {linked ? <Link to={`/cards/${link.id}`}>{link.title}</Link> : link.title}
    </>
  );
}
