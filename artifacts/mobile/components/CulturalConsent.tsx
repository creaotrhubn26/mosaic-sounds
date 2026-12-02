import { Feather } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { getT } from "@/constants/i18n";
import { useApp } from "@/context/AppContext";
import { useTheme, type AppTheme } from "@/context/ThemeContext";
import { needsCulturalConsentDecision } from "@/lib/cultural-consent";
import { getPrivacyPolicyUrl, openLegalPage } from "@/lib/legal";

type CardProps = {
  onAgree: () => void;
  onDecline: () => void;
  busy?: boolean;
};

// Explicit-consent request for cultural/religious choices (GDPR art. 9(2)(a)). "I agree" and
// "Not now" are deliberately the same size so declining is as easy as agreeing.
export function CulturalConsentCard({ onAgree, onDecline, busy = false }: CardProps) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { preferences } = useApp();
  const t = getT(preferences.appLanguage).consent;

  return (
    <View style={styles.card} accessibilityRole="summary">
      <View style={styles.iconWrap}>
        <Feather name="shield" size={22} color={theme.gold} />
      </View>
      <Text style={styles.title}>{t.title}</Text>
      <Text style={styles.body}>{t.intro}</Text>
      <View style={styles.bullets}>
        {t.bullets.map((bullet) => (
          <View key={bullet} style={styles.bulletRow}>
            <Feather name="check" size={14} color={theme.gold} style={styles.bulletIcon} />
            <Text style={styles.bulletText}>{bullet}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.note}>{t.withdrawNote}</Text>
      <Text accessibilityRole="link" onPress={() => openLegalPage(getPrivacyPolicyUrl())} style={styles.link}>
        {t.privacyLink}
      </Text>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={onDecline}
          style={({ pressed }) => [styles.button, styles.declineButton, { opacity: pressed || busy ? 0.75 : 1 }]}
        >
          <Text style={styles.declineText}>{t.decline}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={onAgree}
          style={({ pressed }) => [styles.button, styles.agreeButton, { opacity: pressed || busy ? 0.85 : 1 }]}
        >
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.agreeText}>{t.agree}</Text>}
        </Pressable>
      </View>
    </View>
  );
}

type ModalProps = {
  visible: boolean;
  onAgree: () => void;
  onDecline: () => void;
  busy?: boolean;
};

export function CulturalConsentModal({ visible, onAgree, onDecline, busy }: ModalProps) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDecline}>
      <View style={styles.overlay}>
        <ScrollView contentContainerStyle={styles.overlayScroll} showsVerticalScrollIndicator={false}>
          <CulturalConsentCard onAgree={onAgree} onDecline={onDecline} busy={busy} />
        </ScrollView>
      </View>
    </Modal>
  );
}

// Asks users who saved cultural choices before consent existed (or before the current consent
// version). Declining deletes those choices.
export function CulturalConsentGate() {
  const { isLoaded, preferences, setCulturalDataConsent } = useApp();
  const [busy, setBusy] = useState(false);
  const visible = isLoaded && preferences.onboardingComplete && needsCulturalConsentDecision(preferences);

  const decide = async (granted: boolean) => {
    setBusy(true);
    try {
      await setCulturalDataConsent(granted);
    } finally {
      setBusy(false);
    }
  };

  return (
    <CulturalConsentModal
      visible={visible}
      busy={busy}
      onAgree={() => { void decide(true); }}
      onDecline={() => { void decide(false); }}
    />
  );
}

function makeStyles(t: AppTheme) {
  return StyleSheet.create({
    card: {
      backgroundColor: t.card,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: `${t.gold}40`,
      padding: 20,
      gap: 12,
    },
    iconWrap: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: `${t.gold}18`,
    },
    title: { color: t.text, fontFamily: "Poppins_700Bold", fontSize: 20, lineHeight: 26 },
    body: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 14, lineHeight: 21 },
    bullets: { gap: 8 },
    bulletRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
    bulletIcon: { marginTop: 3 },
    bulletText: { flex: 1, color: t.text, fontFamily: "Poppins_400Regular", fontSize: 14, lineHeight: 20 },
    note: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 12, lineHeight: 18 },
    link: { color: t.gold, fontFamily: "Poppins_500Medium", fontSize: 13, textDecorationLine: "underline" },
    actions: { flexDirection: "row", gap: 10, marginTop: 4 },
    button: { flex: 1, minHeight: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
    declineButton: { borderWidth: 1, borderColor: t.border, backgroundColor: t.surface },
    declineText: { color: t.text, fontFamily: "Poppins_600SemiBold", fontSize: 15, textAlign: "center" },
    agreeButton: { backgroundColor: t.accent },
    agreeText: { color: "#FFFFFF", fontFamily: "Poppins_600SemiBold", fontSize: 15, textAlign: "center" },
    overlay: { flex: 1, backgroundColor: "#000000AA", justifyContent: "center" },
    overlayScroll: { flexGrow: 1, justifyContent: "center", padding: 20 },
  });
}
