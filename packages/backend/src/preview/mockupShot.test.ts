import { describe, expect, it } from "vitest";
import { shotPath } from "./mockupShot";

describe("shotPath", () => {
  it("gives a request's path within the mockup's folder, decoded", () => {
    expect(shotPath("http://mockup.invalid/a%20page/index.html?x=1#y")).toBe("a page/index.html");
  });

  it("gives nothing for any other address, or a path that doesn't decode", () => {
    for (const url of [
      "https://fonts.googleapis.com/css2", "http://127.0.0.1:4317/api/board", "https://mockup.invalid/index.html",
      "file:///C:/Users/x/.env", "http://mockup.invalid/%E0%A4%A", "not a url",
    ]) expect(shotPath(url)).toBeNull();
  });
});
