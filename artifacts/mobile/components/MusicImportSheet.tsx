import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme, type AppTheme } from "@/context/ThemeContext";
import { searchMusicCatalog, type MusicProvider, type MusicTrack } from "@/lib/music-search";
import { makeTr, msg } from "@/constants/ui-strings";
import { useApp } from "@/context/AppContext";

const PROVIDER_LABEL: Record<MusicProvider, string> = { spotify: "Spotify", apple_music: "Apple Music" };

type Props = {
  provider: MusicProvider | null;
  initialQuery?: string;
  onPick: (track: MusicTrack) => void;
  onClose: () => void;
};

// Search the Spotify / Apple Music catalogue and pick a track to import into "Add song".
export function MusicImportSheet({ provider, initialQuery = "", onPick, onClose }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const tr = makeTr(useApp().preferences.appLanguage);
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<MusicTrack[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    if (provider) {
      setQuery(initialQuery);
      setResults([]);
      setStatus("idle");
    }
  }, [provider, initialQuery]);

  // Search as the user types (debounced).
  useEffect(() => {
    if (!provider) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setStatus("idle");
      return;
    }
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      setStatus("loading");
      try {
        const tracks = await searchMusicCatalog(provider, q);
        if (id !== requestId.current) return;
        setResults(tracks);
        setStatus("done");
      } catch (e) {
        if (id !== requestId.current) return;
        setError(e instanceof Error ? e.message : msg("Search failed"));
        setStatus("error");
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [provider, query]);

  const label = provider ? PROVIDER_LABEL[provider] : "";

  return (
    <Modal visible={provider !== null} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.overlay}>
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.header}>
            <Text style={styles.title}>{tr("Import from {service}", { service: label })}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={tr("Close")}>
              <Feather name="x" size={20} color={theme.textSecondary} />
            </Pressable>
          </View>
          <View style={styles.searchBox}>
            <Feather name="search" size={16} color={theme.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={tr("Search {service} — song or artist", { service: label })}
              placeholderTextColor={theme.muted}
              style={styles.searchInput}
              autoFocus
              autoCorrect={false}
              returnKeyType="search"
            />
            {status === "loading" ? <ActivityIndicator size="small" color={theme.gold} /> : null}
          </View>

          {status === "error" ? (
            <Text style={styles.message}>{tr(error)}</Text>
          ) : status === "done" && results.length === 0 ? (
            <Text style={styles.message}>{tr("No songs found on {service}. Try another spelling, or add the song manually.", { service: label })}</Text>
          ) : status === "idle" ? (
            <Text style={styles.message}>{tr("Type at least two letters to search {service}.", { service: label })}</Text>
          ) : null}

          <FlatList
            data={results}
            keyExtractor={(item) => `${item.provider}-${item.id}`}
            keyboardShouldPersistTaps="handled"
            style={styles.list}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => onPick(item)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
                accessibilityRole="button"
                accessibilityLabel={tr("Import {title} by {artist}", { title: item.title, artist: item.artist })}
              >
                {item.artworkUrl ? (
                  <Image source={{ uri: item.artworkUrl }} style={styles.artwork} contentFit="cover" />
                ) : (
                  <View style={[styles.artwork, styles.artworkPlaceholder]}>
                    <Feather name="music" size={16} color={theme.muted} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle} numberOfLines={1}>{item.title}</Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    {item.artist}{item.album ? ` · ${item.album}` : ""}
                  </Text>
                </View>
                <Feather name="plus-circle" size={20} color={theme.gold} />
              </Pressable>
            )}
          />
          <Text style={styles.footnote}>{tr("Song details from {service}. Only the title, artist, artwork and preview are saved.", { service: label })}</Text>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function makeStyles(t: AppTheme) {
  return StyleSheet.create({
    overlay: { flex: 1, backgroundColor: "#000000AA", justifyContent: "flex-end" },
    sheet: { backgroundColor: t.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12, maxHeight: "88%", minHeight: "60%" },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    title: { color: t.text, fontFamily: "Poppins_700Bold", fontSize: 18 },
    searchBox: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: t.surface, borderRadius: 12, borderWidth: 1, borderColor: t.border, paddingHorizontal: 12, paddingVertical: 10 },
    searchInput: { flex: 1, color: t.text, fontFamily: "Poppins_400Regular", fontSize: 15, padding: 0 },
    message: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 13, lineHeight: 19 },
    list: { flexGrow: 0 },
    row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
    artwork: { width: 48, height: 48, borderRadius: 8, backgroundColor: t.surface },
    artworkPlaceholder: { alignItems: "center", justifyContent: "center" },
    rowTitle: { color: t.text, fontFamily: "Poppins_600SemiBold", fontSize: 14 },
    rowSub: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 12 },
    footnote: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 11 },
  });
}
