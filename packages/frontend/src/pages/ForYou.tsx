import { useEffect, useMemo, useState } from "react";
import { Header } from "../components/Header";
import { ForYouEntry } from "../components/ForYouEntry";
import { InProgressColumn } from "../components/InProgressColumn";
import { useForYou } from "../components/forYou";
import { RestartLine } from "../components/RestartLine";
import { PhoneHome } from "../components/PhoneHome";
import { usePhoneWidth } from "../components/phone";
import { useOpenEntries } from "../components/openEntries";
import styles from "./ForYou.module.css";

export function ForYou() {
  const { items, error } = useForYou();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const phone = usePhoneWidth();
  // Which entries are open lives here, so it outlives live updates and the switch between the phone's Home and this one.
  const ids = useMemo(() => items.map((item) => item.card.id), [items]);
  const openEntries = useOpenEntries(ids);

  if (phone) {
    return (
      <>
        <Header />
        <PhoneHome nowMs={nowMs} openEntries={openEntries} />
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
          {items.map((item) => (
            <ForYouEntry
              key={item.card.id}
              item={item}
              nowMs={nowMs}
              open={openEntries.isOpen(item.card.id)}
              onOpenChange={(open) => openEntries.setOpen(item.card.id, open)}
            />
          ))}
        </div>
      </main>
    </>
  );
}
