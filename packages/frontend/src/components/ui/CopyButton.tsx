import { useEffect, useRef, useState } from "react";
import { Button } from "./Button";

/** A compact Copy button that says "Copied" or "Couldn't copy" for two seconds. `label` names what it copies. */
export function CopyButton({
  text,
  label,
  disabled = false,
  className,
}: {
  text: string;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  const [said, setSaid] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  function say(words: string) {
    setSaid(words);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(null), 2000);
  }
  function copy() {
    if (!navigator.clipboard) return say("Couldn't copy");
    navigator.clipboard.writeText(text).then(
      () => say("Copied"),
      () => say("Couldn't copy"),
    );
  }
  return (
    <Button compact className={className} disabled={disabled} onClick={copy} title={`Copy the ${label}`}>
      {said ?? "Copy"}
    </Button>
  );
}
