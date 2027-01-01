import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router";
import type { CardDetail } from "@hive/shared";
import { api } from "../api/client";
import { CardBand, ListAndItem, PageFrame, PageHead, PageNote, useTopOnPick } from "../components/PageFrame";
import { usePhoneWidth, useStackedWidth } from "../components/phone";
import { SessionFeed } from "../components/SessionFeed";
import { SessionHeading } from "../components/SessionHeading";
import { SessionList } from "../components/SessionList";
import { sessionName } from "../components/sessionWords";
import { useSessionFeedLive, useSessionList } from "../components/useSessionFeedLive";
import { ButtonLink } from "../components/ui/Button";
import { Panel } from "../components/ui/Panel";
import { Segmented } from "../components/ui/Segmented";
import styles from "./Sessions.module.css";

/** A card's own pages, in the order its ⋯ lists them: the way between them in each one's head. */
const CARD_PAGES = [
  { path: "history", name: "History" },
  { path: "sessions", name: "Sessions" },
  { path: "tokens", name: "Tokens" },
] as const;

/**
 * Every session a card ran: the list on the left, the open session's heading and feed on the right. On a stacked page
 * the list is one screen and the session another, so a tap always changes what's on screen. Wider than a phone, the
 * head's actions hold the way to the card's History and Tokens pages, as links.
 */
export function Sessions() {
  const { id, sessionId } = useParams();
  const stacked = useStackedWidth();
  const phone = usePhoneWidth();
  useTopOnPick(sessionId, stacked);
  const { sessions, error: listError } = useSessionList(id);
  const { feed, error: feedError, streaming, activity } = useSessionFeedLive(id, sessionId);
  // The card is read once, for the back link's title and mark.
  const [card, setCard] = useState<Pick<CardDetail, "title" | "projectColor" | "projectIcon"> | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    setCard(null);
    api.card(id).then(
      (detail) => alive && setCard({ title: detail.title, projectColor: detail.projectColor, projectIcon: detail.projectIcon }),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [id]);

  const selected = sessions?.find((s) => s.id === sessionId);
  const name = feed ? sessionName(feed.session) : selected ? sessionName(selected) : null;
  useEffect(() => {
    document.title = name ? `${name} · Sessions · Claude Hive` : "Sessions · Claude Hive";
  }, [name]);

  // /cards/:id/sessions opens the running session, or else the newest. On a stacked page it's the list.
  if (id && !sessionId && !stacked && sessions && sessions.length > 0) {
    const pick = sessions.find((s) => s.running) ?? sessions[sessions.length - 1]!;
    return <Navigate replace to={`/cards/${encodeURIComponent(id)}/sessions/${encodeURIComponent(pick.id)}`} />;
  }

  const error = listError ?? (sessions && sessions.length > 0 ? feedError : null);
  const alone = stacked && sessionId !== undefined;
  return (
    <PageFrame>
      <PageHead
        title="Sessions"
        actions={
          <>
            {alone ? (
              <ButtonLink icon="navigation.back" to={`/cards/${encodeURIComponent(id ?? "")}/sessions`}>
                All sessions
              </ButtonLink>
            ) : null}
            {phone || !id ? null : (
              <Segmented label="This card's pages" className={styles.cardPages}>
                {CARD_PAGES.map((page) => (
                  <ButtonLink
                    key={page.path}
                    compact
                    to={`/cards/${encodeURIComponent(id)}/${page.path}`}
                    aria-current={page.path === "sessions" ? "page" : undefined}
                  >
                    {page.name}
                  </ButtonLink>
                ))}
              </Segmented>
            )}
          </>
        }
      >
        <CardBand cardId={id} card={card} />
        {alone ? null : (
          <PageNote>Every session this card ran, oldest first, read from Claude Code&apos;s own transcripts.</PageNote>
        )}
      </PageHead>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {!sessions && !error ? <p className={styles.muted}>Loading the sessions…</p> : null}
      {sessions && sessions.length === 0 ? <p className={styles.muted}>This card has run no sessions yet.</p> : null}
      {id && sessions && sessions.length > 0 ? (
        <ListAndItem>
          {alone ? null : <SessionList cardId={id} sessions={sessions} selectedId={sessionId} />}
          {stacked && !alone ? null : (
            <Panel className={styles.feed} aria-label="Feed">
              {feed ? (
                <>
                  <SessionHeading feed={feed} />
                  <SessionFeed key={feed.session.id} feed={feed} streaming={streaming} activity={activity} />
                </>
              ) : !feedError ? (
                <p className={styles.muted}>Loading the feed…</p>
              ) : null}
            </Panel>
          )}
        </ListAndItem>
      ) : null}
    </PageFrame>
  );
}
