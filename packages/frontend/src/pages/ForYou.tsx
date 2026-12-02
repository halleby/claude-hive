import { useEffect, useState } from "react";
import { Header } from "../components/Header";
import { ForYouEntry } from "../components/ForYouEntry";
import { InProgressColumn } from "../components/InProgressColumn";
import { useForYou } from "../components/forYou";
import { RestartLine } from "../components/RestartLine";
import { PhoneHome } from "../components/PhoneHome";
import { usePhoneWidth } from "../components/phone";
import styles from "./ForYou.module.css";

const EMPTY_LINE = "Nothing is waiting for you. Everything is running on its own.";

export function ForYou() {
  const { items, loaded, error } = useForYou();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const phone = usePhoneWidth();
  const count = items.length;
  const empty = loaded && count === 0 && !error;

  if (phone) {
    return (
      <>
        <Header />
        <PhoneHome nowMs={nowMs} />
      </>
    );
  }
  return (
    <>
      <Header />
      <RestartLine />
      <main className={styles.main}>
        <InProgressColumn />
        <div className={styles.list}>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
          {empty ? <p className={styles.empty}>{EMPTY_LINE}</p> : null}
          {items.map((item) => (
            <ForYouEntry key={item.card.id} item={item} nowMs={nowMs} />
          ))}
        </div>
      </main>
    </>
  );
}
