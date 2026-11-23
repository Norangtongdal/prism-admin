export interface Env {
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  ADMIN_TOKEN?: string;
  PRISM_API: { fetch(request: Request): Promise<Response> };
}

export interface Session {
  exp: number;
}
