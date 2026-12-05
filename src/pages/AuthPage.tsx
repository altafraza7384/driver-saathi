import { FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { formatAuthError, useAuthActions } from "@/hooks/useAuthActions";
import { BACKEND } from "@/lib/backend";
import { isAdminOnlyAccount } from "@/lib/admin-only";
import { Lock, Mail, User, Wifi, WifiOff } from "lucide-react";

export default function AuthPage() {
  const [isLogin, setIsLogin] = useState(true);
  const [justSignedUp, setJustSignedUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const [retryInfo, setRetryInfo] = useState<string | null>(null);
  // Form-sheet pattern (Phase 6, presentation only): an auth error is
  // shown directly beneath the password field, in addition to the
  // existing toast. The error slot is always rendered with a reserved
  // height so the submit footer below it does not move when an error
  // appears. Field values are never cleared on a failed sign-in.
  const [formError, setFormError] = useState<string | null>(null);

  const { t } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { signInWithPassword, signUpWithPassword, signInWithGoogle } = useAuthActions();
  const { user: signedInUser } = useAuth();

  // Already signed in (for example the saved session restored a moment after
  // the login screen showed): never leave the user on the login screen.
  useEffect(() => {
    if (signedInUser) navigate(isAdminOnlyAccount(signedInUser.email) ? "/admin" : "/", { replace: true });
  }, [signedInUser, navigate]);

  const handleRetry = (attempt: number, maxRetries: number) => {
    setRetryInfo(t("auth.slowRetry", { attempt, maxRetries }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLoading(true);
    setRetryInfo(null);
    setFormError(null);

    try {
      if (isLogin) {
        await signInWithPassword(email, password, handleRetry);
        // Admin-only account lands on the admin panel, never driver Home.
        navigate(isAdminOnlyAccount(email) ? "/admin" : "/");
        return;
      }

      await signUpWithPassword(email, password, fullName, handleRetry);
      // HARD email verification (2026-11-03): signup now sends a real
      // verification email (adapter signUp), so the toast honestly says
      // to check email. The form still switches to Login; on sign-in the
      // Verify screen gates the app until the link is opened.
      setIsLogin(true);
      setJustSignedUp(true);
      toast({
        title: t("auth.checkEmail"),
        description: t("auth.verifyEmail"),
      });
    } catch (error) {
      console.error("Auth submit failed", error);
      setFormError(formatAuthError(error));
      toast({
        title: t("auth.error"),
        description: formatAuthError(error),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setRetryInfo(null);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setRetryInfo(null);
    setFormError(null);
    try {
      const result = await signInWithGoogle();
      // The Firebase popup/native flow resolves in-page instead of
      // redirecting the browser away (the old brokered flow), so land the
      // user in the app explicitly. Without this they stay on the login
      // form — signed in, but only "in" after reopening the app.
      if (BACKEND === "firebase") {
        const r = result as { cancelled?: boolean; redirected?: boolean } | null;
        if (!r?.cancelled && !r?.redirected) navigate("/");
      }
    } catch (error) {
      console.error("Google sign-in failed", error);
      setFormError(formatAuthError(error));
      toast({
        title: t("auth.error"),
        description: formatAuthError(error),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
      setRetryInfo(null);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-2">
          <img src="/icon-192.png" alt="" className="h-16 w-16 rounded-2xl" />
          <h1 className="font-heading text-2xl font-bold text-foreground">{t("auth.appTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("auth.subtitle")}</p>
        </div>

        {justSignedUp && isLogin && (
          <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            <p className="font-medium">{t("auth.accountCreated")}</p>
            <p>{t("auth.loginNow")}</p>
          </div>
        )}

        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">{isLogin ? t("auth.login") : t("auth.signup")}</CardTitle>
            <CardDescription>
              {isLogin ? t("auth.loginDesc") : t("auth.signupDesc")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {!isLogin && (
                <div className="space-y-2">
                  <Label htmlFor="name">{t("auth.fullName")}</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="name"
                      value={fullName}
                      onChange={(e) => { setFullName(e.target.value); setFormError(null); }}
                      placeholder={t("auth.fullNamePlaceholder")}
                      className="pl-9"
                      autoComplete="name"
                      required
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="email">{t("auth.email")}</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setFormError(null); }}
                    placeholder={t("auth.emailPlaceholder")}
                    className="pl-9"
                    autoComplete="email"
                    inputMode="email"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="password">{t("auth.password")}</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setFormError(null); }}
                    placeholder="••••••••"
                    className="pl-9"
                    autoComplete={isLogin ? "current-password" : "new-password"}
                    minLength={6}
                    required
                    aria-describedby="auth-form-error"
                  />
                </div>
                <p id="auth-form-error" className="min-h-5 text-sm text-destructive">{formError ?? ""}</p>
                {isLogin && (
                  <div className="text-right">
                    <button type="button" onClick={() => navigate("/reset-password")}
                      className="text-sm font-medium text-primary hover:underline">
                      {t("auth.forgotPassword")}
                    </button>
                  </div>
                )}
              </div>

              {/* Retry status indicator */}
              {retryInfo && (
                <div className="flex items-center gap-2 rounded-md bg-muted p-2.5 text-xs text-muted-foreground">
                  <Wifi className="h-3.5 w-3.5 animate-pulse text-primary" />
                  <span>{retryInfo}</span>
                </div>
              )}

              <div className="pt-1">
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? (
                    <span className="flex items-center gap-2">
                      <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                      {retryInfo ? t("auth.retrying") : t("auth.connecting")}
                    </span>
                  ) : (
                    isLogin ? t("auth.loginButton") : t("auth.signupButton")
                  )}
                </Button>
              </div>
            </form>

            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">{t("common.or")}</span>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              className="w-full gap-2"
              disabled={loading}
              onClick={handleGoogleSignIn}
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"
                  fill="#4285F4"
                />
                <path
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  fill="#34A853"
                />
                <path
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  fill="#FBBC05"
                />
                <path
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  fill="#EA4335"
                />
              </svg>
              {t("auth.continueGoogle")}
            </Button>

            <div className="mt-4 text-center text-sm">
              <span className="text-muted-foreground">
                {isLogin ? t("auth.noAccount") : t("auth.hasAccount")}{" "}
              </span>
              <button
                type="button"
                onClick={() => { setIsLogin(!isLogin); setJustSignedUp(false); setFormError(null); }}
                className="font-medium text-primary hover:underline"
              >
                {isLogin ? t("auth.signup") : t("auth.login")}
              </button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
