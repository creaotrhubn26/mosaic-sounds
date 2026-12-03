import * as AppleAuthentication from "expo-apple-authentication";
import React from "react";
import { Alert, Platform, StyleSheet, View } from "react-native";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { makeTr } from "@/constants/ui-strings";
import { useApp } from "@/context/AppContext";

const CANCELLED = new Set(["Google sign-in was cancelled", "Apple sign-in was cancelled"]);

// Sign-in buttons shown wherever the user can connect an account. On iOS, Apple's own button
// comes first (App Store guideline 4.8 requires Sign in with Apple when Google is offered).
// Signing in is always optional: the app works fully without an account.
export function SignInOptions({ disabled = false }: { disabled?: boolean }) {
  const { isAuthBusy, isAppleSignInAvailable, preferences, signInWithApple, signInWithGoogle } = useApp();
  const tr = makeTr(preferences.appLanguage);

  const run = async (provider: "Apple" | "Google", start: () => Promise<void>) => {
    try {
      await start();
    } catch (error) {
      // Compare the English message; translate only for display.
      const message = error instanceof Error ? error.message : "";
      if (!CANCELLED.has(message)) {
        Alert.alert(
          tr("Could not sign in with {provider}", { provider }),
          message ? tr(message) : tr("{provider} sign-in failed", { provider }),
        );
      }
    }
  };

  return (
    <View style={styles.stack}>
      {isAppleSignInAvailable && Platform.OS === "ios" ? (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
          cornerRadius={12}
          style={[styles.appleButton, (disabled || isAuthBusy) && styles.dimmed]}
          onPress={() => {
            if (disabled || isAuthBusy) return;
            void run("Apple", signInWithApple);
          }}
        />
      ) : null}
      <GoogleSignInButton
        busy={isAuthBusy}
        disabled={disabled}
        busyLabel={tr("Connecting...")}
        label={tr("Continue with Google")}
        onPress={() => run("Google", signInWithGoogle)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 10 },
  appleButton: { height: 48, width: "100%" },
  dimmed: { opacity: 0.6 },
});
