import { Feather, MaterialIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import * as Linking from "expo-linking";
import * as Print from "expo-print";
import { router, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import React, { useEffect, useMemo, useRef, useState } from "react";
import BpmTapper from "@/components/BpmTapper";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  FlatList,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ActivityIndicator,
} from "react-native";
// These packages require native modules not available in Expo Go —
// guard them so the app still loads; features are hidden when unavailable.
let NfcManager: any = null;
let NfcTech: any = {};
let Ndef: any = { encodeMessage: () => null, textRecord: () => ({}) };
try {
  const _nfc = require("react-native-nfc-manager");
  NfcManager = _nfc.default ?? _nfc;
  NfcTech = _nfc.NfcTech;
  Ndef = _nfc.Ndef;
} catch {}

let DraggableFlatList: any = null;
let ScaleDecorator: any = null;
type RenderItemParams<T> = { item: T; drag: () => void; isActive: boolean; getIndex: () => number | undefined };
try {
  const _dfl = require("react-native-draggable-flatlist");
  DraggableFlatList = _dfl.default ?? _dfl;
  ScaleDecorator = _dfl.ScaleDecorator;
} catch {}

let ReanimatedSwipeable: any = null;
try { ReanimatedSwipeable = require("react-native-gesture-handler/ReanimatedSwipeable").default; } catch {}

let QRCode: any = null;
try { QRCode = require("react-native-qrcode-svg").default; } catch {}

let captureRef: any = null;
try { captureRef = require("react-native-view-shot").captureRef; } catch {}
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WEDDING_MOMENTS, SONG_META } from "@/constants/data";
import type { Song } from "@/constants/data";
import { useApp } from "@/context/AppContext";
import { resolveApiBaseUrl } from "@/lib/app-profile-api";
import { getYouTubeVideoId, songThumbnailUri, youTubeUrlForSong } from "@/lib/song-overrides";
import { Snackbar } from "@/components/ui/Snackbar";
import { usePlayback } from "@/context/PlaybackContext";
import { useTheme, type AppTheme } from "@/context/ThemeContext";
import type { Tr } from "@/constants/ui-strings";
import { useTr } from "@/hooks/useTr";
import {
  connectSpotifyAccount,
  connectYouTubeAccount,
  createSpotifyPlaylist,
  createYouTubePlaylist,
  fetchSpotifyStatus,
  fetchYouTubeStatus,
} from "@/lib/app-profile-api";
import { EnergyBar } from "@/components/ui/EnergyBar";
import { TagChip } from "@/components/ui/TagChip";
import { EnergyArcChart } from "@/components/EnergyArcChart";
import InstagramStoryCard from "@/components/InstagramStoryCard";
import AlternativesModal from "@/components/AlternativesModal";

const SET_COLORS = ["#C8102E", "#D4A017", "#4A90D9", "#5CB85C", "#E67E22", "#9B59B6", "#1ABC9C"];

function calcSetRuntime(songs: Song[], tr: Tr): string {
  const totalSec = songs.reduce((acc, s) => acc + (SONG_META[s.id]?.durationSec ?? 210), 0);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return tr("{hours}h {minutes}m", { hours: h, minutes: m });
  if (m > 0) return tr("{minutes}m {seconds}s", { minutes: m, seconds: s });
  return tr("{seconds}s", { seconds: s });
}

function formatDuration(songCount: number, tr: Tr): string {
  const totalMin = Math.round(songCount * 3.5);
  if (totalMin < 60) return tr("~{minutes} min", { minutes: totalMin });
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? tr("~{hours}h {minutes}m", { hours: h, minutes: m }) : tr("~{hours}h", { hours: h });
}

function songCountText(count: number, tr: Tr): string {
  return count === 1 ? tr("1 song") : tr("{count} songs", { count });
}

