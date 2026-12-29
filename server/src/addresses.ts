import { networkInterfaces } from "node:os";

type Interfaces = ReturnType<typeof networkInterfaces>;

/**
 * The panel's addresses for other devices, such as staff phones. None if only
 * this computer can connect. They can change from day to day.
 */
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
