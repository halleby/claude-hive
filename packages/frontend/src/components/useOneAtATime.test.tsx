// docs/changelog/2026-12-23-the-page-keeps-what-you-typed.md
import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useOneAtATime } from "./useOneAtATime";

it("shows the card you're on, whatever the card you left answers, and doesn't wait for it", async () => {
  const answers: Record<string, (value: string) => void> = {};
  const fetcher = vi.fn((id: string) => new Promise<string>((resolve) => (answers[id] = resolve)));
  const { result, rerender } = renderHook(({ id }) => useOneAtATime(id, fetcher, "failed"), { initialProps: { id: "a" } });
  rerender({ id: "b" });
  expect(fetcher).toHaveBeenCalledTimes(2);
  await act(async () => answers.b!("B"));
  await act(async () => answers.a!("A"));
  await waitFor(() => expect(result.current.data).toBe("B"));
  expect(fetcher).toHaveBeenCalledTimes(2);
});