export default function SetDetailScreen() {
  const theme = useTheme();
  const tr = useTr();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const {
    sets,
    preferences,
    isAuthenticated,
    getToken,
    addSongToSet,
    removeSongFromSet,
    reorderSongsInSet,
    updateSongNote,
    updateSetColor,
    duplicateSet,
  } = useApp();
  const {
    currentSong,
    status: playbackStatus,
    toggleSongPlayback,
  } = usePlayback();
  const set = sets.find((s) => s.id === id);
  const moment = set ? WEDDING_MOMENTS.find((m) => m.id === set.moment) : null;
  // Display label only; the DJ-dashboard payload keeps the untranslated moment.label.
  const momentLabel = moment ? tr(moment.label) : set?.moment ?? "";
  const [editMode, setEditMode] = useState(false);
  const [showColorPicker, setShowColorPicker] = useState(false);
  const [showArc, setShowArc] = useState(false);
  const [showShareOptions, setShowShareOptions] = useState(false);
  const [showStoryModal, setShowStoryModal] = useState(false);
  const [capturingStory, setCapturingStory] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [showNfcModal, setShowNfcModal] = useState(false);
  const [nfcWriting, setNfcWriting] = useState(false);
  const [showReorderModal, setShowReorderModal] = useState(false);
  const [reorderData, setReorderData] = useState<Song[]>([]);
  const [showQRModal, setShowQRModal] = useState(false);
  const [creatingYouTubePlaylist, setCreatingYouTubePlaylist] = useState(false);
  const [creatingSpotifyPlaylist, setCreatingSpotifyPlaylist] = useState(false);
  const storyCardRef = useRef<View>(null);
  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const [brokenSong, setBrokenSong] = useState<Song | null>(null);
  const [showAlternatives, setShowAlternatives] = useState(false);

  // Snackbar state — "Removed X" with Undo, thumbnail of the removed song.
  const [undoSnackbar, setUndoSnackbar] = useState<{
    visible: boolean;
    song: Song | null;
    originalIndex: number;
    thumbnailUri: string | null;
  }>({ visible: false, song: null, originalIndex: -1, thumbnailUri: null });

  // Auto-scroll: when the set grows, scroll to the newly-added (last) song.
  const songListRef = useRef<FlatList<Song>>(null);
  const prevLengthRef = useRef<number>(set?.songs.length ?? 0);
  useEffect(() => {
    const len = set?.songs.length ?? 0;
    if (len > prevLengthRef.current) {
      // small delay lets layout settle before scrolling
      const t = setTimeout(() => {
        songListRef.current?.scrollToIndex({ index: len - 1, animated: true, viewPosition: 0.4 });
      }, 120);
      prevLengthRef.current = len;
      return () => clearTimeout(t);
    }
    prevLengthRef.current = len;
    return undefined;
  }, [set?.songs.length]);

  const handleAutoEnergySort = () => {
    if (!set || set.songs.length < 2) return;
    const low = [...set.songs].filter(s => s.energyScore < 45).sort((a, b) => a.energyScore - b.energyScore);
    const mid = [...set.songs].filter(s => s.energyScore >= 45 && s.energyScore < 70).sort((a, b) => a.energyScore - b.energyScore);
    const high = [...set.songs].filter(s => s.energyScore >= 70).sort((a, b) => b.energyScore - a.energyScore);
    const hL = Math.ceil(low.length / 2);
    const hM = Math.ceil(mid.length / 2);
    const arc = [...low.slice(0, hL), ...mid.slice(0, hM), ...high, ...mid.slice(hM).reverse(), ...low.slice(hL).reverse()];
    reorderSongsInSet(id!, arc);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    Alert.alert(tr("Energy Arc Applied"), tr("Songs arranged: warmup → peak → cooldown."));
  };

  const eventHostFallback = (() => {
    const et = (preferences.eventType ?? "wedding") as string;
    if (et === "wedding" || et === "nikkah" || et === "mehendi" || et === "sangeet") return tr("Wedding Playlist");
    if (et === "birthday") return tr("Birthday Playlist");
    if (et === "corporate") return tr("Event Playlist");
    if (et === "party") return tr("Party Playlist");
    if (et === "sweet16") return tr("Sweet 16 Playlist");
    if (et === "graduation") return tr("Graduation Playlist");
    return tr("Event Playlist");
  })();

  const buildShareText = (format: "standard" | "whatsapp" | "dj") => {
    if (!set) return "";
    const coupleHeader = preferences.coupleNames ? preferences.coupleNames : eventHostFallback;
    if (format === "whatsapp") {
      const lines = [
        `${coupleHeader} — ${set.name}`,
        `${momentLabel}  |  ${songCountText(set.songs.length, tr)}  |  ${formatDuration(set.songs.length, tr)}`,
        "",
        ...set.songs.map((s, i) => {
          const note = set.songNotes?.[s.id];
          return `${i + 1}. *${s.title}* — ${s.artist}${note ? `\n   _${note}_` : ""}`;
        }),
        "",
        tr("Made with Mosaic Beats"),
      ];
      return lines.join("\n");
    }
    if (format === "dj") {
      const lines = [
        `━━━━━━━━━━━━━━━━━━━━━━━━`,
        `  ${tr("DJ BRIEF — {name}", { name: set.name })}`,
        `━━━━━━━━━━━━━━━━━━━━━━━━`,
        coupleHeader,
        tr("Event: {moment}", { moment: momentLabel }),
        tr("Duration: {duration}", { duration: formatDuration(set.songs.length, tr) }),
        tr("Songs: {count}", { count: set.songs.length }),
        ``,
        ...set.songs.map((s, i) => {
          const note = set.songNotes?.[s.id];
          const bpm = s.bpmRange ? tr("{bpm} BPM", { bpm: s.bpmRange.split("-")[0] }) : "";
          const energy = tr("E:{energy}", { energy: s.energyScore });
          return [
            `#${i + 1}  ${s.title.toUpperCase()}`,
            `   ${tr("Artist: {artist}", { artist: s.artist })}`,
            `   ${[bpm, energy].filter(Boolean).join("  |  ")}`,
            note ? `   ${tr("NOTE: {note}", { note })}` : "",
            `   ${youTubeUrlForSong(s)}`,
            "",
          ].filter(l => l !== undefined).join("\n");
        }),
        `━━━━━━━━━━━━━━━━━━━━━━━━`,
        tr("Made with Mosaic Beats"),
      ];
      return lines.join("\n");
    }
    const lines = [
      coupleHeader,
      `${set.name}  |  ${tr("Moment: {moment}", { moment: momentLabel })}`,
      `${tr("Songs: {count}", { count: set.songs.length })}  |  ${formatDuration(set.songs.length, tr)}`,
      "",
      ...set.songs.map((s, i) => {
        const note = set.songNotes?.[s.id];
        return `${i + 1}. ${s.title} — ${s.artist}${s.bpmRange ? ` (${tr("{bpm} BPM", { bpm: s.bpmRange.split("-")[0] })})` : ""}\n   ▶ ${youTubeUrlForSong(s)}${note ? `\n   📝 ${note}` : ""}`;
      }),
      "",
      `${tr("Made with Mosaic Beats")} 🎶`,
    ];
    return lines.join("\n");
  };

  const buildDJInvitePayload = () => {
    const payload = { set: set!, momentLabel: moment?.label, eventType: preferences.eventType ?? "wedding" };
    const hash = btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
    // The DJ dashboard is served from the same site as the API (see netlify.toml).
    const url = `${resolveApiBaseUrl()}/dj-dashboard/#${hash}`;
    const et = (preferences.eventType ?? "wedding") as string;
    const eventLabel =
      et === "birthday"   ? tr("birthday party") :
      et === "corporate"  ? tr("event") :
      et === "party"      ? tr("party") :
      et === "mehendi"    ? tr("Mehendi celebration") :
      et === "sangeet"    ? tr("Sangeet night") :
      et === "nikkah"     ? tr("Nikkah ceremony") :
      et === "sweet16"    ? tr("Sweet 16 party") :
      et === "graduation" ? tr("graduation party") :
      tr("wedding");
    const greeting = preferences.coupleNames
      ? tr("Hi! Here's the DJ console link for {names}'s {event} 🎧", { names: preferences.coupleNames, event: eventLabel })
      : tr("Hi! Here's the DJ console link for our {event} 🎧", { event: eventLabel });
    const songCount = set!.songs.length;
    const duration = formatDuration(songCount, tr);
    const tracks = songCount === 1 ? tr("1 track") : tr("{count} tracks", { count: songCount });
    const details = moment
      ? tr("Open it on your laptop or desktop before you start. Everything loads instantly — {tracks} ({duration}) ({moment}), BPM, energy scores and all the notes. No account needed.", { tracks, duration, moment: momentLabel })
      : tr("Open it on your laptop or desktop before you start. Everything loads instantly — {tracks} ({duration}), BPM, energy scores and all the notes. No account needed.", { tracks, duration });
    const message = [
      greeting,
      ``,
      `👉 ${url}`,
      ``,
      details,
      ``,
      tr("Powered by Mosaic Beats"),
    ].join("\n");
    return { url, message };
  };

  const handleShare = async (format: "standard" | "whatsapp" | "dj" = "standard") => {
    if (!set) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      const result = await Share.share({ message: buildShareText(format) });
      if (result.action === Share.sharedAction) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    } catch {
      // Share dismissed or failed silently — no haptic.
    }
  };

  const handleCaptureStoryCard = async () => {
    if (Platform.OS === "web" || !captureRef) {
      Alert.alert(tr("Not available"), tr("The Instagram Story card export requires a native build."));
      return;
    }
    if (!storyCardRef.current) return;
    try {
      setCapturingStory(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const uri = await captureRef(storyCardRef, { format: "png", quality: 1, result: "tmpfile" });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: tr("Share your Wedding Playlist"), UTI: "public.png" });
      } else {
        Alert.alert(tr("Saved"), tr("Image saved to your device."));
      }
    } catch {
      Alert.alert(tr("Error"), tr("Could not capture the story card. Please try again."));
    } finally {
      setCapturingStory(false);
    }
  };

  const buildPdfHtml = () => {
    if (!set) return "";
    const couple = preferences.coupleNames ?? eventHostFallback;
    const rows = set.songs.map((s, i) => {
      const note = set.songNotes?.[s.id] ?? "";
      const bpm = s.bpmRange ? tr("{bpm} BPM", { bpm: s.bpmRange.split("-")[0] }) : "";
      return `<tr style="border-bottom:1px solid #2a1a1c">
        <td style="padding:10px 8px;color:#7A6055;font-size:12px;width:28px">${i + 1}</td>
        <td style="padding:10px 8px">
          <div style="font-weight:600;font-size:14px;color:#FAF0E6">${s.title}</div>
          <div style="font-size:12px;color:#9A7A75;margin-top:2px">${s.artist}</div>
          ${note ? `<div style="font-size:11px;color:#D4A017;margin-top:4px">📝 ${note}</div>` : ""}
        </td>
        <td style="padding:10px 8px;text-align:right;font-size:11px;color:#D4A017;white-space:nowrap">${bpm}</td>
        <td style="padding:10px 8px;text-align:right;font-size:11px;color:#C8102E;white-space:nowrap">${tr("E:{energy}", { energy: s.energyScore })}</td>
      </tr>`;
    }).join("");
    return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
    <style>body{background:#0F0708;color:#FAF0E6;font-family:Georgia,serif;margin:0;padding:0}
    .cover{background:linear-gradient(135deg,#1A0B0C,#0F0708);padding:48px 40px 36px;border-bottom:3px solid #C8102E}
    h1{margin:0 0 6px;font-size:32px;letter-spacing:-0.5px}.sub{color:#D4A017;font-size:13px;letter-spacing:2px;text-transform:uppercase;margin-bottom:16px}
    .meta{display:flex;gap:24px;margin-top:20px}.metaitem{text-align:center}.metaval{font-size:22px;font-weight:bold;color:#C8102E}.metalabel{font-size:10px;color:#7A6055;text-transform:uppercase;letter-spacing:1px;margin-top:2px}
    .body{padding:32px 40px}table{width:100%;border-collapse:collapse}.footer{margin-top:40px;padding-top:16px;border-top:1px solid #2a1a1c;text-align:center;color:#5A4045;font-size:11px}
    </style></head><body>
    <div class="cover">
      <div class="sub">${tr("Wedding Music Brief")}</div>
      <h1>${set.name}</h1>
      <div style="color:#9A7A75;margin-top:6px">${momentLabel}</div>
      ${couple ? `<div style="color:#FAF0E6;margin-top:4px;font-size:14px">${couple}</div>` : ""}
      <div class="meta">
        <div class="metaitem"><div class="metaval">${set.songs.length}</div><div class="metalabel">${tr("Songs")}</div></div>
        <div class="metaitem"><div class="metaval">${formatDuration(set.songs.length, tr)}</div><div class="metalabel">${tr("Runtime")}</div></div>
        <div class="metaitem"><div class="metaval">${set.songs.length > 0 ? Math.round(set.songs.reduce((a,s)=>a+s.energyScore,0)/set.songs.length) : 0}</div><div class="metalabel">${tr("Avg Energy")}</div></div>
      </div>
    </div>
    <div class="body"><table><tbody>${rows}</tbody></table>
    <div class="footer">${tr("Generated by Mosaic Beats · Multicultural Wedding Music Planning")}</div>
    </div></body></html>`;
  };

  const handleExportPdf = async () => {
    if (!set) return;
    try {
      setGeneratingPdf(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const html = buildPdfHtml();
      const { uri } = await Print.printToFileAsync({ html, base64: false });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: tr("{name} — DJ Brief", { name: set.name }), UTI: "com.adobe.pdf" });
      } else {
        await Print.printAsync({ html });
      }
    } catch {
      Alert.alert(tr("Error"), tr("Could not generate PDF. Please try again."));
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleCreateSpotifyPlaylist = async () => {
    if (!set) return;
    if (!isAuthenticated) {
      Alert.alert(tr("Sign in first"), tr("Sign in under Settings → Account before creating a Spotify playlist."));
      return;
    }
    if (set.songs.length === 0) {
      Alert.alert(tr("No songs yet"), tr("Add songs to this set before exporting it to Spotify."));
      return;
    }
    try {
      setCreatingSpotifyPlaylist(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const status = await fetchSpotifyStatus(getToken);
      if (!status.connected) await connectSpotifyAccount(getToken);
      const result = await createSpotifyPlaylist({
        name: preferences.coupleNames ? `${preferences.coupleNames} — ${set.name}` : set.name,
        description: `Moment: ${moment?.label ?? set.moment}. Created with Mosaic Beats`,
        tracks: set.songs.map((song) => ({ title: song.title, artist: song.artist })),
      }, getToken);
      setShowShareOptions(false);
      const missing = result.unmatched.length;
      const missingTitles = `${result.unmatched.slice(0, 3).map((t) => t.title).join(", ")}${missing > 3 ? "…" : ""}`;
      const missingCopy = missing > 0
        ? `\n\n${missing === 1
          ? tr("1 song wasn't found on Spotify: {titles}", { titles: missingTitles })
          : tr("{count} songs weren't found on Spotify: {titles}", { count: missing, titles: missingTitles })}`
        : "";
      const addedCopy = result.addedCount === 1
        ? tr("1 song added to a private playlist.")
        : tr("{count} songs added to a private playlist.", { count: result.addedCount });
      Alert.alert(tr("Spotify playlist created"), `${addedCopy}${missingCopy}`, [
        { text: tr("Open in Spotify"), onPress: () => Linking.openURL(result.playlistUrl) },
        { text: tr("Done"), style: "cancel" },
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not create Spotify playlist";
      if (message !== "Spotify connect was cancelled") Alert.alert(tr("Could not create Spotify playlist"), tr(message));
    } finally {
      setCreatingSpotifyPlaylist(false);
    }
  };

  const handleCreateYouTubePlaylist = async () => {
    if (!set) return;
    if (!isAuthenticated) {
      Alert.alert(tr("Sign in first"), tr("Sign in under Settings → Account before creating a YouTube playlist."));
      return;
    }
    try {
      setCreatingYouTubePlaylist(true);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const status = await fetchYouTubeStatus(getToken);
      if (!status.connected) await connectYouTubeAccount(getToken);
      const result = await createYouTubePlaylist({
        title: preferences.coupleNames ? `${preferences.coupleNames} — ${set.name}` : set.name,
        description: [`Moment: ${moment?.label ?? set.moment}`, "Created with Mosaic Beats"].join("\n"),
        privacyStatus: "unlisted",
        videoIds: set.songs.map((song) => getYouTubeVideoId(song)).filter(Boolean),
      }, getToken);
      setShowShareOptions(false);
      const failedCount = result.failedVideoIds.length;
      const failureCopy = failedCount === 0
        ? ""
        : failedCount === 1
          ? ` ${tr("1 song could not be added.")}`
          : ` ${tr("{count} songs could not be added.", { count: failedCount })}`;
      Alert.alert(tr("YouTube playlist created"), `${tr("\"{title}\" is ready on YouTube.", { title: result.title })}${failureCopy}`, [
        { text: tr("Open Playlist"), onPress: () => Linking.openURL(result.playlistUrl) },
        { text: tr("Done"), style: "cancel" },
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not create YouTube playlist";
      if (message !== "YouTube connect was cancelled") Alert.alert(tr("Could not create YouTube playlist"), tr(message));
    } finally {
      setCreatingYouTubePlaylist(false);
    }
  };

  const handleNfcWrite = async () => {
    if (Platform.OS === "web" || !NfcManager) {
      Alert.alert(tr("Not available"), tr("NFC writing requires a native development build."));
      return;
    }
    setNfcWriting(true);
    try {
      const supported = await NfcManager.isSupported();
      if (!supported) { Alert.alert(tr("NFC not supported"), tr("Your device does not support NFC.")); setNfcWriting(false); return; }
      await NfcManager.start();
      await NfcManager.requestTechnology(NfcTech.Ndef);
      const payload = buildShareText("dj");
      const bytes = Ndef.encodeMessage([Ndef.textRecord(payload)]);
      if (bytes) await NfcManager.ndefHandler.writeNdefMessage(bytes);
      await NfcManager.cancelTechnologyRequest();
      setShowNfcModal(false);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert(tr("Written!"), tr("Set brief written to NFC tag successfully."));
    } catch {
      await NfcManager.cancelTechnologyRequest().catch(() => {});
      Alert.alert(tr("NFC Error"), tr("Could not write to tag. Make sure the tag is compatible and held steady."));
    } finally {
      setNfcWriting(false);
    }
  };

  const handleOpenYouTube = (song: Song) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Linking.openURL(youTubeUrlForSong(song));
  };

  const handlePreviewPlayback = async (song: Song) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if ((preferences.playbackMode ?? "preview_only") === "youtube") { handleOpenYouTube(song); return; }
    const result = await toggleSongPlayback(song);
    if (!result.ok) {
      Alert.alert(tr("Preview unavailable"), tr(result.reason), [
        { text: tr("Not now"), style: "cancel" },
        { text: tr("Open YouTube"), onPress: () => handleOpenYouTube(song) },
      ]);
    }
  };

  const handleRemoveSong = (songId: string) => {
    if (!set) return;
    const idx = set.songs.findIndex((s) => s.id === songId);
    const song = set.songs[idx];
    if (!song) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    removeSongFromSet(id!, songId);
    setUndoSnackbar({
      visible: true,
      song,
      originalIndex: idx,
      thumbnailUri: songThumbnailUri(song),
    });
  };

  const handleUndoRemove = () => {
    if (!undoSnackbar.song) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    // Re-add then reorder to original position.
    addSongToSet(id!, undoSnackbar.song);
    if (set && undoSnackbar.originalIndex >= 0 && undoSnackbar.originalIndex < set.songs.length + 1) {
      // We can't perfectly restore order without inspecting the latest songs after the add,
      // but we attempt to: pull the just-added song to the original index.
      setTimeout(() => {
        const current = sets.find((s) => s.id === id);
        if (!current) return;
        const target = undoSnackbar.song!;
        const without = current.songs.filter((s) => s.id !== target.id);
        const rebuilt = [
          ...without.slice(0, undoSnackbar.originalIndex),
          target,
          ...without.slice(undoSnackbar.originalIndex),
        ];
        reorderSongsInSet(id!, rebuilt);
      }, 60);
    }
  };

  const moveUp = (index: number) => {
    if (!set || index === 0) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const newSongs = [...set.songs];
    [newSongs[index - 1], newSongs[index]] = [newSongs[index], newSongs[index - 1]];
    reorderSongsInSet(id!, newSongs);
  };

  const moveDown = (index: number) => {
    if (!set || index === set.songs.length - 1) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const newSongs = [...set.songs];
    [newSongs[index], newSongs[index + 1]] = [newSongs[index + 1], newSongs[index]];
    reorderSongsInSet(id!, newSongs);
  };

  const otherSetNamesBySongId = useMemo(() => {
    const songMap = new Map<string, string[]>();
    for (const candidateSet of sets) {
      if (candidateSet.id === id) continue;
      for (const candidateSong of candidateSet.songs) {
        const existingNames = songMap.get(candidateSong.id);
        if (existingNames) existingNames.push(candidateSet.name);
        else songMap.set(candidateSong.id, [candidateSet.name]);
      }
    }
    return songMap;
  }, [id, sets]);

  if (!set) {
    return (
      <View style={[styles.container, { backgroundColor: theme.bg }]}>
        <Pressable onPress={() => router.back()} style={[styles.backBtnAbs, { top: topPad + 8, left: 16 }]}>
          <Feather name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <View style={styles.notFound}><Text style={styles.notFoundText}>{tr("Set not found")}</Text></View>
      </View>
    );
  }

  const accentColor = set.color ?? theme.accent;
  const avgEnergy = set.songs.length > 0
    ? Math.round(set.songs.reduce((a, s) => a + s.energyScore, 0) / set.songs.length)
    : 0;

  const renderSwipeRemove = (songId: string) => () => (
    <TouchableOpacity
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        removeSongFromSet(id!, songId);
      }}
      style={styles.swipeRemoveAction}
      activeOpacity={0.85}
    >
      <Feather name="trash-2" size={20} color="#FFFFFF" />
      <Text style={styles.swipeRemoveText}>{tr("Remove")}</Text>
    </TouchableOpacity>
  );

  const renderSetSong = ({ item: song, index }: { item: Song; index: number }) => {
    const otherSets = otherSetNamesBySongId.get(song.id) ?? [];

    const row = (
      <View style={styles.songRow}>
        <View style={styles.songRank}>
          <Text style={styles.songRankText}>{index + 1}</Text>
        </View>
        <View style={styles.songInfo}>
          <Text style={styles.songTitle} numberOfLines={1}>{song.title}</Text>
          <Text style={styles.songArtist} numberOfLines={1}>{song.artist}</Text>
          <View style={styles.songTags}>
            <TagChip label={song.energyScore >= 75 ? tr("High Energy") : song.energyScore >= 45 ? tr("Mid Energy") : tr("Chill")} variant="energy" />
            {otherSets.length > 0 && (
              <View style={styles.dupWarn}>
                <Feather name="alert-circle" size={10} color={theme.gold} />
                <Text style={styles.dupWarnText}>{tr("Also in {name}", { name: otherSets[0] })}</Text>
              </View>
            )}
            {song.bpmRange && (
              <View style={styles.bpmPill}>
                <Text style={styles.bpmText}>{tr("{bpm} BPM", { bpm: song.bpmRange.split("-")[0] })}</Text>
              </View>
            )}
            {song.dholScore > 70 && <TagChip label={tr("Dhol")} variant="culture" />}
          </View>
          {editMode ? (
            <TextInput
              style={styles.djNoteInput}
              placeholder={tr("Add DJ note (e.g. fade in at 0:45)...")}
              placeholderTextColor={theme.muted}
              value={set.songNotes?.[song.id] ?? ""}
              onChangeText={(text) => updateSongNote(id!, song.id, text)}
              multiline={false}
            />
          ) : set.songNotes?.[song.id] ? (
            <View style={styles.djNoteDisplay}>
              <Feather name="file-text" size={11} color={theme.gold} />
              <Text style={styles.djNoteText}>{set.songNotes[song.id]}</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.songActions}>
          <TouchableOpacity
            onPress={() => { void handlePreviewPlayback(song); }}
            style={styles.playBtn}
            activeOpacity={0.8}
          >
            <Feather
              name={
                (preferences.playbackMode ?? "preview_only") === "youtube"
                  ? "youtube"
                  : currentSong?.id === song.id && playbackStatus === "playing"
                    ? "pause"
                    : currentSong?.id === song.id && playbackStatus === "loading"
                      ? "loader"
                      : "play"
              }
              size={14}
              color="#FFFFFF"
            />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => handleOpenYouTube(song)} style={styles.ytBtn} activeOpacity={0.8}>
            <Feather name="youtube" size={14} color={theme.accent} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setBrokenSong(song);
              setShowAlternatives(true);
            }}
            style={styles.brokenBtn}
            activeOpacity={0.8}
          >
            <Feather name="alert-circle" size={13} color="#FF8C00" />
          </TouchableOpacity>
          {editMode && (
            <View style={styles.reorderBtns}>
              <TouchableOpacity onPress={() => moveUp(index)} style={[styles.reorderBtn, index === 0 && styles.reorderBtnDisabled]} disabled={index === 0} activeOpacity={0.8}>
                <Feather name="chevron-up" size={14} color={index === 0 ? theme.muted : theme.text} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => moveDown(index)} style={[styles.reorderBtn, index === set.songs.length - 1 && styles.reorderBtnDisabled]} disabled={index === set.songs.length - 1} activeOpacity={0.8}>
                <Feather name="chevron-down" size={14} color={index === set.songs.length - 1 ? theme.muted : theme.text} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => handleRemoveSong(song.id)} style={styles.removeBtn} activeOpacity={0.8}>
                <Feather name="x" size={14} color="#FF6B6B" />
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>
    );

    if (ReanimatedSwipeable && !editMode) {
      return (
        <ReanimatedSwipeable
          renderRightActions={renderSwipeRemove(song.id)}
          overshootRight={false}
          friction={2}
          rightThreshold={60}
        >
          {row}
        </ReanimatedSwipeable>
      );
    }
    return row;
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <LinearGradient colors={[`${accentColor}20`, "transparent"]} style={[styles.headerBg, { height: 250 + topPad }]} />

      <View style={[styles.header, { paddingTop: topPad + 8 }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel={tr("Go back")}
        >
          <Feather name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => setShowColorPicker(v => !v)}
            style={[styles.actionBtn, { borderColor: accentColor }]}
            accessibilityRole="button"
            accessibilityLabel={tr("Change set color")}
            accessibilityState={{ expanded: showColorPicker }}
          >
            <View style={[styles.colorDot, { backgroundColor: accentColor }]} />
          </Pressable>
          <Pressable
            onPress={() => router.push({ pathname: "/set/dj/[id]", params: { id: set.id } })}
            style={styles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel={tr("Open DJ mode")}
          >
            <Feather name="monitor" size={18} color={theme.textSecondary} />
          </Pressable>
          <Pressable
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setEditMode(v => !v); }}
            style={[styles.actionBtn, editMode && styles.actionBtnActive]}
            accessibilityRole="button"
            accessibilityLabel={editMode ? tr("Exit edit mode") : tr("Edit set")}
            accessibilityState={{ selected: editMode }}
          >
            <Feather name="edit-2" size={18} color={editMode ? "#FFFFFF" : theme.textSecondary} />
          </Pressable>
          {set && set.songs.length > 1 && (
            <Pressable
              onPress={() => { setReorderData([...set.songs]); setShowReorderModal(true); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
              style={styles.actionBtn}
              accessibilityRole="button"
              accessibilityLabel={tr("Reorder songs")}
              accessibilityHint={tr("Opens a reorderable list; long-press the grip to drag")}
            >
              <Feather name="menu" size={18} color={theme.textSecondary} />
            </Pressable>
          )}
          <Pressable
            onPress={() => setShowShareOptions(true)}
            style={styles.actionBtn}
            accessibilityRole="button"
            accessibilityLabel={tr("Share set")}
          >
            <Feather name="share-2" size={18} color={theme.textSecondary} />
          </Pressable>
        </View>
      </View>

      {showColorPicker && (
        <View style={styles.colorPickerBar}>
          {SET_COLORS.map(c => (
            <TouchableOpacity
              key={c}
              onPress={() => { updateSetColor(id!, c); setShowColorPicker(false); Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
              style={[styles.colorOption, { backgroundColor: c }, set.color === c && styles.colorOptionSelected]}
              activeOpacity={0.8}
            />
          ))}
        </View>
      )}

      <FlatList
        ref={songListRef}
        data={set.songs}
        keyExtractor={(song) => song.id}
        renderItem={renderSetSong}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={9}
        removeClippedSubviews={Platform.OS !== "web"}
        onScrollToIndexFailed={(info) => {
          // Item may not be measured yet — back off and try again.
          setTimeout(() => songListRef.current?.scrollToIndex({ index: info.index, animated: true, viewPosition: 0.4 }), 200);
        }}
        ItemSeparatorComponent={() => <View style={styles.songRowSpacer} />}
        ListHeaderComponent={
          <>
            <View style={styles.setInfo}>
              <View style={styles.momentTag}>
                <Feather name="music" size={13} color={theme.gold} />
                <Text style={styles.momentTagText}>{momentLabel}</Text>
              </View>
              <Text style={styles.setName}>{set.name}</Text>
              {preferences.coupleNames && (
                <View style={styles.coupleNamesRow}>
                  <MaterialIcons name="favorite" size={13} color={theme.accent} />
                  <Text style={styles.coupleNames}>{preferences.coupleNames}</Text>
                </View>
              )}
              <View style={styles.setStats}>
                <View style={styles.statPill}>
                  <Feather name="music" size={13} color={theme.textSecondary} />
                  <Text style={styles.statPillText}>{songCountText(set.songs.length, tr)}</Text>
                </View>
                {set.songs.length > 0 && (
                  <View style={styles.statPill}>
                    <Feather name="clock" size={13} color={theme.textSecondary} />
                    <Text style={styles.statPillText}>{calcSetRuntime(set.songs, tr)}</Text>
                  </View>
                )}
                {avgEnergy > 0 && (
                  <View style={styles.statPill}>
                    <Feather name="zap" size={13} color={theme.textSecondary} />
                    <Text style={styles.statPillText}>{tr("Avg {energy}", { energy: avgEnergy })}</Text>
                  </View>
                )}
                {set.songs.length > 0 && (
                  <Pressable onPress={() => setShowArc(v => !v)} style={[styles.statPill, showArc && styles.statPillActive]}>
                    <Feather name="activity" size={13} color={showArc ? theme.accent : theme.textSecondary} />
                    <Text style={[styles.statPillText, showArc && { color: theme.accent }]}>{tr("Energy Arc")}</Text>
                  </Pressable>
                )}
                {set.songs.length > 1 && (
                  <Pressable onPress={handleAutoEnergySort} style={styles.statPill}>
                    <Feather name="trending-up" size={13} color={theme.gold} />
                    <Text style={[styles.statPillText, { color: theme.gold }]}>{tr("Auto-Sort Arc")}</Text>
                  </Pressable>
                )}
              </View>
            </View>

            {showArc && set.songs.length > 0 && (
              <View style={styles.arcCard}>
                <Text style={styles.arcTitle}>{tr("Energy Arc")}</Text>
                <EnergyArcChart energyScores={set.songs.map(s => s.energyScore)} height={72} />
              </View>
            )}

            <View style={styles.bpmTapperRow}>
              <BpmTapper compact onBpmDetected={() => {}} />
            </View>
          </>
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Feather name="music" size={36} color={theme.muted} />
            <Text style={styles.emptyText}>{tr("No songs in this set yet")}</Text>
            <Pressable onPress={() => router.back()} style={styles.addMoreBtn}>
              <Text style={styles.addMoreText}>{tr("Browse Moments")}</Text>
            </Pressable>
          </View>
        }
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      />

      {set.songs.length > 0 && (
        <View style={[styles.footer, { paddingBottom: insets.bottom + 16 }]}>
          <Pressable
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); duplicateSet(id!); Alert.alert(tr("Duplicated"), tr("\"{name}\" created", { name: `${set.name} (Copy)` })); }}
            style={styles.dupeBtn}
          >
            <Feather name="copy" size={16} color={theme.textSecondary} />
            <Text style={styles.dupeBtnText}>{tr("Duplicate")}</Text>
          </Pressable>
          <Pressable onPress={() => router.push({ pathname: "/song/add", params: { setId: id } })} style={styles.customSongBtn}>
            <Feather name="plus-circle" size={16} color={theme.textSecondary} />
          </Pressable>
          <Pressable onPress={() => setShowShareOptions(true)} style={styles.shareBtn}>
            <Feather name="share-2" size={18} color={theme.accent} />
            <Text style={styles.shareBtnText}>{tr("Share")}</Text>
          </Pressable>
          <Pressable onPress={() => router.push({ pathname: "/set/dj/[id]", params: { id: set.id } })} style={styles.djBtn}>
            <LinearGradient colors={[theme.accent, theme.deepAccent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.djBtnGradient}>
              <Feather name="monitor" size={18} color="#FFFFFF" />
              <Text style={styles.djBtnText}>{tr("DJ Mode")}</Text>
            </LinearGradient>
          </Pressable>
        </View>
      )}

      {/* Share options modal */}
      <Modal visible={showShareOptions} animationType="slide" transparent onRequestClose={() => setShowShareOptions(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: insets.bottom + 24 }]}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{tr("Share Set")}</Text>
            <Pressable onPress={() => { setShowShareOptions(false); handleShare("standard"); }} style={styles.shareOption}>
              <View style={[styles.shareOptionIcon, { backgroundColor: `${theme.accent}20` }]}>
                <Feather name="share-2" size={20} color={theme.accent} />
              </View>
              <View style={styles.shareOptionInfo}>
                <Text style={styles.shareOptionTitle}>{tr("Standard Share")}</Text>
                <Text style={styles.shareOptionSub}>{tr("Song list with YouTube links + BPM")}</Text>
              </View>
            </Pressable>
            <Pressable onPress={() => { setShowShareOptions(false); handleShare("whatsapp"); }} style={styles.shareOption}>
              <View style={[styles.shareOptionIcon, { backgroundColor: "#25D36620" }]}>
                <Feather name="message-circle" size={20} color="#25D366" />
              </View>
              <View style={styles.shareOptionInfo}>
                <Text style={styles.shareOptionTitle}>{tr("WhatsApp Format")}</Text>
                <Text style={styles.shareOptionSub}>{tr("Bold title, italic notes, easy to read")}</Text>
              </View>
            </Pressable>
            <Pressable onPress={() => { setShowShareOptions(false); handleShare("dj"); }} style={styles.shareOption}>
              <View style={[styles.shareOptionIcon, { backgroundColor: `${theme.gold}20` }]}>
                <Feather name="headphones" size={20} color={theme.gold} />
              </View>
              <View style={styles.shareOptionInfo}>
                <Text style={styles.shareOptionTitle}>{tr("Send to DJ")}</Text>
                <Text style={styles.shareOptionSub}>{tr("Formal brief with BPM, energy, DJ notes")}</Text>
              </View>
            </Pressable>
            <Pressable onPress={handleCreateYouTubePlaylist} style={styles.shareOption} disabled={creatingYouTubePlaylist}>
              <View style={[styles.shareOptionIcon, { backgroundColor: "#FF000020" }]}>
                {creatingYouTubePlaylist ? <ActivityIndicator size="small" color="#FF0000" /> : <Feather name="youtube" size={20} color="#FF0000" />}
              </View>
              <View style={styles.shareOptionInfo}>
                <Text style={styles.shareOptionTitle}>{creatingYouTubePlaylist ? tr("Creating YouTube Playlist...") : tr("Create YouTube Playlist")}</Text>
                <Text style={styles.shareOptionSub}>{tr("Connect YouTube once, then build this set as an unlisted playlist")}</Text>
              </View>
            </Pressable>
            <Pressable onPress={handleCreateSpotifyPlaylist} style={styles.shareOption} disabled={creatingSpotifyPlaylist}>
              <View style={[styles.shareOptionIcon, { backgroundColor: "#1DB95420" }]}>
                {creatingSpotifyPlaylist ? <ActivityIndicator size="small" color="#1DB954" /> : <Feather name="music" size={20} color="#1DB954" />}
              </View>
              <View style={styles.shareOptionInfo}>
                <Text style={styles.shareOptionTitle}>{creatingSpotifyPlaylist ? tr("Creating Spotify Playlist...") : tr("Create Spotify Playlist")}</Text>
                <Text style={styles.shareOptionSub}>{tr("Connect Spotify once, then save this set as a private playlist")}</Text>
              </View>
            </Pressable>
            <Pressable onPress={() => { setShowShareOptions(false); setTimeout(() => setShowStoryModal(true), 300); }} style={styles.shareOption}>
              <View style={[styles.shareOptionIcon, { backgroundColor: "#E1306C20" }]}>
                <Feather name="instagram" size={20} color="#E1306C" />
              </View>
              <View style={styles.shareOptionInfo}>
                <Text style={styles.shareOptionTitle}>{tr("Instagram Story Card")}</Text>
                <Text style={styles.shareOptionSub}>{tr("Beautiful image card — save & share to Stories")}</Text>
              </View>
            </Pressable>
            <Pressable onPress={() => { setShowShareOptions(false); setTimeout(handleExportPdf, 300); }} style={styles.shareOption} disabled={generatingPdf}>
              <View style={[styles.shareOptionIcon, { backgroundColor: "#4A90D920" }]}>
                {generatingPdf ? <ActivityIndicator size="small" color="#4A90D9" /> : <Feather name="file-text" size={20} color="#4A90D9" />}
              </View>
              <View style={styles.shareOptionInfo}>
                <Text style={styles.shareOptionTitle}>{tr("Export as PDF")}</Text>
                <Text style={styles.shareOptionSub}>{tr("Formatted DJ brief — dark theme, printer-ready")}</Text>
              </View>
            </Pressable>
            <Pressable onPress={() => { setShowShareOptions(false); setTimeout(() => setShowNfcModal(true), 300); }} style={styles.shareOption}>
              <View style={[styles.shareOptionIcon, { backgroundColor: "#1ABC9C20" }]}>
                <Feather name="wifi" size={20} color="#1ABC9C" />
              </View>
              <View style={styles.shareOptionInfo}>
                <Text style={styles.shareOptionTitle}>{tr("Write to NFC Tag")}</Text>
                <Text style={styles.shareOptionSub}>{tr("Tap NFC tag to send set brief to DJ equipment")}</Text>
              </View>
            </Pressable>
            <Pressable onPress={() => { setShowShareOptions(false); setTimeout(() => setShowQRModal(true), 300); }} style={styles.shareOption}>
              <View style={[styles.shareOptionIcon, { backgroundColor: "#9B59B620" }]}>
                <Feather name="grid" size={20} color="#9B59B6" />
              </View>
              <View style={styles.shareOptionInfo}>
                <Text style={styles.shareOptionTitle}>{tr("Guest Voting QR Code")}</Text>
                <Text style={styles.shareOptionSub}>{tr("Display QR — guests scan to see & vote on the setlist")}</Text>
              </View>
            </Pressable>
            <Pressable
              onPress={async () => {
                if (!set) return;
                setShowShareOptions(false);
                try {
                  const { url, message } = buildDJInvitePayload();
                  await Share.share({ message, url });
                } catch {
                  Alert.alert(tr("Could not share"), tr("Try the DJ Brief option instead."));
                }
              }}
              style={styles.shareOption}
            >
              <View style={[styles.shareOptionIcon, { backgroundColor: "#C8102E20" }]}>
                <Feather name="send" size={20} color="#C8102E" />
              </View>
              <View style={styles.shareOptionInfo}>
                <Text style={styles.shareOptionTitle}>{tr("Invite DJ to Dashboard")}</Text>
                <Text style={styles.shareOptionSub}>{tr("Send a link — DJ opens it and the full console loads instantly")}</Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => {
                if (!set) return;
                setShowShareOptions(false);
                try {
                  const { message } = buildDJInvitePayload();
                  Linking.openURL(`https://wa.me/?text=${encodeURIComponent(message)}`);
                } catch {
                  Alert.alert(tr("Could not open WhatsApp"), tr("Make sure WhatsApp is installed."));
                }
              }}
              style={styles.shareOption}
            >
              <View style={[styles.shareOptionIcon, { backgroundColor: "#25D36620" }]}>
                <Feather name="message-circle" size={20} color="#25D366" />
              </View>
              <View style={styles.shareOptionInfo}>
                <Text style={styles.shareOptionTitle}>{tr("Send DJ Link via WhatsApp")}</Text>
                <Text style={styles.shareOptionSub}>{tr("Opens WhatsApp with the console link pre-filled")}</Text>
              </View>
            </Pressable>
            <Pressable onPress={() => setShowShareOptions(false)} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>{tr("Cancel")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Instagram Story Card Modal */}
      <Modal visible={showStoryModal} animationType="slide" transparent onRequestClose={() => setShowStoryModal(false)}>
        <View style={styles.storyModalOverlay}>
          <View style={[styles.storyModalSheet, { paddingBottom: insets.bottom + 24 }]}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{tr("Instagram Story Card")}</Text>
            <Text style={styles.storyModalSub}>{tr("Preview your playlist card, then save or share it.")}</Text>
            <View style={styles.storyCardPreviewWrap}>
              <InstagramStoryCard
                ref={storyCardRef}
                setName={set.name}
                momentLabel={momentLabel}
                coupleNames={preferences.coupleNames}
                songs={set.songs}
                accentColor={set.color ?? theme.accent}
              />
            </View>
            <Pressable onPress={handleCaptureStoryCard} style={[styles.storyShareBtn, capturingStory && styles.storyShareBtnBusy]} disabled={capturingStory}>
              {capturingStory ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Feather name="download" size={18} color="#FFFFFF" />
                  <Text style={styles.storyShareBtnText}>{tr("Save & Share Image")}</Text>
                </>
              )}
            </Pressable>
            <Pressable onPress={() => setShowStoryModal(false)} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>{tr("Close")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* NFC Modal */}
      <Modal visible={showNfcModal} animationType="slide" transparent onRequestClose={() => { NfcManager?.cancelTechnologyRequest?.().catch(() => {}); setShowNfcModal(false); }}>
        <View style={styles.storyModalOverlay}>
          <View style={[styles.storyModalSheet, { paddingBottom: insets.bottom + 32 }]}>
            <View style={styles.modalHandle} />
            <View style={styles.nfcIconWrap}>
              <Feather name="wifi" size={40} color="#1ABC9C" />
            </View>
            <Text style={styles.modalTitle}>{tr("Write to NFC Tag")}</Text>
            <Text style={styles.storyModalSub}>{tr("Tap your NFC tag against the back of your phone after pressing Write.")}</Text>
            <View style={styles.nfcPayloadPreview}>
              <Text style={styles.nfcPayloadLabel}>{tr("PAYLOAD PREVIEW")}</Text>
              <Text style={styles.nfcPayloadText} numberOfLines={4}>
                {set.name} · {momentLabel} · {songCountText(set.songs.length, tr)}
              </Text>
            </View>
            <Pressable
              onPress={handleNfcWrite}
              style={[styles.storyShareBtn, { backgroundColor: "#1ABC9C" }, nfcWriting && styles.storyShareBtnBusy]}
              disabled={nfcWriting}
            >
              {nfcWriting ? (
                <><ActivityIndicator color="#fff" size="small" /><Text style={styles.storyShareBtnText}>{tr("Waiting for tag...")}</Text></>
              ) : (
                <><Feather name="wifi" size={18} color="#fff" /><Text style={styles.storyShareBtnText}>{tr("Write to NFC Tag")}</Text></>
              )}
            </Pressable>
            <Pressable onPress={() => { NfcManager?.cancelTechnologyRequest?.().catch(() => {}); setShowNfcModal(false); }} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>{tr("Cancel")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Drag-to-Reorder Modal */}
      <Modal visible={showReorderModal} animationType="slide" transparent onRequestClose={() => setShowReorderModal(false)}>
        <View style={styles.storyModalOverlay}>
          <View style={[styles.storyModalSheet, { paddingBottom: insets.bottom + 24, maxHeight: "85%" }]}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{tr("Reorder Songs")}</Text>
            <Text style={styles.storyModalSub}>{tr("Long-press the grip icon and drag to reorder.")}</Text>
            {DraggableFlatList ? (
              <DraggableFlatList
                data={reorderData}
                keyExtractor={(item: Song) => item.id}
                onDragEnd={({ data }: { data: Song[] }) => setReorderData(data)}
                renderItem={({ item, drag, isActive }: RenderItemParams<Song>) => (
                  <ScaleDecorator>
                    <View style={[styles.reorderRow, isActive && styles.reorderRowActive]}>
                      <TouchableOpacity
                        onLongPress={drag}
                        hitSlop={12}
                        activeOpacity={0.6}
                        accessibilityRole="button"
                        accessibilityLabel={tr("Drag to reorder {title}", { title: item.title })}
                        accessibilityHint={tr("Long-press and drag up or down to change the song's position")}
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 8,
                          backgroundColor: isActive ? `${theme.gold}25` : `${theme.gold}12`,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Feather name="align-justify" size={20} color={isActive ? theme.gold : `${theme.gold}AA`} />
                      </TouchableOpacity>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.reorderTitle} numberOfLines={1}>{item.title}</Text>
                        <Text style={styles.reorderArtist} numberOfLines={1}>{item.artist}</Text>
                      </View>
                      <View style={[styles.reorderEnergy, { backgroundColor: item.energyScore >= 70 ? `${theme.accent}40` : `${theme.gold}30` }]}>
                        <Text style={styles.reorderEnergyText}>{item.energyScore}</Text>
                      </View>
                    </View>
                  </ScaleDecorator>
                )}
                contentContainerStyle={{ paddingVertical: 8 }}
              />
            ) : (
              <ScrollView style={{ maxHeight: 400 }}>
                {reorderData.map((item, i) => (
                  <View key={item.id} style={[styles.reorderRow, { opacity: 0.9 }]}>
                    <Feather name="menu" size={22} color={theme.muted} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.reorderTitle} numberOfLines={1}>{i + 1}. {item.title}</Text>
                      <Text style={styles.reorderArtist} numberOfLines={1}>{item.artist}</Text>
                    </View>
                  </View>
                ))}
              </ScrollView>
            )}
            <Pressable
              onPress={() => { reorderSongsInSet(id!, reorderData); setShowReorderModal(false); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); }}
              style={[styles.storyShareBtn, { backgroundColor: theme.accent }]}
            >
              <Feather name="check" size={18} color="#FFFFFF" />
              <Text style={styles.storyShareBtnText}>{tr("Save Order")}</Text>
            </Pressable>
            <Pressable onPress={() => setShowReorderModal(false)} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>{tr("Cancel")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Guest QR Code Modal */}
      <Modal visible={showQRModal} animationType="slide" transparent onRequestClose={() => setShowQRModal(false)}>
        <View style={styles.storyModalOverlay}>
          <View style={[styles.storyModalSheet, { paddingBottom: insets.bottom + 32, alignItems: "center" }]}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{tr("Guest Voting QR")}</Text>
            <Text style={[styles.storyModalSub, { textAlign: "center" }]}>
              {tr("Scan with another phone to import the full set — no DJ Dashboard or internet needed.")}
            </Text>
            <View style={styles.qrContainer}>
              {QRCode ? (
                <QRCode
                  value={set ? (() => {
                    // Encode the whole set as a base64 payload and embed in a mosaicbeats://
                    // deep link. Anyone with the app installed can scan and import the set
                    // offline. We keep it under the ~2.9KB QR Code Version 40 alphanumeric
                    // limit by stripping fields we can re-derive (artworkUrl, etc.).
                    const trimmed = {
                      n: set.name,
                      m: set.moment,
                      c: set.color,
                      s: set.songs.map((sg) => ({
                        i: sg.id,
                        t: sg.title,
                        a: sg.artist,
                        y: getYouTubeVideoId(sg),
                        e: sg.energyScore,
                        d: sg.dholScore,
                        b: sg.bpmRange,
                      })),
                      o: set.songNotes,
                    };
                    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(trimmed))));
                    // Use ?d= rather than #fragment so Expo Router can read it via
                    // useLocalSearchParams. URL-safe base64 keeps QR alphanumeric mode happy.
                    const urlSafe = b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
                    return `mosaicbeats://set/import?d=${urlSafe}`;
                  })() : "mosaicbeats://"}
                  size={220}
                  color={theme.text}
                  backgroundColor={theme.card}
                />
              ) : (
                <View style={{ width: 220, height: 220, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: theme.border, borderRadius: 12 }}>
                  <Feather name="grid" size={48} color={theme.muted} />
                  <Text style={{ color: theme.muted, fontFamily: "Poppins_400Regular", fontSize: 12, marginTop: 8, textAlign: "center" }}>{tr("QR code requires\na native build")}</Text>
                </View>
              )}
            </View>
            <View style={styles.qrInfo}>
              <Text style={styles.qrSetName}>{set?.name}</Text>
              <Text style={styles.qrSongCount}>
                {set.songs.length === 1
                  ? tr("1 song · {moment}", { moment: momentLabel })
                  : tr("{count} songs · {moment}", { count: set.songs.length, moment: momentLabel })}
              </Text>
            </View>
            <Pressable onPress={() => { Share.share({ message: buildShareText("standard") }); }} style={[styles.storyShareBtn, { backgroundColor: "#9B59B6" }]}>
              <Feather name="share-2" size={18} color="#FFFFFF" />
              <Text style={styles.storyShareBtnText}>{tr("Share as text instead")}</Text>
            </Pressable>
            <Pressable onPress={() => setShowQRModal(false)} style={styles.cancelBtn}>
              <Text style={styles.cancelText}>{tr("Close")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <AlternativesModal
        visible={showAlternatives}
        brokenSong={brokenSong}
        setId={id ?? ""}
        existingSongIds={set?.songs.map((s) => s.id) ?? []}
        onSwap={(broken, replacement) => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }}
        onClose={() => { setShowAlternatives(false); setBrokenSong(null); }}
      />

      {/* Sticky bottom action bar — visible while in edit mode. Exits edit mode
          after confirming. Edits are auto-saved continuously, so this is a
          "Done" affordance rather than an explicit save. */}
      {editMode && (
        <View style={[styles.stickySaveBar, { paddingBottom: insets.bottom + 10 }]}>
          <View style={styles.stickySaveInfo}>
            <Feather name="edit-3" size={14} color={theme.gold} />
            <Text style={styles.stickySaveLabel}>
              {tr("Editing — changes save automatically")}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              setEditMode(false);
            }}
            style={({ pressed }) => [styles.stickySaveBtn, pressed && { opacity: 0.85 }]}
          >
            <Feather name="check" size={16} color="#FFFFFF" />
            <Text style={styles.stickySaveBtnText}>{tr("Done")}</Text>
          </Pressable>
        </View>
      )}

      <Snackbar
        visible={undoSnackbar.visible}
        message={undoSnackbar.song ? tr("Removed \"{title}\"", { title: undoSnackbar.song.title }) : tr("Song removed")}
        thumbnailUri={undoSnackbar.thumbnailUri ?? undefined}
        actionLabel={tr("Undo")}
        onAction={handleUndoRemove}
        onDismiss={() => setUndoSnackbar((s) => ({ ...s, visible: false }))}
      />
    </View>
  );
}

