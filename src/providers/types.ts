export interface GatewayProvider {
  readonly id: string;
  readonly displayName: string;
  readonly apiKeyEnv: string;
  readonly baseUrlEnv: string;
  readonly defaultBaseUrl?: string;
  readonly requiresApiKey: boolean;
}
