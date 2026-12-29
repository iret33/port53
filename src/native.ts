import { requireOptionalNativeModule } from "expo";
import type { Engine } from "./engine";
export type Native = Engine & {
  certificate(
    url: string,
  ): Promise<{ subject: string; start: string; end: string }>;
  remind(host: string, expiry: string): Promise<boolean>;
  interfaces(): Promise<string[]>;
  wake(ip: string, mac: string): Promise<boolean>;
  owned(): Promise<string | null>;
  restore(): Promise<string | null>;
  buy(): Promise<string | null>;
  copy(text: string): Promise<void>;
  awake(on: boolean): Promise<void>;
};
export const native = requireOptionalNativeModule<Native>("Port53");
export const sample = false;
export function need() {
  if (!native) throw Error("Requires the port53 iOS build");
  return native;
}
