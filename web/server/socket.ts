/**
 * Just enough of the WebSocket protocol to carry short text messages, on a plain Node HTTP
 * server and with nothing to install.
 *
 * It answers the opening handshake, reads the frames a browser sends (always masked, and here
 * always whole), and writes text frames back. Pings are answered. Anything long, split into
 * pieces or not masked is a reason to hang up: the relay's messages are a few dozen bytes.
 */
import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Duplex } from "node:stream";
import { LIVE_PATH, type Hub, type Socket } from "./live";

const HANDSHAKE = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const LONGEST_FRAME = 16_384;
const TEXT = 0x1;
const CLOSE = 0x8;
const PING = 0x9;
const PONG = 0xa;

/** Take over a connection that asked to become a WebSocket. Returns null if it did not ask properly. */
export function accept(
  request: IncomingMessage,
  stream: Duplex,
  head: Buffer,
  handlers: { message(text: string): void; close(): void },
): Socket | null {
  const key = request.headers["sec-websocket-key"];
  if (request.headers.upgrade?.toLowerCase() !== "websocket" || typeof key !== "string") {
    stream.destroy();
    return null;
  }
  const answer = createHash("sha1").update(key + HANDSHAKE).digest("base64");
  stream.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${answer}\r\n\r\n`,
  );

  let open = true;
  let pending: Buffer = head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);

  const write = (opcode: number, payload: Buffer) => {
    const length = payload.length;
    let header: Buffer;
    if (length < 126) header = Buffer.from([0x80 | opcode, length]);
    else if (length < 65_536) header = Buffer.from([0x80 | opcode, 126, length >> 8, length & 255]);
    else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(length), 2);
    }
    stream.write(Buffer.concat([header, payload]));
  };

  const shut = () => {
    if (!open) return;
    open = false;
    stream.destroy();
    handlers.close();
  };

  /** Deal with every whole frame that has arrived so far. */
  const read = () => {
    while (open && pending.length >= 2) {
      const whole = (pending[0] & 0x80) !== 0;
      const opcode = pending[0] & 0x0f;
      const masked = (pending[1] & 0x80) !== 0;
      let length = pending[1] & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (pending.length < 4) return;
        length = pending.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        // Nothing the relay is sent needs a length this wide.
        return shut();
      }
      if (length > LONGEST_FRAME || !masked || !whole) return shut();
      if (pending.length < offset + 4 + length) return;
      const mask = pending.subarray(offset, offset + 4);
      const payload = Buffer.from(pending.subarray(offset + 4, offset + 4 + length));
      for (let index = 0; index < payload.length; index++) payload[index] ^= mask[index & 3];
      pending = pending.subarray(offset + 4 + length);
      if (opcode === TEXT) handlers.message(payload.toString("utf8"));
      else if (opcode === PING) write(PONG, payload);
      else if (opcode === CLOSE) {
        write(CLOSE, Buffer.alloc(0));
        return shut();
      }
    }
  };

  stream.on("data", (chunk: Buffer) => {
    pending = pending.length > 0 ? Buffer.concat([pending, chunk]) : chunk;
    read();
  });
  stream.on("close", shut);
  stream.on("error", shut);
  // Anything that came in with the handshake is read once the caller has its socket.
  queueMicrotask(read);

  return {
    send(text) {
      if (open) write(TEXT, Buffer.from(text, "utf8"));
    },
    close() {
      if (!open) return;
      write(CLOSE, Buffer.alloc(0));
      shut();
    },
  };
}

/**
 * What to do with a request to upgrade: connect it to the hub if it is for the relay's path,
 * and leave it alone if not, since other things (the dev server's own reloading, for one)
 * share the same server.
 */
export function relay(hub: Hub) {
  return (request: IncomingMessage, stream: Duplex, head: Buffer) => {
    if (new URL(request.url ?? "/", "http://localhost").pathname !== LIVE_PATH) return;
    const socket = accept(request, stream, head, {
      message: (text) => socket && hub.receive(socket, text),
      close: () => socket && hub.disconnect(socket),
    });
  };
}
