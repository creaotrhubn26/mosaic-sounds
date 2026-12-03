import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LANGUAGES, WEDDING_MOMENTS } from "@/constants/data";
import { useApp } from "@/context/AppContext";
import { msg, type Tr } from "@/constants/ui-strings";
import { useTheme, type AppTheme } from "@/context/ThemeContext";
import { useTr } from "@/hooks/useTr";
import { MusicImportSheet } from "@/components/MusicImportSheet";
import type { MusicProvider, MusicTrack } from "@/lib/music-search";
import { rankMomentsForSongCandidate, type MomentMatchOption } from "@/lib/moment-match";
import { rankSetsForSongCandidate } from "@/lib/set-match";
import type { Song } from "@/constants/data";

// id is stored on the song; label is the text shown (translated with tr).
const TAG_OPTIONS = [
  { id: "romantic", label: msg("romantic") },
  { id: "singalong", label: msg("singalong") },
  { id: "bhangra", label: msg("bhangra") },
  { id: "dhol-drop", label: msg("dhol drop") },
  { id: "sufi", label: msg("sufi") },
  { id: "ambient", label: msg("ambient") },
  { id: "emotional", label: msg("emotional") },
  { id: "classic", label: msg("classic") },
  { id: "couple-friendly", label: msg("couple friendly") },
  { id: "hype", label: msg("hype") },
];

const CULTURE_TAG_OPTIONS = [
  { id: "punjabi", label: msg("punjabi") },
  { id: "hindi", label: msg("hindi") },
  { id: "urdu", label: msg("urdu") },
  { id: "arabic", label: msg("arabic") },
  { id: "south-asian", label: msg("south-asian") },
  { id: "western", label: msg("western") },
  { id: "norwegian", label: msg("norwegian") },
  { id: "universal", label: msg("universal") },
  { id: "bollywood", label: msg("bollywood") },
  { id: "classical", label: msg("classical") },
];

function parseSongSeed(query?: string): { title: string; artist: string } {
  const trimmed = query?.trim() ?? "";
  if (!trimmed) return { title: "", artist: "" };
  for (const separator of [" by ", " - ", " – ", " — "]) {
    if (!trimmed.includes(separator)) continue;
    const [left, right] = trimmed.split(separator).map((part) => part.trim());
    if (!left || !right) continue;
    if (separator === " by ") return { title: left, artist: right };
    return { title: right, artist: left };
  }
  return { title: trimmed, artist: "" };
}

function getDefaultSetName(moment: MomentMatchOption | null, tr: Tr): string {
  return moment ? tr("{moment} Set", { moment: tr(moment.label) }) : "";
}

function getConfidenceLabel(confidence: "high" | "medium" | "low", tr: Tr): string {
  if (confidence === "high") return tr("Strong fit");
  if (confidence === "medium") return tr("Good fit");
  return tr("Loose fit");
}

