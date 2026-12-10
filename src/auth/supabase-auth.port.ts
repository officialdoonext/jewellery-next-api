export interface SupabaseSessionPayload {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  expiresAt?: number;
  tokenType: string;
}

export interface SupabaseAuthUser {
  id: string;
  email: string;
  emailConfirmedAt?: string | null;
}

export interface SupabaseAuthResult {
  user: SupabaseAuthUser;
  session: SupabaseSessionPayload | null;
}

export const SUPABASE_AUTH_PORT = Symbol('SUPABASE_AUTH_PORT');

export interface SupabaseAuthPort {
  signUp(input: { email: string; password: string; fullName: string }): Promise<SupabaseAuthResult>;
  verifyEmailOtp(input: {
    email?: string;
    token?: string;
    tokenHash?: string;
  }): Promise<SupabaseAuthResult>;
  signInWithPassword(input: { email: string; password: string }): Promise<SupabaseAuthResult>;
  refreshSession(refreshToken: string): Promise<SupabaseAuthResult>;
  signOut(accessToken: string, scope?: 'local' | 'global' | 'others'): Promise<void>;
  sendPasswordResetEmail(email: string, redirectTo?: string): Promise<void>;
  updatePassword(authProviderId: string, newPassword: string): Promise<void>;
  enrollTotpMfa(
    accessToken: string,
    friendlyName?: string,
  ): Promise<{ factorId: string; qrCode: string; secret: string; uri: string }>;
  verifyTotpMfa(
    accessToken: string,
    factorId: string,
    code: string,
  ): Promise<SupabaseSessionPayload>;
}
