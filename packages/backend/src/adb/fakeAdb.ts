// A fake adb server for the watcher's tests: it reads each connection's request, then hands the socket to the test.
// The tests never open port 5037 or run a real adb.
import { createServer, type Server, type Socket } from "node:net";
import type { AddressInfo } from "node:net";

export interface FakeAdb {
  port: number;
  /** Each connection's request, as it arrived. */
  requests: string[];
  /** Each connection, in order. */
  sockets: Socket[];
  close(): Promise<void>;
}

/** A port nothing listens on right now. */
export async function freePort(): Promise<number> {
  const s = createServer();
  await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
  const port = (s.address() as AddressInfo).port;
  await new Promise<void>((resolve) => s.close(() => resolve()));
  return port;
}

/** Listens on `port` (0 for a free one), and calls `respond` once each connection's request is in. */
export async function startFakeAdb(respond: (socket: Socket, index: number) => void, port = 0): Promise<FakeAdb> {
  const requests: string[] = [];
  const sockets: Socket[] = [];
  const server: Server = createServer((socket) => {
    const index = sockets.length;
    sockets.push(socket);
    socket.setNoDelay(true);
    socket.on("error", () => {});
    let text = "";
    let done = false;
    socket.on("data", (chunk) => {
      if (done) return;
      text += chunk.toString("latin1");
      if (text.length < 4 || text.length < 4 + parseInt(text.slice(0, 4), 16)) return;
      done = true;
      requests.push(text);
      respond(socket, index);
    });
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    port: (server.address() as AddressInfo).port,
    requests,
    sockets,
    close: () =>
      new Promise<void>((resolve) => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      }),
  };
}
