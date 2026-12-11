import { Fragment } from "react";

/**
 * A path or file name that may break after a slash and nowhere else, so a narrow chip never cuts a word in two
 * ("Lan / eActionButtons"). The break is a `<wbr>`, so copying the text gives the path as it was.
 */
export function PathText({ children }: { children: string }) {
  const parts = children.split("/");
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 ? (
            <>
              /<wbr />
            </>
          ) : null}
        </Fragment>
      ))}
    </>
  );
}