export default function AddCustomSongScreen() {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const tr = useTr();
  const { setId, query, momentId } = useLocalSearchParams<{
    setId?: string;
    query?: string;
    momentId?: string;
  }>();
  const { addCustomSong, addSongToSet, sets, createSet, customMoments } = useApp();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const parsedQuery = useMemo(() => parseSongSeed(query), [query]);
  const allMoments = useMemo<MomentMatchOption[]>(
    () => [
      ...WEDDING_MOMENTS.map((moment) => ({
        id: moment.id,
        label: moment.label,
        subtitle: moment.subtitle,
        description: moment.description,
      })),
      ...customMoments.map((moment) => ({
        id: moment.id,
        label: moment.label,
        subtitle: moment.subtitle,
        description: moment.description,
      })),
    ],
    [customMoments],
  );

  const routeSet = useMemo(
    () => (setId ? sets.find((set) => set.id === setId) ?? null : null),
    [setId, sets],
  );

  const seededMomentId = routeSet?.moment ?? momentId ?? null;
  const seededMoment = useMemo(
    () => allMoments.find((moment) => moment.id === seededMomentId) ?? null,
    [allMoments, seededMomentId],
  );

  const [title, setTitle] = useState(() => parsedQuery.title);
  const [artist, setArtist] = useState(() => parsedQuery.artist);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [importProvider, setImportProvider] = useState<MusicProvider | null>(null);
  const [importedTrack, setImportedTrack] = useState<MusicTrack | null>(null);
  const [bpmText, setBpmText] = useState("");
  const [energyScore, setEnergyScore] = useState(60);
  const [selectedLanguage, setSelectedLanguage] = useState("English");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedCultureTags, setSelectedCultureTags] = useState<string[]>([]);
  const [selectedMomentId, setSelectedMomentId] = useState<string | null>(seededMomentId);
  const [selectedExistingSetId, setSelectedExistingSetId] = useState<string | null>(
    routeSet?.id ?? null,
  );
  const [newSetName, setNewSetName] = useState(() =>
    routeSet ? "" : getDefaultSetName(seededMoment, tr),
  );
  const [hasManualMomentSelection, setHasManualMomentSelection] = useState(
    Boolean(seededMomentId),
  );

  useEffect(() => {
    if (routeSet) {
      setSelectedMomentId(routeSet.moment);
      setSelectedExistingSetId(routeSet.id);
      return;
    }
    if (!momentId) return;
    setSelectedMomentId((currentValue) => currentValue ?? momentId);
    setNewSetName((currentValue) =>
      currentValue.trim() ? currentValue : getDefaultSetName(seededMoment, tr),
    );
  }, [momentId, routeSet, seededMoment, tr]);

  const selectedMoment = useMemo(
    () => allMoments.find((moment) => moment.id === selectedMomentId) ?? null,
    [allMoments, selectedMomentId],
  );

  const draftDholScore = useMemo(
    () =>
      selectedTags.includes("dhol-drop") ? 85
      : selectedCultureTags.includes("punjabi") ? 60
      : 20,
    [selectedCultureTags, selectedTags],
  );

  const draftDanceability = useMemo(() => Math.min(100, energyScore + 10), [energyScore]);

  const draftSongCandidate = useMemo(
    () => ({
      title, artist, energyScore,
      dholScore: draftDholScore,
      danceability: draftDanceability,
      languageTags: [selectedLanguage.toLowerCase()],
      cultureTags: selectedCultureTags.map((tag) => tag.replace(/-/g, "_")),
      tags: selectedTags,
    }),
    [artist, draftDanceability, draftDholScore, energyScore, selectedCultureTags, selectedLanguage, selectedTags, title],
  );

  const draftMomentMatches = useMemo(
    () => routeSet ? [] : rankMomentsForSongCandidate(draftSongCandidate, allMoments, tr),
    [allMoments, draftSongCandidate, routeSet, tr],
  );

  const suggestedMomentMatches = useMemo(
    () => draftMomentMatches.slice(0, 3),
    [draftMomentMatches],
  );

  useEffect(() => {
    if (routeSet || hasManualMomentSelection) return;
    const nextMomentId = suggestedMomentMatches[0]?.momentId ?? null;
    const nextMoment = allMoments.find((moment) => moment.id === nextMomentId) ?? null;
    const previousDefaultName = getDefaultSetName(selectedMoment, tr);
    if (!nextMoment || nextMoment.id === selectedMomentId) return;
    setSelectedMomentId(nextMoment.id);
    setNewSetName((currentValue) => {
      if (!currentValue.trim() || currentValue === previousDefaultName) {
        return getDefaultSetName(nextMoment, tr);
      }
      return currentValue;
    });
  }, [allMoments, hasManualMomentSelection, routeSet, selectedMoment, selectedMomentId, suggestedMomentMatches, tr]);

  const availableSets = useMemo(
    () => (selectedMomentId ? sets.filter((set) => set.moment === selectedMomentId) : []),
    [selectedMomentId, sets],
  );

  const rankedAvailableSetMatches = useMemo(
    () => routeSet || !selectedMomentId ? [] : rankSetsForSongCandidate(draftSongCandidate, availableSets, tr),
    [availableSets, draftSongCandidate, routeSet, selectedMomentId, tr],
  );

  const rankedAvailableSets = useMemo(
    () =>
      rankedAvailableSetMatches
        .map((match) => ({
          match,
          set: availableSets.find((set) => set.id === match.setId) ?? null,
        }))
        .filter(
          (entry): entry is { match: typeof rankedAvailableSetMatches[number]; set: typeof availableSets[number] } =>
            entry.set !== null,
        ),
    [availableSets, rankedAvailableSetMatches],
  );

  const smartSetPick = useMemo(
    () => rankedAvailableSets.find((entry) => !entry.match.alreadyContains) ?? null,
    [rankedAvailableSets],
  );

  const shouldRecommendNewSet = useMemo(
    () => !smartSetPick || smartSetPick.match.score < 60,
    [smartSetPick],
  );

  const selectedExistingSet = useMemo(
    () => selectedExistingSetId ? sets.find((set) => set.id === selectedExistingSetId) ?? null : null,
    [selectedExistingSetId, sets],
  );

  const toggleTag = (tag: string) =>
    setSelectedTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);

  const toggleCultureTag = (tag: string) =>
    setSelectedCultureTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);

  // No link → no video id. The app then offers a YouTube search for the song (see
  // youTubeUrlForSong) instead of pointing at an unrelated video.
  const extractVideoId = (url: string): string => {
    const trimmed = url.trim();
    if (!trimmed) return "";
    const match = trimmed.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([A-Za-z0-9_-]{11})/);
    if (match?.[1]) return match[1];
    return /^[A-Za-z0-9_-]{11}$/.test(trimmed) ? trimmed : "";
  };

  const handleImportPick = (track: MusicTrack) => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setTitle(track.title);
    setArtist(track.artist);
    setImportedTrack(track);
    setImportProvider(null);
  };

  const resetFormFields = () => {
    setTitle(""); setArtist(""); setYoutubeUrl(""); setBpmText(""); setImportedTrack(null);
    setSelectedTags([]); setSelectedCultureTags([]);
  };

  const handleMomentSelect = (moment: MomentMatchOption) => {
    const previousDefaultName = getDefaultSetName(selectedMoment, tr);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setHasManualMomentSelection(true);
    setSelectedMomentId(moment.id);
    setSelectedExistingSetId(null);
    setNewSetName((currentValue) => {
      if (!currentValue.trim() || currentValue === previousDefaultName) {
        return getDefaultSetName(moment, tr);
      }
      return currentValue;
    });
  };

  const handleExistingSetSelect = (nextSetId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedExistingSetId((currentValue) => (currentValue === nextSetId ? null : nextSetId));
    setNewSetName("");
  };

  const handleSave = () => {
    if (!title.trim()) { Alert.alert(tr("Title required"), tr("Please enter a song title.")); return; }
    if (!artist.trim()) { Alert.alert(tr("Artist required"), tr("Please enter an artist name.")); return; }
    const bpmMin = bpmText ? parseInt(bpmText, 10) : null;
    const bpmRange = bpmMin ? `${bpmMin}-${bpmMin + 20}` : undefined;
    const songData: Omit<Song, "id"> = {
      title: title.trim(), artist: artist.trim(),
      languageTags: [selectedLanguage.toLowerCase()],
      cultureTags: selectedCultureTags.map((tag) => tag.replace(/-/g, "_")),
      tags: selectedTags, energyScore,
      dholScore: draftDholScore, danceability: draftDanceability, bpmRange,
      youtubeVideoId: extractVideoId(youtubeUrl),
      ...(importedTrack?.previewUrl ? { previewUrl: importedTrack.previewUrl } : {}),
      ...(importedTrack?.artworkUrl ? { artworkUrl: importedTrack.artworkUrl } : {}),
      moments: selectedMomentId ? [selectedMomentId] : [],
      familyFriendly: true,
    };
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const newSong = addCustomSong(songData);
    let successTitle = tr("Saved!");
    let successMessage = tr("\"{title}\" added to your custom songs library.", { title: newSong.title });
    let doneAction = () => router.back();
    if (routeSet) {
      addSongToSet(routeSet.id, newSong);
      successTitle = tr("Added!");
      successMessage = tr("\"{title}\" added to {set}.", { title: newSong.title, set: routeSet.name });
      doneAction = () => router.push({ pathname: "/set/[id]", params: { id: routeSet.id } });
    } else if (selectedExistingSet) {
      addSongToSet(selectedExistingSet.id, newSong);
      successTitle = tr("Added!");
      successMessage = tr("\"{title}\" added to {set}.", { title: newSong.title, set: selectedExistingSet.name });
      doneAction = () => router.push({ pathname: "/set/[id]", params: { id: selectedExistingSet.id } });
    } else if (selectedMomentId && newSetName.trim()) {
      const createdSet = createSet(newSetName.trim(), selectedMomentId, [newSong]);
      successTitle = tr("Added!");
      successMessage = tr("\"{title}\" added to new set {set}.", { title: newSong.title, set: createdSet.name });
      doneAction = () => router.push({ pathname: "/set/[id]", params: { id: createdSet.id } });
    }
    Alert.alert(successTitle, successMessage, [
      { text: tr("Add Another"), onPress: resetFormFields },
      { text: tr("Done"), onPress: doneAction },
    ]);
  };

  const ENERGY_STEPS = [10, 25, 40, 55, 70, 85, 100];
  const energyLabel = energyScore >= 85 ? tr("High Energy") : energyScore >= 65 ? tr("Mid Energy") : energyScore >= 40 ? tr("Chill") : tr("Ambient");
  const saveButtonLabel = routeSet
    ? tr("Add to Set")
    : selectedExistingSet
      ? tr("Save to Selected Set")
      : selectedMomentId && newSetName.trim()
        ? tr("Create Set & Save")
        : tr("Save to Library");

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <LinearGradient colors={[`${theme.accent}18`, "transparent"]} style={[styles.headerBg, { height: 180 + topPad }]} />

      <View style={[styles.header, { paddingTop: topPad + 8 }]}>
        <Pressable onPress={() => router.back()} style={styles.backBtn} accessibilityRole="button" accessibilityLabel={tr("Back")}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <Text style={styles.headerTitle}>{tr("Add Custom Song")}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 120 }]} showsVerticalScrollIndicator={false}>
        {query?.trim() ? (
          <View style={styles.querySeedCard}>
            <Feather name="search" size={15} color={theme.gold} />
            <Text style={styles.querySeedText}>{tr("Prefilled from search: \"{query}\"", { query: query.trim() })}</Text>
          </View>
        ) : null}

        {/* Import title, artist, artwork and preview from Spotify or Apple Music */}
        <View style={styles.streamSection}>
          <Text style={styles.streamLabel}>{tr("Import from streaming")}</Text>
          <View style={styles.streamCards}>
            {([
              { provider: "spotify" as const, name: "Spotify", color: "#1DB954", icon: "🎵" },
              { provider: "apple_music" as const, name: "Apple Music", color: "#FC3C44", icon: "🎶" },
            ]).map((item) => (
              <TouchableOpacity
                key={item.provider}
                style={[styles.streamCard, { borderColor: `${item.color}40` }]}
                activeOpacity={0.8}
                accessibilityRole="button"
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setImportProvider(item.provider); }}
              >
                <View style={[styles.streamIcon, { backgroundColor: `${item.color}20` }]}>
                  <Text style={{ fontSize: 20 }}>{item.icon}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.streamCardTitle}>{item.name}</Text>
                  <Text style={styles.streamCardSub}>{tr("Search and import a song")}</Text>
                </View>
                <Feather name="search" size={16} color={item.color} />
              </TouchableOpacity>
            ))}
          </View>
          {importedTrack ? (
            <View style={styles.importedChip}>
              <Feather name="check-circle" size={14} color={theme.gold} />
              <Text style={styles.importedChipText} numberOfLines={1}>
                {importedTrack.previewUrl
                  ? tr("Imported from {service} · preview included", { service: importedTrack.provider === "spotify" ? "Spotify" : "Apple Music" })
                  : tr("Imported from {service}", { service: importedTrack.provider === "spotify" ? "Spotify" : "Apple Music" })}
              </Text>
              <Pressable onPress={() => setImportedTrack(null)} hitSlop={8} accessibilityLabel={tr("Remove import")}>
                <Feather name="x" size={14} color={theme.muted} />
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{tr("Song Title")} <Text style={styles.required}>*</Text></Text>
          <TextInput
            style={styles.input}
            placeholder={tr("e.g. {example}", { example: "Rang Ja" })}
            placeholderTextColor={theme.muted}
            value={title}
            onChangeText={setTitle}
            returnKeyType="next"
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{tr("Artist")} <Text style={styles.required}>*</Text></Text>
          <TextInput
            style={styles.input}
            placeholder={tr("e.g. {example}", { example: "B Praak" })}
            placeholderTextColor={theme.muted}
            value={artist}
            onChangeText={setArtist}
            returnKeyType="next"
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{tr("Where Should It Go?")}</Text>
          <Text style={styles.helperText}>
            {tr("Save only to your library, or place the song directly into the right moment and set.")}
          </Text>
          {routeSet ? (
            <View style={styles.destinationCard}>
              <View style={styles.destinationIcon}>
                <Feather name="check-circle" size={16} color={theme.gold} />
              </View>
              <View style={styles.destinationCopy}>
                <Text style={styles.destinationTitle}>{routeSet.name}</Text>
                <Text style={styles.destinationText}>
                  {tr("This song will be added straight into your selected set.")}
                </Text>
              </View>
            </View>
          ) : (
            <>
              {suggestedMomentMatches.length > 0 && (
                <View style={styles.inlineSection}>
                  <Text style={styles.subLabel}>{tr("Suggested Moments")}</Text>
                  {suggestedMomentMatches[0]?.reasons.length ? (
                    <Text style={styles.helperTextSmall}>
                      {tr("Best fit: {reasons}", { reasons: suggestedMomentMatches[0].reasons.join(" • ") })}
                    </Text>
                  ) : null}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {suggestedMomentMatches.map((match) => {
                      const moment = allMoments.find((item) => item.id === match.momentId);
                      if (!moment) return null;
                      return (
                        <Pressable
                          key={moment.id}
                          onPress={() => handleMomentSelect(moment)}
                          style={[styles.destinationChip, selectedMomentId === moment.id && styles.destinationChipActive]}
                        >
                          <Text style={[styles.destinationChipTitle, selectedMomentId === moment.id && styles.destinationChipTitleActive]}>
                            {tr(moment.label)}
                          </Text>
                          <Text style={styles.destinationChipText}>
                            {match.confidence === "high" ? tr("high confidence") : match.confidence === "medium" ? tr("medium confidence") : tr("low confidence")}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {allMoments.map((moment) => (
                  <Pressable
                    key={moment.id}
                    onPress={() => handleMomentSelect(moment)}
                    style={[styles.chip, styles.momentChip, selectedMomentId === moment.id && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, selectedMomentId === moment.id && styles.chipTextActive]}>
                      {tr(moment.label)}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              {selectedMoment && availableSets.length > 0 && (
                <View style={styles.inlineSection}>
                  <Text style={styles.subLabel}>{tr("Existing Sets")}</Text>
                  {smartSetPick ? (
                    <Pressable onPress={() => handleExistingSetSelect(smartSetPick.set.id)} style={styles.smartSetCard}>
                      <View style={styles.smartSetCardCopy}>
                        <Text style={styles.smartSetCardLabel}>{tr("Best match")}</Text>
                        <Text style={styles.smartSetCardTitle}>{smartSetPick.set.name}</Text>
                        <Text style={styles.smartSetCardText}>
                          {smartSetPick.match.reasons[0] || getConfidenceLabel(smartSetPick.match.confidence, tr)}
                        </Text>
                      </View>
                      <Feather name="arrow-up-right" size={18} color={theme.accent} />
                    </Pressable>
                  ) : null}
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                    {rankedAvailableSets.map(({ set, match }) => (
                      <Pressable
                        key={set.id}
                        onPress={() => handleExistingSetSelect(set.id)}
                        style={[styles.destinationChip, selectedExistingSetId === set.id && styles.destinationChipActive]}
                      >
                        <Text style={[styles.destinationChipTitle, selectedExistingSetId === set.id && styles.destinationChipTitleActive]}>
                          {set.name}
                        </Text>
                        <Text style={styles.destinationChipText}>{set.songs.length === 1 ? tr("1 song") : tr("{count} songs", { count: set.songs.length })}</Text>
                        <View style={styles.destinationBadgeRow}>
                          {!match.alreadyContains && smartSetPick?.set.id === set.id ? (
                            <View style={[styles.badge, styles.badgeAccent]}>
                              <Text style={[styles.badgeText, styles.badgeAccentText]}>{tr("Best match")}</Text>
                            </View>
                          ) : null}
                          <View style={[styles.badge, match.alreadyContains ? styles.badgeGold : styles.badgeMuted]}>
                            <Text style={[styles.badgeText, match.alreadyContains ? styles.badgeGoldText : styles.badgeMutedText]}>
                              {match.alreadyContains ? tr("Already in set") : getConfidenceLabel(match.confidence, tr)}
                            </Text>
                          </View>
                        </View>
                        {match.reasons.length > 0 ? (
                          <Text style={styles.destinationChipHint}>{match.reasons[0]}</Text>
                        ) : null}
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              )}

              {selectedMoment && (
                <View style={styles.inlineSection}>
                  <Text style={styles.subLabel}>{tr("Or Create a New Set")}</Text>
                  {shouldRecommendNewSet ? (
                    <View style={styles.recommendationBanner}>
                      <Feather name="star" size={14} color={theme.gold} />
                      <Text style={styles.recommendationBannerText}>{tr("New set recommended")}</Text>
                    </View>
                  ) : null}
                  <TextInput
                    style={styles.input}
                    placeholder={getDefaultSetName(selectedMoment, tr)}
                    placeholderTextColor={theme.muted}
                    value={newSetName}
                    onChangeText={(text) => { setSelectedExistingSetId(null); setNewSetName(text); }}
                    returnKeyType="next"
                  />
                  <Text style={styles.helperTextSmall}>
                    {tr("Leave this blank if you only want to save the song to your custom library.")}
                  </Text>
                </View>
              )}
            </>
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{tr("YouTube URL or Video ID")}</Text>
          <TextInput
            style={styles.input}
            placeholder={tr("{url} or video ID", { url: "https://youtube.com/watch?v=..." })}
            placeholderTextColor={theme.muted}
            value={youtubeUrl}
            onChangeText={setYoutubeUrl}
            autoCapitalize="none"
            returnKeyType="next"
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{tr("BPM (optional)")}</Text>
          <TextInput
            style={[styles.input, styles.inputSmall]}
            placeholder={tr("e.g. {example}", { example: 95 })}
            placeholderTextColor={theme.muted}
            value={bpmText}
            onChangeText={setBpmText}
            keyboardType="number-pad"
            returnKeyType="done"
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{tr("Energy Level — {level}", { level: energyLabel })}</Text>
          <View style={styles.energySteps}>
            {ENERGY_STEPS.map(v => (
              <TouchableOpacity
                key={v}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setEnergyScore(v); }}
                style={[styles.energyStep, { backgroundColor: v <= energyScore ? theme.accent : theme.surface }]}
                activeOpacity={0.8}
              />
            ))}
          </View>
          <View style={styles.energyLabels}>
            <Text style={styles.energyLabelText}>{tr("Ambient")}</Text>
            <Text style={styles.energyLabelText}>{tr("High Energy")}</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{tr("Language")}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {LANGUAGES.map(l => (
              <Pressable
                key={l.id}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setSelectedLanguage(l.label); }}
                style={[styles.chip, selectedLanguage === l.label && styles.chipActive]}
              >
                <Text style={[styles.chipText, selectedLanguage === l.label && styles.chipTextActive]}>{tr(l.label)}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{tr("Cultural Tags")}</Text>
          <View style={styles.chipWrap}>
            {CULTURE_TAG_OPTIONS.map(({ id: tag, label }) => (
              <Pressable
                key={tag}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); toggleCultureTag(tag); }}
                style={[styles.chip, selectedCultureTags.includes(tag) && styles.chipCultureActive]}
              >
                <Text style={[styles.chipText, selectedCultureTags.includes(tag) && { color: theme.gold }]}>
                  {tr(label)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>{tr("Mood Tags")}</Text>
          <View style={styles.chipWrap}>
            {TAG_OPTIONS.map(({ id: tag, label }) => (
              <Pressable
                key={tag}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); toggleTag(tag); }}
                style={[styles.chip, selectedTags.includes(tag) && styles.chipTagActive]}
              >
                <Text style={[styles.chipText, selectedTags.includes(tag) && { color: theme.accent }]}>
                  {tr(label)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
        <Pressable onPress={handleSave} style={styles.saveBtn}>
          <LinearGradient colors={[theme.accent, theme.deepAccent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.saveBtnGradient}>
            <Feather name="check" size={20} color="#FFFFFF" />
            <Text style={styles.saveBtnText}>{saveButtonLabel}</Text>
          </LinearGradient>
        </Pressable>
      </View>

      <MusicImportSheet
        provider={importProvider}
        initialQuery={[title, artist].filter((v) => v.trim()).join(" ")}
        onPick={handleImportPick}
        onClose={() => setImportProvider(null)}
      />
    </View>
  );
}

function makeStyles(t: AppTheme) {
  return StyleSheet.create({
    container: { flex: 1 },
    headerBg: { position: "absolute", top: 0, left: 0, right: 0 },
    header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 12 },
    backBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: t.card, alignItems: "center", justifyContent: "center" },
    headerTitle: { color: t.text, fontFamily: "Poppins_700Bold", fontSize: 18 },
    scroll: { paddingHorizontal: 16, gap: 20, paddingTop: 8 },
    querySeedCard: {
      flexDirection: "row", alignItems: "center", gap: 8,
      backgroundColor: `${t.gold}10`, borderRadius: 14, borderWidth: 1, borderColor: `${t.gold}35`,
      paddingHorizontal: 14, paddingVertical: 12,
    },
    querySeedText: { color: t.text, fontFamily: "Poppins_500Medium", fontSize: 13, flex: 1 },
    streamSection: { gap: 8 },
    streamLabel: { color: t.textSecondary, fontFamily: "Poppins_500Medium", fontSize: 12, textTransform: "uppercase" as const, letterSpacing: 0.8 },
    streamCards: { gap: 8 },
    importedChip: { flexDirection: "row" as const, alignItems: "center" as const, gap: 8, marginTop: 8, backgroundColor: `${t.gold}12`, borderColor: `${t.gold}35`, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
    importedChipText: { flex: 1, fontFamily: "Poppins_500Medium", fontSize: 12, color: t.text },
    streamCard: { flexDirection: "row" as const, alignItems: "center" as const, gap: 12, backgroundColor: t.card, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12 },
    streamIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center" as const, justifyContent: "center" as const },
    streamCardTitle: { fontFamily: "Poppins_600SemiBold", fontSize: 14, color: t.text },
    streamCardSub: { fontFamily: "Poppins_400Regular", fontSize: 11, color: t.textSecondary, marginTop: 1 },
    section: { gap: 8 },
    label: { color: t.textSecondary, fontFamily: "Poppins_500Medium", fontSize: 13, textTransform: "uppercase", letterSpacing: 0.8 },
    subLabel: { color: t.textSecondary, fontFamily: "Poppins_500Medium", fontSize: 12, textTransform: "uppercase", letterSpacing: 0.8 },
    helperText: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 13, lineHeight: 20 },
    helperTextSmall: { color: t.muted, fontFamily: "Poppins_400Regular", fontSize: 12, lineHeight: 18 },
    required: { color: t.accent },
    input: { backgroundColor: t.card, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, color: t.text, fontFamily: "Poppins_400Regular", fontSize: 15, borderWidth: 1, borderColor: t.border },
    inputSmall: { width: 120 },
    inlineSection: { gap: 8 },
    destinationCard: {
      flexDirection: "row", alignItems: "center", gap: 12,
      backgroundColor: t.card, borderRadius: 14, borderWidth: 1, borderColor: t.border,
      paddingHorizontal: 14, paddingVertical: 12,
    },
    destinationIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: `${t.gold}14`, alignItems: "center", justifyContent: "center" },
    destinationCopy: { flex: 1 },
    destinationTitle: { color: t.text, fontFamily: "Poppins_600SemiBold", fontSize: 15 },
    destinationText: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 12, marginTop: 2 },
    energySteps: { flexDirection: "row", gap: 8, height: 12 },
    energyStep: { flex: 1, borderRadius: 6 },
    energyLabels: { flexDirection: "row", justifyContent: "space-between" },
    energyLabelText: { color: t.muted, fontFamily: "Poppins_400Regular", fontSize: 11 },
    chipRow: { gap: 8, paddingVertical: 4 },
    chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, backgroundColor: t.card, borderWidth: 1, borderColor: t.border },
    momentChip: { paddingVertical: 8 },
    chipActive: { borderColor: t.accent, backgroundColor: `${t.accent}15` },
    chipCultureActive: { borderColor: t.gold, backgroundColor: `${t.gold}15` },
    chipTagActive: { borderColor: t.accent, backgroundColor: `${t.accent}15` },
    chipText: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 13 },
    chipTextActive: { color: t.accent },
    destinationChip: {
      minWidth: 140, borderRadius: 14, backgroundColor: t.card, borderWidth: 1, borderColor: t.border,
      paddingHorizontal: 14, paddingVertical: 12, gap: 2,
    },
    destinationBadgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 },
    destinationChipActive: { borderColor: t.gold, backgroundColor: `${t.gold}10` },
    destinationChipHint: { color: t.muted, fontFamily: "Poppins_400Regular", fontSize: 11, lineHeight: 15, marginTop: 3 },
    destinationChipTitle: { color: t.text, fontFamily: "Poppins_600SemiBold", fontSize: 14 },
    destinationChipTitleActive: { color: t.gold },
    destinationChipText: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 12 },
    badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
    badgeAccent: { backgroundColor: `${t.accent}14`, borderWidth: 1, borderColor: `${t.accent}35` },
    badgeAccentText: { color: t.accent },
    badgeGold: { backgroundColor: `${t.gold}14`, borderWidth: 1, borderColor: `${t.gold}35` },
    badgeGoldText: { color: t.gold },
    badgeMuted: { backgroundColor: t.card, borderWidth: 1, borderColor: t.border },
    badgeMutedText: { color: t.textSecondary },
    badgeText: { fontFamily: "Poppins_500Medium", fontSize: 11 },
    smartSetCard: {
      flexDirection: "row", alignItems: "center", gap: 12,
      backgroundColor: `${t.accent}10`, borderRadius: 14, borderWidth: 1, borderColor: `${t.accent}40`,
      paddingHorizontal: 14, paddingVertical: 12,
    },
    smartSetCardCopy: { flex: 1 },
    smartSetCardLabel: { color: t.accent, fontFamily: "Poppins_600SemiBold", fontSize: 12, textTransform: "uppercase", letterSpacing: 0.8 },
    smartSetCardTitle: { color: t.text, fontFamily: "Poppins_600SemiBold", fontSize: 15, marginTop: 2 },
    smartSetCardText: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 12, marginTop: 2, lineHeight: 18 },
    recommendationBanner: {
      flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start",
      backgroundColor: `${t.gold}10`, borderWidth: 1, borderColor: `${t.gold}30`,
      borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6,
    },
    recommendationBannerText: { color: t.gold, fontFamily: "Poppins_500Medium", fontSize: 12 },
    footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.bg },
    saveBtn: { borderRadius: 16, overflow: "hidden" },
    saveBtnGradient: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingVertical: 16, gap: 10 },
    saveBtnText: { color: "#FFFFFF", fontFamily: "Poppins_700Bold", fontSize: 16 },
  });
}
