export type LookupAll = (
  hostname: string,
  options: { all: true },
) => Promise<Array<{ address: string; family: number }>>;

export declare function isPrivateOrReservedIp(rawIp: string): boolean;
export declare function isPrivateOrReservedHost(hostname: string): boolean;
export declare function parsePublicHttpsUrl(raw: string, allowedHosts?: string[]): URL | null;
export declare function assertPublicHttpsUrl(
  raw: string,
  options?: { allowedHosts?: string[]; lookup?: LookupAll },
): Promise<URL>;
export declare function isAllowedSupabaseLogoUrl(raw: string, supabaseUrl?: string): boolean;
