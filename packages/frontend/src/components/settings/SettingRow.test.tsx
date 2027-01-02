// Settings' rows (docs/changelog/2027-01-02-settings-on-one-grid.md): one column of names and one line of controls in
// every panel. jsdom has no layout, so the edges are pinned in the CSS behind them.
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Switch } from "../ui/Switch";
import { SettingBlock, SettingRow, SettingRows } from "./SettingRow";

const sheets = import.meta.glob<string>("../**/*.module.css", { query: "?raw", import: "default", eager: true });
const SHARING = ["./SettingRow", "./NotifyFold", "./RemoteAccessPanel", "./SoundPicker", "./TextsPanel", "../ui/Switch"];

describe("a setting's row", () => {
  it("names its control, and says what it does after it", () => {
    render(
      <SettingRows>
        <SettingRow name="Card state" nameId="name" hint="Tick the marks." hintId="hint">
          <div role="group" aria-labelledby="name" aria-describedby="hint" />
        </SettingRow>
      </SettingRows>,
    );
    const group = screen.getByRole("group", { name: "Card state" });
    expect(group).toHaveAccessibleDescription("Tick the marks.");
    expect(group.compareDocumentPosition(screen.getByText("Tick the marks.")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is a heading only when it names a panel's part", () => {
    render(
      <>
        <SettingRow name="Skin">x</SettingRow>
        <SettingRow heading name="Paired phones">y</SettingRow>
      </>,
    );
    expect(screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual(["Paired phones"]);
  });

  it("keeps a switch's own name and description in its row", () => {
    render(
      <SettingBlock>
        <Switch setting label="Questions" description="A session asks you something" checked onChange={() => {}} />
      </SettingBlock>,
    );
    expect(screen.getByRole("switch", { name: "Questions" })).toHaveAccessibleDescription("A session asks you something");
  });
});

describe("the names' column", () => {
  it("opens at the same panel width in every stylesheet that draws a row", () => {
    for (const name of SHARING) {
      const source = sheets[`${name}.module.css`] ?? "";
      const queries = new Set(source.match(/@container [^{]+/g)?.map((query) => query.trim()));
      expect([...queries], name).toEqual(["@container (min-width: 54rem)"]);
    }
  });
});
