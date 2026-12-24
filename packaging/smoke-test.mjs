// Uses a running, installed exhibit the way staff and the kiosk do, then
// closes it from the panel. packaging/windows/smoke-test.ps1 runs it with the
// installed Node. Plain JavaScript, with nothing to install.
//
//   node smoke-test.mjs <password> set|check
//
// "set" changes a setting. "check", after an update, expects it still there.
const [password, step] = process.argv.slice(2);
const SITE = "http://127.0.0.1:8080";
const TAPE = "#123456"; // the setting that must survive an update

async function until(what, check, seconds = 120) {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    const result = await Promise.resolve(check()).catch(() => undefined);
    if (result) return console.log(`ok: ${what}`);
    if (Date.now() > deadline) throw new Error(`Timed out waiting: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

const get = (path) => fetch(SITE + path, { signal: AbortSignal.timeout(5000) });
const text = async (path) => (await get(path)).text();
await until("the starting page shows", async () => (await text("/starting")).includes("Version"));
await until("the panel page is there", async () => (await text("/panel/")).includes("<title>BIG"));
// The game only counts once the kiosk browser has really opened and run it.
await until(
  "the kiosk is running the game",
  async () => (await (await get("/health")).json()).game,
);

const received = {};
const socket = new WebSocket("ws://127.0.0.1:8080/ws");
socket.addEventListener("message", ({ data }) => {
  const message = JSON.parse(data);
  received[message.type] = message;
});
await until("the panel connects", () => socket.readyState === WebSocket.OPEN, 20);
const send = (type, fields = {}) => socket.send(JSON.stringify({ v: 0, type, ...fields }));

send("hello", { component: "panel" });
const vision = () =>
  received.connections?.components.find(({ component }) => component === "vision")?.status;
await until("vision is finding people", () => vision()?.detection_rate > 0);
send("auth", { password });
await until("the password works", () => received.auth_result?.ok === true, 10);
if (step === "set") send("update_settings", { settings: { tape_color: TAPE } });
await until("the setting is saved", () => received.settings?.settings.tape_color === TAPE, 10);
send("close_exhibit");
await until("the panel closed the arcade", () => socket.readyState === WebSocket.CLOSED, 30);
