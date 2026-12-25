/**
 * The page the kiosk browser opens first. For a few seconds it tells staff
 * where to find the panel on their phones, then it opens the game. The
 * address is worked out each time, as it can change from day to day.
 */
import { networkInterfaces } from "node:os";

export const STARTING_PAGE_SECONDS = 12;

type Interfaces = ReturnType<typeof networkInterfaces>;

/** The panel's addresses for other devices. None if only this computer can connect. */
export function panelAddresses(
  host: string,
  port: number,
  interfaces: Interfaces = networkInterfaces(),
): string[] {
  const everyAddress = host === "0.0.0.0" || host === "::";
  if (!everyAddress) return /^(127\.|localhost$|::1$)/.test(host) ? [] : [panelUrl(host, port)];
  return Object.values(interfaces)
    .flatMap((addresses) => addresses ?? [])
    .filter(({ family, internal }) => family === "IPv4" && !internal)
    .map(({ address }) => address)
    .filter((address) => !address.startsWith("169.254.")) // made up when there's no network
    .map((address) => panelUrl(address, port));
}

const panelUrl = (address: string, port: number) => `http://${address}:${port}/panel/`;

export function startingPage(addresses: string[], version: string): string {
  const [text, list] =
    addresses.length > 0
      ? [
          "Staff: to control the game, open this address on a phone that's on the staff Wi-Fi.",
          addresses.map((address) => `<li>${address}</li>`).join(""),
        ]
      : ["The control panel can't be opened from phones: this computer isn't on a network.", ""];
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>BIG Little AR Arcade is starting</title>
    <style>
      body { margin: 0; min-height: 100vh; display: flex; flex-direction: column;
        justify-content: center; align-items: center; gap: 3vh; text-align: center;
        background: #213e80; color: #fff; font: 700 3.2vmin/1.4 system-ui, sans-serif; }
      h1 { margin: 0; font-size: 9vmin; }
      p { margin: 0; max-width: 80vw; }
      ul { margin: 0; padding: 0; list-style: none; color: #f7db02; font-size: 6vmin; }
      small { font-weight: 400; font-size: 2.2vmin; }
    </style>
    <script>
      setTimeout(() => location.replace("/"), ${STARTING_PAGE_SECONDS * 1000});
    </script>
  </head>
  <body>
    <h1>BIG Little AR Arcade</h1>
    <p>${text}</p>
    <ul>${list}</ul>
    <small>Version ${version}. The game opens in a few seconds.</small>
  </body>
</html>
`;
}