function makeStyles(t: AppTheme) {
  return StyleSheet.create({
    stickySaveBar: {
      position: "absolute" as const,
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 12,
      paddingHorizontal: 16,
      paddingTop: 12,
      backgroundColor: t.card,
      borderTopWidth: 1,
      borderTopColor: t.border,
    },
    stickySaveInfo: { flex: 1, flexDirection: "row" as const, alignItems: "center" as const, gap: 6 },
    stickySaveLabel: { color: t.textSecondary, fontFamily: "Poppins_500Medium", fontSize: 12 },
    stickySaveBtn: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      gap: 6,
      paddingHorizontal: 18,
      paddingVertical: 11,
      borderRadius: 10,
      backgroundColor: t.accent,
    },
    stickySaveBtnText: { color: "#FFFFFF", fontFamily: "Poppins_600SemiBold", fontSize: 14, letterSpacing: 0.3 },
    container: { flex: 1 },
    headerBg: { position: "absolute", top: 0, left: 0, right: 0 },
    header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingBottom: 8 },
    backBtnAbs: { position: "absolute", width: 40, height: 40, borderRadius: 12, backgroundColor: t.card, alignItems: "center", justifyContent: "center", zIndex: 10 },
    backBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: t.card, alignItems: "center", justifyContent: "center" },
    headerActions: { flexDirection: "row", gap: 8 },
    actionBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: t.card, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: t.border },
    actionBtnActive: { backgroundColor: t.accent, borderColor: t.accent },
    colorDot: { width: 14, height: 14, borderRadius: 7 },
    colorPickerBar: { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: t.card, marginHorizontal: 16, borderRadius: 14, marginBottom: 4, borderWidth: 1, borderColor: t.border },
    colorOption: { width: 28, height: 28, borderRadius: 14 },
    colorOptionSelected: { borderWidth: 2, borderColor: t.text },
    scroll: { paddingHorizontal: 16, gap: 20 },
    setInfo: { gap: 6, paddingTop: 8 },
    momentTag: { flexDirection: "row", alignItems: "center", gap: 6 },
    momentTagText: { color: t.gold, fontFamily: "Poppins_500Medium", fontSize: 13 },
    setName: { color: t.text, fontFamily: "Poppins_700Bold", fontSize: 28, letterSpacing: -0.5 },
    coupleNamesRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
    coupleNames: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 14 },
    setStats: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
    statPill: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: t.card, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 20, borderWidth: 1, borderColor: t.border },
    statPillActive: { borderColor: t.accent, backgroundColor: `${t.accent}12` },
    statPillText: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 12 },
    arcCard: { backgroundColor: t.card, borderRadius: 16, padding: 16, gap: 10, borderWidth: 1, borderColor: t.border },
    arcTitle: { color: t.textSecondary, fontFamily: "Poppins_500Medium", fontSize: 12, textTransform: "uppercase", letterSpacing: 0.8 },
    bpmTapperRow: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: t.card, borderRadius: 12, marginHorizontal: 16, marginBottom: 8, borderWidth: 1, borderColor: t.border },
    songList: { gap: 10 },
    songRowSpacer: { height: 10 },
    songRow: { flexDirection: "row", alignItems: "flex-start", backgroundColor: t.card, borderRadius: 14, padding: 14, gap: 12, borderWidth: 1, borderColor: t.border },
    songRank: { width: 28, height: 28, borderRadius: 14, backgroundColor: t.surface, alignItems: "center", justifyContent: "center", marginTop: 2 },
    songRankText: { color: t.textSecondary, fontFamily: "Poppins_600SemiBold", fontSize: 12 },
    songInfo: { flex: 1, gap: 4 },
    songTitle: { color: t.text, fontFamily: "Poppins_600SemiBold", fontSize: 14 },
    songArtist: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 12 },
    songTags: { flexDirection: "row", gap: 6, marginTop: 2, flexWrap: "wrap" },
    bpmPill: { backgroundColor: `${t.gold}20`, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1, borderColor: `${t.gold}30` },
    bpmText: { color: t.gold, fontFamily: "Poppins_500Medium", fontSize: 10 },
    djNoteInput: { marginTop: 8, backgroundColor: t.surface, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, color: t.text, fontFamily: "Poppins_400Regular", fontSize: 12, borderWidth: 1, borderColor: t.border },
    djNoteDisplay: { flexDirection: "row", alignItems: "flex-start", gap: 5, marginTop: 4 },
    djNoteText: { color: t.gold, fontFamily: "Poppins_400Regular", fontSize: 11, flex: 1, lineHeight: 16 },
    songActions: { alignItems: "center", gap: 6, marginTop: 2 },
    playBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", paddingLeft: 1 },
    ytBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" },
    brokenBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#FF8C0015", alignItems: "center", justifyContent: "center" },
    reorderBtns: { flexDirection: "row", gap: 4 },
    reorderBtn: { width: 28, height: 28, borderRadius: 8, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" },
    reorderBtnDisabled: { opacity: 0.4 },
    removeBtn: { width: 28, height: 28, borderRadius: 8, backgroundColor: "#FF6B6B20", alignItems: "center", justifyContent: "center" },
    swipeRemoveAction: { width: 80, alignItems: "center", justifyContent: "center", backgroundColor: "#C8102E", borderRadius: 0, gap: 4 },
    swipeRemoveText: { color: "#FFFFFF", fontFamily: "Poppins_600SemiBold", fontSize: 10, letterSpacing: 0.5 },
    empty: { alignItems: "center", paddingVertical: 40, gap: 12 },
    emptyText: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 14 },
    addMoreBtn: { paddingHorizontal: 20, paddingVertical: 10 },
    addMoreText: { color: t.accent, fontFamily: "Poppins_500Medium", fontSize: 14 },
    notFound: { flex: 1, alignItems: "center", justifyContent: "center" },
    notFoundText: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 16 },
    footer: { paddingHorizontal: 16, paddingTop: 12, gap: 8, borderTopWidth: 1, borderTopColor: t.border, backgroundColor: t.bg, flexDirection: "row", alignItems: "center" },
    dupeBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: t.border },
    dupeBtnText: { color: t.textSecondary, fontFamily: "Poppins_500Medium", fontSize: 13 },
    shareBtn: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 14, borderWidth: 1, borderColor: t.accent, backgroundColor: `${t.accent}12` },
    shareBtnText: { color: t.accent, fontFamily: "Poppins_600SemiBold", fontSize: 15 },
    djBtn: { borderRadius: 14, overflow: "hidden" },
    djBtnGradient: { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 14, gap: 8 },
    djBtnText: { color: "#FFFFFF", fontFamily: "Poppins_600SemiBold", fontSize: 15 },
    modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" },
    modalSheet: { backgroundColor: t.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 12, gap: 14 },
    modalHandle: { width: 36, height: 4, borderRadius: 2, backgroundColor: t.muted, alignSelf: "center", marginBottom: 8 },
    modalTitle: { color: t.text, fontFamily: "Poppins_700Bold", fontSize: 20 },
    shareOption: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: t.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: t.border },
    shareOptionIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
    shareOptionInfo: { flex: 1 },
    shareOptionTitle: { color: t.text, fontFamily: "Poppins_600SemiBold", fontSize: 14 },
    shareOptionSub: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 12, marginTop: 2 },
    cancelBtn: { alignItems: "center", paddingVertical: 10 },
    cancelText: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 14 },
    storyModalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.85)", justifyContent: "flex-end" },
    storyModalSheet: { backgroundColor: t.card, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 12, gap: 16, maxHeight: "95%" },
    storyModalSub: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 13, marginTop: -8 },
    storyCardPreviewWrap: { alignItems: "center", borderRadius: 16, overflow: "hidden", transform: [{ scale: 0.72 }], height: 500, justifyContent: "center", marginVertical: -40 },
    storyShareBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, backgroundColor: "#E1306C", paddingVertical: 16, borderRadius: 16 },
    storyShareBtnBusy: { opacity: 0.7 },
    storyShareBtnText: { color: "#FFFFFF", fontFamily: "Poppins_700Bold", fontSize: 15 },
    nfcIconWrap: { alignItems: "center", justifyContent: "center", width: 80, height: 80, borderRadius: 40, backgroundColor: "#1ABC9C15", borderWidth: 2, borderColor: "#1ABC9C30", alignSelf: "center", marginVertical: 8 },
    nfcPayloadPreview: { backgroundColor: t.surface, borderRadius: 12, padding: 14, gap: 6, borderWidth: 1, borderColor: t.border },
    nfcPayloadLabel: { color: t.muted, fontFamily: "Poppins_500Medium", fontSize: 10, letterSpacing: 1.5, textTransform: "uppercase" },
    nfcPayloadText: { color: t.text, fontFamily: "Poppins_400Regular", fontSize: 13, lineHeight: 20 },
    dupWarn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: `${t.gold}18`, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 2, borderWidth: 1, borderColor: `${t.gold}30` },
    dupWarnText: { color: t.gold, fontFamily: "Poppins_400Regular", fontSize: 10 },
    customSongBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: t.card, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: t.border },
    reorderRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: t.surface, borderRadius: 12, marginHorizontal: 4, marginBottom: 6, borderWidth: 1, borderColor: t.border },
    reorderRowActive: { backgroundColor: t.card, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.35, shadowRadius: 10, elevation: 6, borderColor: t.accent },
    reorderTitle: { color: t.text, fontFamily: "Poppins_600SemiBold", fontSize: 14 },
    reorderArtist: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 12, marginTop: 1 },
    reorderEnergy: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
    reorderEnergyText: { color: t.text, fontFamily: "Poppins_700Bold", fontSize: 12 },
    qrContainer: { backgroundColor: t.card, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: t.border, marginVertical: 8 },
    qrInfo: { alignItems: "center", gap: 4, marginBottom: 4 },
    qrSetName: { color: t.text, fontFamily: "Poppins_700Bold", fontSize: 16, textAlign: "center" },
    qrSongCount: { color: t.textSecondary, fontFamily: "Poppins_400Regular", fontSize: 13 },
    loadMoreBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingVertical: 14, marginHorizontal: 4, marginTop: 4, borderRadius: 12, borderWidth: 1, borderColor: t.border, backgroundColor: t.surface },
    loadMoreText: { color: t.textSecondary, fontFamily: "Poppins_500Medium", fontSize: 13 },
  });
}
